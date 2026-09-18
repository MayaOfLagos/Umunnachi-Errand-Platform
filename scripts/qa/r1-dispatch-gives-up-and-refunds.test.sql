-- R1 — when dispatch gives up, the customer is refunded in full.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000011_dispatch_gives_up_and_refunds.sql \
--     scripts/qa/r1-dispatch-gives-up-and-refunds.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
-- `order__fail_no_runner` is called with no JWT, the way the edge function's
-- service-role client reaches it; the REST proof covers who may call it.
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

create temp table if not exists r1_results (n int generated always as identity, step text, detail text);

create or replace function pg_temp.r1_count(_order uuid, _what text) returns bigint language sql as $$
  select case _what
    when 'refund_rows'  then (select count(*) from public.wallet_transactions where related_order_id = _order and type = 'refund' and status = 'completed')
    when 'refund_kobo'  then (select coalesce(sum(amount_kobo), 0) from public.wallet_transactions where related_order_id = _order and type = 'refund' and status = 'completed')
    when 'fail_events'  then (select count(*) from public.order_events where order_id = _order and type = 'failed_no_runner')
    when 'notes'        then (select count(*) from public.notification_log where related_order_id = _order)
    when 'ledger_rows'  then (select count(*) from public.platform_ledger where related_order_id = _order)
    when 'pending_offers' then (select count(*) from public.runner_offers where order_id = _order and status = 'pending')
  end::bigint;
$$;

