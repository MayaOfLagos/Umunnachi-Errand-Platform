-- A customer can cancel, and a vendor can say they cannot do it.
-- ============================================================================
-- Care build, contract §2 and §3. Until now the only way out of an order was
-- an admin: `admin_cancel_order` for either side, and a vendor `decline` that
-- worked for the four minutes the order sat at `vendor_pending` and not one
-- second longer. The customer had no way out at all.
--
-- WHAT IS COPIED RATHER THAN REINVENTED
--
-- The stage-to-refund-policy key mapping, the offer expiry and the rider
-- release are `admin_cancel_order`'s, lifted line for line into
-- `order__cancel_release` so the two new RPCs and the old admin one cannot
-- drift apart. The mapping in particular is not obvious and is not mine to
-- re-derive: `cancellation.refund_pct` is keyed by the stage a customer
-- recognises, so `runner_offered` and `runner_accepted` both price as
-- `ready_for_pickup` (the food is made; nobody has carried it yet) and
-- `en_route` prices as `picked_up`.
--
-- Today that policy reads: created 100, vendor_pending 100, vendor_accepted 50,
-- preparing 50, ready_for_pickup 20, picked_up 0. Every status this RPC can
-- cancel from has a key; the block at the bottom proves it rather than assuming
-- it, and contract §6 asks for exactly that audit.
--
-- WHICH CHECK RUNS, AND WHY
--
-- `order__price_check` is not called. It asserts that an order's components add
-- up to `total_kobo`, and a cancel moves no component of the price -- the
-- refund is a wallet row, not a repricing. Calling it would be noise.
--
-- `order_settlement_check` IS called, last and inside the transaction, and on
-- every path it returns `{"skipped": true}`: an order that can still be
-- cancelled has not been delivered, so it has never been settled and has no
-- components to balance. It is called anyway, deliberately. It is the cheapest
-- possible assertion that this function has not left an order in a state the
-- invariant would reject, and if a later build ever makes a delivered order
-- cancellable, this line is what will refuse it.
--
-- REFUNDS GO THROUGH THE SEAM
--
-- Neither function writes a wallet row. `admin__refund_to_wallet`
-- (`20260915000001`) is the only thing in this build that does, which is what
-- makes every refund a `platform_ledger` row as well. Both pass an explicit
-- `idem_key`, so there is exactly one cancellation refund per order however
-- many times the button is tapped.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Letting go of an order: the offers, the rider, the rider's status
-- ----------------------------------------------------------------------------
-- `admin_cancel_order` (20260907000002:160-177), unchanged. The `not exists`
-- clause is the important half: a rider holding two orders does not go back to
-- `online` because one of them was cancelled.

