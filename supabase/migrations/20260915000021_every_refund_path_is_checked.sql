-- Every refund path is idempotent where it must be, and checked.
-- ============================================================================
-- Fix-first build, F5 (vendor plan `docs/glovo-lessons/02-vendor-onboarding-plan.md`),
-- with the contract's addition for `admin_resolve_dispute`.
--
-- Seven functions call the refund seam. Four of them already ended with
-- `order_settlement_check` -- `customer_cancel_order` and `vendor_reject_order`
-- from `20260915000002`, and `runner_confirm_delivery` never refunds. The other
-- five moved money without it, and two of those five moved money with no
-- idempotency key of their own. The three automatic paths were the ones
-- skipping the rule.
--
-- WHAT CHANGES
--
-- 1. `perform public.order_settlement_check(...)` at the end of
--    `admin_cancel_order`, `admin_resolve_dispute`, `admin_issue_refund`,
--    `vendor_respond_to_order` and `orders_auto_decline_stale`. On a cancelled
--    order it returns `{"skipped": true}`; the value is that it stops being
--    optional, so the day one of these paths touches a delivered order the
--    arithmetic is checked rather than discovered in a reconciliation run.
--
-- 2. Explicit idempotency keys on the two paths that had none.
--    `admin__refund_to_wallet` derives a key from the reason text AND the
--    amount when the caller gives none, and the decline reason is free text a
--    vendor types. `'vendor_decline'` and `'auto_decline'` are genuinely once
--    per order, so they say so, and a retry whose text differs by a character
--    can no longer pay the customer twice. The three admin paths keep the
--    derived key on purpose: `admin_issue_refund` is allowed to issue two
--    different partial refunds on one order, and the amount is in that key so
--    the second is not collapsed into the first.
--
-- 3. `orders_auto_decline_stale` runs each order in its own sub-block. The
--    check raises rather than returns, and a cron that dies on order three must
--    not leave orders four through forty waiting for a stall that will never
--    answer. A failure rolls back that order alone, is written as an
--    `order_events` note against it, and the loop continues. This is the ONE
--    place in this build where `order_settlement_check` sits inside an
--    exception handler, and it is in the plan for that reason.
--
-- 4. THE CONTRACT'S ADDITION — `dispute_never_settled`.
--    `admin_resolve_dispute(_outcome => 'delivered')` sets `status =
--    'delivered'` and settles nothing. On an order that never went through
--    `runner_confirm_delivery` that mints a delivered order with no vendor
--    earning, no runner fee and no ledger rows, which `order_settlement_check`
--    will refuse forever -- it is four-sides live defect 7. Adding the check at
--    the end of this function without the refusal would simply turn that into
--    an unexplained `settlement_imbalance` at the moment an admin presses a
--    button. So it refuses BEFORE any write, by name, with the thing to do
--    instead in the hint.
--
--    "Never settled" is read from the rows settlement writes, never from
--    `delivered_at`: a `delivered` order event, or any of the six deterministic
--    settlement keys. Measured on the live database on 2026-09-16: of 25
--    disputed orders, 15 have settlement rows and 10 do not.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Was this order ever settled?
-- ----------------------------------------------------------------------------
-- Not `delivered_at`, which `admin_resolve_dispute` itself writes, and not the
-- status, which is the thing being decided. Only rows that settlement, and
-- nothing else, writes.

