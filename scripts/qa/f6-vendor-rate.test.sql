-- F6 — settlement charges the rate the stall's billing page shows.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260915000023_settlement_charges_the_rate_we_sell.sql \
--     scripts/qa/f6-vendor-rate.test.sql
--
-- Arithmetic and access, inside a rolled-back transaction. The END-TO-END proof
-- -- a real delivery settled by a real rider's JWT through PostgREST -- is
-- `scripts/qa/f6-vendor-rate.mjs`, and it is the one that matters: this file
-- runs as the superuser, where every grant is a no-op.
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

create temp table if not exists f6_results (n int generated always as identity, step text, detail text);

-- ----------------------------------------------------------------------------
-- 1. The rate every stall resolves to, and the two readers agreeing
-- ----------------------------------------------------------------------------
do $f6a$
declare
  r        record;
  v_rate   numeric;
  v_source text;
  v_res    numeric;
begin
  for r in select v.id, v.name, v.owner_id from public.vendors v order by v.name loop
    select f.fee_pct, f.fee_source into v_rate, v_source from public.vendor__fee_pct(r.id) f;

    -- the public resolver, read as the stall's own owner
    perform set_config('request.jwt.claims',
      json_build_object('sub', r.owner_id::text, 'role', 'authenticated')::text, true);
    select b.fee_pct into v_res from public.vendor_billing_resolve(r.id) b;
    perform set_config('request.jwt.claims', '', true);

    insert into f6_results(step, detail)
    values ('1 · ' || r.name,
            'vendor__fee_pct=' || v_rate::text || ' (' || v_source || ')' ||
            ', vendor_billing_resolve as the owner=' || coalesce(v_res::text, 'NO ROW') ||
            (case when v_res is not distinct from v_rate then ' — PASS' else ' — FAIL' end));
  end loop;
end $f6a$;

-- ----------------------------------------------------------------------------
-- 2. The access trap the plan predicted
-- ----------------------------------------------------------------------------
-- Settlement runs as the RUNNER. Read `vendor_billing_resolve` with a rider's
-- uid and it returns nothing at all -- which is why settlement must never call
-- it, and why a test written as an admin would have passed while the bug was
-- live.
do $f6b$
declare
  v_rider  uuid;
  v_vendor public.vendors%rowtype;
  v_n      int;
  v_rate   numeric;
  v_source text;
begin
  select r.user_id into v_rider from public.runners r limit 1;
  select * into v_vendor from public.vendors v where v.name = 'Chef Obinna''s Grill';
  if v_vendor.id is null then select * into v_vendor from public.vendors limit 1; end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);

  select count(*) into v_n from public.vendor_billing_resolve(v_vendor.id);
  select f.fee_pct, f.fee_source into v_rate, v_source from public.vendor__fee_pct(v_vendor.id) f;

  perform set_config('request.jwt.claims', '', true);

  insert into f6_results(step, detail)
  values ('2 · as a rider, ' || v_vendor.name,
          'vendor_billing_resolve rows=' || v_n::text ||
          ', vendor__fee_pct=' || coalesce(v_rate::text, 'null') || ' (' || coalesce(v_source, 'null') || ')' ||
          (case when v_n = 0 and v_rate is not null then ' — PASS (resolver blind, internal sees it)' else ' — FAIL' end));
end $f6b$;

-- ----------------------------------------------------------------------------
-- 3-4. Two real deliveries, driven as the rider
-- ----------------------------------------------------------------------------
-- Two in-flight orders are pointed at the two stalls that matter -- one on
-- `pro` (5%) and Eke Market Fresh (`exempt`, 0%) -- and delivered through the
-- real `runner_confirm_delivery` with the rider's uid in the JWT claims. The
-- assertion is on the ledger row, the wallet note, the `delivered` event
-- payload and the settlement check.
do $f6c$
declare
  v_target   record;
  v_o        public.orders%rowtype;
  v_rate     numeric;
  v_source   text;
  v_expect   bigint;
  v_got      bigint;
  v_note     text;
  v_payload  jsonb;
  v_chk      jsonb;
  v_res      jsonb;
  v_ids      uuid[];
  v_i        int := 0;