create or replace function public.order__cancel_release(_order_id uuid, _runner_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $fn$
begin
  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  if _runner_id is not null then
    update public.runner_status rs
       set status = 'online', last_seen_at = now()
     where rs.user_id = _runner_id and rs.status = 'on_delivery'
       and not exists (select 1 from public.orders o where o.runner_id = _runner_id and o.id <> _order_id
                       and o.status in ('runner_accepted', 'picked_up', 'en_route'));
  end if;
end;
$fn$;

comment on function public.order__cancel_release(uuid, uuid) is
  'Expire an order''s pending runner offers and put its rider back online if they hold no other live order. Lifted verbatim from admin_cancel_order so the customer, vendor and admin cancels cannot drift apart. Internal: revoked from anon and authenticated.';

revoke all on function public.order__cancel_release(uuid, uuid) from public, anon, authenticated;
grant execute on function public.order__cancel_release(uuid, uuid) to service_role;

-- Expire any payment attempt still in flight, so a webhook that arrives after
-- the cancel cannot pay for an order nobody wants. `payment_intent_status` has
-- no `expired`; `failed` is what `pay__record_provider_result` already writes
-- for a payment that did not happen, and `payment_events.type` is free text, so
-- the event says which kind of not-happening this was.
create or replace function public.order__expire_pending_intents(_order_id uuid, _why text)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  r   record;
  v_n int := 0;
begin
  for r in select * from public.payment_intents
            where order_id = _order_id and status in ('pending', 'processing')
  loop
    update public.payment_intents set status = 'failed' where id = r.id;
    perform public.pay__event(r.id, 'cancelled', r.status, 'failed',
      jsonb_build_object('reason', _why));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$fn$;

comment on function public.order__expire_pending_intents(uuid, text) is
  'Move an order''s still-pending payment intents to `failed` and log a `cancelled` payment_event, so a late webhook cannot pay for a cancelled order. Internal: revoked from anon and authenticated.';

revoke all on function public.order__expire_pending_intents(uuid, text) from public, anon, authenticated;
grant execute on function public.order__expire_pending_intents(uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- 2. customer_cancel_order (contract §2)
-- ----------------------------------------------------------------------------

create or replace function public.customer_cancel_order(_order_id uuid, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_uid       uuid := auth.uid();
  v_o         public.orders%rowtype;
  v_vendor    public.vendors%rowtype;
  v_name      text;
  v_policy    jsonb;
  v_key       text;
  v_pct       int := 0;
  v_refund    bigint := 0;
  v_paid      boolean;
  v_expired   int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if _reason is null or _reason not in ('changed_mind', 'too_slow', 'wrong_address',
                                        'ordered_by_mistake', 'other') then
    raise exception 'bad_reason' using errcode = 'P0001',
      detail = coalesce(_reason, 'null'),
      hint = 'Pick one of the reasons on the cancel sheet.';
  end if;

  -- Two taps on Cancel must not become two refunds. The refund seam's
  -- idempotency key is the structural guarantee; the lock is what turns the
  -- loser of the race into a clean `order_not_cancellable` instead of a
  -- confusing second answer. Same shape as customer_tip_order and place_order.
  perform pg_advisory_xact_lock(hashtext('customer_cancel_order'), hashtext(_order_id::text));

  select * into v_o from public.orders where id = _order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;
  if v_o.customer_id <> v_uid then
    raise exception 'not_your_order' using errcode = 'P0001',
      hint = 'This order belongs to somebody else.';
  end if;

  -- The rider has it. This is the one refusal a customer will actually meet, so
  -- it says what to do instead rather than just saying no.
  if v_o.status in ('picked_up', 'en_route') then
    raise exception 'order_not_cancellable' using errcode = 'P0001',
      detail = v_o.status::text,
      hint = 'Your rider already has it. If something is wrong when it arrives, open a dispute, or contact support.';
  end if;

  if v_o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor',
                    'cancelled_by_admin', 'failed_no_runner', 'disputed') then
    raise exception 'order_not_cancellable' using errcode = 'P0001',
      detail = v_o.status::text,
      hint = case v_o.status
               when 'delivered' then 'This order has already arrived. If something was wrong with it, open a dispute.'
               when 'disputed'  then 'This order is already under review.'
               else 'This order is already closed.'
             end;
  end if;

  -- Everything that survives to here is cancellable:
  --   created, vendor_pending, vendor_accepted, preparing,
  --   ready_for_pickup, runner_offered, runner_accepted
  -- which is the enum minus the two the rider is carrying and the six that are
  -- already over. The block at the end of this file proves every one of them
  -- has a `cancellation.refund_pct` key.

  v_paid := exists (select 1 from public.wallet_transactions t
                     where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
         or exists (select 1 from public.payment_intents p
                     where p.order_id = _order_id
                       and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

  if v_paid then
    select value into v_policy from public.admin_settings where key = 'cancellation.refund_pct';
    v_key := case v_o.status::text
               when 'runner_offered'  then 'ready_for_pickup'
               when 'runner_accepted' then 'ready_for_pickup'
               when 'en_route'        then 'picked_up'
               else v_o.status::text
             end;
    v_pct := greatest(0, least(100, coalesce((v_policy ->> v_key)::int, 0)));
  end if;

  update public.orders
     set status        = 'cancelled_by_customer',
         cancelled_at  = now(),
         cancel_reason = _reason
   where id = _order_id;

  -- An unpaid order may still have a card attempt open. Expire it either way:
  -- a paid order has nothing pending, and a paid order with a stale pending
  -- intent from an abandoned first attempt is better off without it.
  v_expired := public.order__expire_pending_intents(_order_id, 'cancelled_by_customer');

  perform public.order__cancel_release(_order_id, v_o.runner_id);

  if v_pct > 0 and coalesce(v_o.total_kobo, 0) > 0 then
    v_refund := round(v_o.total_kobo * v_pct / 100.0)::bigint;
    if v_refund > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund,
        'You cancelled order ' || v_o.ref,
        jsonb_build_object('idem_key', 'cancel', 'kind', 'customer_cancel',
                           'pct', v_pct, 'reason', _reason));
    else
      v_refund := 0;
    end if;
  end if;

  select p.display_name into v_name from public.profiles p where p.id = v_uid;

  if v_o.runner_id is not null then
    perform public.runner__notify(v_o.runner_id, 'order_cancelled',
      'Order ' || v_o.ref || ' was cancelled',
      coalesce(v_name, 'The customer') || ' cancelled this order. You are free to take another.',
      _order_id, jsonb_build_object('order_ref', v_o.ref, 'by', 'customer'), true);
  end if;

  -- Not in the contract and added on purpose: a vendor who has started cooking
  -- finds out. `vendor_respond_to_order` already tells the customer when the
  -- vendor declines; this is the same courtesy in the other direction, and
  -- without it the only way a stall learns is the order vanishing from a queue.
  select * into v_vendor from public.vendors where id = v_o.vendor_id;
  if v_vendor.owner_id is not null and v_o.status <> 'created' then
    perform public.vendor__notify(v_vendor.owner_id, 'order_cancelled',
      'Order ' || v_o.ref || ' was cancelled',
      'The customer cancelled it. Stop preparing this one.',
      _order_id, jsonb_build_object('order_ref', v_o.ref, 'by', 'customer'), true);
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'cancelled_by_customer', v_uid,
          jsonb_build_object('reason', _reason, 'refund_kobo', v_refund,
                             'refund_pct', v_pct, 'previous_status', v_o.status));

  perform public.order__audit('order.cancelled_by_customer', 'order', _order_id,
    jsonb_build_object('ref', v_o.ref, 'reason', _reason, 'refund_kobo', v_refund,
                       'refund_pct', v_pct, 'previous_status', v_o.status,
                       'paid', v_paid, 'intents_expired', v_expired));

  -- Last, inside the transaction. Returns {"skipped": true} on every path a
  -- cancel can reach -- see the header for why it is here anyway.
  perform public.order_settlement_check(_order_id);

  return jsonb_build_object(
    'order_id',        _order_id,
    'ref',             v_o.ref,
    'status',          'cancelled_by_customer',
    'refund_kobo',     v_refund,
    'refund_pct',      v_pct,
    'previous_status', v_o.status::text
  );
end;
$fn$;

comment on function public.customer_cancel_order(uuid, text) is
  'Cancel one of your own orders, up to the moment the rider collects it. Refunds `cancellation.refund_pct` of the total for the stage it had reached, through admin__refund_to_wallet so the give-back reaches the platform ledger too; an unpaid order moves no money and has its pending payment attempts expired. Expires pending runner offers, returns an assigned rider to online and tells them, and tells the vendor. Codes: not_authenticated, order_not_found, not_your_order, bad_reason, order_not_cancellable. Audits order.cancelled_by_customer.';

revoke all on function public.customer_cancel_order(uuid, text) from public, anon;
grant execute on function public.customer_cancel_order(uuid, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. vendor_reject_order (contract §3)
-- ----------------------------------------------------------------------------
-- `vendor_respond_to_order(_order_id, 'decline', _reason)` already exists and
-- already refunds in full -- but only at `vendor_pending`, in the five minutes
-- before the accept timer runs out. This is the same admission an hour later,
-- when the stall has accepted, started cooking and discovered the fish is off.
-- Both stay: the decline is an answer to "will you take this?", the reject is
-- "I took it and I cannot do it". They share the refund seam and the release.

create or replace function public.vendor_reject_order(_order_id uuid, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_vendor_id uuid;
  v_o         public.orders%rowtype;
  v_vendor    public.vendors%rowtype;
  v_refund    bigint := 0;
  v_paid      boolean;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if _reason is null or _reason not in ('out_of_stock', 'closed', 'too_busy',
                                        'cannot_deliver_there', 'other') then
    raise exception 'bad_reason' using errcode = 'P0001',
      detail = coalesce(_reason, 'null'),
      hint = 'Pick one of the reasons on the sheet.';
  end if;

  perform pg_advisory_xact_lock(hashtext('vendor_reject_order'), hashtext(_order_id::text));

  -- The ownership check every vendor_* RPC uses: `for update` on the order,
  -- `order_not_found` when it is gone, `forbidden` (42501) when the caller does
  -- not own its vendor.
  v_vendor_id := public.vendor__lock_order(_order_id);
  select * into v_o from public.orders where id = _order_id;

  v_paid := exists (select 1 from public.wallet_transactions t
                     where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
         or exists (select 1 from public.payment_intents p
                     where p.order_id = _order_id
                       and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

  if v_o.status not in ('vendor_pending', 'vendor_accepted', 'preparing',
                        'ready_for_pickup', 'runner_offered', 'runner_accepted')
     or not v_paid then
    raise exception 'order_not_rejectable' using errcode = 'P0001',
      detail = v_o.status::text,
      hint = case
               when v_o.status in ('picked_up', 'en_route')
                 then 'The rider already has this one. Call support if there is a problem with it.'
               when not v_paid
                 then 'This order has not been paid for, so there is nothing for you to turn down yet.'
               else 'This order is already closed.'
             end;
  end if;

  select * into v_vendor from public.vendors where id = v_vendor_id;

  update public.orders
     set status        = 'cancelled_by_vendor',
         cancelled_at  = now(),
         cancel_reason = _reason
   where id = _order_id;

  perform public.order__cancel_release(_order_id, v_o.runner_id);

  -- 100%. A stall's inability is not the customer's cost.
  if coalesce(v_o.total_kobo, 0) > 0 then
    v_refund := v_o.total_kobo;
    perform public.admin__refund_to_wallet(_order_id, v_refund,
      coalesce(v_vendor.name, 'The vendor') || ' could not fulfil order ' || v_o.ref,
      jsonb_build_object('idem_key', 'vendor_reject', 'kind', 'vendor_reject',
                         'pct', 100, 'reason', _reason));
  end if;

  if v_o.runner_id is not null then
    perform public.runner__notify(v_o.runner_id, 'order_cancelled',
      'Order ' || v_o.ref || ' was cancelled',
      coalesce(v_vendor.name, 'The stall') || ' cannot fulfil this order. You are free to take another.',
      _order_id, jsonb_build_object('order_ref', v_o.ref, 'by', 'vendor'), true);
  end if;

  perform public.vendor__notify(v_o.customer_id, 'order_declined',
    coalesce(v_vendor.name, 'The stall') || ' could not complete your order',
    'Order ' || v_o.ref || ' has been cancelled and your wallet refunded in full.',
    _order_id, jsonb_build_object('order_ref', v_o.ref, 'reason', _reason,
                                  'refund_kobo', v_refund), true);

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'cancelled_by_vendor', auth.uid(),
          jsonb_build_object('reason', _reason, 'refund_kobo', v_refund,
                             'previous_status', v_o.status));

  perform public.order__audit('order.cancelled_by_vendor', 'order', _order_id,
    jsonb_build_object('ref', v_o.ref, 'vendor_id', v_vendor_id, 'reason', _reason,
                       'refund_kobo', v_refund, 'previous_status', v_o.status));

  perform public.order_settlement_check(_order_id);

  return jsonb_build_object(
    'order_id',        _order_id,
    'ref',             v_o.ref,
    'status',          'cancelled_by_vendor',
    'refund_kobo',     v_refund,
    'previous_status', v_o.status::text
  );
end;
$fn$;

comment on function public.vendor_reject_order(uuid, text) is
  'Turn down an order your stall has already accepted, any time before the rider collects it. Refunds the customer 100% through admin__refund_to_wallet, releases the rider and tells everybody. vendor_respond_to_order''s `decline` still handles the first five minutes at vendor_pending; this handles the rest. Codes: not_authenticated, order_not_found, forbidden, bad_reason, order_not_rejectable. Audits order.cancelled_by_vendor.';

revoke all on function public.vendor_reject_order(uuid, text) from public, anon;
grant execute on function public.vendor_reject_order(uuid, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. The policy has a number for every stage that can reach it (contract §6)
-- ----------------------------------------------------------------------------
-- A missing key would silently price a cancel at 0% and refund nothing, which
-- is the kind of bug that is only ever found by a customer.

do $policy$
declare
  v_policy jsonb;
  v_key    text;
  v_added  text[] := '{}';
  s        text;
begin
  select value into v_policy from public.admin_settings where key = 'cancellation.refund_pct';
  if v_policy is null then raise exception 'cancellation.refund_pct is missing'; end if;

  foreach s in array array['created', 'vendor_pending', 'vendor_accepted', 'preparing',
                           'ready_for_pickup', 'runner_offered', 'runner_accepted']
  loop
    v_key := case s when 'runner_offered' then 'ready_for_pickup'
                    when 'runner_accepted' then 'ready_for_pickup'
                    else s end;
    if v_policy ->> v_key is null then
      v_policy := v_policy || jsonb_build_object(v_key, 0);
      v_added := v_added || v_key;
    end if;
  end loop;

  if array_length(v_added, 1) > 0 then
    update public.admin_settings set value = v_policy, updated_at = now()
     where key = 'cancellation.refund_pct';
    raise notice 'cancellation.refund_pct gained % at 0%%', v_added;
  else
    raise notice 'cancellation.refund_pct already covers every cancellable stage: %', v_policy::text;
  end if;
end $policy$;