create or replace function public.order__was_settled(_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select exists (select 1 from public.order_events e
                  where e.order_id = _order_id and e.type = 'delivered')
      or exists (select 1 from public.platform_ledger pl
                  where pl.related_order_id = _order_id
                    and pl.idempotency_key in (
                      'platform:vendor_commission:' || _order_id::text,
                      'platform:service_fee:'       || _order_id::text,
                      'platform:runner_commission:' || _order_id::text,
                      'platform:delivery_margin:'   || _order_id::text))
      or exists (select 1 from public.wallet_transactions wt
                  where wt.related_order_id = _order_id
                    and wt.idempotency_key in (
                      'vendor-earning:'       || _order_id::text,
                      'runner-fee:'           || _order_id::text,
                      'runner-tip:'           || _order_id::text,
                      'errand-reimbursement:' || _order_id::text));
$fn$;

comment on function public.order__was_settled(uuid) is
  'True when this order has been through delivery settlement, read from the rows settlement writes -- the `delivered` order event and the six deterministic settlement idempotency keys -- and never from `delivered_at` or the status, both of which admin_resolve_dispute writes itself. Internal: execute is revoked from anon and authenticated.';

revoke all on function public.order__was_settled(uuid) from public, anon, authenticated;
grant execute on function public.order__was_settled(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 1. admin_cancel_order — the check
-- ----------------------------------------------------------------------------

create or replace function public.admin_cancel_order(_order_id uuid, _reason text, _refund_pct integer default null::integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_order        public.orders%rowtype;
  v_before       jsonb;
  v_policy       jsonb;
  v_key          text;
  v_pct          int;
  v_refund_kobo  bigint := 0;
  v_paid         boolean;
  v_row          jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner') then
    raise exception 'order_not_cancellable' using errcode = 'P0001';
  end if;
  v_before := to_jsonb(v_order);

  -- refund policy by pre-cancel stage
  select value into v_policy from public.admin_settings where key = 'cancellation.refund_pct';
  v_key := case v_order.status::text
             when 'runner_offered'  then 'ready_for_pickup'
             when 'runner_accepted' then 'ready_for_pickup'
             when 'en_route'        then 'picked_up'
             else v_order.status::text
           end;
  v_pct := coalesce(_refund_pct, (v_policy ->> v_key)::int, 0);
  v_pct := greatest(0, least(100, v_pct));

  v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
         or exists (select 1 from public.payment_intents p where p.order_id = _order_id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

  update public.orders
     set status = 'cancelled_by_admin',
         cancelled_at = now(),
         cancel_reason = _reason
   where id = _order_id;

  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  if v_order.runner_id is not null then
    update public.runner_status rs
       set status = 'online', last_seen_at = now()
     where rs.user_id = v_order.runner_id and rs.status = 'on_delivery'
       and not exists (select 1 from public.orders o where o.runner_id = v_order.runner_id and o.id <> _order_id
                       and o.status in ('runner_accepted', 'picked_up', 'en_route'));
  end if;

  -- F5: no explicit idem_key on purpose. An admin may cancel-with-refund and
  -- then issue a second, different partial refund; the derived key carries the
  -- amount so the two are not collapsed into one.
  if v_pct > 0 and v_paid then
    v_refund_kobo := round(v_order.total_kobo * v_pct / 100.0)::bigint;
    if v_refund_kobo > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund_kobo, _reason, jsonb_build_object('pct', v_pct));
    end if;
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'cancelled_by_admin', auth.uid(),
          jsonb_build_object('reason', _reason, 'refund_kobo', v_refund_kobo, 'refund_pct', v_pct, 'previous_status', v_order.status));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('order_cancelled', 'order', _order_id, v_before, v_row);

  -- F5. Last, inside the transaction. Skipped on a cancelled order; here so
  -- that the day this path can reach a settled one, it is checked.
  perform public.order_settlement_check(_order_id);

  return v_row;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 2. admin_resolve_dispute — the refusal, then the check
-- ----------------------------------------------------------------------------

create or replace function public.admin_resolve_dispute(_order_id uuid, _outcome text, _resolution text, _refund_kobo bigint default 0)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_order     public.orders%rowtype;
  v_already   bigint;
  v_refund    bigint := 0;
  v_row       jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status <> 'disputed' then raise exception 'not_disputed' using errcode = 'P0001'; end if;
  if _outcome not in ('delivered', 'cancelled') then raise exception 'bad_outcome' using errcode = 'P0001'; end if;

  -- F5 / four-sides live defect 7. Before any write. Resolving as `delivered`
  -- an order that never went through settlement would mint a delivered order
  -- with no vendor earning, no runner fee and no ledger rows, and every
  -- settlement check on it from then on would raise. There is no repair for
  -- that from inside this function: the rider was never paid, the stall was
  -- never paid, and inventing those rows here would be inventing a delivery.
  if _outcome = 'delivered' and not public.order__was_settled(_order_id) then
    raise exception 'dispute_never_settled' using errcode = 'P0001',
      detail = v_order.ref,
      hint = 'This order never went through delivery settlement, so marking it delivered would leave money unaccounted for. Resolve it as cancelled, with a refund if the customer is owed one.';
  end if;

  if _outcome = 'delivered' then
    update public.orders
       set status = 'delivered', delivered_at = coalesce(delivered_at, now())
     where id = _order_id;
  else
    update public.orders
       set status = 'cancelled_by_admin', cancelled_at = coalesce(cancelled_at, now()), cancel_reason = _resolution
     where id = _order_id;
  end if;

  -- F5: the derived key again, deliberately. Two dispute resolutions on one
  -- order are impossible (the status guard above), but a dispute refund and a
  -- later manual refund of a different amount are not, and must not collide.
  if coalesce(_refund_kobo, 0) > 0 then
    select coalesce(sum(amount_kobo), 0) into v_already
    from public.wallet_transactions
    where related_order_id = _order_id and type = 'refund' and status = 'completed';
    v_refund := least(_refund_kobo, greatest(v_order.total_kobo - v_already, 0));
    if v_refund > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund, _resolution, jsonb_build_object('kind', 'dispute'));
    end if;
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'note_added', auth.uid(),
          jsonb_build_object('kind', 'dispute_resolved', 'outcome', _outcome, 'resolution', _resolution, 'refund_kobo', v_refund));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('dispute_resolved', 'order', _order_id, to_jsonb(v_order), v_row);

  -- F5. Last, inside the transaction. On the `delivered` outcome this is a real
  -- assertion, not a skip: the order is delivered and its money must add up.
  perform public.order_settlement_check(_order_id);

  return v_row;
