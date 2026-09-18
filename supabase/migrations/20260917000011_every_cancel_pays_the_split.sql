-- Every cancel path pays the split, in one transaction.
-- ============================================================================
-- Cancel-split build, D2. 20260917000010 added `order__cancel_split` (who gets
-- what) and the previews. This makes the two cancel paths the brief names pay
-- it: `customer_cancel_order` and `admin_cancel_order`.
--
-- WHAT EACH CANCEL NOW WRITES, in this order, inside the caller's transaction
--
--   1. The refusal, if any, from `order__cancel_refusal` -- the same rule the
--      previews report. New: `errand_already_bought` for a custom errand whose
--      rider has recorded a spend (the customer's hint points to support).
--   2. The split, from `order__cancel_split` at the stage the order is in
--      BEFORE the status changes (and, for an admin, `_refund_pct`).
--   3. The status, the expired intents and offers, the rider released: as before.
--   4. The customer's refund through the seam `admin__refund_to_wallet`, with the
--      keys each path always used (`cancel` for the customer; the derived key
--      for the admin, F5).
--   5. `order__cancel_pay_shares`: the stall's share as an `earning` credit to
--      the stall owner's wallet, key `cancel-vendor:<order_id>`; the rider's
--      share as an `earning` credit to the rider's wallet, key
--      `cancel-runner:<order_id>`. A zero share writes no row. No commission
--      is taken from either: a cancelled order is not a sale. (A rider who owes
--      Errand cash has the credit applied to the debt by the existing trigger,
--      exactly as any other earning.)
--   6. Notifications with amounts: the stall "received ₦X for the food you
--      prepared", the rider "were paid ₦X for the trip". `admin_cancel_order`
--      told nobody at all; it now tells the customer (with the refund), the
--      stall and the rider, like the customer's own cancel.
--   7. The `cancelled_by_*` event and the audit row carry the whole split.
--   8. Errand's share as the `cancellation_retained` row fix-second introduced
--      (`order__record_retained`, which keeps paid - refunded - stall - rider).
--      The amount it wrote must equal the split's `platform_kobo`, or the cancel
--      raises `cancel_split_mismatch` and nothing is kept.
--   9. `order_settlement_check`, last: paid through Errand = refunded + kept by
--      platform + paid to the stall + paid to the rider.
--
-- Every share comes out of the customer's own payment: the split never hands
-- out more than paid - already refunded (asserted in the split and again by the
-- check). An unpaid or cash order cancels with nothing moving.
--
-- NOT TOUCHED: `vendor_reject_order`, `vendor_respond_to_order`,
-- `orders_auto_decline_stale`, `order__fail_no_runner` (full refund, nobody
-- paid, as before) and `admin_resolve_dispute`. Past cancellations stay as
-- fix-second recorded them: forward only, no back-pay.
--
-- The two functions are replaced whole, not patched: each replacement is
-- guarded by the md5 of the live body it was written against, so if either has
-- changed since, this migration aborts instead of overwriting the change.
-- ============================================================================

set local search_path = public, extensions;

do $guard$
declare
  v_fn   text;
  v_want text;
  v_have text;
begin
  for v_fn, v_want in
    select * from (values
      ('customer_cancel_order', 'b2850931b11ab70b7513e0c428554989'),
      ('admin_cancel_order',    '9dd159bccc24c9f3856c4cae1e5ffa14')) x(fn, h)
  loop
    select md5(replace(pg_get_functiondef(p.oid), chr(13), '')) into v_have
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;
    if v_have is distinct from v_want then
      raise exception 'public.% is not the body this migration was written against (md5 % <> %); re-read it and rewrite this migration',
        v_fn, coalesce(v_have, 'missing'), v_want;
    end if;
  end loop;
end $guard$;

-- ----------------------------------------------------------------------------
-- 1. The stall's and the rider's shares, written once
-- ----------------------------------------------------------------------------
create or replace function public.order__cancel_pay_shares(_order_id uuid, _split jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_o     public.orders%rowtype;
  v_owner uuid;
  v_stall bigint := coalesce((_split ->> 'vendor_kobo')::bigint, 0);
  v_trip  bigint := coalesce((_split ->> 'runner_kobo')::bigint, 0);
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;
  if (_split ->> 'order_id')::uuid is distinct from _order_id then
    raise exception 'cancel_split_mismatch' using errcode = 'P0001',
      detail = 'the split passed in is for another order';
  end if;

  if v_stall > 0 then
    select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;
    if v_owner is null then
      raise exception 'cancel_split_mismatch' using errcode = 'P0001',
        detail = format('%s: a stall share of %s with no stall owner to pay', v_o.ref, v_stall);
    end if;
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
       note, actor_id, idempotency_key)
    values (v_owner, 'earning', '+', 'completed', v_stall, 0, _order_id,
            'Food prepared for cancelled order ' || v_o.ref, auth.uid(),
            'cancel-vendor:' || _order_id::text)
    on conflict (idempotency_key) do nothing;
  end if;

  if v_trip > 0 then
    if v_o.runner_id is null then
      raise exception 'cancel_split_mismatch' using errcode = 'P0001',
        detail = format('%s: a trip share of %s with no rider to pay', v_o.ref, v_trip);
    end if;
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
       note, actor_id, idempotency_key)
    values (v_o.runner_id, 'earning', '+', 'completed', v_trip, 0, _order_id,
            'Trip on cancelled order ' || v_o.ref, auth.uid(),
            'cancel-runner:' || _order_id::text)
    on conflict (idempotency_key) do nothing;
  end if;

  return jsonb_build_object('vendor_kobo', v_stall, 'runner_kobo', v_trip,
                            'vendor_wallet', v_owner, 'runner_wallet', case when v_trip > 0 then v_o.runner_id end);
