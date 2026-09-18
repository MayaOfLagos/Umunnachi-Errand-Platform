-- A cancelled order's kept money is recorded, and every cancelled order balances.
-- ============================================================================
-- Fix-second build, R2. Brief decision 1; four-sides plan A-B1 "Record the
-- retained portion first"; live defect 1, the bookkeeping half only.
--
-- WHO SHOULD RECEIVE THIS MONEY IS AN OPEN OWNER DECISION.
-- The stall that cooked, the rider who rode, or Errand: four-sides plan A-B1
-- leaves that to the owner, and nothing here decides it. A
-- `cancellation_retained` row says only that Errand is holding money a customer
-- paid for an order that was cancelled and not refunded in full -- which is
-- true today, and was recorded nowhere. Recording it is bookkeeping. Paying it
-- to someone is a later build.
--
-- THE GAP
--
-- A customer who cancels at `preparing` gets 50% back, at `ready_for_pickup` or
-- later 20%. The other half, or 80%, stayed in no wallet and on no ledger: the
-- platform's books understated what Errand holds by exactly that much, and
-- `order_settlement_check` returned `{"skipped": true}` for every cancelled
-- order, so nothing noticed. Measured on 2026-09-17 with R3's definition of
-- paid: 49 cancelled orders, 37,026,938 kobo kept, 0 ledger rows.
--
-- WHAT THIS DOES
--
--   1. `order__record_retained(order, at)` -- internal. For an order that is
--      cancelled (by customer, stall or admin) or failed_no_runner and never
--      settled, writes paid - refunded as ONE positive `platform_ledger` row,
--      source `cancellation_retained`, key `platform:retained:<order_id>`. Zero
--      writes nothing. A second call returns the row already there. A settled
--      order (delivered, then disputed and resolved as cancelled) is skipped:
--      its money already went to the stall, the rider and the ledger at
--      settlement. No `related_vendor_id` on the row, deliberately: attaching
--      the stall would fold this money into the stall's take on the revenue
--      page and read as the stall's income, which is the decision not made.
--
--   2. Every path that cancels a paid order calls it immediately before its
--      settlement check: `customer_cancel_order`, `admin_cancel_order`,
--      `admin_resolve_dispute` (outcome cancelled), `vendor_respond_to_order`
--      (decline), `orders_auto_decline_stale`, `vendor_reject_order` and R1's
--      `order__fail_no_runner`. The four stall/dispatch paths refund everything
--      refundable, so they write nothing today; they call it anyway so the rule
--      does not depend on each path's arithmetic staying as it is.
--
--      A refund issued AFTER the row exists (an admin's goodwill on a cancelled
--      order) needs no new code: the order now carries a positive ledger row,
--      so F4's rule in the seam writes the matching negative `refund` row, and
--      the kept amount on the books goes down by exactly the refund.
--
--   3. `settle__components` learns what a cancelled order must add up to. For
--      an unsettled cancelled or failed order the customer's money is
--      `paid_kobo` (R3), not `total_kobo` -- an unpaid or cash order was charged
--      nothing through Errand -- so `expected_kobo` is paid there and total
--      everywhere else, and `drift_kobo` / `balanced` are measured against it.
--      New keys: `paid_kobo`, `basis` ('paid' | 'total'), `expected_kobo`,
--      `retained_kobo`. A delivered order is measured exactly as before.
--
--   4. `order_settlement_check` checks cancelled_by_customer, cancelled_by_vendor,
--      cancelled_by_admin and failed_no_runner, as well as delivered: for a
--      cancelled order, paid = refunded + what the ledger holds for it.
--      Disputed and in-flight orders are still skipped, and say so.
--
--   5. Backfill, so every existing cancelled order balances:
--      a. the kept money on the 49 orders above, dated at the cancellation;
--      b. the 19 unpaid orders that were each "refunded" 1,000 kobo by
--         `scripts/qa/care-check.mjs` step 4 before R3 closed that door. That
--         money came out of Errand's own pocket -- nothing was paid to give back
--         -- so each gets the negative `refund` ledger row the seam writes for a
--         refund of Errand's money (`platform:refund:<wallet row id>`), dated at
--         the refund. The credits themselves stay where they are (contract R3:
--         no backfill of historical credits); this records them as the expense
--         they were. F4 removed refund rows from never-delivered orders because
--         those refunds returned the customer's own money. These did not.
--      Any other shape of cancelled order aborts the migration.
--
--   6. `admin_platform_earnings_daily` gets `cancellation_retained_kobo`, so the
--      revenue page shows the new source; admin labels it "Kept on
--      cancellations" with the owner decision in its note.
--
-- The last block re-runs `order_settlement_check` on every cancelled and failed
-- order. If any does not balance it raises here, and nothing above is kept.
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
-- 1. The writer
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

  v_kept := v_paid - v_refunded;
  if v_kept <= 0 then
    return 0;
  end if;

  perform public.platform__write(
    'cancellation_retained', v_kept, _order_id, v_o.customer_id, null,
    'Kept on cancelled order ' || v_o.ref, v_key, _at,
    jsonb_build_object('order_ref', v_o.ref, 'status', v_o.status::text,
                       'paid_kobo', v_paid, 'refunded_kobo', v_refunded,
                       'recipient', 'not decided: owner decision, four-sides plan A-B1'));

  return v_kept;
