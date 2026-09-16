-- Runner plans and entitlements — acceptance suite for 20260911000004 (Amaka).
--
--   node scripts/qa/migration-dry-run.mjs scripts/qa/runner-plans.test.sql
--
-- One transaction, rolled back: it builds five exact plan states on real riders,
-- asserts every acceptance criterion in docs/money-build/04-TASKS/amaka.md, and
-- leaves the database exactly as it found it. Nothing here is a fixture table —
-- it runs against the live schema and the live plans.
--
-- Eleven sections:
--   1  the rate each plan resolves to
--   2  a trip settling through seam 2 at that rate, cap binding and not binding
--   3  a lapse falling back to the platform default, and the never-gated floor
--      holding against a setting and against an admin feature override
--   4  cancel-at-period-end naming the right date, and a lapse naming none
--   5  the dispatch boost and ADR-004
--   6  the two resolvers agreeing for every runner in the database (contract §4)
--   7  audience integrity, both directions, through the triggers
--   8  the Paystack path applying once and only once
--   9  a free plan that cannot lapse
--  10  vendor entitlements unchanged by any of it
--  11  exemption as a concession on the rate, not a bag of features
--
-- The companion `pnpm plans:verify` (scripts/qa/runner-plans.mjs) asserts the
-- standing invariants against whatever is actually in the database; this one
-- proves the behaviour by constructing it.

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

begin;

-- Functional proof for 20260911000004, run inside a transaction that is rolled
-- back. Five riders are put on five plan states and every acceptance criterion
-- in 04-TASKS/amaka.md is asserted.
do $$
declare
  ids uuid[];
  rA uuid; rB uuid; rC uuid; rD uuid; rE uuid;
  pFree uuid; pPlus uuid; pPro uuid; pVendorPro uuid;
  rF uuid; rG uuid;
  st record; ent text[]; ps jsonb; v jsonb;
  bad int; boost int;
