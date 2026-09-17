-- A cancelled order's check becomes a sum of components the owner's split can fill.
-- ============================================================================
-- Fix-second build, R2, part three. 20260916000013 (applied) recorded what a
-- cancelled order keeps and taught `order_settlement_check` the cancelled path.
-- While it was being applied, the owner decided who receives that money.
--
-- THE SPLIT IS NOW DECIDED, AND IT IS BUILT SEPARATELY -- not here. After
-- `fix2/refunds` merges, a later build will make a cancellation after the stall
-- has accepted pay the kept share of the food to the stall, pay the rider their
-- trip fee (never more than the delivery fee) only when a rider had accepted,
-- keep the service fee with Errand, and give the customer the delivery and
-- service fees back in full when no rider had accepted. This migration builds
-- none of that. It shapes the check and the writer so that build only has to
-- add rows.
--
-- NO HISTORICAL RE-SPLIT. Every cancellation recorded before that build ships
-- -- the 50 backfilled by 20260916000013 and every one written until then --
-- stays recorded as platform income (`cancellation_retained`). Nothing is moved
-- to a stall or a rider after the fact.
--
-- WHAT CHANGES
--
--   1. `settle__components` names two new components, read from wallet credit
--      rows on the order by their keys, and both zero today:
--
--        cancel_vendor_kobo   the row keyed  cancel-vendor:<order_id>
--        cancel_runner_kobo   the row keyed  cancel-runner:<order_id>
--
--      They are added to `accounted_kobo`, and excluded from `vendor_net_kobo`
--      and `runner_net_kobo`, so a credit typed `earning` to the stall's or the
--      rider's wallet is counted exactly once whatever type the next build
--      gives it. For a cancelled or failed order that never settled the check
--      now reads, in its own words:
--
--        paid through Errand = refunded + kept by platform
--                            + paid to the stall + paid to the rider
--
--      (every other component -- tip, debt, errand reimbursement and change --
--      is still in the sum, and is zero on an unsettled order; a stray credit
--      anywhere still breaks it).
--
--   2. `order_settlement_check` says that sum in its refusal for a cancelled
--      order, term by term; a delivered order's refusal is unchanged.
--
--   3. `order__record_retained` keeps paid - refunded - paid to the stall - paid
--      to the rider. Today the last two are zero and it writes exactly what
--      20260916000013 wrote. The next build credits the stall and the rider
--      before it calls the writer, and the platform row shrinks by exactly that.
--
-- Nothing is backfilled and no existing row changes. The last block re-checks
-- every cancelled, failed and delivered order.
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
-- 1. settle__components: paid to the stall, paid to the rider
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('settle__components', array[
$o$  v_retained bigint := 0;$o$,
$n$  v_retained bigint := 0;
  v_cancel_vendor bigint := 0;   -- wallet credit keyed cancel-vendor:<order_id>
  v_cancel_runner bigint := 0;   -- wallet credit keyed cancel-runner:<order_id>$n$,

$o$      and wt.type = 'earning'
      and wt.wallet_id = v_owner;$o$,
$n$      and wt.type = 'earning'
      and wt.wallet_id = v_owner
      -- A cancellation's share for the stall is its own component below.
      and coalesce(wt.idempotency_key, '') <> 'cancel-vendor:' || _order_id::text;$n$,

$o$      and wt.type = 'earning'
      and wt.wallet_id = v_o.runner_id;$o$,
$n$      and wt.type = 'earning'
      and wt.wallet_id = v_o.runner_id
      -- A cancellation's trip fee for the rider is its own component below.
      and coalesce(wt.idempotency_key, '') <> 'cancel-runner:' || _order_id::text;$n$,

$o$  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods + v_reimb + v_change + v_refund;$o$,
$n$  -- Fix-second R2. What a cancellation pays the stall and the rider, read from
  -- wallet credit rows on the order by key, whichever wallet and type they
  -- carry. Zero until the owner's cancellation split is built; that build writes
  -- `cancel-vendor:<order_id>` and `cancel-runner:<order_id>` and changes
  -- nothing here.
  select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
    into v_cancel_vendor
  from public.wallet_transactions wt
  where wt.related_order_id = _order_id
    and wt.status = 'completed'
    and wt.idempotency_key = 'cancel-vendor:' || _order_id::text;

  select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
    into v_cancel_runner
  from public.wallet_transactions wt
  where wt.related_order_id = _order_id
    and wt.status = 'completed'
    and wt.idempotency_key = 'cancel-runner:' || _order_id::text;

  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods + v_reimb + v_change + v_refund
          + v_cancel_vendor + v_cancel_runner;$n$,

$o$    'retained_kobo',       v_retained,$o$,
$n$    'retained_kobo',       v_retained,
    'cancel_vendor_kobo',  v_cancel_vendor,
    'cancel_runner_kobo',  v_cancel_runner,$n$
]);

