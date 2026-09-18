-- A paid custom errand goes straight to dispatch, as the errand build intended.
-- ============================================================================
-- Fix-second build, R4. Money finding "Four custom errands sit at
-- `vendor_pending` with no vendor, and nothing moves them on"
-- (docs/fix-first-build/04-FINDINGS.md).
--
-- ROOT CAUSE
--
--   1. Both places that mark an order paid move it `created -> vendor_pending`
--      whatever its type: `place_order` when a wallet payment settles in the same
--      transaction, and `payments_apply_paystack` when a card payment is
--      captured. `docs/FLOWS.md` (order lifecycle) says the opposite for an
--      errand: `created -> ready_for_pickup`, "fast-forward past vendor stages",
--      and the eight seeded errands follow it. `place_order` was written for
--      stall orders and the errand build (20260912000006) deliberately did not
--      touch it, so every errand placed through the app since 2026-09-12 has
--      landed in a status only a stall can move: `vendor_respond_to_order`
--      refuses (`vendor__lock_order`, no vendor) and `orders_auto_decline_stale`
--      filters `vendor_id is not null`. Nothing ever looks at them again.
--
--   2. Even at `ready_for_pickup` dispatch would have found nobody:
--      `find_dispatch_candidates` measures riders from `orders.pickup_location`,
--      which `place_order` writes as the stall's location -- null for an errand.
--      The quote had already resolved a pickup for the price (nearest market,
--      then the village centre, then the dropoff: `quote_errand_pricing`), and
--      the order threw it away.
--
--   3. Nor could a rider have collected one: `runner_confirm_pickup` needs
--      `orders.pickup_code`, which only `vendor_advance_order` mints, when a
--      stall marks an order ready. The seeded errands carry one.
--
--   4. Nothing fires `dispatch-order` for an errand: the stall app fires it when
--      a stall marks an order ready, and it accepts only the service role, an
--      admin or the stall's owner. Fixed outside the database (the edge function
--      accepts the errand's own customer; the customer app fires it after a
--      wallet errand is placed and after a card payment is confirmed).
--
--   5. Why the `created` card errands from 2026-09-14 never expired: nothing in
--      this platform expires a `created` order at all (20260912000007 says so in
--      its header), and the errand form called `place_order` straight from the
--      browser. `place_order` cannot reach Paystack, so its `authorization_url`
--      is always null, and the form never sent a card customer to pay: E14659
--      and E14661 were never payable from the screen that made them. The form now
--      pays by card through `payments-checkout`, as checkout does. An unpaid
--      `created` order still does not expire on a timer -- for stall orders or
--      errands -- because a timeout is a setting nobody has chosen; written up
--      in docs/fix-second-build/04-FINDINGS.md.
--
-- WHAT THIS CHANGES
--
--   * `order__errand_pickup(prep)` -- internal: the point the quote priced the
--     errand from (market, village centre or dropoff), read from the priced
--     breakdown `order__prepare` already returns. No distance is recomputed.
--   * `place_order` writes that point as an errand's `pickup_location`, and a
--     settled errand goes to `ready_for_pickup` with `ready_at`, a pickup code
--     and a `ready_for_pickup` event instead of `vendor_pending`.
--   * `payments_apply_paystack` does the same for a captured card errand; its
--     payment event records the status the order actually moved to.
--   * `admin_cancel_order` expires a cancelled order's pending payment attempts,
--     as `customer_cancel_order` already does, so an unpaid order an admin
--     cancels is not left with a live checkout behind it.
--
-- A custom errand cancelled while dispatch searches now prices at the
-- `ready_for_pickup` refund percentage (20% today) where, stuck at
-- `vendor_pending`, it would have priced at 100%. That is the existing policy
-- table applied to the status the errand should always have had; the owner's
-- cancellation split (docs/cancel-split-build) returns the stall's share of an
-- errand to its customer. Written up as a finding so it is not a surprise.
--
-- The six stuck orders are resolved through `admin_cancel_order` as the QA admin
-- through REST (scripts/qa/fix-second-refunds.mjs r4), not here.
-- ============================================================================

set local search_path = public, extensions;

create or replace function pg_temp.refunds_edit(_fn text, _edits text[])
returns void
language plpgsql
as $h$
declare
  v_src text;
  v_new text;
  v_old text;
  v_rep text;
  v_n   int;
  i     int;
begin
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = _fn) <> 1 then
    raise exception 'refunds_edit: public.% must exist exactly once', _fn;
  end if;

  select replace(pg_get_functiondef(p.oid), chr(13), '') into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = _fn;

  v_new := v_src;
  i := 1;
  while i < coalesce(array_length(_edits, 1), 0) loop
    v_old := replace(_edits[i], chr(13), '');
    v_rep := replace(_edits[i + 1], chr(13), '');
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / greatest(length(v_old), 1);
    if v_n <> 1 then
      raise exception 'refunds_edit: anchor % of public.% occurs % times, expected 1: %',
        (i + 1) / 2, _fn, v_n, left(v_old, 160);
    end if;
    v_new := replace(v_new, v_old, v_rep);
    i := i + 2;
  end loop;

  if v_new = v_src then
    raise exception 'refunds_edit: public.% edit produced no change', _fn;
  end if;

  execute v_new;
  raise notice 'refunds_edit: public.% edited (% -> % chars)', _fn, length(v_src), length(v_new);