end
$fn$;

comment on function public.order__record_retained(uuid, timestamptz) is
  'Records what a cancelled or failed, never-settled order kept of the customer''s payment (paid through Errand minus refunded) as one positive platform_ledger row, source cancellation_retained, key platform:retained:<order_id>. Zero writes nothing; a repeat returns the existing row. Who should receive this money is an open owner decision (four-sides plan A-B1); the row records that Errand holds it, nothing more. Fix-second R2. Internal.';

revoke all on function public.order__record_retained(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.order__record_retained(uuid, timestamptz) to service_role;

-- ----------------------------------------------------------------------------
-- 2. What a cancelled order must add up to
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('settle__components', array[
$o$  v_acct     bigint;$o$,
$n$  v_acct     bigint;
  v_paid     bigint;   -- paid through Errand, fix-second R3
  v_basis    text;     -- 'paid' for an unsettled cancelled order, else 'total'
  v_expected bigint;
  v_retained bigint := 0;$n$,

$o$  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods + v_reimb + v_change + v_refund;$o$,
$n$  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods + v_reimb + v_change + v_refund;

  -- Fix-second R2. What the components must add up to. A delivered order, and
  -- one settled and later cancelled, is measured against what it was charged.
  -- A cancelled or failed order that never settled charged the customer only
  -- what they actually paid through Errand -- nothing, for an unpaid or cash
  -- order -- and that money is either refunded or kept on the ledger.
  v_paid := public.order__paid_kobo(_order_id);
  if v_o.status in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
     and not public.order__was_settled(_order_id) then
    v_basis := 'paid';
    v_expected := v_paid;
  else
    v_basis := 'total';
    v_expected := coalesce(v_o.total_kobo, 0);
  end if;

  select coalesce(sum(pl.signed_kobo), 0) into v_retained
  from public.platform_ledger pl
  where pl.related_order_id = _order_id and pl.source = 'cancellation_retained';$n$,

$o$    'drift_kobo',          coalesce(v_o.total_kobo, 0) - v_acct,
    'balanced',            coalesce(v_o.total_kobo, 0) = v_acct$o$,
$n$    'paid_kobo',           v_paid,
    'retained_kobo',       v_retained,
    'basis',               v_basis,
    'expected_kobo',       v_expected,
    'drift_kobo',          v_expected - v_acct,
    'balanced',            v_expected = v_acct$n$
]);

select pg_temp.refunds_edit('order_settlement_check', array[
$o$  -- Cancelled, disputed, in flight: nothing has been settled, so there is
  -- nothing to balance. Skipping is not passing and says so.
  if v_o.status <> 'delivered' then$o$,
$n$  -- Disputed and in flight: not finished, so there is nothing to balance yet.
  -- Skipping is not passing and says so. Delivered orders balance against what
  -- they were charged; cancelled and failed orders (fix-second R2) against what
  -- was paid through Errand, which is refunded or kept on the ledger.
  if v_o.status not in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor',
                        'cancelled_by_admin', 'failed_no_runner') then$n$,

$o$              'order %s (%s): total %s <> vendor_net %s + runner_net %s + tip %s + platform_take %s + debt_recorded %s + goods_budget %s = %s (drift %s)',
              v_o.ref, _order_id,
              v_c ->> 'total_kobo', v_c ->> 'vendor_net_kobo', v_c ->> 'runner_net_kobo',
              v_c ->> 'tip_kobo', v_c ->> 'platform_take_kobo', v_c ->> 'debt_recorded_kobo',
              v_c ->> 'goods_budget_kobo', v_c ->> 'accounted_kobo', v_c ->> 'drift_kobo'),$o$,
$n$              'order %s (%s), %s, measured against %s: %s <> vendor_net %s + runner_net %s + tip %s + platform_take %s + debt_recorded %s + goods_budget %s + errand_reimbursed %s + errand_change %s + refunded %s = %s (drift %s)',
              v_o.ref, _order_id, v_o.status, v_c ->> 'basis',
              v_c ->> 'expected_kobo', v_c ->> 'vendor_net_kobo', v_c ->> 'runner_net_kobo',
              v_c ->> 'tip_kobo', v_c ->> 'platform_take_kobo', v_c ->> 'debt_recorded_kobo',
              v_c ->> 'goods_budget_kobo', v_c ->> 'errand_reimbursed_kobo', v_c ->> 'errand_change_kobo',
              v_c ->> 'refunded_kobo', v_c ->> 'accounted_kobo', v_c ->> 'drift_kobo'),$n$
]);