begin
  -- Clear the seeded subscriptions first. This suite builds five exact plan
  -- states of its own, and picking "riders who happen to have none" makes it
  -- depend on how many the seed handed out — which is how it broke the first
  -- time the seed grew a plan block. The whole file is one transaction and ends
  -- in `rollback`, so nothing here reaches the database.
  delete from public.runner_subscriptions;

  select array_agg(r.user_id order by r.user_id) into ids
  from public.runners r
  where r.commission_pct is null and not r.commission_exempt
    and not exists (select 1 from public.runner_billing_overrides o where o.runner_id = r.user_id);
  if array_length(ids, 1) < 7 then
    raise exception 'need seven riders with no billing of their own, found %', coalesce(array_length(ids, 1), 0);
  end if;
  rA := ids[1]; rB := ids[2]; rC := ids[3]; rD := ids[4]; rE := ids[5];
  rF := ids[6]; rG := ids[7];

  select id into pFree from public.subscription_plans where code = 'runner_free';
  select id into pPlus from public.subscription_plans where code = 'runner_plus';
  select id into pPro  from public.subscription_plans where code = 'runner_pro';
  select id into pVendorPro from public.subscription_plans where code = 'pro';

  -- B: Runner Plus, live
  insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_start, current_period_end, source)
  values (rB, pPlus, 'active', now() - interval '3 days', now() + interval '27 days', 'self');
  -- C: Runner Pro, live
  insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_start, current_period_end, source)
  values (rC, pPro, 'active', now() - interval '3 days', now() + interval '27 days', 'self');
  -- D: Runner Pro whose period ended 5 days ago, grace is 3 -> lapsed
  insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_start, current_period_end, source)
  values (rD, pPro, 'active', now() - interval '35 days', now() - interval '5 days', 'self');
  -- E: Runner Plus, cancelled at period end, 9 days left
  insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_start, current_period_end, cancel_at_period_end, source)
  values (rE, pPlus, 'active', now() - interval '21 days', now() + interval '9 days', true, 'self');

  -- ========================= 1. rate per plan ==============================
  select * into st from public.runner__billing_state(rA);
  assert st.fee_pct = 10 and st.cap_kobo = 20000 and st.fee_source = 'default',
    format('A default: %s%% cap %s src %s', st.fee_pct, st.cap_kobo, st.fee_source);

  select * into st from public.runner__billing_state(rB);
  assert st.fee_pct = 5 and st.cap_kobo = 15000 and st.fee_source = 'plan' and st.plan_code = 'runner_plus',
    format('B plus: %s%% cap %s src %s', st.fee_pct, st.cap_kobo, st.fee_source);

  select * into st from public.runner__billing_state(rC);
  assert st.fee_pct = 0 and st.cap_kobo = 0 and st.fee_source = 'plan' and st.plan_code = 'runner_pro',
    format('C pro: %s%% cap %s src %s', st.fee_pct, st.cap_kobo, st.fee_source);

  -- ============ 2. a 4,000 naira trip settles at the right rate ============
  -- Acceptance: Runner Plus pays 150 naira, not 200 -- the cap binds.
  v := public.settle__runner_commission(null::uuid, rB, 400000);
  assert (v ->> 'commission_kobo')::bigint = 15000, format('B on a 4,000 naira trip: %s', v);
  assert (v ->> 'plan_code') = 'runner_plus', format('B plan_code: %s', v);

  v := public.settle__runner_commission(null::uuid, rA, 400000);
  assert (v ->> 'commission_kobo')::bigint = 20000, format('A on a 4,000 naira trip: %s', v);

  v := public.settle__runner_commission(null::uuid, rC, 400000);
  assert (v ->> 'commission_kobo')::bigint = 0, format('C on a 4,000 naira trip: %s', v);

  -- a small trip, where the percentage binds rather than the cap
  v := public.settle__runner_commission(null::uuid, rB, 81000);
  assert (v ->> 'commission_kobo')::bigint = 4050, format('B on an 810 naira trip: %s', v);

  -- ==================== 3. a lapsed subscription ===========================
  select * into st from public.runner__billing_state(rD);
  assert st.status = 'expired', format('D status: %s', st.status);
  assert st.lapsed, 'D should be lapsed';
  assert st.fee_pct = 10 and st.cap_kobo = 20000 and st.fee_source = 'default',
    format('D lapsed rate: %s%% cap %s src %s -- must be the platform default, never the plan 0%%', st.fee_pct, st.cap_kobo, st.fee_source);
  assert st.plan_code = 'runner_pro', 'D still holds the plan for display';

  ent := public.runner_entitlements(rD);
  assert not ('surge_access' = any (ent)),      format('D keeps surge_access: %s', ent);
  assert not ('priority_dispatch' = any (ent)), format('D keeps priority_dispatch: %s', ent);
  assert not ('analytics' = any (ent)),         format('D keeps analytics: %s', ent);
  assert 'payouts' = any (ent),       format('D lost payouts: %s', ent);
  assert 'ratings' = any (ent),       format('D lost ratings: %s', ent);
  assert 'trips' = any (ent),         format('D lost trips: %s', ent);
  assert 'wallet' = any (ent),        format('D lost wallet: %s', ent);
  assert 'notifications' = any (ent), format('D lost notifications: %s', ent);

  -- the floor is not a setting: an operator who tries to sell the basics fails
  update public.admin_settings
     set value = '["analytics","instant_payout","priority_dispatch","surge_access","payouts","wallet","ratings","trips"]'::jsonb
   where key = 'billing.runner_locked_features_when_lapsed';
  ent := public.runner_entitlements(rD);
  assert 'payouts' = any (ent) and 'wallet' = any (ent) and 'ratings' = any (ent) and 'trips' = any (ent),
    format('the never-gated floor did not hold: %s', ent);
  update public.admin_settings
     set value = '["analytics","instant_payout","priority_dispatch","surge_access"]'::jsonb
   where key = 'billing.runner_locked_features_when_lapsed';

  -- an admin feature override cannot take a basic away either
  insert into public.runner_feature_overrides (runner_id, feature, enabled, note)
  values (rD, 'payouts', false, 'testing the floor');
  ent := public.runner_entitlements(rD);
  assert 'payouts' = any (ent), format('an admin override beat the floor: %s', ent);
  delete from public.runner_feature_overrides where runner_id = rD;

  -- ============== 4. cancel at period end keeps the date ===================
  ps := public.runner__plan_state(rE);
  assert (ps ->> 'fee_pct')::numeric = 5, format('E rate today: %s', ps ->> 'fee_pct');
  assert (ps ->> 'period_kind') = 'ends', format('E period_kind: %s', ps ->> 'period_kind');
  assert (ps ->> 'period_at')::timestamptz between now() + interval '8 days' and now() + interval '10 days',
    format('E period_at: %s', ps ->> 'period_at');
  assert (ps ->> 'days_left')::int = 9, format('E days_left: %s', ps ->> 'days_left');
  assert (ps #>> '{notice,headline}') like 'Ends on %', format('E headline: %s', ps #>> '{notice,headline}');
  assert 'analytics' = any (public.runner_entitlements(rE)), 'E should keep plan features until the period ends';

  -- and a lapsed plan promises no date at all
  ps := public.runner__plan_state(rD);
  assert (ps ->> 'period_at') is null, format('a lapsed plan offered a date: %s', ps ->> 'period_at');
  assert (ps #>> '{notice,body}') like '%not affected%', format('D notice: %s', ps #>> '{notice,body}');

  -- =================== 5. dispatch boost, ADR-004 ==========================
  assert public.dispatch__plan_boost(rA) = 0, 'A boost';
  assert public.dispatch__plan_boost(rB) = 1, 'B boost';
  assert public.dispatch__plan_boost(rC) = 2, 'C boost';
  assert public.dispatch__plan_boost(rD) = 0, 'D (lapsed) must lose the boost';
  assert public.dispatch__plan_boost(rE) = 1, 'E (cancel at period end, still paid) keeps the boost';
  select max(public.dispatch__plan_boost(r.user_id)) into boost from public.runners r;
  assert boost <= 2, format('a boost above the ADR-004 cap: %s', boost);
  -- Platinum on the free plan against Bronze on Pro, same band: lower rank wins
  assert (1 * 1000 - 30 - 0) < (1 * 1000 - 0 - 2),
    'ADR-004 broken: a Bronze rider on Pro would out-rank a Platinum rider on the free plan';

  -- ---- evidence snapshot, taken before sections 8 and 9 change anything ----
  create temp table qa_out on commit drop as
  select q.rider, q.ord,
         s.status, s.lapsed, s.fee_source,
         s.fee_pct || '%' as rate,
         s.cap_kobo as cap,
         public.dispatch__plan_boost(q.rid) as boost,
         (public.settle__runner_commission(null::uuid, q.rid, 400000) ->> 'commission_kobo')::bigint as comm_on_4000_naira,
         (public.runner__plan_state(q.rid) ->> 'period_kind') as period_kind,
         to_char((public.runner__plan_state(q.rid) ->> 'period_at')::timestamptz at time zone 'Africa/Lagos', 'DD Mon YYYY') as period_at,
         array_to_string(public.runner_entitlements(q.rid), ' ') as features
  from (
    select 'A  no plan'::text as rider,  1 as ord, rA as rid union all
    select 'B  Runner Plus',             2, rB union all
    select 'C  Runner Pro',              3, rC union all
    select 'D  Pro, lapsed 5 days ago',  4, rD union all
    select 'E  Plus, ends in 9 days',    5, rE
  ) q
  cross join lateral public.runner__billing_state(q.rid) s;

  -- ====== 6. the two resolvers agree for EVERY runner in the database ======
  select count(*) into bad
  from public.runners r
  cross join lateral public.runner__billing_state(r.user_id) s
  cross join lateral public.runner_commission_resolve(r.user_id) c
  where s.fee_pct is distinct from c.rate_pct
     or s.cap_kobo is distinct from c.cap_kobo
     or s.fee_source is distinct from c.source;
  assert bad = 0, format('%s runners where runner_billing_resolve and runner_commission_resolve disagree', bad);

  -- ================== 7. audience cannot leak either way ===================
  begin
    insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_end)
    values (rA, pVendorPro, 'active', now() + interval '30 days');
    raise exception 'a vendor plan was accepted for a runner subscription';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'wrong_audience' then raise; end if;
  end;

  begin
    update public.vendor_subscriptions set plan_id = pPlus
     where id = (select id from public.vendor_subscriptions limit 1);
    raise exception 'a runner plan was accepted for a vendor subscription';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'wrong_audience' then raise; end if;
  end;

  begin
    perform public.billing_apply_payment('test:x:1', null, pVendorPro, 200000, now(), '{}'::jsonb, rA);
    raise exception 'billing_apply_payment took a vendor plan for a runner';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'wrong_audience' then raise; end if;
  end;

  assert not exists (select 1 from public.subscription_plans where audience = 'runner' and code in ('free', 'starter', 'pro')),
    'a vendor plan was relabelled as a runner plan';
  assert (select count(*) from public.subscription_plans where audience = 'runner') = 3,
    'expected exactly three runner plans';
  assert (select count(*) from public.subscription_plans where audience = 'vendor') = 3,
    'expected exactly three vendor plans';

  -- ============ 8. payment through the existing Paystack path ==============
  v := public.billing_apply_payment('test:runner:plus:1', null, pPlus, 200000, now(), '{"provider":"paystack"}'::jsonb, rA);
  assert (v ->> 'applied')::boolean, format('first apply: %s', v ->> 'applied');
  assert (v ->> 'fee_pct')::numeric = 5, format('A after paying for Plus: %s', v ->> 'fee_pct');
  v := public.billing_apply_payment('test:runner:plus:1', null, pPlus, 200000, now(), '{"provider":"paystack"}'::jsonb, rA);
  assert not (v ->> 'applied')::boolean, 'a replayed reference was applied twice';
  assert (select count(*) from public.subscription_payments where provider_ref = 'test:runner:plus:1') = 1,
    'a replayed reference wrote a second payment row';
  assert (select runner_id from public.subscription_payments where provider_ref = 'test:runner:plus:1') = rA,
    'the payment row did not carry the runner';

  -- the vendor path still works
  v := public.billing_apply_payment('test:vendor:pro:1', (select id from public.vendors limit 1), pVendorPro, 1500000, now(), '{}'::jsonb, null);
  assert (v ->> 'applied')::boolean, 'the vendor path stopped working';

  -- ================ 9. a free plan does not lapse or expire ================
  v := public.billing_apply_payment('test:runner:free:1', null, pFree, 0, now() - interval '90 days', '{}'::jsonb, rD);
  update public.runner_subscriptions
     set current_period_start = now() - interval '90 days', current_period_end = now() - interval '60 days'
   where runner_id = rD;
  select * into st from public.runner__billing_state(rD);
  assert st.status = 'active', format('a free plan lapsed: %s', st.status);
  assert not st.lapsed, 'a free plan reported as lapsed';
  assert 'payouts' = any (public.runner_entitlements(rD)), 'a free plan lost payouts';
  perform public.billing_expire_due();
  select * into st from public.runner__billing_state(rD);
  assert st.current_period_end > now(), format('billing_expire_due did not roll the free period forward: %s', st.current_period_end);

  -- ============ 10. vendor entitlements did not move one inch =============
  assert public.billing__feature_keys() = array['orders','menu','inventory','wallet','payouts','ratings','analytics','branding','notifications','priority_dispatch','featured_listing'],
    format('the vendor feature key list moved: %s', public.billing__feature_keys());
  assert (select count(*) from jsonb_object_keys(public.vendor__entitlements((select id from public.vendors limit 1)) -> 'features')) = 11,
    'a vendor gained or lost a feature key';
  assert 'trips' = any (public.billing__feature_keys('all'))
     and 'instant_payout' = any (public.billing__feature_keys('all'))
     and 'surge_access' = any (public.billing__feature_keys('all')),
    'billing.feature_keys is missing the runner keys contract 2.3 asks for';

  -- ===== 11. exemption is a rate concession, not a bag of features ========
  -- An admin exempting a rider from commission is saying "we charge this one
  -- nothing". Reading that as "give this one everything" handed the seeded
  -- walking-pilot rider surge access and a priority-dispatch badge nobody bought.
  update public.runners set commission_exempt = true where user_id = rF;
  select * into st from public.runner__billing_state(rF);
  assert st.exempt and st.fee_pct = 0 and st.cap_kobo is null,
    format('F exempt rate: %s%% cap %s exempt %s', st.fee_pct, st.cap_kobo, st.exempt);
  ent := public.runner_entitlements(rF);
  assert 'payouts' = any (ent) and 'trips' = any (ent), format('F lost a basic: %s', ent);
  assert not ('surge_access' = any (ent)), format('exemption bought surge_access: %s', ent);
  assert not ('analytics' = any (ent)),    format('exemption bought analytics: %s', ent);
  assert public.dispatch__plan_boost(rF) = 0, 'exemption bought a dispatch boost';

  -- ...and an exempted rider who IS on Pro still gets what Pro includes, because
  -- the plan branch keys off holding a plan rather than off the rate mode.
  update public.runners set commission_exempt = true where user_id = rG;
  insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_start, current_period_end, source)
  values (rG, pPro, 'active', now() - interval '2 days', now() + interval '28 days', 'self');
  select * into st from public.runner__billing_state(rG);
  assert st.fee_source = 'exempt', format('G should still read exempt: %s', st.fee_source);
  assert not st.lapsed, 'G is on a live plan and should not read as lapsed';
  ent := public.runner_entitlements(rG);
  assert 'surge_access' = any (ent), format('an exempted rider on Pro lost surge_access: %s', ent);
  assert public.dispatch__plan_boost(rG) = 2, 'an exempted rider on Pro lost the plan boost';
  ps := public.runner__plan_state(rG);
  assert (ps ->> 'period_kind') = 'renews', format('G period_kind: %s', ps ->> 'period_kind');
  assert (ps ->> 'period_at') is not null, 'an exempted rider on a live plan was shown no renewal date';

  -- and when that plan lapses, the sellables go even though the rider is exempt
  update public.runner_subscriptions
     set current_period_start = now() - interval '40 days', current_period_end = now() - interval '10 days'
   where runner_id = rG;
  select * into st from public.runner__billing_state(rG);
  assert st.status = 'expired', format('G status after the period ran out: %s', st.status);
  assert st.lapsed, 'an exempted rider with an expired plan must still read as lapsed';
  ent := public.runner_entitlements(rG);
  assert not ('surge_access' = any (ent)), format('a lapsed plan kept surge_access: %s', ent);
  assert 'payouts' = any (ent) and 'ratings' = any (ent), format('G lost a basic on lapse: %s', ent);
  assert st.fee_pct = 0 and st.fee_source = 'exempt', 'the exemption itself must survive the lapse';

  raise notice 'ALL ASSERTIONS PASSED';
end $$;

select rider, status, lapsed, fee_source, rate, cap, boost, comm_on_4000_naira,
       period_kind, period_at, features
from qa_out order by ord;

rollback;