end
$fn$;

comment on function public.order__cancel_pay_shares(uuid, jsonb) is
  'Pays a cancel split''s stall and rider shares (order__cancel_split vendor_kobo, runner_kobo) as earning credits: the stall owner''s wallet, key cancel-vendor:<order_id>; the order''s rider, key cancel-runner:<order_id>. No commission; a zero share writes nothing; a repeat writes nothing. Called by customer_cancel_order and admin_cancel_order after the refund and before order__record_retained. Internal.';

revoke all on function public.order__cancel_pay_shares(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.order__cancel_pay_shares(uuid, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 2. customer_cancel_order
-- ----------------------------------------------------------------------------
create or replace function public.customer_cancel_order(_order_id uuid, _reason text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_uid       uuid := auth.uid();
  v_o         public.orders%rowtype;
  v_vendor    public.vendors%rowtype;
  v_name      text;
  v_refusal   jsonb;
  v_split     jsonb;
  v_pct       int := 0;
  v_refund    bigint := 0;
  v_stall     bigint := 0;
  v_trip      bigint := 0;
  v_keep      bigint := 0;
  v_kept      bigint;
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

  -- Cancel-split build: one rule for what a customer may cancel, shared with
  -- `customer_cancel_preview` so the drawer and this function cannot disagree.
  -- The rider has it (picked_up, en_route), it is over (delivered, cancelled,
  -- failed, disputed), or it is an errand the rider has already bought.
  v_refusal := public.order__cancel_refusal(_order_id, 'customer');
  if v_refusal is not null then
    raise exception using message = v_refusal ->> 'code', errcode = 'P0001',
      detail = coalesce(v_refusal ->> 'detail', ''), hint = coalesce(v_refusal ->> 'hint', '');
  end if;

  -- Everything that survives to here is cancellable:
  --   created, vendor_pending, vendor_accepted, preparing,
  --   ready_for_pickup, runner_offered, runner_accepted

  -- R3 (fix-second): one definition of paid. A cash order is not paid through
  -- Errand and cancels with nothing refunded.
  v_paid := public.order__paid_kobo(_order_id) > 0;

  -- Cancel-split build D1. Who gets what, read at the stage the order is in
  -- now, before anything moves: the customer's refund, the stall's share for
  -- food it prepared, the rider's for a trip they accepted, Errand's for its
  -- service. `refund_pct` is now the share of the FOOD refunded.
  v_split  := public.order__cancel_split(_order_id, v_o.status::text, null);
  v_pct    := (v_split ->> 'refund_pct')::int;
  v_refund := (v_split ->> 'refund_kobo')::bigint;
  v_stall  := (v_split ->> 'vendor_kobo')::bigint;
  v_trip   := (v_split ->> 'runner_kobo')::bigint;
  v_keep   := (v_split ->> 'platform_kobo')::bigint;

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

  if v_refund > 0 then
    perform public.admin__refund_to_wallet(_order_id, v_refund,
      'You cancelled order ' || v_o.ref,
      jsonb_build_object('idem_key', 'cancel', 'kind', 'customer_cancel',
                         'pct', v_pct, 'reason', _reason, 'rule', v_split ->> 'rule'));
  end if;

  -- The stall's and the rider's shares (cancel-vendor:, cancel-runner:).
  perform public.order__cancel_pay_shares(_order_id, v_split);

  select p.display_name into v_name from public.profiles p where p.id = v_uid;

  if v_o.runner_id is not null then
    perform public.runner__notify(v_o.runner_id, 'order_cancelled',
      'Order ' || v_o.ref || ' was cancelled',
      coalesce(v_name, 'The customer') || ' cancelled this order.'
        || case when v_trip > 0
                then ' You were paid ' || '₦' || to_char(v_trip / 100.0, 'FM999,999,990.00') || ' for the trip.'
                else '' end
        || ' You are free to take another.',
      _order_id, jsonb_build_object('order_ref', v_o.ref, 'by', 'customer', 'runner_kobo', v_trip), true);
  end if;

  -- A vendor who has started cooking finds out, and now finds out what it was
  -- paid for the food. `vendor_respond_to_order` already tells the customer
  -- when the vendor declines; this is the same courtesy in the other direction.
  select * into v_vendor from public.vendors where id = v_o.vendor_id;
  if v_vendor.owner_id is not null and v_o.status <> 'created' then
    perform public.vendor__notify(v_vendor.owner_id, 'order_cancelled',
      'Order ' || v_o.ref || ' was cancelled',
      'The customer cancelled it. Stop preparing this one.'
        || case when v_stall > 0
                then ' You received ' || '₦' || to_char(v_stall / 100.0, 'FM999,999,990.00') || ' for the food you prepared.'
                else '' end,
      _order_id, jsonb_build_object('order_ref', v_o.ref, 'by', 'customer', 'vendor_kobo', v_stall), true);
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'cancelled_by_customer', v_uid,
          jsonb_build_object('reason', _reason, 'refund_kobo', v_refund,
                             'refund_pct', v_pct, 'previous_status', v_o.status,
                             'rule', v_split ->> 'rule', 'paid_kobo', (v_split ->> 'paid_kobo')::bigint,
                             'vendor_kobo', v_stall, 'runner_kobo', v_trip, 'platform_kobo', v_keep));

  perform public.order__audit('order.cancelled_by_customer', 'order', _order_id,
    jsonb_build_object('ref', v_o.ref, 'reason', _reason, 'refund_kobo', v_refund,
                       'refund_pct', v_pct, 'previous_status', v_o.status,
                       'paid', v_paid, 'intents_expired', v_expired, 'split', v_split));

  -- Errand's share on the ledger (fix-second R2's writer keeps paid - refunded
  -- - stall - rider), and it must be exactly the split's. Then the check, last,
  -- inside the transaction.
  v_kept := public.order__record_retained(_order_id);
  if v_kept is distinct from v_keep then
    raise exception 'cancel_split_mismatch' using errcode = 'P0001',
      detail = format('%s: Errand kept %s, the split says %s', v_o.ref, v_kept, v_keep);
  end if;
  perform public.order_settlement_check(_order_id);

  return jsonb_build_object(
    'order_id',        _order_id,
    'ref',             v_o.ref,
    'status',          'cancelled_by_customer',
    'refund_kobo',     v_refund,
    'refund_pct',      v_pct,
    'previous_status', v_o.status::text,
    'rule',            v_split ->> 'rule',
    'paid_kobo',       (v_split ->> 'paid_kobo')::bigint,
    'vendor_kobo',     v_stall,
    'runner_kobo',     v_trip,
    'platform_kobo',   v_keep
  );
end;
$function$;

-- ----------------------------------------------------------------------------
-- 3. admin_cancel_order
-- ----------------------------------------------------------------------------
create or replace function public.admin_cancel_order(_order_id uuid, _reason text, _refund_pct integer default null::integer)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_order        public.orders%rowtype;
  v_vendor       public.vendors%rowtype;
  v_before       jsonb;
  v_refusal      jsonb;
  v_split        jsonb;
  v_pct          int;
  v_refund_kobo  bigint := 0;
  v_stall        bigint := 0;
  v_trip         bigint := 0;
  v_keep         bigint := 0;
  v_kept         bigint;
  v_paid         boolean;
  v_row          jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;

  -- Cancel-split build: the same rule `admin_cancel_preview` reports. Closed
  -- orders (as before), and an errand whose rider already bought the goods.
  v_refusal := public.order__cancel_refusal(_order_id, 'admin');
  if v_refusal is not null then
    raise exception using message = v_refusal ->> 'code', errcode = 'P0001',
      detail = coalesce(v_refusal ->> 'detail', ''), hint = coalesce(v_refusal ->> 'hint', '');
  end if;
  v_before := to_jsonb(v_order);

  -- R3 (fix-second): one definition of paid.
  v_paid := public.order__paid_kobo(_order_id) > 0;

  -- Cancel-split build D1, at the stage the order is in now. `_refund_pct`
  -- overrides the stage's food percentage; 100 is a full refund and nobody is
  -- paid. On an order that already settled (a delivered order under dispute)
  -- the split does not apply and the old rule stands.
  v_split       := public.order__cancel_split(_order_id, v_order.status::text, _refund_pct);
  v_pct         := (v_split ->> 'refund_pct')::int;
  v_refund_kobo := (v_split ->> 'refund_kobo')::bigint;
  v_stall       := (v_split ->> 'vendor_kobo')::bigint;
  v_trip        := (v_split ->> 'runner_kobo')::bigint;
  v_keep        := (v_split ->> 'platform_kobo')::bigint;

  update public.orders
     set status = 'cancelled_by_admin',
         cancelled_at = now(),
         cancel_reason = _reason
   where id = _order_id;

  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  -- Fix-second R4. An unpaid order may still have a checkout open; expire it,
  -- as customer_cancel_order does, so the cancelled order has no live attempt.
  perform public.order__expire_pending_intents(_order_id, 'cancelled_by_admin');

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
  if v_refund_kobo > 0 then
    perform public.admin__refund_to_wallet(_order_id, v_refund_kobo, _reason,
      jsonb_build_object('pct', v_pct, 'rule', v_split ->> 'rule'));
  end if;

  -- The stall's and the rider's shares (cancel-vendor:, cancel-runner:).
  perform public.order__cancel_pay_shares(_order_id, v_split);

  -- Everyone whose money moved is told, with the amount. Before this build an
  -- admin cancel told nobody.
  perform public.vendor__notify(v_order.customer_id, 'order_cancelled',
    'Order ' || v_order.ref || ' was cancelled',
    'Errand cancelled this order.'
      || case when v_refund_kobo > 0
              then ' ' || '₦' || to_char(v_refund_kobo / 100.0, 'FM999,999,990.00') || ' is back in your Errand wallet.'
              else '' end,
    _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'refund_kobo', v_refund_kobo), true);

  if v_order.runner_id is not null then
    perform public.runner__notify(v_order.runner_id, 'order_cancelled',
      'Order ' || v_order.ref || ' was cancelled',
      'Errand cancelled this order.'
        || case when v_trip > 0
                then ' You were paid ' || '₦' || to_char(v_trip / 100.0, 'FM999,999,990.00') || ' for the trip.'
                else '' end
        || ' You are free to take another.',
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'runner_kobo', v_trip), true);
  end if;

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  if v_vendor.owner_id is not null and v_order.status <> 'created' then
    perform public.vendor__notify(v_vendor.owner_id, 'order_cancelled',
      'Order ' || v_order.ref || ' was cancelled',
      'Errand cancelled it. Stop preparing this one.'
        || case when v_stall > 0
                then ' You received ' || '₦' || to_char(v_stall / 100.0, 'FM999,999,990.00') || ' for the food you prepared.'
                else '' end,
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'vendor_kobo', v_stall), true);
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'cancelled_by_admin', auth.uid(),
          jsonb_build_object('reason', _reason, 'refund_kobo', v_refund_kobo, 'refund_pct', v_pct,
                             'previous_status', v_order.status,
                             'rule', v_split ->> 'rule', 'paid_kobo', (v_split ->> 'paid_kobo')::bigint,
                             'vendor_kobo', v_stall, 'runner_kobo', v_trip, 'platform_kobo', v_keep,
                             'override_pct', _refund_pct));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('order_cancelled', 'order', _order_id, v_before,
                              v_row || jsonb_build_object('cancel_split', v_split));

  -- Errand's share on the ledger, exactly the split's, then the check, last,
  -- inside the transaction. A settled order keeps nothing here (the writer
  -- skips it) and the split said 0.
  v_kept := public.order__record_retained(_order_id);
  if v_kept is distinct from v_keep then
    raise exception 'cancel_split_mismatch' using errcode = 'P0001',
      detail = format('%s: Errand kept %s, the split says %s', v_order.ref, v_kept, v_keep);
  end if;
  perform public.order_settlement_check(_order_id);

  return v_row;