-- ----------------------------------------------------------------------------
-- 3. Every path that cancels a paid order records what it kept
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('customer_cancel_order', array[
$o$  perform public.order_settlement_check(_order_id);$o$,
$n$  -- Fix-second R2: what the policy kept goes on the ledger, before the check.
  perform public.order__record_retained(_order_id);
  perform public.order_settlement_check(_order_id);$n$
]);

select pg_temp.refunds_edit('admin_cancel_order', array[
$o$  perform public.order_settlement_check(_order_id);$o$,
$n$  -- Fix-second R2: what the policy kept goes on the ledger, before the check.
  perform public.order__record_retained(_order_id);
  perform public.order_settlement_check(_order_id);$n$
]);

select pg_temp.refunds_edit('admin_resolve_dispute', array[
$o$  perform public.order_settlement_check(_order_id);$o$,
$n$  -- Fix-second R2: a dispute resolved as cancelled with less than a full refund
  -- keeps the rest. Writes nothing for the delivered outcome or a settled order.
  perform public.order__record_retained(_order_id);
  perform public.order_settlement_check(_order_id);$n$
]);

select pg_temp.refunds_edit('vendor_respond_to_order', array[
$o$  perform public.order_settlement_check(_order_id);$o$,
$n$  -- Fix-second R2. A decline refunds everything refundable, so nothing is kept;
  -- called anyway so the rule does not rest on this path's arithmetic.
  perform public.order__record_retained(_order_id);
  perform public.order_settlement_check(_order_id);$n$
]);

select pg_temp.refunds_edit('orders_auto_decline_stale', array[
$o$      perform public.order_settlement_check(v_order.id);$o$,
$n$      -- Fix-second R2 (writes nothing: the refund is everything refundable).
      perform public.order__record_retained(v_order.id);
      perform public.order_settlement_check(v_order.id);$n$
]);

select pg_temp.refunds_edit('vendor_reject_order', array[
$o$  perform public.order_settlement_check(_order_id);$o$,
$n$  -- Fix-second R2 (writes nothing: the refund is everything refundable).
  perform public.order__record_retained(_order_id);
  perform public.order_settlement_check(_order_id);$n$
]);

select pg_temp.refunds_edit('order__fail_no_runner', array[
$o$  -- Last, inside the transaction.
  perform public.order_settlement_check(_order_id);$o$,
$n$  -- Fix-second R2 (writes nothing: the refund is everything refundable), then
  -- the check, last, inside the transaction.
  perform public.order__record_retained(_order_id);
  perform public.order_settlement_check(_order_id);$n$
]);

-- ----------------------------------------------------------------------------
-- 4. The revenue page gets a column for it
-- ----------------------------------------------------------------------------
do $view$
declare
  v_def text;
  v_new text;
begin
  select pg_get_viewdef(c.oid, true) into v_def
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'admin_platform_earnings_daily';

  if v_def is null then raise exception 'admin_platform_earnings_daily not found'; end if;

  if (select count(*) from regexp_matches(v_def, 'AS referral_kobo', 'g')) <> 1 then
    raise exception 'admin_platform_earnings_daily does not end its select list where this migration expects';
  end if;

  v_new := replace(v_def,
    'AS referral_kobo',
    'AS referral_kobo,' || E'\n' ||
    '    COALESCE(sum(pl.kobo) FILTER (WHERE pl.source = ''cancellation_retained''::ledger_source), 0::numeric)::bigint AS cancellation_retained_kobo');

  if v_new = v_def then raise exception 'the view edit produced no change'; end if;

  execute 'create or replace view public.admin_platform_earnings_daily with (security_invoker = true) as ' || v_new;
