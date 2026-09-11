-- =============================================================================
-- scripts/qa/runner-money-surfaces.test.sql — Kelechi
--
-- Acceptance assertions for 20260911000008. Run inside the dry-run harness,
-- which wraps everything in one transaction that ends in rollback:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260911000008_runner_money_surfaces.sql \
--     scripts/qa/runner-money-surfaces.test.sql
--
-- Most checks run as a real rider through `request.jwt.claims`, not as the
-- superuser the Management API connects with — otherwise RLS and the EXECUTE
-- grants that actually decide whether a rider can see their own money are
-- invisible to the test (Obiora, 08-FINDINGS.md).
--
-- Every result lands in one temp table and the last statement selects it,
-- because the harness returns the rows of the final statement only.
--
-- Do not add `begin` or `rollback` here. A stray `commit` writes to the shared
-- project for real.
-- =============================================================================

create temp table qa_fx  (k text primary key, id uuid) on commit drop;
create temp table qa_out (n int, label text, pass boolean, data jsonb) on commit drop;
grant select on qa_fx to authenticated;
grant select, insert on qa_out to authenticated;

insert into qa_fx
select 'demo', r.user_id from public.runners r
  join public.profiles p on p.id = r.user_id
 where p.display_name = 'Obiora Nwankwo' limit 1;

insert into qa_fx
select 'new', r.user_id from public.runners r
 where coalesce(r.trips_count, 0) < public.score__setting_int('score.min_trips_for_grade', 20)
 order by r.trips_count limit 1;

insert into qa_fx
select 'pro', s.runner_id from public.runner_subscriptions s
  join public.subscription_plans pl on pl.id = s.plan_id
 where pl.code = 'runner_pro' and s.status = 'active' limit 1;

insert into qa_fx
select 'plus', s.runner_id from public.runner_subscriptions s
  join public.subscription_plans pl on pl.id = s.plan_id
 where pl.code = 'runner_plus' and s.status = 'active' limit 1;

insert into qa_out select 0, 'fixtures', count(*) = 4, jsonb_object_agg(k, id) from qa_fx;

-- 1. The setting this slice owns (contract §6).
insert into qa_out
select 1, 'payouts.instant_enabled is inserted',
       count(*) = 1,
       jsonb_build_object('value', min(value::text))
  from public.admin_settings where key = 'payouts.instant_enabled';

-- 2. Every historical payout still reads as the free, standard payout it was.
insert into qa_out
select 2, 'existing payouts default to free + standard',
       count(*) = count(*) filter (where speed = 'standard' and fee_kobo = 0),
       jsonb_build_object('payouts', count(*),
                          'free_and_standard', count(*) filter (where speed = 'standard' and fee_kobo = 0))
  from public.payouts;

-- 3. A security_invoker view does not launder EXECUTE, so a rider's own views
--    must not call a `runner__` helper that `authenticated` cannot run.
insert into qa_out
select 3, 'no revoked helper inside a rider view',
       pg_get_viewdef('public.runner_trips'::regclass, true) not like '%runner\_\_commission\_on%'
   and pg_get_viewdef('public.runner_today'::regclass, true) not like '%runner\_\_%',
       jsonb_build_object(
         'trips_calls_commission_on', pg_get_viewdef('public.runner_trips'::regclass, true) like '%runner\_\_commission\_on%');

-- =============================================================================
-- As the rider, under RLS, from here on.
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select id from qa_fx where k = 'demo'),
                         'role', 'authenticated')::text, true);

-- 4. The earnings split: five windows, every one an object even when empty.
insert into qa_out
select 4, 'earnings summary carries all five windows',
       (s ? 'today') and (s ? 'week') and (s ? 'prev_week') and (s ? 'month') and (s ? 'all_time'),
       jsonb_build_object('all_time', s -> 'all_time', 'today', s -> 'today', 'rate', s -> 'rate')
  from (select public.runner_earnings_summary() as s) x;

-- 5. The invariant the wallet renders: fee − commission + tips = payout.
insert into qa_out
select 5, 'fee - commission + tips = payout, in every window',
       bool_and(((s -> w ->> 'fee_kobo')::bigint
                 - (s -> w ->> 'commission_kobo')::bigint
                 + (s -> w ->> 'tips_kobo')::bigint)
                = (s -> w ->> 'payout_kobo')::bigint),
       jsonb_agg(jsonb_build_object(w, s -> w))
  from (select public.runner_earnings_summary() as s) x,
       unnest(array['today','week','prev_week','month','all_time']) w;