-- ----------------------------------------------------------------------------
-- 2. order_settlement_check says the cancelled sum in words
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('order_settlement_check', array[
$o$  v_c jsonb;$o$,
$n$  v_c jsonb;
  v_detail text;$n$,

$o$  -- Disputed and in flight: not finished, so there is nothing to balance yet.
  -- Skipping is not passing and says so. Delivered orders balance against what
  -- they were charged; cancelled and failed orders (fix-second R2) against what
  -- was paid through Errand, which is refunded or kept on the ledger.$o$,
$n$  -- Disputed and in flight: not finished, so there is nothing to balance yet.
  -- Skipping is not passing and says so. Delivered orders balance against what
  -- they were charged. A cancelled or failed order that never settled (fix-second
  -- R2) balances as a sum of components:
  --
  --   paid through Errand = refunded + kept by platform
  --                       + paid to the stall (cancel-vendor:<order_id>)
  --                       + paid to the rider (cancel-runner:<order_id>)
  --
  -- with every other component (tip, debt, errand money) still counted, and zero.$n$,

$o$  if not coalesce((v_c ->> 'balanced')::boolean, false) then
    raise exception 'settlement_imbalance'
      using errcode = 'P0001',
            detail = format($o$,
$n$  if not coalesce((v_c ->> 'balanced')::boolean, false) then
    if v_c ->> 'basis' = 'paid' then
      v_detail := format(
        'order %s (%s), %s: paid through Errand %s <> refunded %s + kept by platform %s + paid to the stall %s + paid to the rider %s + everything else %s = %s (drift %s)',
        v_o.ref, _order_id, v_o.status,
        v_c ->> 'paid_kobo', v_c ->> 'refunded_kobo', v_c ->> 'platform_take_kobo',
        v_c ->> 'cancel_vendor_kobo', v_c ->> 'cancel_runner_kobo',
        (v_c ->> 'accounted_kobo')::bigint - (v_c ->> 'refunded_kobo')::bigint
          - (v_c ->> 'platform_take_kobo')::bigint - (v_c ->> 'cancel_vendor_kobo')::bigint
          - (v_c ->> 'cancel_runner_kobo')::bigint,
        v_c ->> 'accounted_kobo', v_c ->> 'drift_kobo');
    end if;
    raise exception 'settlement_imbalance'
      using errcode = 'P0001',
            detail = coalesce(v_detail, format($n$,

-- The delivered wording stays; only its closing parenthesis moves, because it is
-- now the second argument of the coalesce. Same call, so only the finished body
-- is ever executed.
$o$              v_c ->> 'refunded_kobo', v_c ->> 'accounted_kobo', v_c ->> 'drift_kobo'),$o$,
$n$              v_c ->> 'refunded_kobo', v_c ->> 'accounted_kobo', v_c ->> 'drift_kobo')),$n$
]);

-- ----------------------------------------------------------------------------
-- 3. The writer keeps only what nobody was paid
-- ----------------------------------------------------------------------------
create or replace function public.order__record_retained(_order_id uuid, _at timestamptz default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_o        public.orders%rowtype;
  v_key      text := 'platform:retained:' || _order_id::text;
  v_existing bigint;
  v_paid     bigint;
  v_refunded bigint;
  v_stall    bigint;
  v_rider    bigint;
  v_kept     bigint;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  if v_o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner') then
    return 0;
  end if;

  -- Settled first and cancelled later (a dispute resolved as cancelled): the
  -- money already went where settlement sent it.
  if public.order__was_settled(_order_id) then
    return 0;
  end if;

  select pl.signed_kobo into v_existing from public.platform_ledger pl where pl.idempotency_key = v_key;
  if found then
    return v_existing;
  end if;

  v_paid := public.order__paid_kobo(_order_id);
  select coalesce(sum(t.amount_kobo), 0) into v_refunded
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.type = 'refund' and t.status = 'completed';

  -- What the owner's cancellation split pays the stall and the rider. Zero until
  -- that build writes these rows, before it calls this function.
  select coalesce(sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end), 0) into v_stall
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.status = 'completed'
     and t.idempotency_key = 'cancel-vendor:' || _order_id::text;
  select coalesce(sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end), 0) into v_rider
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.status = 'completed'
     and t.idempotency_key = 'cancel-runner:' || _order_id::text;

  v_kept := v_paid - v_refunded - v_stall - v_rider;
  if v_kept <= 0 then
    return 0;
  end if;

  perform public.platform__write(
    'cancellation_retained', v_kept, _order_id, v_o.customer_id, null,
    'Kept on cancelled order ' || v_o.ref, v_key, _at,
    jsonb_build_object('order_ref', v_o.ref, 'status', v_o.status::text,
                       'paid_kobo', v_paid, 'refunded_kobo', v_refunded,
                       'paid_to_stall_kobo', v_stall, 'paid_to_rider_kobo', v_rider,
                       'recipient', 'Errand, as recorded before the owner''s cancellation split is built'));

  return v_kept;
end
$fn$;

comment on function public.order__record_retained(uuid, timestamptz) is
  'Records what a cancelled or failed, never-settled order kept of the customer''s payment as one positive platform_ledger row, source cancellation_retained, key platform:retained:<order_id>: paid through Errand minus refunded minus what was paid to the stall (cancel-vendor:<order_id>) and to the rider (cancel-runner:<order_id>). Zero writes nothing; a repeat returns the existing row. The owner has decided the split; it is built separately and writes those two rows before calling this. Fix-second R2. Internal.';

revoke all on function public.order__record_retained(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.order__record_retained(uuid, timestamptz) to service_role;

-- ----------------------------------------------------------------------------
-- 4. Every cancelled, failed and delivered order still balances
-- ----------------------------------------------------------------------------
do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  for r in
    select o.id from public.orders o
     where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    v_seen := v_seen + 1;
  end loop;
  raise notice 'R2 part three: % delivered, cancelled or failed order(s) balance', v_seen;
end $sanity$;