end $view$;

comment on view public.admin_platform_earnings_daily is
  '90 days of Errand''s earnings, zero-filled, one column per ledger_source so the levers are separable. gmv_kobo is the customer''s money for the same day and is NOT part of earnings_kobo — it is there so the take rate is answerable per day, not so the two can be added. referral_kobo is negative: a referral reward is money paid out. cancellation_retained_kobo is what cancelled orders kept of the customer''s payment; who should receive it is an open owner decision (four-sides plan A-B1).';

revoke all on public.admin_platform_earnings_daily from public, anon;
grant select on public.admin_platform_earnings_daily to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Backfill
-- ----------------------------------------------------------------------------
do $backfill$
declare
  r        record;
  t        record;
  v_kept   bigint;
  v_n_kept int := 0;
  v_kobo   bigint := 0;
  v_n_exp  int := 0;
  v_exp    bigint := 0;
begin
  for r in
    select o.id, o.ref, o.status, coalesce(o.cancelled_at, o.updated_at) as at,
           public.order__paid_kobo(o.id) as paid,
           (select coalesce(sum(w.amount_kobo), 0) from public.wallet_transactions w
             where w.related_order_id = o.id and w.type = 'refund' and w.status = 'completed') as refunded,
           (select coalesce(sum(pl.signed_kobo), 0) from public.platform_ledger pl
             where pl.related_order_id = o.id) as ledger_net
      from public.orders o
     where o.status in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
       and not public.order__was_settled(o.id)
     order by o.placed_at
  loop
    if r.paid > r.refunded then
      if r.ledger_net <> 0 then
        raise exception 'R2 backfill: % keeps % kobo but already carries % kobo on the ledger; not a shape this migration knows',
          r.ref, r.paid - r.refunded, r.ledger_net;
      end if;
      v_kept := public.order__record_retained(r.id, r.at);
      v_n_kept := v_n_kept + 1;
      v_kobo := v_kobo + v_kept;

    elsif r.paid < r.refunded then
      -- Only one shape is known and handled: nothing paid, every refund row is
      -- money Errand gave out of its own pocket, none of it on the ledger yet.
      if r.paid <> 0 or r.ledger_net <> 0 then
        raise exception 'R2 backfill: % refunded % kobo of % paid with % on the ledger; not a shape this migration knows',
          r.ref, r.refunded, r.paid, r.ledger_net;
      end if;
      for t in
        select w.id, w.amount_kobo, w.created_at, w.note
          from public.wallet_transactions w
         where w.related_order_id = r.id and w.type = 'refund' and w.status = 'completed'
      loop
        perform public.platform__write('refund', -t.amount_kobo, r.id,
          (select customer_id from public.orders where id = r.id),
          (select vendor_id from public.orders where id = r.id),
          coalesce(t.note, 'Refund') || ' (nothing was paid for this order)',
          'platform:refund:' || t.id::text, t.created_at,
          jsonb_build_object('backfill', '20260916000013', 'why', 'refund_on_unpaid_order'));
        v_n_exp := v_n_exp + 1;
        v_exp := v_exp + t.amount_kobo;
      end loop;
    end if;
  end loop;

  raise notice 'R2 backfill: % kept-money row(s), % kobo; % refund-of-unpaid expense row(s), % kobo',
    v_n_kept, v_kobo, v_n_exp, v_exp;
end $backfill$;

-- ----------------------------------------------------------------------------
-- 6. Prove every cancelled and failed order balances, on the way past
-- ----------------------------------------------------------------------------
do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  for r in
    select o.id from public.orders o
     where o.status in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    v_seen := v_seen + 1;
  end loop;

  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'admin_platform_earnings_daily'
                    and column_name = 'cancellation_retained_kobo') then
    raise exception 'cancellation_retained_kobo did not land on admin_platform_earnings_daily';
  end if;

  if exists (
    select e.enumlabel
      from pg_enum e join pg_type ty on ty.oid = e.enumtypid
     where ty.typname = 'ledger_source'
       and not exists (select 1 from information_schema.columns c
                        where c.table_schema = 'public'
                          and c.table_name = 'admin_platform_earnings_daily'
                          and c.column_name = e.enumlabel || '_kobo')
  ) then
    raise exception 'a ledger_source has no column on admin_platform_earnings_daily';
  end if;

  raise notice 'R2: % cancelled or failed order(s) balance; every ledger_source has a revenue column', v_seen;
end $sanity$;
