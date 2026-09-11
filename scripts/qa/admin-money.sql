-- Assertions for 20260911000007_admin_money.sql
--
--   node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000007_admin_money.sql scripts/qa/admin-money.sql
--
-- Runs inside the dry-run harness's transaction and leaves nothing behind. The
-- harness connects as a superuser, so every `revoke` is invisible to it — the
-- grant probes in §9 switch role deliberately.
--
-- Nothing here commits. Do not add `begin`, `commit` or `rollback`.

-- The harness prints the rows of the last statement, and `raise notice` does not
-- survive the Management API. Anything worth quoting in a report is written here.
create temp table qa_note (seq serial primary key, step text, detail text);

do $assert$
declare
  v_admin   uuid;
  v_runner  uuid;
  v_runner2 uuid;
  v_order   uuid;
  v_plan_r  uuid;
  v_plan_v  uuid;
  v_j       jsonb;
  v_n       bigint;
  v_m       bigint;
  v_p1      numeric;
  v_p2      numeric;
  v_t       text;
  v_grade   text;
  v_pass    int := 0;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;
  select r.user_id into v_runner from public.runners r
    join public.orders o on o.runner_id = r.user_id and o.status = 'delivered'
    group by r.user_id order by count(*) desc limit 1;
  select r.user_id into v_runner2 from public.runners r where r.user_id <> v_runner limit 1;
  select o.id into v_order from public.orders o where o.status = 'delivered' order by o.delivered_at desc limit 1;
  select p.id into v_plan_r from public.subscription_plans p where p.audience = 'runner' and p.code = 'runner_plus';
  select p.id into v_plan_v from public.subscription_plans p where p.audience = 'vendor' limit 1;

  if v_admin is null or v_runner is null or v_order is null or v_plan_r is null or v_plan_v is null then
    raise exception 'fixtures missing: admin=% runner=% order=% runner_plan=% vendor_plan=%',
      v_admin, v_runner, v_order, v_plan_r, v_plan_v;
  end if;

  -- Everything below runs with the admin's uid in the JWT claim, because every
  -- view and function here is gated on has_role(auth.uid(), 'admin').
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- 1 ────────────────────────────────────────────────────────────────────────
  -- Gross value and earnings are different numbers, and earnings are the
  -- smaller one. If this ever fails, GMV has been wired into the earnings
  -- column — the exact mistake this slice exists to end.
  select gmv_all_time_kobo, earnings_all_time_kobo into v_n, v_m from public.admin_money_kpis;
  if v_n is null or v_m is null then raise exception '1 FAIL: admin_money_kpis returned nothing'; end if;
  if v_n = v_m then raise exception '1 FAIL: gmv = earnings (% = %)', v_n, v_m; end if;
  if v_m >= v_n then raise exception '1 FAIL: earnings % >= gmv %', v_m, v_n; end if;
  raise notice '1 OK  gmv=% earnings=% ratio=%x', v_n, v_m, round(v_n::numeric / nullif(v_m, 0), 1);
  insert into qa_note(step, detail) values ('1 gross vs earnings', format('GMV %s kobo vs earnings %s kobo — %sx', v_n, v_m, round(v_n::numeric / nullif(v_m, 0), 1)));
  v_pass := v_pass + 1;

  -- 2 ────────────────────────────────────────────────────────────────────────
  -- The earnings figure agrees with Obiora's per-source recon exactly. Two
  -- views disagreeing about the platform's income is the failure that would
  -- make every screen here untrustworthy.
  select coalesce(sum(net_kobo), 0) into v_n from public.admin_platform_ledger_recon;
  select earnings_all_time_kobo into v_m from public.admin_money_kpis;
  if v_n <> v_m then raise exception '2 FAIL: recon % <> kpis %', v_n, v_m; end if;
  raise notice '2 OK  admin_money_kpis agrees with admin_platform_ledger_recon (%)', v_n;
  insert into qa_note(step, detail) values ('2 kpis = recon', format('%s kobo, both views', v_n));
  v_pass := v_pass + 1;

  -- 3 ────────────────────────────────────────────────────────────────────────
  -- The daily series is 90 rows, zero-filled, and its per-source columns sum
  -- to its own earnings column on every single day.
  select count(*) into v_n from public.admin_platform_earnings_daily;
  if v_n <> 90 then raise exception '3 FAIL: expected 90 days, got %', v_n; end if;
  select count(*) into v_n from public.admin_platform_earnings_daily
   where earnings_kobo <> vendor_commission_kobo + service_fee_kobo + runner_commission_kobo
                        + runner_subscription_kobo + vendor_subscription_kobo
                        + runner_payout_fee_kobo + runner_incentive_kobo
                        + refund_kobo + adjustment_kobo;
  if v_n <> 0 then raise exception '3 FAIL: % days where the source columns do not sum to earnings_kobo', v_n; end if;
  raise notice '3 OK  90 zero-filled days, source columns sum to earnings on every one';
  v_pass := v_pass + 1;

  -- 4 ────────────────────────────────────────────────────────────────────────
  -- The distance bands cover every delivered trip exactly once and match the
  -- bands find_dispatch_candidates ranks on (contract §5).
  select sum(trips) into v_n from public.admin_runner_commission_by_band;
  select count(*) into v_m from public.orders where status = 'delivered' and runner_id is not null;
  if v_n <> v_m then raise exception '4 FAIL: bands cover % trips, % delivered', v_n, v_m; end if;
  select count(*) into v_n from public.admin_runner_commission_by_band;
  if v_n <> 6 then raise exception '4 FAIL: expected 6 bands, got %', v_n; end if;
  raise notice '4 OK  6 bands covering all % delivered trips', v_m;
  insert into qa_note(step, detail) values ('4 distance bands', format('6 bands covering %s delivered trips', v_m));
  v_pass := v_pass + 1;

  -- 5 ────────────────────────────────────────────────────────────────────────
  -- Pre-mortem 5.2, asserted rather than asserted-about. The modelled take rate
  -- can never RISE with distance: the cap is a ceiling, so a longer trip either
  -- pays the same percentage or a smaller one. An inversion means the band
  -- arithmetic is wrong.
  --
  -- On today's data it is flat at the full rate in every band, and that is the
  -- finding rather than a failure: the cap binds above a ₦2,000 fee and the
  -- longest trip Errand has ever delivered paid ₦1,300, so the ₦200 cap has
  -- never cost the platform a kobo. cap_binds_above_fee_kobo is on the view so
  -- the page can say that out loud instead of showing a flat line.
  select count(*) into v_n
  from (
    select modelled_take_pct,
           lag(modelled_take_pct) over (order by band) as prev
    from public.admin_runner_commission_by_band where trips > 0
  ) x
  where prev is not null and modelled_take_pct > prev;
  if v_n <> 0 then raise exception '5 FAIL: the modelled take rises with distance in % band(s)', v_n; end if;
  select modelled_take_pct into v_p1 from public.admin_runner_commission_by_band
   where trips > 0 order by band asc limit 1;
  select modelled_take_pct, max_runner_fee_kobo, cap_binds_above_fee_kobo into v_p2, v_m, v_n
    from public.admin_runner_commission_by_band where trips > 0 order by band desc limit 1;
  raise notice '5 OK  modelled take never rises with distance: nearest %%%, furthest %%%', v_p1, v_p2;
  insert into qa_note(step, detail) values ('5 the cap, visible', format('modelled take nearest band %s%%, furthest %s%% — the cap binds above a %s kobo fee and the furthest band''s biggest fee is %s kobo', v_p1, v_p2, v_n, v_m));
  v_pass := v_pass + 1;

  -- 6 ────────────────────────────────────────────────────────────────────────
  -- Per-runner and per-vendor contribution add up to no more than the whole.
  select coalesce(sum(net_kobo), 0) into v_n from public.admin_platform_earnings_by_runner;
  select coalesce(sum(net_kobo), 0) into v_m from public.admin_platform_earnings_by_vendor;
  select earnings_all_time_kobo into v_t from public.admin_money_kpis;
  if v_n + v_m > v_t::bigint then
    raise exception '6 FAIL: runner % + vendor % exceeds total %', v_n, v_m, v_t;
  end if;
  raise notice '6 OK  contribution views: runners %, vendors %, total %', v_n, v_m, v_t;
  v_pass := v_pass + 1;

  -- 7 ────────────────────────────────────────────────────────────────────────
  -- admin_runner_money returns every rider, and its effective_grade is
  -- runner_effective_grade — the grade dispatch ranks on, not runners.grade.
  select count(*) into v_n from public.admin_runner_money;
  select count(*) into v_m from public.runners;
  if v_n <> v_m then raise exception '7 FAIL: % rows for % runners', v_n, v_m; end if;
  select count(*) into v_n from public.admin_runner_money m
   where m.effective_grade is distinct from public.runner_effective_grade(m.runner_id);
  if v_n <> 0 then raise exception '7 FAIL: % rows disagree with runner_effective_grade', v_n; end if;
  raise notice '7 OK  admin_runner_money: % riders, effective_grade matches dispatch', v_m;
  v_pass := v_pass + 1;

  -- 7b ───────────────────────────────────────────────────────────────────────
  -- It agrees with Chidi's resolver on the rate and the cap for every rider.
  -- Amaka's read model and Chidi's settlement resolver disagreeing is the one
  -- bug that would show an admin one rate and charge the rider another.
  select count(*) into v_n
  from public.admin_runner_money m
  cross join lateral public.runner_commission_resolve(m.runner_id) c
  where m.fee_pct is distinct from c.rate_pct
     or m.cap_kobo is distinct from c.cap_kobo;
  if v_n <> 0 then raise exception '7b FAIL: % riders where the console rate <> the settlement rate', v_n; end if;
  raise notice '7b OK  console rate and cap match runner_commission_resolve for every rider';
  v_pass := v_pass + 1;

  -- 8 ────────────────────────────────────────────────────────────────────────
  -- The order money trail: every row, and the check shown passing.
  v_j := public.admin_order_money_trail(v_order);
  if not coalesce((v_j -> 'check' ->> 'balanced')::boolean, false) then
    raise exception '8 FAIL: settlement check not balanced on %: %', v_order, v_j -> 'check';
  end if;
  select count(*) into v_n from public.wallet_transactions where related_order_id = v_order;
  if jsonb_array_length(v_j -> 'wallet_rows') <> v_n then
    raise exception '8 FAIL: % wallet rows in the trail, % in the table',
      jsonb_array_length(v_j -> 'wallet_rows'), v_n;
  end if;
  select count(*) into v_n from public.platform_ledger where related_order_id = v_order;
  if jsonb_array_length(v_j -> 'platform_rows') <> v_n then
    raise exception '8 FAIL: % platform rows in the trail, % in the table',
      jsonb_array_length(v_j -> 'platform_rows'), v_n;
  end if;
  raise notice '8 OK  money trail for %: % wallet + % platform + % debt rows, check balanced',
    v_j -> 'order' ->> 'ref',
    jsonb_array_length(v_j -> 'wallet_rows'),
    jsonb_array_length(v_j -> 'platform_rows'),
    jsonb_array_length(v_j -> 'debt_rows');
  insert into qa_note(step, detail) values ('8 order money trail', format('%s: %s wallet + %s platform + %s debt rows, check balanced', v_j -> 'order' ->> 'ref', jsonb_array_length(v_j -> 'wallet_rows'), jsonb_array_length(v_j -> 'platform_rows'), jsonb_array_length(v_j -> 'debt_rows')));
  v_pass := v_pass + 1;

  -- 8b ───────────────────────────────────────────────────────────────────────
  -- A cancelled order does not raise; it reports.
  select o.id into v_order from public.orders o where o.status <> 'delivered' limit 1;
  if v_order is not null then
    v_j := public.admin_order_money_trail(v_order);
    if v_j -> 'check' is null then raise exception '8b FAIL: no check block for a non-delivered order'; end if;
    raise notice '8b OK  non-delivered order reports instead of raising';
    v_pass := v_pass + 1;
  end if;

  -- 9 ────────────────────────────────────────────────────────────────────────
  -- The acceptance criterion, end to end: a custom override of 4% is what the
  -- console reports AND what settlement would charge, with an audit row naming
  -- the admin and the note.
  select count(*) into v_m from public.audit_log where action = 'runner_billing_override_set';
  v_j := public.admin_set_runner_billing_override(
    v_runner, 'platform_pct', 4.0, null, null, 'QA: negotiated rate for the Nkwo market run');
  if (v_j ->> 'fee_pct')::numeric <> 4.0 then
    raise exception '9 FAIL: console reports %%%, expected 4', v_j ->> 'fee_pct';
  end if;
  if v_j ->> 'fee_source' <> 'override' then
    raise exception '9 FAIL: fee_source is %, expected override', v_j ->> 'fee_source';
  end if;
  select c.rate_pct into v_p1 from public.runner_commission_resolve(v_runner) c;
  if v_p1 <> 4.0 then raise exception '9 FAIL: settlement would charge %%%, console says 4', v_p1; end if;
  select r.commission_pct into v_p1 from public.runners r where r.user_id = v_runner;
  if v_p1 <> 4.0 then raise exception '9 FAIL: runners.commission_pct is %, not kept in step', v_p1; end if;
  select count(*) into v_n from public.audit_log where action = 'runner_billing_override_set';
  if v_n <> v_m + 1 then raise exception '9 FAIL: no audit row written'; end if;
  if not exists (select 1 from public.audit_log
                  where action = 'runner_billing_override_set' and actor_id = v_admin) then
    raise exception '9 FAIL: audit row does not name the admin';
  end if;
  raise notice '9 OK  4%% override: console, settlement and runners.commission_pct all agree, audited';
  v_pass := v_pass + 1;

  -- 9b ───────────────────────────────────────────────────────────────────────
  -- Clearing puts every source back, including Chidi's columns. Leaving those
  -- set while the override table is empty would silently keep the old rate.
  v_j := public.admin_set_runner_billing_override(v_runner);
  -- Not "expected default": clearing an override drops the rider back onto the
  -- ladder, and for a rider holding a live plan that is the PLAN, not the
  -- platform rate. What must be true is that nothing of the override survives.
  if v_j ->> 'fee_source' = 'override' then
    raise exception '9b FAIL: fee_source is still override after clearing';
  end if;
  if (v_j ->> 'fee_pct')::numeric = 4.0 then
    raise exception '9b FAIL: the cleared 4%% rate is still resolving';
  end if;
  if exists (select 1 from public.runners r where r.user_id = v_runner and r.commission_pct is not null) then
    raise exception '9b FAIL: runners.commission_pct survived the clear';
  end if;
  if exists (select 1 from public.runner_billing_overrides where runner_id = v_runner) then
    raise exception '9b FAIL: the override row survived the clear';
  end if;
  insert into qa_note(step, detail) values ('9b clear', format('fee_source back to %s at %s%%', v_j ->> 'fee_source', v_j ->> 'fee_pct'));
  raise notice '9b OK  clearing resets both the override table and runners.commission_*';
  v_pass := v_pass + 1;

  -- 9c ───────────────────────────────────────────────────────────────────────
  -- An exemption needs a reason.
  begin
    v_j := public.admin_set_runner_billing_override(v_runner, 'exempt');
    raise exception '9c FAIL: an exemption with no reason was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'reason_required' then raise exception '9c FAIL: wrong error %', sqlerrm; end if;
  end;
  v_j := public.admin_set_runner_billing_override(v_runner, 'exempt', null, null, null, 'QA: founding rider');
  if (v_j ->> 'fee_pct')::numeric <> 0 or not (v_j ->> 'exempt')::boolean then
    raise exception '9c FAIL: exemption did not resolve to 0%%: %', v_j;
  end if;
  perform public.admin_set_runner_billing_override(v_runner);
  raise notice '9c OK  exemption requires a reason and resolves to 0%%';
  v_pass := v_pass + 1;

  -- 10 ───────────────────────────────────────────────────────────────────────
  -- EARS: "Where a subscription plan's audience is vendor, the system shall not
  -- offer it in any runner context." Refused on both runner paths.
  begin
    perform public.admin_set_runner_subscription(v_runner2, v_plan_v);
    raise exception '10 FAIL: a vendor plan was assigned to a rider';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'wrong_audience' then raise exception '10 FAIL: wrong error %', sqlerrm; end if;
  end;
  begin
    perform public.admin_set_runner_billing_override(v_runner2, 'subscription', null, null, v_plan_v, 'QA');
    raise exception '10 FAIL: a vendor plan was forced through the override';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'wrong_audience' then raise exception '10 FAIL: wrong error % on the override path', sqlerrm; end if;
  end;
  raise notice '10 OK  a vendor plan is refused on both runner paths';
  v_pass := v_pass + 1;

  -- 11 ───────────────────────────────────────────────────────────────────────
  -- Assign, extend, cancel. The rate follows the plan while the plan is live.
  v_j := public.admin_set_runner_subscription(v_runner2, v_plan_r, 'active', null, 'QA: assigned');
  if v_j ->> 'plan_code' <> 'runner_plus' then
    raise exception '11 FAIL: plan is %, expected runner_plus', v_j ->> 'plan_code';
  end if;
  if (v_j ->> 'fee_pct')::numeric <> 5.0 then
    raise exception '11 FAIL: rate is %%%, expected the plan''s 5', v_j ->> 'fee_pct';
  end if;
  select (v_j ->> 'current_period_end')::timestamptz into v_t;
  v_j := public.admin_extend_runner_subscription(v_runner2, 30, 'QA: goodwill');
  if (v_j ->> 'current_period_end')::timestamptz <= v_t::timestamptz then
    raise exception '11 FAIL: extend did not move the period end';
  end if;
  v_j := public.admin_set_runner_subscription(v_runner2, v_plan_r, 'cancelled', null, 'QA: cancelled');
  if v_j ->> 'status' <> 'cancelled' then
    raise exception '11 FAIL: status is %, expected cancelled', v_j ->> 'status';
  end if;
  -- Contract §4: a lapsed subscription falls back to the DEFAULT, never to 0.
  select c.rate_pct, c.source into v_p1, v_t from public.runner_commission_resolve(v_runner2) c;
  if v_p1 = 0 then raise exception '11 FAIL: a cancelled plan resolved to 0%% — contract §4 says the default'; end if;
  raise notice '11 OK  assign → 5%%, extend moves the period, cancel falls back to %%% (source %)', v_p1, v_t;
  v_pass := v_pass + 1;

  -- 12 ───────────────────────────────────────────────────────────────────────
  -- Feature overrides validate against the RUNNER key list.
  begin
    perform public.admin_set_runner_feature(v_runner2, 'featured_listing', true, 'QA');
    raise exception '12 FAIL: a vendor feature was set on a rider';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'unknown_feature' then raise exception '12 FAIL: wrong error %', sqlerrm; end if;
  end;
  v_j := public.admin_set_runner_feature(v_runner2, 'surge_access', true, 'QA: trial');
  if not coalesce((v_j -> 'features' ->> 'surge_access')::boolean, false) then
    raise exception '12 FAIL: surge_access did not switch on: %', v_j -> 'features';
  end if;
  perform public.admin_set_runner_feature(v_runner2, 'surge_access', null);
  raise notice '12 OK  runner features validate and clear';
  v_pass := v_pass + 1;

  -- 13 ───────────────────────────────────────────────────────────────────────
  -- Grade override: Ngozi's RPC drives dispatch's effective grade, and the
  -- console reads the effective one. (Her migration owns the write; this checks
  -- the console surfaces it, which is the half that is mine.)
  perform public.admin_set_runner_grade(v_runner2, 'gold', 'QA: reinstating after a disputed month', now() + interval '30 days');
  select m.effective_grade::text, m.grade::text into v_t, v_grade
    from public.admin_runner_money m where m.runner_id = v_runner2;
  if v_t <> 'gold' then raise exception '13 FAIL: effective grade is %, expected gold', v_t; end if;
  perform public.admin_clear_runner_grade_override(v_runner2, 'QA: done');
  select m.effective_grade::text into v_t from public.admin_runner_money m where m.runner_id = v_runner2;
  if v_t = 'gold' and v_grade <> 'gold' then
    raise exception '13 FAIL: clearing the override left the rider on gold';
  end if;
  raise notice '13 OK  grade override drives effective_grade (computed was %), and clears', v_grade;
  v_pass := v_pass + 1;

  -- 14 ───────────────────────────────────────────────────────────────────────
  -- Recompute now, audited.
  select count(*) into v_m from public.audit_log where action = 'runner_score_recomputed';
  v_j := public.admin_recompute_runner_score(v_runner);
  if v_j is null then raise exception '14 FAIL: recompute returned nothing'; end if;
  select count(*) into v_n from public.audit_log where action = 'runner_score_recomputed';
  if v_n <> v_m + 1 then raise exception '14 FAIL: recompute was not audited'; end if;
  raise notice '14 OK  admin_recompute_runner_score works and audits';
  v_pass := v_pass + 1;

  -- 15 ───────────────────────────────────────────────────────────────────────
  -- Subscription income is in the ledger, and it matches the payments exactly.
  -- Before this migration the platform ledger held two sources and ₦205,000 of
  -- paid subscriptions were invisible to every revenue figure.
  select coalesce(sum(sp.amount_kobo), 0) into v_n
  from public.subscription_payments sp
  where sp.status = 'paid' and coalesce(sp.amount_kobo, 0) > 0;
  select coalesce(sum(signed_kobo), 0) into v_m
  from public.platform_ledger
  where source in ('vendor_subscription', 'runner_subscription');
  if v_n <> v_m then
    raise exception '15 FAIL: % kobo of paid subscriptions, % in the ledger', v_n, v_m;
  end if;
  if v_n = 0 then raise exception '15 FAIL: no subscription income at all — the backfill did nothing'; end if;
  raise notice '15 OK  subscription income in the ledger matches the payments (%)', v_m;
  insert into qa_note(step, detail) values ('15 subscription income', format('%s kobo of paid subscriptions, all of it in the ledger', v_m));
  v_pass := v_pass + 1;

  -- 15b ──────────────────────────────────────────────────────────────────────
  -- The source follows the plan's AUDIENCE, not the party column, and the two
  -- agree on every row.
  select count(*) into v_n
  from public.platform_ledger l
  join public.subscription_payments sp on sp.id = (l.metadata ->> 'payment_id')::uuid
  join public.subscription_plans p on p.id = sp.plan_id
  where l.source in ('vendor_subscription', 'runner_subscription')
    and l.source::text <> p.audience::text || '_subscription';
  if v_n <> 0 then raise exception '15b FAIL: % ledger rows whose source contradicts the plan audience', v_n; end if;
  raise notice '15b OK  every subscription row''s source matches its plan audience';
  v_pass := v_pass + 1;

  -- 15c ──────────────────────────────────────────────────────────────────────
  -- Not order-scoped, so no order's settlement check can move. This is the
  -- caution the coordinator named, asserted rather than assumed.
  select count(*) into v_n from public.platform_ledger
   where source in ('vendor_subscription', 'runner_subscription') and related_order_id is not null;
  if v_n <> 0 then raise exception '15c FAIL: % subscription rows carry an order id', v_n; end if;
  select count(*) into v_n from public.admin_settlement_recon where not balanced;
  if v_n <> 0 then raise exception '15c FAIL: % delivered orders no longer balance', v_n; end if;
  raise notice '15c OK  no subscription row is order-scoped; all delivered orders still balance';
  v_pass := v_pass + 1;

  -- 15d ──────────────────────────────────────────────────────────────────────
  -- The trigger writes once and only once. A retried webhook marks the same
  -- payment paid again; the ledger must not grow.
  select count(*) into v_m from public.platform_ledger
   where source in ('vendor_subscription', 'runner_subscription');
  select sp.id into v_order from public.subscription_payments sp
   where sp.status = 'paid' and sp.amount_kobo > 0 limit 1;
  update public.subscription_payments set status = 'paid' where id = v_order;
  perform public.platform__backfill_subscriptions();
  select count(*) into v_n from public.platform_ledger
   where source in ('vendor_subscription', 'runner_subscription');
  if v_n <> v_m then raise exception '15d FAIL: a replay added % rows', v_n - v_m; end if;
  raise notice '15d OK  a replayed payment and a re-run backfill write nothing';
  v_pass := v_pass + 1;

  -- 15e ──────────────────────────────────────────────────────────────────────
  -- A NEW paid payment writes exactly one row, through the trigger, with no
  -- backfill involved — i.e. the live path works, not just the history.
  select p.id into v_plan_r from public.subscription_plans p where p.audience = 'runner' and p.price_kobo > 0 limit 1;
  insert into public.subscription_payments
    (runner_id, plan_id, amount_kobo, provider, provider_ref, status, period_start, period_end, paid_at)
  values (v_runner, v_plan_r, 200000, 'paystack', 'qa-uche-' || gen_random_uuid()::text,
          'paid', now(), now() + interval '1 month', now());
  select count(*) into v_n from public.platform_ledger
   where source in ('vendor_subscription', 'runner_subscription');
  if v_n <> v_m + 1 then raise exception '15e FAIL: a new payment wrote % rows, expected 1', v_n - v_m; end if;
  raise notice '15e OK  a new paid subscription writes exactly one runner_subscription row';
  v_pass := v_pass + 1;

  -- 16 ───────────────────────────────────────────────────────────────────────
  -- With subscriptions in, the revenue breakdown now shows four sources, and
  -- the daily series still reconciles against the whole ledger.
  select count(distinct source) into v_n from public.platform_ledger;
  if v_n < 4 then raise exception '16 FAIL: only % ledger sources, expected at least 4', v_n; end if;
  raise notice '16 OK  % distinct ledger sources on the revenue page', v_n;
  insert into qa_note(step, detail) values ('16 ledger sources', format('%s distinct sources', v_n));
  v_pass := v_pass + 1;

  raise notice '--- % assertions passed ---', v_pass;
  insert into qa_note(step, detail) values ('ALL', format('%s assertions passed', v_pass));