-- 6. The trips view: a payout is never above the gross, and a delivered trip's
--    payout is the fee and tip less exactly what the platform ledger recorded.
insert into qa_out
select 6, 'trips payout is settled truth and never above the gross',
       count(*) filter (where t.payout_kobo > t.runner_fee_kobo + coalesce(t.tip_kobo, 0)) = 0
   and count(*) filter (where t.outcome = 'delivered'
                          and t.payout_kobo <> t.runner_fee_kobo + coalesce(t.tip_kobo, 0) - t.commission_kobo) = 0,
       jsonb_build_object(
         'rows', count(*),
         'delivered', count(*) filter (where t.outcome = 'delivered'),
         'payout_above_gross', count(*) filter (where t.payout_kobo > t.runner_fee_kobo + coalesce(t.tip_kobo, 0)),
         'with_commission', count(*) filter (where t.show_commission))
  from public.runner_trips t;

-- 7. Break-even, computed per trip with the cap applied under both plans.
insert into qa_out
select 7, 'break-even reads real history',
       (b ->> 'has_history')::boolean and (b ->> 'trips')::int > 0
       and jsonb_array_length(b -> 'options') = 3,
       jsonb_build_object('trips', b -> 'trips', 'current', b -> 'current',
                          'options', b -> 'options', 'best', b -> 'best')
  from (select public.runner_plan_breakeven() as b) x;

-- 8. Payout options. Standard is always available; the instant fee is either a
--    real figure or null, never a silent zero.
insert into qa_out
select 8, 'payout options: standard always available',
       (o #>> '{standard,available}')::boolean,
       o
  from (select public.runner_payout_options() as o) x;

-- 9. Score state, with the five components and the grace window.
insert into qa_out
select 9, 'score state carries five components',
       (select count(*) from jsonb_object_keys(s -> 'breakdown' -> 'components')) = 5,
       jsonb_build_object('score', s -> 'score', 'grade', s -> 'grade',
                          'effective_grade', s -> 'effective_grade', 'grace', s -> 'grace')
  from (select public.runner_score_state() as s) x;

-- 10. A rider inside the grace window: ranked silver, and told until when.
select set_config('request.jwt.claims',
       json_build_object('sub', (select id from qa_fx where k = 'new'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 10, 'new rider is ranked silver, with an end to the grace',
       (s ->> 'effective_grade') = 'silver' and (s #>> '{grace,applied}')::boolean
       and (s #>> '{grace,ends_at}') is not null,
       jsonb_build_object('stored_grade', s -> 'grade', 'effective_grade', s -> 'effective_grade',
                          'grace', s -> 'grace')
  from (select public.runner_score_state() as s) x;

-- 11. A Pro rider resolves to 0%, so nothing about commission may render.
select set_config('request.jwt.claims',
       json_build_object('sub', (select id from qa_fx where k = 'pro'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 11, 'a zero rate shows no commission and no fee',
       not (s #>> '{rate,show_commission}')::boolean
       and (o #>> '{instant,available}')::boolean
       and (o #>> '{instant,fee_kobo}')::bigint = 0,
       jsonb_build_object('rate', s -> 'rate', 'instant', o -> 'instant',
                          'current', b -> 'current')
  from (select public.runner_earnings_summary() as s,
               public.runner_payout_options()   as o,
               public.runner_plan_breakeven()   as b) x;

-- 12. A Plus rider is offered instant at the plan's price, not free.
select set_config('request.jwt.claims',
       json_build_object('sub', (select id from qa_fx where k = 'plus'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 12, 'instant is priced from the plan, not from the client',
       (o #>> '{instant,available}')::boolean and (o #>> '{instant,fee_kobo}')::bigint = 5000,
       jsonb_build_object('instant', o -> 'instant', 'standard', o -> 'standard',
                          'best', b -> 'best', 'current', b -> 'current')
  from (select public.runner_payout_options() as o,
               public.runner_plan_breakeven() as b) x;

reset role;

select n, case when pass then 'PASS' else 'FAIL' end as result, label, jsonb_pretty(data) as data
  from qa_out order by n;
