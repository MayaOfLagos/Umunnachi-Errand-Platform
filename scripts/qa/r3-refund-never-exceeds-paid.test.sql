-- R3 — a refund never exceeds what was paid through Errand.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000010_a_refund_never_exceeds_what_was_paid.sql \
--     scripts/qa/r3-refund-never-exceeds-paid.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`,
-- which supplies the `begin` and the `rollback`. The JWT is set per call with
-- `request.jwt.claims`, so `auth.uid()` is the real admin, customer or owner;
-- grants are NOT exercised here (superuser) -- the REST proofs do that.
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

create temp table if not exists r3_results (n int generated always as identity, step text, detail text);

create or replace function pg_temp.r3_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.r3_refunds(_order uuid) returns bigint language sql as $$
  select coalesce(sum(amount_kobo), 0)::bigint from public.wallet_transactions
   where related_order_id = _order and type = 'refund' and status = 'completed';
$$;

create or replace function pg_temp.r3_rows(_order uuid) returns int language sql as $$
  select count(*)::int from public.wallet_transactions
   where related_order_id = _order and type = 'refund' and status = 'completed';
$$;

do $r3$
declare
  v_admin  uuid;
  v_owner  uuid;
  v_o      public.orders%rowtype;
  v_ids    uuid[];
  v_err    text;
  v_det    text;
  v_row    jsonb;
  v_paid   bigint;
  v_n0     int;
  v_n1     int;
  v_r      bigint;
  v_st     text;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;

  -- --------------------------------------------------------------------------
  -- 1. admin_issue_refund on an order nobody paid for -> order_not_paid
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders where ref = 'E14566';
  v_n0 := pg_temp.r3_rows(v_o.id);
  perform pg_temp.r3_as(v_admin);
  begin
    perform public.admin_issue_refund(v_o.id, 1000, 'R3 probe');
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_det = pg_exception_detail;
  end;
  perform pg_temp.r3_as(null);
  v_n1 := pg_temp.r3_rows(v_o.id);
  insert into r3_results(step, detail) values
    ('1 · admin_issue_refund on unpaid ' || v_o.ref || ' (paid ' || public.order__paid_kobo(v_o.id) || ')',
     'raised ' || v_err || ' detail=' || coalesce(v_det, '') || ', refund rows ' || v_n0 || '->' || v_n1 ||
     case when v_err = 'order_not_paid' and v_n0 = v_n1 then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 2. The seam itself refuses, whoever calls it
  -- --------------------------------------------------------------------------
  begin
    perform public.admin__refund_to_wallet(v_o.id, 1000, 'R3 seam probe', '{}'::jsonb);
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_det = pg_exception_detail;
  end;
  insert into r3_results(step, detail) values
    ('2 · admin__refund_to_wallet on unpaid ' || v_o.ref,
     'raised ' || v_err || ' (' || coalesce(v_det, '') || ')' ||
     case when v_err = 'refund_exceeds_paid' and pg_temp.r3_rows(v_o.id) = v_n0 then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 3. admin_issue_refund caps at paid, not total; a repeat writes once
  -- --------------------------------------------------------------------------
  -- E14672: a custom errand paid by card (captured by the webhook), no refund yet.
  select * into v_o from public.orders where ref = 'E14672';
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r3_as(v_admin);
  begin
    perform public.admin_issue_refund(v_o.id, v_paid + 1, 'R3 over');
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_det = pg_exception_detail;
  end;
  perform public.admin_issue_refund(v_o.id, 1000, 'R3 twice');
  perform public.admin_issue_refund(v_o.id, 1000, 'R3 twice');
  perform pg_temp.r3_as(null);
  select status::text into v_st from public.payment_intents where order_id = v_o.id and provider = 'paystack';
  insert into r3_results(step, detail) values
    ('3 · admin_issue_refund on card-paid ' || v_o.ref || ' (paid ' || v_paid || ')',
     'paid+1 raised "' || v_err || '" detail=' || coalesce(v_det, '') ||
     '; 1,000 twice -> ' || pg_temp.r3_rows(v_o.id) || ' row(s), ' || pg_temp.r3_refunds(v_o.id) || ' kobo, intent ' || v_st ||
     case when v_err = 'Refund exceeds the remaining refundable amount' and v_det = v_paid::text
               and pg_temp.r3_rows(v_o.id) = 1 and pg_temp.r3_refunds(v_o.id) = 1000
               and v_st = 'partially_refunded'
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- Fixtures for 4-8: paid vendor orders with no refund, no ledger row, moved to
  -- the stage each path needs, inside this rolled-back transaction.
  -- --------------------------------------------------------------------------
  -- The seeded disputed orders that never settled are the only paid stall orders
  -- with no refund, no tip and no ledger row that no live flow is holding.
  select array_agg(id) into v_ids from (
    select o.id from public.orders o
     where o.vendor_id is not null and o.total_kobo > 0 and o.status = 'disputed'
       and public.order__paid_kobo(o.id) = o.total_kobo
       and not exists (select 1 from public.wallet_transactions t where t.related_order_id = o.id and t.type in ('refund', 'tip'))
       and not exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
       and not public.order__was_settled(o.id)
     order by o.placed_at limit 5) x;

  if coalesce(cardinality(v_ids), 0) < 5 then
    insert into r3_results(step, detail) values ('fixtures', 'only ' || coalesce(cardinality(v_ids), 0) || ' clean paid orders — FAIL');
  end if;

  -- 4. customer_cancel_order at vendor_pending (policy 100%) after a 1,000 refund
  update public.orders set status = 'vendor_pending', runner_id = null, delivered_at = null where id = v_ids[1];
  select * into v_o from public.orders where id = v_ids[1];
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r3_as(v_admin);
  perform public.admin_issue_refund(v_o.id, 1000, 'R3 partial before cancel');
  perform pg_temp.r3_as(v_o.customer_id);
  v_row := public.customer_cancel_order(v_o.id, 'changed_mind');
  perform pg_temp.r3_as(null);
  insert into r3_results(step, detail) values
    ('4 · customer_cancel_order 100% on ' || v_o.ref || ' after a 1,000 refund (paid ' || v_paid || ')',
     'refund_kobo=' || (v_row ->> 'refund_kobo') || ', refunds total ' || pg_temp.r3_refunds(v_o.id) ||
     case when (v_row ->> 'refund_kobo')::bigint = v_paid - 1000 and pg_temp.r3_refunds(v_o.id) = v_paid
          then ' — PASS' else ' — FAIL' end);

  -- 5. admin_cancel_order with a 100% override, same shape
  update public.orders set status = 'preparing', runner_id = null, delivered_at = null where id = v_ids[2];
  select * into v_o from public.orders where id = v_ids[2];
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r3_as(v_admin);
  perform public.admin_issue_refund(v_o.id, 1000, 'R3 partial before admin cancel');
  v_row := public.admin_cancel_order(v_o.id, 'R3 admin cancel', 100);
  perform pg_temp.r3_as(null);
  insert into r3_results(step, detail) values
    ('5 · admin_cancel_order 100% on ' || v_o.ref || ' after a 1,000 refund (paid ' || v_paid || ')',
     'status=' || (select status::text from public.orders where id = v_o.id) || ', refunds total ' || pg_temp.r3_refunds(v_o.id) ||
     case when pg_temp.r3_refunds(v_o.id) = v_paid then ' — PASS' else ' — FAIL' end);

  -- 6. vendor_respond_to_order decline, same shape
  update public.orders set status = 'vendor_pending', runner_id = null, delivered_at = null, placed_at = now() where id = v_ids[3];
  select * into v_o from public.orders where id = v_ids[3];
  select owner_id into v_owner from public.vendors where id = v_o.vendor_id;
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r3_as(v_admin);
  perform public.admin_issue_refund(v_o.id, 1000, 'R3 partial before decline');
  perform pg_temp.r3_as(v_owner);
  perform public.vendor_respond_to_order(v_o.id, 'decline', 'R3 out of gas');
  perform pg_temp.r3_as(null);
  insert into r3_results(step, detail) values
    ('6 · vendor_respond_to_order(decline) on ' || v_o.ref || ' after a 1,000 refund (paid ' || v_paid || ')',
     'status=' || (select status::text from public.orders where id = v_o.id) || ', refunds total ' || pg_temp.r3_refunds(v_o.id) ||
     case when pg_temp.r3_refunds(v_o.id) = v_paid then ' — PASS' else ' — FAIL' end);

  -- 7. orders_auto_decline_stale, same shape
  update public.orders set status = 'vendor_pending', runner_id = null, delivered_at = null,
                           placed_at = now() - interval '2 hours' where id = v_ids[4];
  select * into v_o from public.orders where id = v_ids[4];
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r3_as(v_admin);
  perform public.admin_issue_refund(v_o.id, 1000, 'R3 partial before auto-decline');
  perform pg_temp.r3_as(null);
  v_n0 := public.orders_auto_decline_stale();
  insert into r3_results(step, detail) values
    ('7 · orders_auto_decline_stale on ' || v_o.ref || ' after a 1,000 refund (paid ' || v_paid || ')',
     'declined ' || v_n0 || ', status=' || (select status::text from public.orders where id = v_o.id) ||
     ', refunds total ' || pg_temp.r3_refunds(v_o.id) ||
     case when pg_temp.r3_refunds(v_o.id) = v_paid
               and (select status from public.orders where id = v_o.id) = 'cancelled_by_vendor'
          then ' — PASS' else ' — FAIL' end);

  -- 8. vendor_reject_order, same shape
  update public.orders set status = 'vendor_accepted', runner_id = null, delivered_at = null where id = v_ids[5];
  select * into v_o from public.orders where id = v_ids[5];
  select owner_id into v_owner from public.vendors where id = v_o.vendor_id;
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r3_as(v_admin);
  perform public.admin_issue_refund(v_o.id, 1000, 'R3 partial before reject');
  perform pg_temp.r3_as(v_owner);
  v_row := public.vendor_reject_order(v_o.id, 'out_of_stock');
  perform pg_temp.r3_as(null);
  insert into r3_results(step, detail) values
    ('8 · vendor_reject_order on ' || v_o.ref || ' after a 1,000 refund (paid ' || v_paid || ')',
     'refund_kobo=' || (v_row ->> 'refund_kobo') || ', refunds total ' || pg_temp.r3_refunds(v_o.id) ||
     case when (v_row ->> 'refund_kobo')::bigint = v_paid - 1000 and pg_temp.r3_refunds(v_o.id) = v_paid
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 9-10. An order nobody paid for still cancels, with nothing refunded
  -- --------------------------------------------------------------------------
  -- E14593 and E14595: card orders whose payment failed. Moved to a live stage
  -- so they stand in for the cash order that cannot be placed while cash is off.
  select * into v_o from public.orders where ref = 'E14593';
  update public.orders set status = 'vendor_accepted', cancelled_at = null, cancel_reason = null where id = v_o.id;
  perform pg_temp.r3_as(v_o.customer_id);
  begin
    v_row := public.customer_cancel_order(v_o.id, 'changed_mind');
    v_err := 'ok';
  exception when others then
    get stacked diagnostics v_err = message_text;
  end;
  perform pg_temp.r3_as(null);
  insert into r3_results(step, detail) values
    ('9 · customer_cancel_order on unpaid ' || v_o.ref || ' at vendor_accepted',
     v_err || ', refund_kobo=' || coalesce(v_row ->> 'refund_kobo', '-') || ', refund rows ' || pg_temp.r3_rows(v_o.id) ||
     case when v_err = 'ok' and (v_row ->> 'refund_kobo')::bigint = 0 and pg_temp.r3_rows(v_o.id) = 0
          then ' — PASS' else ' — FAIL' end);

  select * into v_o from public.orders where ref = 'E14595';
  update public.orders set status = 'preparing', cancelled_at = null, cancel_reason = null where id = v_o.id;
  select owner_id into v_owner from public.vendors where id = v_o.vendor_id;
  perform pg_temp.r3_as(v_owner);
  begin
    v_row := public.vendor_reject_order(v_o.id, 'too_busy');
    v_err := 'ok';
  exception when others then
    get stacked diagnostics v_err = message_text;
  end;
  perform pg_temp.r3_as(null);
  insert into r3_results(step, detail) values
    ('10 · vendor_reject_order on unpaid ' || v_o.ref || ' at preparing (used to raise order_not_rejectable)',
     v_err || ', status=' || coalesce(v_row ->> 'status', '-') || ', refund_kobo=' || coalesce(v_row ->> 'refund_kobo', '-') ||
     ', refund rows ' || pg_temp.r3_rows(v_o.id) ||
     case when v_err = 'ok' and v_row ->> 'status' = 'cancelled_by_vendor' and (v_row ->> 'refund_kobo')::bigint = 0
               and pg_temp.r3_rows(v_o.id) = 0
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 11. admin_resolve_dispute(cancelled) cannot refund past what was paid
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders o
   where o.status = 'disputed' and not public.order__was_settled(o.id)
     and public.order__refundable_kobo(o.id) > 0
   order by o.placed_at limit 1;
  if v_o.id is null then
    insert into r3_results(step, detail) values ('11 · no unsettled disputed paid order', 'SKIPPED');
  else
    v_r := public.order__refundable_kobo(v_o.id);
    perform pg_temp.r3_as(v_admin);
    perform public.admin_resolve_dispute(v_o.id, 'cancelled', 'R3 dispute', v_o.total_kobo + 500000);
    perform pg_temp.r3_as(null);
    insert into r3_results(step, detail) values
      ('11 · admin_resolve_dispute(cancelled, total + 5,000) on ' || v_o.ref || ' (refundable ' || v_r || ')',
       'refundable after ' || public.order__refundable_kobo(v_o.id) || ', refunds total ' || pg_temp.r3_refunds(v_o.id) ||
       case when public.order__refundable_kobo(v_o.id) = 0
                 and pg_temp.r3_refunds(v_o.id) = public.order__paid_kobo(v_o.id)
            then ' — PASS' else ' — FAIL' end);
  end if;
end $r3$;

select n, step, detail from r3_results order by n;