end
$assert$;

-- ─── Grant probe ────────────────────────────────────────────────────────────
-- The block above runs as a superuser, so every `revoke` in the migration is
-- invisible to it. This half switches role for real: an admin must be able to
-- read every new view through `authenticated` (that is the app's actual path,
-- and it is exactly where Amaka's runner_billing_state view dies), and a rider
-- must not.

grant all on qa_note to authenticated;

do $probe$
declare
  v_admin  uuid;
  v_rider  uuid;
  v_order  uuid;
  o        text;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;
  select r.user_id into v_rider from public.runners r
   where not public.has_role(r.user_id, 'admin') limit 1;
  select id into v_order from public.orders where status = 'delivered' limit 1;

  foreach o in array array['admin', 'rider'] loop
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims',
      json_build_object('sub', case when o = 'admin' then v_admin else v_rider end,
                        'role', 'authenticated')::text, true);

    declare
      v_view text;
      v_rows bigint;
      v_err  text;
      v_res  text := '';
    begin
      foreach v_view in array array['admin_money_kpis', 'admin_platform_earnings_daily',
                                    'admin_runner_commission_by_band', 'admin_platform_earnings_by_runner',
                                    'admin_platform_earnings_by_vendor', 'admin_runner_money'] loop
        v_rows := null; v_err := null;
        begin
          execute format('select count(*) from public.%I', v_view) into v_rows;
        exception when others then
          v_err := sqlstate;
        end;

        if o = 'admin' then
          if v_err is not null then
            perform set_config('role', 'none', true);
            raise exception 'PROBE FAIL: an admin cannot read % (%)', v_view, v_err;
          end if;
        else
          -- Two correct answers for a rider, and both are here: the aggregate
          -- views carry `where has_role(admin)` so they return ZERO ROWS, and
          -- the ones that call an admin-gated function REFUSE. What must never
          -- happen is a rider seeing a row.
          if v_err is null and v_rows > 0 then
            perform set_config('role', 'none', true);
            raise exception 'PROBE FAIL: a rider read % rows from %', v_rows, v_view;
          end if;
        end if;

        v_res := v_res || v_view || '='
              || case when v_err is not null then 'refused ' || v_err
                      when o = 'rider' then '0 rows'
                      else v_rows::text || ' rows' end || ' · ';
      end loop;

      begin
        perform public.admin_order_money_trail(v_order);
        if o = 'rider' then
          perform set_config('role', 'none', true);
          raise exception 'PROBE FAIL: a rider read the order money trail';
        end if;
        v_res := v_res || 'money_trail=ok';
      exception when sqlstate '42501' then
        if o = 'admin' then
          perform set_config('role', 'none', true);
          raise exception 'PROBE FAIL: an admin cannot read the order money trail';
        end if;
        v_res := v_res || 'money_trail=denied';
      end;

      perform set_config('role', 'none', true);
      insert into qa_note(step, detail) values ('probe ' || o, v_res);
    end;
  end loop;

  -- Put the session back to the admin. The claim outlives this block, and the
  -- statements after it read admin_* views that would otherwise refuse.
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
end
$probe$;

-- The evidence, plus the ledger totals so the output shows the money untouched
-- by anything except the subscription backfill this migration deliberately runs.
insert into qa_note(step, detail)
select 'ledger', format(
  'platform_ledger %s rows / %s kobo · debt %s rows · wallet %s rows · unbalanced delivered orders %s',
  (select count(*) from public.platform_ledger),
  (select coalesce(sum(signed_kobo), 0) from public.platform_ledger),
  (select count(*) from public.runner_debt_ledger),
  (select count(*) from public.wallet_transactions),
  (select count(*) from public.admin_settlement_recon where not balanced));

select step, detail from qa_note order by seq;
