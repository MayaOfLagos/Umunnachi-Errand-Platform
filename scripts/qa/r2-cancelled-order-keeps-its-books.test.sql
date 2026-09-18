-- R2 — a cancelled order's kept money is recorded, and every cancelled order balances.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000013_a_cancelled_order_keeps_its_books.sql \
--     scripts/qa/r2-cancelled-order-keeps-its-books.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
-- The JWT is set per call so `auth.uid()` is the real admin or customer.
-- ============================================================================

-- Fix-second build P7: this file writes, so it refuses to run anywhere but
-- `scripts/qa/migration-dry-run.mjs`, which sets `qa.dry_run` inside the
-- transaction it rolls back. Run directly, this raises before anything else
-- and the implicit transaction writes nothing.
do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists r2_results (n int generated always as identity, step text, detail text);

create or replace function pg_temp.r2_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.r2_line(_order uuid) returns text language sql as $$
  select 'paid ' || public.order__paid_kobo(_order)
      || ', refunded ' || (select coalesce(sum(amount_kobo), 0) from public.wallet_transactions
                            where related_order_id = _order and type = 'refund' and status = 'completed')
      || ', ledger [' || coalesce((select string_agg(source::text || ' ' || signed_kobo, ', ' order by created_at)
                                    from public.platform_ledger where related_order_id = _order), '') || ']'
      || ', balanced ' || (public.settle__components(_order) ->> 'balanced')
      || ' (' || (public.settle__components(_order) ->> 'basis') || ')';
$$;