end;
$fn$;

comment on function public.admin_resolve_dispute(uuid, text, text, bigint) is
  'Close a disputed order as delivered or cancelled, with an optional refund capped at what is still refundable. Raises `dispute_never_settled` when asked to resolve as delivered an order that never went through delivery settlement (fix-first F5 / four-sides live defect 7) -- resolve those as cancelled. Ends with order_settlement_check inside the transaction. Codes: forbidden, order_not_found, not_disputed, bad_outcome, dispute_never_settled. Audits dispute_resolved.';

-- ----------------------------------------------------------------------------
-- 3. admin_issue_refund — the check
-- ----------------------------------------------------------------------------
-- This is the path that can refund a delivered order, and the only one of the
-- five for which the check is a live assertion today rather than a skip.

create or replace function public.admin_issue_refund(_order_id uuid, _amount_kobo bigint, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_order   public.orders%rowtype;
  v_already bigint;
  v_tx      jsonb;
  v_row     jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _amount_kobo is null or _amount_kobo <= 0 then raise exception 'amount_required' using errcode = 'P0001'; end if;
  if _reason is null or length(trim(_reason)) = 0 then raise exception 'reason_required' using errcode = 'P0001'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;

  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed';

  if _amount_kobo + v_already > v_order.total_kobo then
    raise exception 'Refund exceeds the remaining refundable amount'
      using errcode = 'P0001', detail = (v_order.total_kobo - v_already)::text;
  end if;

  -- F5: the derived key stays. Two legitimate partial refunds of different
  -- amounts on one order are exactly what this RPC is for.
  v_tx := public.admin__refund_to_wallet(_order_id, _amount_kobo, _reason, jsonb_build_object('kind', 'manual'));

  select to_jsonb(x) into v_row from public.admin_refunds x where x.id = (v_tx ->> 'id')::uuid;
  perform public.admin__audit('refund.issued', 'order', _order_id, null, v_row);

  -- F5. Last, inside the transaction.
  perform public.order_settlement_check(_order_id);

  return v_row;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 4. vendor_respond_to_order — the explicit key, and the check
-- ----------------------------------------------------------------------------

create or replace function public.vendor_respond_to_order(_order_id uuid, _action text, _reason text default null::text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_vendor_id uuid;
  v_order     public.orders%rowtype;
  v_vendor    public.vendors%rowtype;
  v_paid      boolean;
  v_refund    bigint := 0;
  v_reason    text := nullif(trim(coalesce(_reason, '')), '');
  v_row       jsonb;
begin
  if _action not in ('accept', 'decline') then raise exception 'bad_action' using errcode = 'P0001'; end if;

  v_vendor_id := public.vendor__lock_order(_order_id);
  select * into v_order from public.orders where id = _order_id;
  if v_order.status <> 'vendor_pending' then
    raise exception 'wrong_state' using errcode = 'P0001', detail = v_order.status::text;
  end if;
  select * into v_vendor from public.vendors where id = v_vendor_id;

  if _action = 'accept' then
    update public.orders set status = 'vendor_accepted', accepted_at = now() where id = _order_id;

    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'vendor_accepted', auth.uid(), jsonb_build_object('vendor_id', v_vendor_id));

    perform public.vendor__notify(v_order.customer_id, 'order_accepted',
      v_vendor.name || ' accepted your order',
      'Order ' || v_order.ref || ' is being prepared.',
      _order_id, jsonb_build_object('order_ref', v_order.ref), true);

    perform public.vendor__audit(v_vendor_id, 'order.accepted', 'order', _order_id,
                                 jsonb_build_object('order_ref', v_order.ref, 'total_kobo', v_order.total_kobo));
  else
    if v_reason is null then raise exception 'reason_required' using errcode = 'P0001'; end if;

    v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
           or exists (select 1 from public.payment_intents p where p.order_id = _order_id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

    update public.orders
       set status = 'cancelled_by_vendor', cancelled_at = now(), cancel_reason = v_reason
     where id = _order_id;

    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'vendor_declined', auth.uid(), jsonb_build_object('reason', v_reason)),
           (_order_id, 'cancelled_by_vendor', auth.uid(), jsonb_build_object('reason', v_reason));

    -- F5. `idem_key => 'vendor_decline'`: there is only ever one vendor-decline
    -- refund on an order. Without it the seam derives a key from the reason
    -- text the vendor typed and the amount, so a retry whose text differs by a
    -- character pays the customer a second time.
    if v_paid and v_order.total_kobo > 0 then
      v_refund := v_order.total_kobo;
      perform public.admin__refund_to_wallet(_order_id, v_refund, 'Vendor declined — ' || v_reason,
        jsonb_build_object('idem_key', 'vendor_decline', 'kind', 'vendor_decline', 'pct', 100));
    end if;

    perform public.vendor__notify(v_order.customer_id, 'order_declined',
      v_vendor.name || ' could not take your order',
      'Order ' || v_order.ref || ': ' || v_reason || case when v_refund > 0 then '. Your wallet has been refunded in full.' else '.' end,
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'reason', v_reason, 'refund_kobo', v_refund), true);

    perform public.vendor__audit(v_vendor_id, 'order.declined', 'order', _order_id,
                                 jsonb_build_object('order_ref', v_order.ref, 'reason', v_reason, 'refund_kobo', v_refund));
  end if;

  -- F5. Last, inside the transaction.
  perform public.order_settlement_check(_order_id);

  v_row := public.vendor__queue_row(_order_id);
  return v_row;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. orders_auto_decline_stale — the explicit key, the check, per order
