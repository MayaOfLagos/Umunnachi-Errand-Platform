-- Accepting a new order needs the `orders` entitlement, and an auto-decline
-- never blames the stall for our default.
-- ============================================================================
-- Fix-first build, F7 and F10 (vendor plan
-- `docs/glovo-lessons/02-vendor-onboarding-plan.md`). Both edit functions F5
-- has just rewritten, so both are rewritten here on top of F5 -- the per-order
-- sub-block, the explicit idempotency keys and the settlement checks all stay.
--
-- F7 — the `orders` entitlement exists only in the app layer.
--
--   `vendor__require_feature` is real and is called ten times -- branding,
--   menu, inventory, payouts -- and never with `'orders'`. Our own source says
--   the app gate "is UX, not security"
--   (`apps/vendor-pwa/src/components/ahia/gate.tsx:24-27`). A `vendor_owner`
--   JWT and curl was enough to accept an order on a stall whose KYC is not
--   approved.
--
--   THE ACCEPT BRANCH ONLY. Decline stays ungated, and so do
--   `vendor_advance_order`, `vendor_reject_order` and `vendor_report_issue`,
--   which this migration does not touch. A stall that has already taken a
--   customer's paid order must always be able to finish it or hand it back: a
--   feature lock means "you cannot take NEW work", never "you are trapped
--   holding a customer's money". Gating `advance` would strand a stall whose
--   entitlement lapses mid-order with rejection as its only exit, which costs
--   the customer their dinner to make a billing point.
--
-- F10 — the auto-decline notification blames the stall for something we did.
--
--   The owner of a stall that was listed before its verification finished did
--   not open it, cannot accept, and was being told in writing that they did not
--   respond in time and should "open the stall only when you can accept
--   orders". The customer was told the stall "did not respond in time" -- a
--   reputational cost, in a village where the customer knows the owner
--   personally, that is entirely ours to have created.
--
--   So the copy branches on whether the stall is verified, by the same test F1
--   uses to decide whether a stall may be opened at all: `vendor_kyc.status =
--   'approved'` or the grandfathering flag `vendors.is_verified`. The owner is
--   told the truth and pointed at `/onboarding`; the customer is told the stall
--   is not taking orders yet and nothing else -- never the stall's verification
--   state, never its onboarding progress. The audit action becomes
--   `order.auto_declined_unverified` so the count is queryable, which is how we
--   will know F1 worked.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. F7 — the accept branch asks for the entitlement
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
    -- F7. Taking on new work is the thing an entitlement gates. Raises
    -- `feature_locked` with the reason in `detail` and `orders` in `hint`.
    perform public.vendor__require_feature(v_vendor_id, 'orders');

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

comment on function public.vendor_respond_to_order(uuid, text, text) is
  'Answer an order waiting at vendor_pending: accept it, or decline it with a reason and refund the customer in full. ACCEPT requires the `orders` entitlement (fix-first F7) and raises `feature_locked`; DECLINE never does, because a stall holding a customer''s paid order must always be able to hand it back. Ends with order_settlement_check inside the transaction. Codes: bad_action, order_not_found, forbidden, wrong_state, reason_required, feature_locked.';

-- ----------------------------------------------------------------------------
-- 2. F10 — the auto-decline stops blaming the stall
-- ----------------------------------------------------------------------------