do $r2$
declare
  v_admin   uuid;
  v_ids     uuid[];
  v_o       public.orders%rowtype;
  v_row     jsonb;
  v_paid    bigint;
  v_kept    bigint;
  v_err     text;
  v_n       int;
  v_failed  int;
  v_first   text;
  r         record;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;

  -- --------------------------------------------------------------------------
  -- 0. What the migration wrote, and every cancelled and delivered order checked
  -- --------------------------------------------------------------------------
  insert into r2_results(step, detail)
  select '0 · backfill: kept-money rows', count(*) || ' rows, ' || coalesce(sum(signed_kobo), 0) || ' kobo'
    from public.platform_ledger where source = 'cancellation_retained';
  insert into r2_results(step, detail)
  select '0 · backfill: refund-of-unpaid expense rows', count(*) || ' rows, ' || coalesce(sum(signed_kobo), 0) || ' kobo'
    from public.platform_ledger where metadata ->> 'backfill' = '20260916000013';

  for v_first in select unnest(array['cancelled', 'delivered']) loop
    v_n := 0; v_failed := 0; v_err := null;
    for r in
      select o.id, o.ref from public.orders o
       where (v_first = 'delivered' and o.status = 'delivered')
          or (v_first = 'cancelled' and o.status in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner'))
    loop
      begin
        perform public.order_settlement_check(r.id);
        v_n := v_n + 1;
      exception when others then
        v_failed := v_failed + 1;
        if v_err is null then v_err := r.ref || ': ' || sqlerrm; end if;
      end;
    end loop;
    insert into r2_results(step, detail) values
      ('0 · order_settlement_check on every ' || v_first || ' order',
       'checked ' || v_n || ', failed ' || v_failed || coalesce(' first ' || v_err, '') ||
       case when v_failed = 0 and v_n > 0 then ' — PASS' else ' — FAIL' end);
  end loop;

  -- Fixtures: seeded disputed orders that never settled, paid, nothing refunded.
  select array_agg(id) into v_ids from (
    select o.id from public.orders o
     where o.vendor_id is not null and o.total_kobo > 0 and o.status = 'disputed'
       and public.order__paid_kobo(o.id) = o.total_kobo
       and not exists (select 1 from public.wallet_transactions t where t.related_order_id = o.id and t.type in ('refund', 'tip'))
       and not exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
       and not public.order__was_settled(o.id)
     order by o.placed_at limit 3) x;

  -- --------------------------------------------------------------------------
  -- 1. The customer cancels after a rider accepted: Errand's share is kept
  --
  -- Cancel-split build (20260917000011) changed this step. It cancelled at
  -- `preparing` and expected the other half of the TOTAL kept; under the owner's
  -- split the other half of the food is now the stall's (cancel-vendor:) and
  -- nothing is kept at that stage. Errand keeps something only once a rider has
  -- accepted (F + D - R), so the step cancels there and expects the kept row to
  -- be exactly what the split left: paid - refunded - stall - rider.
  -- --------------------------------------------------------------------------
  update public.orders set status = 'runner_accepted', delivered_at = null where id = v_ids[1];
  select * into v_o from public.orders where id = v_ids[1];
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r2_as(v_o.customer_id);
  v_row := public.customer_cancel_order(v_o.id, 'changed_mind');
  perform pg_temp.r2_as(null);
  select signed_kobo into v_kept from public.platform_ledger
   where idempotency_key = 'platform:retained:' || v_o.id::text and source = 'cancellation_retained';
  insert into r2_results(step, detail) values
    ('1 · customer_cancel_order at runner_accepted on ' || v_o.ref,
     'refund ' || (v_row ->> 'refund_kobo') || ' (' || (v_row ->> 'refund_pct') || '% of the food), stall ' || (v_row ->> 'vendor_kobo') ||
     ', rider ' || (v_row ->> 'runner_kobo') || ', kept row ' || coalesce(v_kept::text, 'none') ||
     '; ' || pg_temp.r2_line(v_o.id) ||
     case when v_kept = v_paid - (v_row ->> 'refund_kobo')::bigint - (v_row ->> 'vendor_kobo')::bigint - (v_row ->> 'runner_kobo')::bigint
               and v_kept = (v_row ->> 'platform_kobo')::bigint and v_kept > 0
               and (public.settle__components(v_o.id) ->> 'balanced')::boolean
          then ' — PASS' else ' — FAIL' end);

  -- 2. Written once: a repeat returns the row already there
  v_n := (select count(*) from public.platform_ledger where related_order_id = v_o.id);
  insert into r2_results(step, detail) values
    ('2 · order__record_retained again on ' || v_o.ref,
     'returned ' || public.order__record_retained(v_o.id) || ', ledger rows ' || v_n || '->' ||
     (select count(*) from public.platform_ledger where related_order_id = v_o.id) ||
     case when public.order__record_retained(v_o.id) = v_kept
               and (select count(*) from public.platform_ledger where related_order_id = v_o.id) = v_n
          then ' — PASS' else ' — FAIL' end);

  -- 3. An admin's goodwill refund afterwards comes off the kept amount
  perform pg_temp.r2_as(v_admin);
  perform public.admin_issue_refund(v_o.id, 1000, 'R2 goodwill after cancel');
  perform public.admin_issue_refund(v_o.id, 1000, 'R2 goodwill after cancel');
  perform pg_temp.r2_as(null);
  insert into r2_results(step, detail) values
    ('3 · admin_issue_refund 1,000 twice on cancelled ' || v_o.ref,
     pg_temp.r2_line(v_o.id) ||
     case when (select count(*) from public.platform_ledger where related_order_id = v_o.id and source = 'refund' and signed_kobo = -1000) = 1
               and (select count(*) from public.wallet_transactions where related_order_id = v_o.id and type = 'refund') = 2
               and (public.settle__components(v_o.id) ->> 'balanced')::boolean
          then ' — PASS' else ' — FAIL' end);

  -- 4. The check is not a no-op: remove the kept row and it refuses
  delete from public.platform_ledger where idempotency_key = 'platform:retained:' || v_o.id::text;
  begin
    perform public.order_settlement_check(v_o.id);
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_first = pg_exception_detail;
  end;
  insert into r2_results(step, detail) values
    ('4 · order_settlement_check on ' || v_o.ref || ' with its kept row deleted',
     'raised ' || v_err || ': ' || coalesce(v_first, '') ||
     case when v_err = 'settlement_imbalance' then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 5. admin_cancel_order at 20%, no rider: the stall is paid 80% of the food
  --
  -- Cancel-split build (20260917000011) changed this step. It expected 80% of
  -- the TOTAL kept by Errand. `_refund_pct` now replaces the stage's share of
  -- the FOOD refunded: at ready_for_pickup with no rider the customer gets
  -- D + F + 20% of the food, the stall the other 80% of the food, and Errand
  -- keeps nothing.
  -- --------------------------------------------------------------------------
  update public.orders set status = 'ready_for_pickup', runner_id = null, delivered_at = null where id = v_ids[2];
  select * into v_o from public.orders where id = v_ids[2];
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r2_as(v_admin);
  perform public.admin_cancel_order(v_o.id, 'R2 admin cancel', 20);
  perform pg_temp.r2_as(null);
  select signed_kobo into v_kept from public.platform_ledger where idempotency_key = 'platform:retained:' || v_o.id::text;
  insert into r2_results(step, detail) values
    ('5 · admin_cancel_order 20% on ' || v_o.ref,
     pg_temp.r2_line(v_o.id) || ', stall ' ||
     coalesce((select sum(amount_kobo) from public.wallet_transactions
                where idempotency_key = 'cancel-vendor:' || v_o.id::text), 0) ||
     case when v_kept is null
               and (select sum(amount_kobo) from public.wallet_transactions
                     where idempotency_key = 'cancel-vendor:' || v_o.id::text)
                   = v_o.subtotal_kobo - round(v_o.subtotal_kobo * 20 / 100.0)::bigint
               and (select sum(amount_kobo) from public.wallet_transactions
                     where related_order_id = v_o.id and type = 'refund')
                   = v_o.delivery_fee_kobo + v_o.service_fee_kobo + round(v_o.subtotal_kobo * 20 / 100.0)::bigint
               and (public.settle__components(v_o.id) ->> 'balanced')::boolean
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 6. admin_resolve_dispute(cancelled) with a partial refund keeps the rest
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders where id = v_ids[3];
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r2_as(v_admin);
  perform public.admin_resolve_dispute(v_o.id, 'cancelled', 'R2 dispute: half back', v_paid / 2);
  perform pg_temp.r2_as(null);
  select signed_kobo into v_kept from public.platform_ledger where idempotency_key = 'platform:retained:' || v_o.id::text;
  insert into r2_results(step, detail) values
    ('6 · admin_resolve_dispute(cancelled, half) on ' || v_o.ref,
     pg_temp.r2_line(v_o.id) ||
     case when v_kept = v_paid - v_paid / 2 and (public.settle__components(v_o.id) ->> 'balanced')::boolean
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 7. An unpaid order cancels, keeps nothing, and balances at zero
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders where ref = 'E14593';
  update public.orders set status = 'vendor_accepted', cancelled_at = null, cancel_reason = null where id = v_o.id;
  perform pg_temp.r2_as(v_o.customer_id);
  v_row := public.customer_cancel_order(v_o.id, 'changed_mind');
  perform pg_temp.r2_as(null);
  insert into r2_results(step, detail) values
    ('7 · customer_cancel_order on unpaid ' || v_o.ref,
     pg_temp.r2_line(v_o.id) ||
     case when not exists (select 1 from public.platform_ledger where related_order_id = v_o.id)
               and (public.settle__components(v_o.id) ->> 'balanced')::boolean
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 8. The 19 care-check probes balance with their expense rows
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders where ref = 'E14569';
  insert into r2_results(step, detail) values
    ('8 · unpaid probe ' || v_o.ref, pg_temp.r2_line(v_o.id) ||
     case when (public.settle__components(v_o.id) ->> 'balanced')::boolean then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 9. Disputed and in-flight orders are still skipped, and delivered unchanged
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders where status = 'disputed' limit 1;
  v_row := public.order_settlement_check(v_o.id);
  insert into r2_results(step, detail) values
    ('9 · order_settlement_check on disputed ' || v_o.ref, v_row::text ||
     case when (v_row ->> 'skipped')::boolean then ' — PASS' else ' — FAIL' end);

  select * into v_o from public.orders where status = 'delivered' order by delivered_at desc limit 1;
  v_row := public.settle__components(v_o.id);
  insert into r2_results(step, detail) values
    ('9 · settle__components on delivered ' || v_o.ref,
     'basis ' || (v_row ->> 'basis') || ', expected ' || (v_row ->> 'expected_kobo') || ' = total ' || (v_row ->> 'total_kobo') ||
     ', balanced ' || (v_row ->> 'balanced') ||
     case when v_row ->> 'basis' = 'total' and (v_row ->> 'expected_kobo') = (v_row ->> 'total_kobo')
               and (v_row ->> 'balanced')::boolean
          then ' — PASS' else ' — FAIL' end);

  -- 10. Nobody but the service role may call the writer
  insert into r2_results(step, detail) values
    ('10 · execute on order__record_retained',
     'authenticated=' || has_function_privilege('authenticated', 'public.order__record_retained(uuid, timestamptz)', 'execute') ||
     ', anon=' || has_function_privilege('anon', 'public.order__record_retained(uuid, timestamptz)', 'execute') ||
     case when not has_function_privilege('authenticated', 'public.order__record_retained(uuid, timestamptz)', 'execute')
               and not has_function_privilege('anon', 'public.order__record_retained(uuid, timestamptz)', 'execute')
          then ' — PASS' else ' — FAIL' end);
end $r2$;

select n, step, detail from r2_results order by n;