-- ----------------------------------------------------------------------------

create or replace function public.orders_auto_decline_stale()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_enabled boolean;
  v_timeout int;
  v_order   public.orders%rowtype;
  v_vendor  public.vendors%rowtype;
  v_paid    boolean;
  v_n       int := 0;
  v_failed  int := 0;
  v_err     text;
  v_state   text;
  v_reason  constant text := 'Vendor did not accept in time';
begin
  select coalesce((s.value)::boolean, true) into v_enabled from public.admin_settings s where s.key = 'orders.auto_decline_enabled';
  if v_enabled is false then return 0; end if;
  select coalesce((s.value #>> '{}')::int, 5) into v_timeout from public.admin_settings s where s.key = 'orders.vendor_accept_timeout_minutes';
  v_timeout := coalesce(v_timeout, 5);

  for v_order in
    select * from public.orders o
    where o.status = 'vendor_pending'
      and o.vendor_id is not null
      and o.placed_at < now() - make_interval(mins => v_timeout)
    order by o.placed_at
    for update skip locked
  loop
    -- F5. One order, one sub-transaction. `order_settlement_check` raises
    -- rather than returns, and a cron that dies on the third order leaves every
    -- later customer waiting on a stall that will never answer. A failure here
    -- rolls back this order alone, is recorded against it, and the loop goes on.
    -- This is the only exception handler around the settlement check in the
    -- codebase, and it is in the plan for exactly this reason.
    begin
      select * into v_vendor from public.vendors where id = v_order.vendor_id;

      v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = v_order.id and t.type = 'spend' and t.status = 'completed')
             or exists (select 1 from public.payment_intents p where p.order_id = v_order.id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

      update public.orders
         set status = 'cancelled_by_vendor', cancelled_at = now(), cancel_reason = v_reason
       where id = v_order.id;

      insert into public.order_events (order_id, type, actor_id, payload)
      values (v_order.id, 'vendor_declined', null, jsonb_build_object('auto', true, 'reason', v_reason, 'timeout_minutes', v_timeout)),
             (v_order.id, 'cancelled_by_vendor', null, jsonb_build_object('auto', true, 'reason', v_reason));

      -- F5. `idem_key => 'auto_decline'`: one auto-decline refund per order,
      -- named rather than hashed out of a reason string.
      if v_paid and v_order.total_kobo > 0 then
        perform public.admin__refund_to_wallet(v_order.id, v_order.total_kobo, v_reason,
          jsonb_build_object('idem_key', 'auto_decline', 'kind', 'auto_decline', 'pct', 100));
      end if;

      perform public.vendor__notify(v_order.customer_id, 'order_declined',
        coalesce(v_vendor.name, 'The vendor') || ' did not respond in time',
        'Order ' || v_order.ref || ' was cancelled' || case when v_paid and v_order.total_kobo > 0 then ' and refunded to your wallet.' else '.' end,
        v_order.id, jsonb_build_object('order_ref', v_order.ref, 'auto', true), true);

      perform public.vendor__notify(v_vendor.owner_id, 'order_auto_declined',
        'Order ' || v_order.ref || ' was auto-declined',
        'You did not respond within ' || v_timeout::text || ' minutes, so the customer was refunded. Open the stall only when you can accept orders.',
        v_order.id, jsonb_build_object('order_ref', v_order.ref), false);

      perform public.vendor__audit(v_order.vendor_id, 'order.auto_declined', 'order', v_order.id,
                                   jsonb_build_object('order_ref', v_order.ref, 'timeout_minutes', v_timeout, 'refund_kobo', case when v_paid then v_order.total_kobo else 0 end));

      perform public.order_settlement_check(v_order.id);

      v_n := v_n + 1;
    exception when others then
      get stacked diagnostics v_err = message_text, v_state = returned_sqlstate;
      -- Written after the sub-transaction rolled back, so it survives.
      insert into public.order_events (order_id, type, actor_id, payload)
      values (v_order.id, 'note_added', null,
              jsonb_build_object('kind', 'auto_decline_failed', 'auto', true,
                                 'error', v_err, 'sqlstate', v_state,
                                 'timeout_minutes', v_timeout));
      v_failed := v_failed + 1;
    end;
  end loop;

  if v_failed > 0 then
    raise warning 'orders_auto_decline_stale: % order(s) declined, % left alone after an error', v_n, v_failed;
  end if;

  return v_n;
end;
$fn$;

comment on function public.orders_auto_decline_stale() is
  'Cron. Cancels and refunds orders a stall has left at vendor_pending past orders.vendor_accept_timeout_minutes. Each order runs in its own sub-block ending in order_settlement_check (fix-first F5): a failure rolls that order back alone, is written against it as an auto_decline_failed note, and the loop continues. Returns the number of orders declined, not the number seen.';

-- ----------------------------------------------------------------------------
-- 6. Prove the refusal on the way past
-- ----------------------------------------------------------------------------

do $sanity$
declare
  v_settled int;
  v_never   int;
begin
  select count(*) filter (where public.order__was_settled(o.id)),
         count(*) filter (where not public.order__was_settled(o.id))
    into v_settled, v_never
  from public.orders o where o.status = 'disputed';

  raise notice 'F5: % disputed order(s) have settlement rows, % never settled and can no longer be resolved as delivered', v_settled, v_never;

  if exists (select 1 from public.orders o
              where o.status = 'delivered' and not public.order__was_settled(o.id)) then
    raise warning 'F5: there is already a delivered order with no settlement rows; order_settlement_check will refuse it';
  end if;
end $sanity$;