end
$h$;

-- ----------------------------------------------------------------------------
-- 1. Where an errand's rider starts: the point the quote priced it from
-- ----------------------------------------------------------------------------
create or replace function public.order__errand_pickup(_prep jsonb)
returns geography
language sql
stable
security definer
set search_path = public, extensions
as $fn$
  select case _prep #>> '{priced,breakdown,pickup_source}'
    when 'nearest_market' then
      (select m.location from public.markets m
        where m.id = nullif(_prep #>> '{priced,breakdown,pickup_market_id}', '')::uuid)
    when 'village_centre' then
      (select v.location from public.villages v
        where v.id = nullif(_prep ->> 'village_id', '')::uuid)
    else
      ST_SetSRID(ST_MakePoint((_prep #>> '{dropoff,lng}')::double precision,
                              (_prep #>> '{dropoff,lat}')::double precision), 4326)::geography
  end;
$fn$;

comment on function public.order__errand_pickup(jsonb) is
  'The pickup point a custom errand was priced from, taken from the priced breakdown order__prepare returns: the nearest market, else the dropoff''s village centre, else the dropoff itself (quote_errand_pricing''s own order). place_order writes it as the errand''s pickup_location so dispatch can measure riders from it. Fix-second R4. Internal.';

revoke all on function public.order__errand_pickup(jsonb) from public, anon, authenticated;
grant execute on function public.order__errand_pickup(jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 2. place_order
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('place_order', array[
$o$    v_vendor.location,$o$,
$n$    -- Fix-second R4: an errand has no stall, so its rider starts where the
    -- quote priced it from.
    coalesce(v_vendor.location,
             case when v_type = 'custom_errand' then public.order__errand_pickup(v_prep) end),$n$,

$o$  if v_state = 'settled' then
    -- The money is real, so and only so the vendor may see it.
    update public.orders set status = 'vendor_pending' where id = v_order.id;$o$,
$n$  if v_state = 'settled' then
    -- The money is real, so and only so the vendor may see it. A custom errand
    -- has no stall to see it: it goes straight to dispatch, `created ->
    -- ready_for_pickup` (docs/FLOWS.md), with the pickup code a rider confirms
    -- collection with. Fix-second R4.
    if v_type = 'custom_errand' then
      update public.orders
         set status = 'ready_for_pickup', ready_at = now(),
             pickup_code = coalesce(pickup_code, public.vendor__pickup_code())
       where id = v_order.id;
      insert into public.order_events (order_id, type, actor_id, payload)
      values (v_order.id, 'ready_for_pickup', null,
              jsonb_build_object('source', 'place_order', 'errand', true, 'from_status', 'created'));
    else
      update public.orders set status = 'vendor_pending' where id = v_order.id;
    end if;$n$
]);

-- ----------------------------------------------------------------------------
-- 3. payments_apply_paystack
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('payments_apply_paystack', array[
$o$  if v_order.status = 'created' then
    update public.orders set status = 'vendor_pending' where id = v_order.id;$o$,
$n$  if v_order.status = 'created' then
    -- Fix-second R4: a custom errand has no stall; once paid it goes straight
    -- to dispatch, exactly as place_order sends a wallet-paid one.
    if v_order.type = 'custom_errand' then
      update public.orders
         set status = 'ready_for_pickup', ready_at = now(),
             pickup_code = coalesce(pickup_code, public.vendor__pickup_code())
       where id = v_order.id;
      insert into public.order_events (order_id, type, actor_id, payload)
      values (v_order.id, 'ready_for_pickup', null,
              jsonb_build_object('source', 'payments_apply_paystack', 'errand', true, 'from_status', 'created'));
    else
      update public.orders set status = 'vendor_pending' where id = v_order.id;
    end if;$n$,

$o$      'from_status', 'created', 'to_status', 'vendor_pending'));$o$,
$n$      'from_status', 'created', 'to_status', v_order.status::text));$n$
]);

-- ----------------------------------------------------------------------------
-- 4. admin_cancel_order expires the payment attempts it leaves behind
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('admin_cancel_order', array[
$o$  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';$o$,
$n$  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  -- Fix-second R4. An unpaid order may still have a checkout open; expire it,
  -- as customer_cancel_order does, so the cancelled order has no live attempt.
  perform public.order__expire_pending_intents(_order_id, 'cancelled_by_admin');$n$
]);

-- ----------------------------------------------------------------------------
-- 5. The edits landed
-- ----------------------------------------------------------------------------
do $sanity$
begin
  if not exists (select 1 from pg_proc where proname = 'place_order' and prosrc like '%order__errand_pickup(v_prep)%'
                                          and prosrc like '%ready_for_pickup%')
     or not exists (select 1 from pg_proc where proname = 'payments_apply_paystack'
                                          and prosrc like '%v_order.type = ''custom_errand''%')
     or not exists (select 1 from pg_proc where proname = 'admin_cancel_order'
                                          and prosrc like '%order__expire_pending_intents%') then
    raise exception 'R4 did not land';
  end if;
  raise notice 'R4: a paid errand goes to ready_for_pickup with a pickup point and a code';
end $sanity$;