begin
  -- Any order with a rider on it can be put back in flight for this proof.
  select array_agg(id) into v_ids from (
    select o.id from public.orders o
     where o.runner_id is not null and o.total_kobo > 0 and o.subtotal_kobo > 0
       and o.type = 'vendor_order'
       and o.status <> 'delivered'
     order by o.placed_at desc
     limit 2) x;

  if coalesce(array_length(v_ids, 1), 0) < 2 then
    insert into f6_results(step, detail) values ('3 · not enough orders with a rider', 'SKIPPED');
    return;
  end if;

  for v_target in
    select v.id, v.name from public.vendors v
     where v.name in ('Chef Obinna''s Grill', 'Eke Market Fresh')
     order by v.name
  loop
    v_i := v_i + 1;
    select * into v_o from public.orders where id = v_ids[v_i];

    -- Point the order at this stall and put it back in the rider's hands.
    update public.orders
       set vendor_id = v_target.id, status = 'picked_up',
           delivery_otp_hash = null, delivered_at = null
     where id = v_o.id;
    delete from public.platform_ledger where related_order_id = v_o.id;
    delete from public.wallet_transactions
     where related_order_id = v_o.id
       and idempotency_key in ('vendor-earning:'       || v_o.id::text,
                               'runner-fee:'           || v_o.id::text,
                               'runner-tip:'           || v_o.id::text,
                               'errand-reimbursement:' || v_o.id::text,
                               'errand-change:'        || v_o.id::text);
    select * into v_o from public.orders where id = v_o.id;

    select f.fee_pct, f.fee_source into v_rate, v_source from public.vendor__fee_pct(v_target.id) f;
    v_expect := round(coalesce(v_o.subtotal_kobo, 0) * v_rate / 100.0)::bigint;

    perform set_config('request.jwt.claims',
      json_build_object('sub', v_o.runner_id::text, 'role', 'authenticated')::text, true);
    v_res := public.runner_confirm_delivery(v_o.id, null, v_o.runner_id::text || '/f6-proof.jpg');
    perform set_config('request.jwt.claims', '', true);

    select coalesce(sum(pl.signed_kobo), 0) into v_got from public.platform_ledger pl
     where pl.related_order_id = v_o.id and pl.source = 'vendor_commission';

    select wt.note into v_note from public.wallet_transactions wt
     where wt.idempotency_key = 'vendor-earning:' || v_o.id::text;

    select e.payload into v_payload from public.order_events e
     where e.order_id = v_o.id and e.type = 'delivered' order by e.created_at desc limit 1;

    v_chk := public.order_settlement_check(v_o.id);

    insert into f6_results(step, detail)
    values ('3 · ' || v_target.name || ' / ' || v_o.ref || ' settled as the rider',
            'subtotal=' || coalesce(v_o.subtotal_kobo, 0)::text ||
            ' rate=' || v_rate::text || '% (' || v_source || ')' ||
            ' expected commission=' || v_expect::text ||
            ' ledger vendor_commission=' || v_got::text ||
            (case when v_got = v_expect then ' — PASS' else ' — FAIL' end));

    insert into f6_results(step, detail)
    values ('4 · ' || v_target.name || ' / ' || v_o.ref || ' provenance',
            'event fee_pct=' || coalesce(v_payload ->> 'fee_pct', 'MISSING') ||
            ' fee_source=' || coalesce(v_payload ->> 'fee_source', 'MISSING') ||
            ' | wallet note=' || coalesce(v_note, 'NONE') ||
            ' | balanced=' || coalesce(v_chk ->> 'balanced', 'null') ||
            ' drift=' || coalesce(v_chk ->> 'drift_kobo', 'null') ||
            (case when (v_payload ->> 'fee_source') = v_source
                   and (v_payload ->> 'fee_pct') is not null
                   and (v_chk ->> 'balanced') = 'true'
                  then ' — PASS' else ' — FAIL' end));
  end loop;
end $f6c$;

select step, detail from f6_results order by n;