do $r1$
declare
  v_admin uuid;
  v_ids   uuid[];
  v_o     public.orders%rowtype;
  v_res   jsonb;
  v_res2  jsonb;
  v_paid  bigint;
  v_rows  bigint;
  v_notes bigint;
  v_ev    bigint;
  v_err   text;
  v_key   text;
  v_rider uuid;
  r       record;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;

  -- Seeded disputed orders that never settled: paid, no refund, no ledger row.
  select array_agg(id) into v_ids from (
    select o.id from public.orders o
     where o.vendor_id is not null and o.total_kobo > 0 and o.status = 'disputed'
       and public.order__paid_kobo(o.id) = o.total_kobo
       and not exists (select 1 from public.wallet_transactions t where t.related_order_id = o.id and t.type in ('refund', 'tip'))
       and not exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
       and not public.order__was_settled(o.id)
     order by o.placed_at limit 4) x;

  -- --------------------------------------------------------------------------
  -- 1. A paid order at runner_offered, with a pending offer, fails and is refunded
  -- --------------------------------------------------------------------------
  update public.orders set status = 'runner_offered', runner_id = null, delivered_at = null,
                           ready_at = now() - interval '2 minutes', cancelled_at = null, cancel_reason = null
   where id = v_ids[1];
  select r2.user_id into v_rider from public.runners r2 limit 1;
  insert into public.runner_offers (order_id, runner_id, status, expires_at, distance_meters, attempt_number, radius_km)
  values (v_ids[1], v_rider, 'pending', now() + interval '1 minute', 900, 3, 8);

  select * into v_o from public.orders where id = v_ids[1];
  v_paid := public.order__paid_kobo(v_o.id);
  v_res := public.order__fail_no_runner(v_o.id, jsonb_build_object('attempts', 3, 'elapsed_ms', 61000));
  select idempotency_key into v_key from public.wallet_transactions
   where related_order_id = v_o.id and type = 'refund' order by created_at desc limit 1;

  insert into r1_results(step, detail) values
    ('1 · order__fail_no_runner on paid ' || v_o.ref || ' at runner_offered (paid ' || v_paid || ')',
     'status=' || (select status::text from public.orders where id = v_o.id) ||
     ', refund ' || pg_temp.r1_count(v_o.id, 'refund_kobo') || ' in ' || pg_temp.r1_count(v_o.id, 'refund_rows') || ' row(s), key=' || coalesce(v_key, '-') ||
     ', fail events ' || pg_temp.r1_count(v_o.id, 'fail_events') ||
     ', notifications ' || pg_temp.r1_count(v_o.id, 'notes') ||
     ', pending offers ' || pg_temp.r1_count(v_o.id, 'pending_offers') ||
     ', ledger rows ' || pg_temp.r1_count(v_o.id, 'ledger_rows') ||
     ', returned refund_kobo=' || (v_res ->> 'refund_kobo') ||
     case when (select status from public.orders where id = v_o.id) = 'failed_no_runner'
               and pg_temp.r1_count(v_o.id, 'refund_kobo') = v_paid
               and pg_temp.r1_count(v_o.id, 'refund_rows') = 1
               and v_key = 'refund:' || v_o.id::text || ':no_runner'
               and pg_temp.r1_count(v_o.id, 'fail_events') = 1
               and pg_temp.r1_count(v_o.id, 'pending_offers') = 0
               and pg_temp.r1_count(v_o.id, 'ledger_rows') = 0
               and (v_res ->> 'refund_kobo')::bigint = v_paid
          then ' — PASS' else ' — FAIL' end);

  -- Who was told, and what.
  for r in
    select nl.user_id = v_o.customer_id as to_customer, nl.payload ->> 'title' as title, nl.payload ->> 'body' as body
      from public.notification_log nl
     where nl.related_order_id = v_o.id and nl.channel = 'in_app'
     order by nl.created_at
  loop
    insert into r1_results(step, detail) values
      ('1 · told ' || case when r.to_customer then 'customer' else 'stall' end, r.title || ' / ' || r.body);
  end loop;

  -- --------------------------------------------------------------------------
  -- 2. The second call changes nothing
  -- --------------------------------------------------------------------------
  v_rows  := pg_temp.r1_count(v_o.id, 'refund_rows');
  v_notes := pg_temp.r1_count(v_o.id, 'notes');
  v_ev    := (select count(*) from public.order_events where order_id = v_o.id);
  v_err   := (select count(*) from public.audit_log where entity_id = v_o.id)::text;
  v_res2  := public.order__fail_no_runner(v_o.id, '{}'::jsonb);
  insert into r1_results(step, detail) values
    ('2 · order__fail_no_runner again on ' || v_o.ref,
     'returned applied=' || (v_res2 ->> 'applied') || ' refund_kobo=' || (v_res2 ->> 'refund_kobo') ||
     '; refund rows ' || v_rows || '->' || pg_temp.r1_count(v_o.id, 'refund_rows') ||
     ', notifications ' || v_notes || '->' || pg_temp.r1_count(v_o.id, 'notes') ||
     ', events ' || v_ev || '->' || (select count(*) from public.order_events where order_id = v_o.id) ||
     ', audit rows ' || v_err || '->' || (select count(*) from public.audit_log where entity_id = v_o.id) ||
     case when (v_res2 ->> 'applied')::boolean = false
               and pg_temp.r1_count(v_o.id, 'refund_rows') = v_rows
               and pg_temp.r1_count(v_o.id, 'notes') = v_notes
               and (select count(*) from public.order_events where order_id = v_o.id) = v_ev
               and (select count(*) from public.audit_log where entity_id = v_o.id)::text = v_err
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 3. An admin cannot send the refunded order out again
  -- --------------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);
  begin
    perform public.admin_redispatch_order(v_o.id);
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text;
  end;
  perform set_config('request.jwt.claims', '', true);
  insert into r1_results(step, detail) values
    ('3 · admin_redispatch_order on refunded failed ' || v_o.ref,
     'raised ' || v_err || ', status ' || (select status::text from public.orders where id = v_o.id) ||
     case when v_err = 'order_refunded' and (select status from public.orders where id = v_o.id) = 'failed_no_runner'
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 4. Partly refunded before dispatch gave up: only the rest comes back
  -- --------------------------------------------------------------------------
  update public.orders set status = 'ready_for_pickup', runner_id = null, delivered_at = null, ready_at = now()
   where id = v_ids[2];
  select * into v_o from public.orders where id = v_ids[2];
  v_paid := public.order__paid_kobo(v_o.id);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);
  perform public.admin_issue_refund(v_o.id, 5000, 'R1 partial before failure');
  perform set_config('request.jwt.claims', '', true);
  v_res := public.order__fail_no_runner(v_o.id, '{}'::jsonb);
  insert into r1_results(step, detail) values
    ('4 · order__fail_no_runner on ' || v_o.ref || ' after a 5,000 refund (paid ' || v_paid || ')',
     'refund_kobo=' || (v_res ->> 'refund_kobo') || ', refunded total ' || pg_temp.r1_count(v_o.id, 'refund_kobo') ||
     case when (v_res ->> 'refund_kobo')::bigint = v_paid - 5000 and pg_temp.r1_count(v_o.id, 'refund_kobo') = v_paid
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 5. An order nobody paid through Errand fails with nothing refunded
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders where ref = 'E14566';
  update public.orders set status = 'ready_for_pickup', cancelled_at = null, cancel_reason = null, ready_at = now()
   where id = v_o.id;
  begin
    v_res := public.order__fail_no_runner(v_o.id, '{}'::jsonb);
    v_err := 'ok';
  exception when others then
    get stacked diagnostics v_err = message_text;
  end;
  insert into r1_results(step, detail) values
    ('5 · order__fail_no_runner on unpaid ' || v_o.ref,
     v_err || ', status ' || (select status::text from public.orders where id = v_o.id) ||
     ', refund rows ' || pg_temp.r1_count(v_o.id, 'refund_rows') ||
     case when v_err = 'ok' and (select status from public.orders where id = v_o.id) = 'failed_no_runner'
               and pg_temp.r1_count(v_o.id, 'refund_rows') = 0
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 6. An order that moved on is not overwritten
  -- --------------------------------------------------------------------------
  update public.orders set status = 'runner_accepted', runner_id = v_rider, delivered_at = null where id = v_ids[3];
  select * into v_o from public.orders where id = v_ids[3];
  v_res := public.order__fail_no_runner(v_o.id, '{}'::jsonb);
  insert into r1_results(step, detail) values
    ('6 · order__fail_no_runner on ' || v_o.ref || ' after a rider accepted',
     'returned ' || (v_res ->> 'applied') || '/' || coalesce(v_res ->> 'reason', '-') ||
     ', status ' || (select status::text from public.orders where id = v_o.id) ||
     ', refund rows ' || pg_temp.r1_count(v_o.id, 'refund_rows') ||
     case when (v_res ->> 'applied')::boolean = false and (select status from public.orders where id = v_o.id) = 'runner_accepted'
               and pg_temp.r1_count(v_o.id, 'refund_rows') = 0
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 7. The backfilled three, as the migration left them
  -- --------------------------------------------------------------------------
  for r in
    select o.id, o.ref, public.order__paid_kobo(o.id) paid,
           (select coalesce(sum(t.amount_kobo), 0) from public.wallet_transactions t
             where t.related_order_id = o.id and t.type = 'refund' and t.status = 'completed') refunded,
           (select count(*) from public.wallet_transactions t
             where t.related_order_id = o.id and t.idempotency_key = 'refund:' || o.id::text || ':no_runner') no_runner_rows
      from public.orders o
     where o.status = 'failed_no_runner' and o.ref in ('E13998', 'E14026', 'E14030')
     order by o.placed_at
  loop
    insert into r1_results(step, detail) values
      ('7 · backfill ' || r.ref,
       'paid ' || r.paid || ', refunded ' || r.refunded || ', newly refunded by the backfill ' ||
       case when r.no_runner_rows = 0 then 0 else 1 end || ' row(s), refundable now ' || public.order__refundable_kobo(r.id) ||
       case when public.order__refundable_kobo(r.id) = 0 and r.refunded = r.paid then ' — PASS' else ' — FAIL' end);
  end loop;

  -- --------------------------------------------------------------------------
  -- 8. Nobody but the service role may call it
  -- --------------------------------------------------------------------------
  insert into r1_results(step, detail) values
    ('8 · execute on order__fail_no_runner',
     'authenticated=' || has_function_privilege('authenticated', 'public.order__fail_no_runner(uuid, jsonb)', 'execute') ||
     ', anon=' || has_function_privilege('anon', 'public.order__fail_no_runner(uuid, jsonb)', 'execute') ||
     ', service_role=' || has_function_privilege('service_role', 'public.order__fail_no_runner(uuid, jsonb)', 'execute') ||
     case when not has_function_privilege('authenticated', 'public.order__fail_no_runner(uuid, jsonb)', 'execute')
               and not has_function_privilege('anon', 'public.order__fail_no_runner(uuid, jsonb)', 'execute')
               and has_function_privilege('service_role', 'public.order__fail_no_runner(uuid, jsonb)', 'execute')
          then ' — PASS' else ' — FAIL' end);
end $r1$;

select n, step, detail from r1_results order by n;