end;
$function$;

-- The grants the two had, restated (create or replace keeps them; this says so).
revoke all on function public.customer_cancel_order(uuid, text) from public, anon;
grant execute on function public.customer_cancel_order(uuid, text) to authenticated, service_role;
revoke all on function public.admin_cancel_order(uuid, text, integer) from public, anon;
grant execute on function public.admin_cancel_order(uuid, text, integer) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. The kept row says whose it is now
-- ----------------------------------------------------------------------------
do $retained$
declare
  v_src text;
  v_new text;
  v_old text := $o$'recipient', 'Errand, as recorded before the owner''s cancellation split is built'$o$;
  v_rep text := $n$'recipient', 'Errand: its share under the owner''s cancellation split (2026-09-17, option A); the stall''s and the rider''s are the cancel-vendor and cancel-runner wallet rows'$n$;
begin
  select replace(pg_get_functiondef(p.oid), chr(13), '') into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'order__record_retained';
  if (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'order__record_retained: the recipient line is not where this migration expects it';
  end if;
  v_new := replace(v_src, v_old, v_rep);
  execute v_new;
end $retained$;

comment on function public.order__record_retained(uuid, timestamptz) is
  'Records what a cancelled or failed, never-settled order kept of the customer''s payment as one positive platform_ledger row, source cancellation_retained, key platform:retained:<order_id>: paid through Errand minus refunded minus what was paid to the stall (cancel-vendor:<order_id>) and to the rider (cancel-runner:<order_id>). Zero writes nothing; a repeat returns the existing row. Since the cancel-split build, customer_cancel_order and admin_cancel_order write the stall and rider rows first and assert this equals the split''s platform share. Fix-second R2. Internal.';

revoke all on function public.order__record_retained(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.order__record_retained(uuid, timestamptz) to service_role;

-- ----------------------------------------------------------------------------
-- 5. Prove it landed, and that every finished order still balances
-- ----------------------------------------------------------------------------
do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'customer_cancel_order'
                    and p.prosrc like '%order__cancel_split%' and p.prosrc like '%order__cancel_pay_shares%'
                    and p.prosrc like '%order__cancel_refusal%')
     or not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'admin_cancel_order'
                    and p.prosrc like '%order__cancel_split%' and p.prosrc like '%order__cancel_pay_shares%'
                    and p.prosrc like '%order__cancel_refusal%') then
    raise exception 'the cancel split did not land in both cancel paths';
  end if;

  if has_function_privilege('authenticated', 'public.order__cancel_pay_shares(uuid, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.customer_cancel_order(uuid, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.customer_cancel_order(uuid, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_cancel_order(uuid, text, integer)', 'execute') then
    raise exception 'cancel-split grants are not as intended';
  end if;

  for r in
    select o.id from public.orders o
     where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    v_seen := v_seen + 1;
  end loop;
  raise notice 'cancel split: both cancel paths pay it; % delivered, cancelled or failed order(s) balance', v_seen;
end $sanity$;
