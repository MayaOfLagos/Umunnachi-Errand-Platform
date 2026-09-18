-- F4 — a refund only costs Errand margin on an order that earned some.
-- ============================================================================
-- Run it against the real linked project inside a rolled-back transaction:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260915000020_refund_costs_margin_only_when_earned.sql \
--     scripts/qa/f4-refund-margin.test.sql
--
-- Or, once the migration is applied, on its own:
--
--   node scripts/qa/migration-dry-run.mjs scripts/qa/f4-refund-margin.test.sql
--
-- Six assertions. It writes money and rolls it all back; nothing here may be
-- run outside `migration-dry-run.mjs`, which supplies the `begin` and the
-- `rollback`.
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

create temp table if not exists f4_results (n int generated always as identity, step text, detail text);

do $f4$
declare
  v_o        public.orders%rowtype;
  v_order_id uuid;
  v_runner   uuid;
  v_rows_b   int;
  v_rows_a   int;
  v_kobo     bigint;
  v_tx       jsonb;
  v_chk      jsonb;
  v_n        int;
begin
  -- --------------------------------------------------------------------------
  -- 0. The books after the backfill
  -- --------------------------------------------------------------------------
  select count(*), coalesce(sum(signed_kobo), 0) into v_rows_b, v_kobo
  from public.platform_ledger;
  insert into f4_results(step, detail)
  values ('0 · platform_ledger after F4', v_rows_b::text || ' rows, ' || v_kobo::text || ' kobo');

  -- Fix-second R2 (20260916000013) refines F4 on purpose, in two places, and
  -- both are excluded here: a refund on a cancelled order that already holds
  -- kept money (`cancellation_retained`) takes that money back off the ledger,
  -- and the 19 refunds of 1,000 kobo on orders nobody paid for were Errand's own
  -- money and are recorded as such (metadata backfill = 20260916000013). What F4
  -- forbids is unchanged: a refund row for a customer's own money returned on an
  -- order that earned and held nothing.
  select count(*) into v_n
  from public.platform_ledger pl join public.orders o on o.id = pl.related_order_id
  where pl.source = 'refund' and o.status <> 'delivered'
    and coalesce(pl.metadata ->> 'backfill', '') <> '20260916000013'
    and not exists (select 1 from public.platform_ledger k
                     where k.related_order_id = o.id and k.source = 'cancellation_retained');
  insert into f4_results(step, detail)
  values ('0 · refund rows on orders that never delivered',
          v_n::text || (case when v_n = 0 then ' — PASS' else ' — FAIL' end));

  -- --------------------------------------------------------------------------
  -- 1. A refund on an order that earned nothing writes NO ledger row
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders o
   where o.status = 'vendor_pending'
     and o.total_kobo > 0
     and exists (select 1 from public.wallet_transactions t
                  where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
   limit 1;
  if v_o.id is null then
    insert into f4_results(step, detail) values ('1 · no paid vendor_pending order to probe', 'SKIPPED');
  else
    select count(*) into v_rows_b from public.platform_ledger where related_order_id = v_o.id;
    v_tx := public.admin__refund_to_wallet(v_o.id, 1000, 'F4 probe — undelivered',
                                           jsonb_build_object('idem_key', 'f4-probe-undelivered'));
    select count(*) into v_rows_a from public.platform_ledger where related_order_id = v_o.id;
    insert into f4_results(step, detail)
    values ('1 · refund ' || v_o.ref || ' (' || v_o.status::text || ')',
            'wallet row ' || (case when (v_tx ->> 'id') is not null then 'written' else 'MISSING' end) ||
            ', ledger rows ' || v_rows_b::text || ' -> ' || v_rows_a::text ||
            (case when v_rows_a = v_rows_b then ' — PASS (no ledger row)' else ' — FAIL' end));
  end if;

  -- --------------------------------------------------------------------------
  -- 2. A refund on a delivered order still writes one, and it still balances
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders o
   where o.status = 'delivered'
     and exists (select 1 from public.platform_ledger pl
                  where pl.related_order_id = o.id and pl.signed_kobo > 0)
     and not exists (select 1 from public.wallet_transactions t
                      where t.related_order_id = o.id and t.type = 'refund')
   order by o.delivered_at desc
   limit 1;
  if v_o.id is null then
    insert into f4_results(step, detail) values ('2 · no clean delivered order to probe', 'SKIPPED');
  else
    select count(*) into v_rows_b from public.platform_ledger
     where related_order_id = v_o.id and source = 'refund';
    v_tx := public.admin__refund_to_wallet(v_o.id, 1000, 'F4 probe — delivered',
                                           jsonb_build_object('idem_key', 'f4-probe-delivered'));
    select count(*) into v_rows_a from public.platform_ledger
     where related_order_id = v_o.id and source = 'refund';
    v_chk := public.order_settlement_check(v_o.id);   -- raises unless it balances
    insert into f4_results(step, detail)
    values ('2 · refund ' || v_o.ref || ' (delivered)',
            'refund ledger rows ' || v_rows_b::text || ' -> ' || v_rows_a::text ||
            ', balanced=' || coalesce(v_chk ->> 'balanced', 'null') ||
            ', drift=' || coalesce(v_chk ->> 'drift_kobo', 'null') ||
            (case when v_rows_a = v_rows_b + 1 and (v_chk ->> 'balanced') = 'true'
                  then ' — PASS' else ' — FAIL' end));
  end if;

  -- --------------------------------------------------------------------------
  -- 3-5. Refund, then deliver. The path `admin_issue_refund` opens.
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders o
   where o.status in ('picked_up', 'en_route')
     and o.runner_id is not null
     and o.total_kobo > 0
     and exists (select 1 from public.wallet_transactions t
                  where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
   limit 1;

  if v_o.id is null then
    insert into f4_results(step, detail)
    values ('3 · no paid in-flight order to run refund-then-deliver on', 'SKIPPED');
  else
    v_order_id := v_o.id;
    v_runner   := v_o.runner_id;

    -- The OTP is a bcrypt hash we cannot reverse. Removing it inside a
    -- transaction that rolls back is the only way to drive the real RPC.
    update public.orders set delivery_otp_hash = null where id = v_order_id;

    select count(*) into v_rows_b from public.platform_ledger
     where related_order_id = v_order_id and source = 'refund';

    v_tx := public.admin__refund_to_wallet(v_order_id, 2500, 'F4 probe — refund before delivery',
                                           jsonb_build_object('idem_key', 'f4-probe-predelivery'));

    select count(*) into v_rows_a from public.platform_ledger
     where related_order_id = v_order_id and source = 'refund';
    insert into f4_results(step, detail)
    values ('3 · refund ' || v_o.ref || ' at ' || v_o.status::text || ' (before delivery)',
            'refund ledger rows ' || v_rows_b::text || ' -> ' || v_rows_a::text ||
            (case when v_rows_a = v_rows_b then ' — PASS (deferred)' else ' — FAIL' end));

    -- Now the rider delivers it, as the rider.
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_runner::text, 'role', 'authenticated')::text, true);

    v_tx := public.runner_confirm_delivery(v_order_id, null, v_runner::text || '/f4-proof.jpg');

    perform set_config('request.jwt.claims', '', true);

    select count(*) into v_rows_a from public.platform_ledger
     where related_order_id = v_order_id and source = 'refund';
    v_chk := public.order_settlement_check(v_order_id);

    insert into f4_results(step, detail)
    values ('4 · runner_confirm_delivery ' || v_o.ref || ' (as the rider)',
            'status=' || coalesce(v_tx ->> 'status', 'null') ||
            ', refund ledger rows now ' || v_rows_a::text ||
            ', balanced=' || coalesce(v_chk ->> 'balanced', 'null') ||
            ', drift=' || coalesce(v_chk ->> 'drift_kobo', 'null') ||
            ', refunded_kobo=' || coalesce(v_chk ->> 'refunded_kobo', 'null') ||
            (case when v_rows_a = v_rows_b + 1 and (v_chk ->> 'balanced') = 'true'
                  then ' — PASS' else ' — FAIL' end));

    -- Second run changes nothing.
    v_tx := public.settle__deferred_refunds(v_order_id);
    select count(*) into v_rows_b from public.platform_ledger
     where related_order_id = v_order_id and source = 'refund';
    insert into f4_results(step, detail)
    values ('5 · settle__deferred_refunds again',
            'returned ' || v_tx::text || ', refund ledger rows ' || v_rows_b::text ||
            (case when v_rows_b = v_rows_a then ' — PASS (no change)' else ' — FAIL' end));
  end if;
end $f4$;

select step, detail from f4_results order by n;