create or replace function public.orders_auto_decline_stale()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_enabled    boolean;
  v_timeout    int;
  v_order      public.orders%rowtype;
  v_vendor     public.vendors%rowtype;
  v_kyc        text;
  v_unverified boolean;
  v_name       text;
  v_paid       boolean;
  v_refunded   boolean;
  v_n          int := 0;
  v_failed     int := 0;
  v_err        text;
  v_state      text;
  v_reason     constant text := 'Vendor did not accept in time';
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
      v_name := coalesce(v_vendor.name, 'The stall');

      -- F10. The same test F1 uses to decide whether a stall may be opened:
      -- approved KYC, or the grandfathering flag from the pre-KYC backfill.
      select k.status::text into v_kyc from public.vendor_kyc k where k.vendor_id = v_order.vendor_id;
      v_unverified := not (coalesce(v_kyc, 'not_started') = 'approved' or coalesce(v_vendor.is_verified, false));

      v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = v_order.id and t.type = 'spend' and t.status = 'completed')
             or exists (select 1 from public.payment_intents p where p.order_id = v_order.id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));
      v_refunded := v_paid and v_order.total_kobo > 0;

      update public.orders
         set status = 'cancelled_by_vendor', cancelled_at = now(), cancel_reason = v_reason
       where id = v_order.id;

      insert into public.order_events (order_id, type, actor_id, payload)
      values (v_order.id, 'vendor_declined', null, jsonb_build_object('auto', true, 'reason', v_reason, 'timeout_minutes', v_timeout, 'vendor_unverified', v_unverified)),
             (v_order.id, 'cancelled_by_vendor', null, jsonb_build_object('auto', true, 'reason', v_reason));

      -- F5. `idem_key => 'auto_decline'`: one auto-decline refund per order,
      -- named rather than hashed out of a reason string.
      if v_refunded then
        perform public.admin__refund_to_wallet(v_order.id, v_order.total_kobo, v_reason,
          jsonb_build_object('idem_key', 'auto_decline', 'kind', 'auto_decline', 'pct', 100));
      end if;

      -- F10, the customer. When the stall was never verified, the customer is
      -- told the stall is not taking orders yet and nothing else: not that it
      -- failed to respond, not that its verification is unfinished. In a
      -- village the customer knows the owner, and a sentence like that is a
      -- reputational cost we created by listing the stall.
      if v_unverified then
        perform public.vendor__notify(v_order.customer_id, 'order_declined',
          v_name || ' is not taking orders yet',
          'Order ' || v_order.ref || ' was cancelled' || case when v_refunded then ' and refunded to your wallet.' else '.' end,
          v_order.id, jsonb_build_object('order_ref', v_order.ref, 'auto', true), true);
      else
        perform public.vendor__notify(v_order.customer_id, 'order_declined',
          v_name || ' did not respond in time',
          'Order ' || v_order.ref || ' was cancelled' || case when v_refunded then ' and refunded to your wallet.' else '.' end,
          v_order.id, jsonb_build_object('order_ref', v_order.ref, 'auto', true), true);
      end if;

      -- F10, the owner. Being told off in writing for our own default is the
      -- part of this that was indefensible.
      if v_unverified then
        perform public.vendor__notify(v_vendor.owner_id, 'order_auto_declined',
          'Order ' || v_order.ref || ' was cancelled',
          'Your stall was listed before your verification finished, so it could not accept this order and the customer was refunded. Finish your details in Onboarding and we will make the stall visible.',
          v_order.id, jsonb_build_object('order_ref', v_order.ref, 'link', '/onboarding', 'kyc_status', coalesce(v_kyc, 'not_started')), false);
      else
        perform public.vendor__notify(v_vendor.owner_id, 'order_auto_declined',
          'Order ' || v_order.ref || ' was auto-declined',
          'You did not respond within ' || v_timeout::text || ' minutes, so the customer was refunded. Open the stall only when you can accept orders.',
          v_order.id, jsonb_build_object('order_ref', v_order.ref), false);
      end if;

      perform public.vendor__audit(v_order.vendor_id,
        case when v_unverified then 'order.auto_declined_unverified' else 'order.auto_declined' end,
        'order', v_order.id,
        jsonb_build_object('order_ref', v_order.ref, 'timeout_minutes', v_timeout,
                           'refund_kobo', case when v_refunded then v_order.total_kobo else 0 end,
                           'kyc_status', coalesce(v_kyc, 'not_started'),
                           'is_verified', coalesce(v_vendor.is_verified, false)));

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
  'Cron. Cancels and refunds orders a stall has left at vendor_pending past orders.vendor_accept_timeout_minutes. Each order runs in its own sub-block ending in order_settlement_check (fix-first F5): a failure rolls that order back alone, is written against it as an auto_decline_failed note, and the loop continues. When the stall''s KYC is not approved and it is not grandfathered (fix-first F10) the owner is told the stall was listed before verification finished and pointed at /onboarding, the customer is told only that the stall is not taking orders yet, and the audit action is order.auto_declined_unverified. Returns the number of orders declined, not the number seen.';
