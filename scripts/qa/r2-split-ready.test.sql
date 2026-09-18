-- R2 part three — the cancelled check is a sum the owner's split can fill.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000014_cancelled_check_is_a_sum_of_components.sql \
--     scripts/qa/r2-split-ready.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
-- The stall and rider credits below stand in for the rows the later split build
-- will write (`cancel-vendor:<order_id>`, `cancel-runner:<order_id>`); nothing
-- here builds that split.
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

create temp table if not exists r2s_results (n int generated always as identity, step text, detail text);

do $r2s$
declare
  v_o      public.orders%rowtype;
  v_owner  uuid;
  v_rider  uuid;
  v_first  uuid;
  v_paid   bigint;
  v_row    jsonb;
  v_c      jsonb;
  v_kept   bigint;
  v_n      int;
  v_failed int;
  v_err    text;
  v_det    text;
  r        record;
begin
  -- 0. Every delivered, cancelled and failed order balances after the reshape.
  v_n := 0; v_failed := 0; v_err := null;
  for r in
    select o.id, o.ref from public.orders o
     where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    begin
      perform public.order_settlement_check(r.id);
      v_n := v_n + 1;
    exception when others then
      v_failed := v_failed + 1;
      if v_err is null then v_err := r.ref || ': ' || sqlerrm; end if;
    end;
  end loop;
  insert into r2s_results(step, detail) values
    ('0 · order_settlement_check on every delivered, cancelled and failed order',
     'checked ' || v_n || ', failed ' || v_failed || coalesce(' first ' || v_err, '') ||
     case when v_failed = 0 then ' — PASS' else ' — FAIL' end);

  -- A kept row written by 013 reads the same after 014. (Since the cancel-split
  -- build, a kept row may sit beside real stall and rider shares; this step is
  -- about one from before it, so it picks an order with neither.)
  select o.* into v_o from public.orders o
    join public.platform_ledger pl on pl.idempotency_key = 'platform:retained:' || o.id::text
   where not exists (select 1 from public.wallet_transactions w
                      where w.idempotency_key in ('cancel-vendor:' || o.id::text, 'cancel-runner:' || o.id::text))
   order by o.cancelled_at desc limit 1;
  v_c := public.settle__components(v_o.id);
  insert into r2s_results(step, detail) values
    ('0 · components of kept order ' || v_o.ref,
     'paid ' || (v_c ->> 'paid_kobo') || ' = refunded ' || (v_c ->> 'refunded_kobo') || ' + platform ' || (v_c ->> 'platform_take_kobo') ||
     ' + stall ' || (v_c ->> 'cancel_vendor_kobo') || ' + rider ' || (v_c ->> 'cancel_runner_kobo') || ', balanced ' || (v_c ->> 'balanced') ||
     case when (v_c ->> 'balanced')::boolean and (v_c ->> 'cancel_vendor_kobo')::bigint = 0 and (v_c ->> 'cancel_runner_kobo')::bigint = 0
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 1. A cancel with the split's rows present: the writer keeps only the rest
  -- --------------------------------------------------------------------------
  select o.* into v_o from public.orders o
   where o.vendor_id is not null and o.total_kobo > 0 and o.status = 'disputed'
     and public.order__paid_kobo(o.id) = o.total_kobo
     and not exists (select 1 from public.wallet_transactions t where t.related_order_id = o.id and t.type in ('refund', 'tip'))
     and not exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
     and not public.order__was_settled(o.id)
   order by o.placed_at limit 1;
  select owner_id into v_owner from public.vendors where id = v_o.vendor_id;
  select user_id into v_rider from public.runners where coalesce(debt_kobo, 0) = 0 order by user_id limit 1;
  v_paid := public.order__paid_kobo(v_o.id);
  v_first := v_o.id;

  update public.orders set status = 'runner_accepted', runner_id = v_rider, delivered_at = null where id = v_o.id;

  -- What the later build would credit, before it calls the writer: 30,000 kobo of
  -- food to the stall (typed `earning`, the hardest case for double counting) and
  -- a 5,000 kobo trip fee to the rider.
  insert into public.wallet_transactions (wallet_id, type, direction, status, amount_kobo, balance_after,
                                          related_order_id, note, idempotency_key)
  values (v_owner, 'earning', '+', 'completed', 30000, 0, v_o.id, 'split stand-in: stall', 'cancel-vendor:' || v_o.id::text),
         (v_rider, 'earning', '+', 'completed', 5000, 0, v_o.id, 'split stand-in: rider', 'cancel-runner:' || v_o.id::text);

  -- Cancel-split build (20260917000011) changed what this step expects. The
  -- split is built now: the cancel writes these two rows itself, from
  -- `order__cancel_split`, and then asserts Errand's kept row equals the split's
  -- platform share. Stand-in rows that already hold the keys with other amounts
  -- are rows the split did not write, so the cancel refuses the order with
  -- `cancel_split_mismatch` and rolls back rather than keep the wrong amount.
  -- (The writer and the components still read both keys exactly as 014 shaped
  -- them; split-cancel.test.sql and cancel-split.mjs prove the real rows.)
  perform set_config('request.jwt.claims', json_build_object('sub', v_o.customer_id::text, 'role', 'authenticated')::text, true);
  begin
    v_row := public.customer_cancel_order(v_o.id, 'changed_mind');
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_det = pg_exception_detail;
  end;
  perform set_config('request.jwt.claims', '', true);

  select signed_kobo into v_kept from public.platform_ledger where idempotency_key = 'platform:retained:' || v_o.id::text;
  v_c := public.settle__components(v_o.id);
  insert into r2s_results(step, detail) values
    ('1 · cancel at runner_accepted on ' || v_o.ref || ' with stand-in stall 30,000 and rider 5,000 already under the split''s keys',
     'raised ' || v_err || ': ' || coalesce(v_det, '') || '; kept ' || coalesce(v_kept::text, 'none') ||
     ', status ' || (select status::text from public.orders where id = v_o.id) ||
     ' (vendor_net ' || (v_c ->> 'vendor_net_kobo') || ', runner_net ' || (v_c ->> 'runner_net_kobo') ||
     ', cancel_vendor ' || (v_c ->> 'cancel_vendor_kobo') || ', cancel_runner ' || (v_c ->> 'cancel_runner_kobo') || ')' ||
     case when v_err = 'cancel_split_mismatch' and v_kept is null
               and (select status from public.orders where id = v_o.id) = 'runner_accepted'
               and (v_c ->> 'vendor_net_kobo')::bigint = 0 and (v_c ->> 'runner_net_kobo')::bigint = 0
               and (v_c ->> 'cancel_vendor_kobo')::bigint = 30000 and (v_c ->> 'cancel_runner_kobo')::bigint = 5000
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 2. A stall credit the platform row was not reduced for is money counted
  --    twice, and the check says so in the sum's own words
  -- --------------------------------------------------------------------------
  select o.* into v_o from public.orders o
    join public.platform_ledger pl on pl.idempotency_key = 'platform:retained:' || o.id::text
   where o.vendor_id is not null and o.id <> v_first
     -- one from before the cancel-split build: no real stall share yet
     and not exists (select 1 from public.wallet_transactions w
                      where w.idempotency_key = 'cancel-vendor:' || o.id::text)
   order by o.cancelled_at desc limit 1;
  select owner_id into v_owner from public.vendors where id = v_o.vendor_id;
  insert into public.wallet_transactions (wallet_id, type, direction, status, amount_kobo, balance_after,
                                          related_order_id, note, idempotency_key)
  values (v_owner, 'earning', '+', 'completed', 2500, 0, v_o.id, 'split stand-in, not netted', 'cancel-vendor:' || v_o.id::text);
  begin
    perform public.order_settlement_check(v_o.id);
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_det = pg_exception_detail;
  end;
  insert into r2s_results(step, detail) values
    ('2 · a 2,500 stall credit on ' || v_o.ref || ' with its kept row left as it was',
     'raised ' || v_err || ': ' || coalesce(v_det, '') ||
     case when v_err = 'settlement_imbalance' and v_det like '%paid to the stall 2500%' then ' — PASS' else ' — FAIL' end);
end $r2s$;

select n, step, detail from r2s_results order by n;
