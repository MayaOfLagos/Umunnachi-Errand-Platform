-- Pricing engine — worked examples and edge cases
-- ============================================================================
-- Every case in docs/money-build/reports/nkiru.md, runnable against the hosted
-- database. It changes settings as it goes and then rolls everything back, so
-- it is safe on the shared project and leaves nothing behind.
--
--   node scripts/qa/migration-dry-run.mjs scripts/qa/pricing-engine.test.sql
--
-- Before 20260911000002 is applied, prepend the migration itself:
--
--   node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000002_pricing_engine.sql scripts/qa/pricing-engine.test.sql
--
-- Only the last statement's rows come back, so everything lands in one jsonb
-- document at the end. Part 1 is the money; part 2 is idempotency, error codes,
-- grants and the behaviour when a setting has been edited into the wrong type.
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

begin;

-- ==========================  part 1: the money  ==========================

create temp table _q(ord int, name text, note text, result jsonb);

create temp table _fixture as
select
  v.id                                                 as vendor_id,
  v.location                                           as pickup,
  ST_Project(v.location, 2430, radians(90))::geography as drop_2430,
  ST_Project(v.location,  500, radians(90))::geography as drop_500,
  ST_Project(v.location, 25000, radians(90))::geography as drop_25k,
  (select w.name from public.villages w
     where w.active
     order by ST_Distance(w.location, ST_Project(v.location, 2430, radians(90))::geography)
     limit 1)                                          as drop_village
from public.vendors v
where v.name = 'Chef Obinna''s Grill';

-- 1. baseline: 2.43 km, daytime, no surge, no rain, market day 1.0
insert into _q
select 1, 'baseline 2.43 km, 13:00',
  'base 60000 + round(2.430 * 15000) = 60000 + 36450 = 96450; every multiplier 1.0',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- 2. night: same trip at 23:00 Lagos
insert into _q
select 2, 'night 23:00',
  '96450 * 1.3 = 125385.0 -> 125385',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 23:00:00+01')
from _fixture f;

-- 3. the edges of the night window
insert into _q
select 3, 'night window edges',
  'on at 22:00, on at 05:59, off at 06:00, off at 21:59',
  jsonb_build_object(
    'at_2159', public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 21:59:00+01') -> 'breakdown' -> 'night_multiplier',
    'at_2200', public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 22:00:00+01') -> 'breakdown' -> 'night_multiplier',
    'at_0559', public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 05:59:00+01') -> 'breakdown' -> 'night_multiplier',
    'at_0600', public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 06:00:00+01') -> 'breakdown' -> 'night_multiplier')
from _fixture f;

-- 4. surge on the delivery village
update public.admin_settings
   set value = (select jsonb_build_object(f.drop_village, 1.5) from _fixture f)
 where key = 'pricing.surge_zones';

insert into _q
select 4, 'surge x1.5, daytime',
  '96450 * 1.5 = 144675.0 -> 144675',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- 5. rain only
update public.admin_settings set value = '{}'::jsonb   where key = 'pricing.surge_zones';
update public.admin_settings set value = 'true'::jsonb where key = 'pricing.rain_active';

insert into _q
select 5, 'rain x1.15, daytime',
  '96450 * 1.15 = 110917.5 -> 110918 (half away from zero)',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- 6. night + rain + surge together: proves ONE rounding
update public.admin_settings
   set value = (select jsonb_build_object(f.drop_village, 1.5) from _fixture f)
 where key = 'pricing.surge_zones';

insert into _q
select 6, 'night 1.3 x rain 1.15 x surge 1.5',
  '96450 * 2.2425 = 216289.125 -> 216289. Rounding at each step would give 216290.',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 23:00:00+01')
from _fixture f;

update public.admin_settings set value = '{}'::jsonb    where key = 'pricing.surge_zones';
update public.admin_settings set value = 'false'::jsonb where key = 'pricing.rain_active';

-- 7. clamp to the maximum: 25 km
insert into _q
select 7, 'clamp max, 25 km',
  '60000 + round(25 * 15000) = 435000 -> clamped to 350000',
  public.quote_order_pricing(f.vendor_id, f.drop_25k, 1100000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- 8. clamp to the minimum, via a market-day promotion at 0.5
update public.admin_settings
   set value = (select jsonb_object_agg(k, case when k = public.market_day(date '2026-09-11') then 0.5 else 1.0 end)
                  from jsonb_object_keys(value) k)
 where key = 'pricing.market_day_multipliers';

insert into _q
select 8, 'market day x0.5 -> clamp min',
  '96450 * 0.5 = 48225, below pricing.min_delivery_fee_kobo 60000 -> clamped to 60000',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

update public.admin_settings
   set value = (select jsonb_object_agg(k, 1.0) from jsonb_object_keys(value) k)
 where key = 'pricing.market_day_multipliers';

-- 9. runner fee at 80 per cent
update public.admin_settings set value = '80'::jsonb where key = 'pricing.runner_fee_pct_of_delivery';

insert into _q
select 9, 'runner_fee_pct_of_delivery = 80',
  'round(96450 * 0.8) = 77160; the customer total is unchanged',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- 10. above 100 is clamped
update public.admin_settings set value = '150'::jsonb where key = 'pricing.runner_fee_pct_of_delivery';

insert into _q
select 10, 'runner_fee_pct_of_delivery = 150, clamped to 100',
  'a subsidy cannot silently break order_settlement_check',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

update public.admin_settings set value = '100'::jsonb where key = 'pricing.runner_fee_pct_of_delivery';

-- 11. service fee cap
insert into _q
select 11, 'service fee cap, subtotal 2,000,000 kobo',
  'round(2000000 * 2.5 / 100) = 50000 -> capped at 30000',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 2000000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- 12. below the vendor minimum, short trip
insert into _q
select 12, 'basket below the minimum, 500 m',
  '60000 + round(0.5 * 15000) = 67500; subtotal 50000 < min_order 100000',
  public.quote_order_pricing(f.vendor_id, f.drop_500, 50000, null, timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- 13. the same inputs quoted twice are the same price
insert into _q
select 13, 'determinism',
  'two calls, identical inputs',
  jsonb_build_object(
    'a', public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01'),
    'b', public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01'))
from _fixture f;

-- 14. a client-supplied village is honoured, and an unknown one falls back
insert into _q
select 14, 'explicit village id',
  'village_source should read "given"',
  public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000,
    (select id from public.villages where name = f.drop_village), timestamptz '2026-09-11 13:00:00+01')
from _fixture f;

-- ============  part 2: idempotency, errors, grants, bad settings  ============


create temp table _r(ord int, name text, result jsonb);


-- settings landed, with the right shape and visibility
insert into _r
select 1, 'settings',
  (select jsonb_object_agg(s.key, jsonb_build_object('value', s.value, 'public', s.is_public))
     from public.admin_settings s
    where s.key in ('pricing.runner_fee_pct_of_delivery','pricing.rain_active','pricing.market_day_multipliers'));

-- the legacy rain flag is gone (Q19, 20260915000015) and the multiplier's
-- description names the switch the engine really reads
insert into _r
select 2, 'rain: one switch',
  jsonb_build_object(
    'legacy_flag_removed',
      not exists (select 1 from public.admin_settings where key = 'features.rain_multiplier_active')
      and not exists (select 1 from public.feature_flags where key = 'features.rain_multiplier_active'),
    'rain_multiplier_description',
      (select s.description from public.admin_settings s where s.key = 'pricing.rain_multiplier'));

-- error paths (test-only wrapper so the codes can be read back)
create or replace function public.pricing__err(_v uuid, _d geography) returns text
language plpgsql as $fn$
begin
  perform public.quote_order_pricing(_v, _d, 1000, null, now());
  return 'no error raised';
exception when others then
  return sqlerrm;
end;
$fn$;

insert into _r
select 3, 'error paths', jsonb_build_object(
  'null_dropoff',  (select public.pricing__err(f.vendor_id, null::geography) from _fixture f),
  'null_vendor',   (select public.pricing__err(null, f.drop_2430) from _fixture f),
  'bad_vendor',    (select public.pricing__err('00000000-0000-0000-0000-000000000000'::uuid, f.drop_2430) from _fixture f));

-- the runner-fee policy helper on its own
insert into _r
select 4, 'pricing__runner_fee_kobo at 100 / 80 / 0', jsonb_build_object(
  'at_100', public.pricing__runner_fee_kobo(96450),
  'zero',   public.pricing__runner_fee_kobo(0),
  'null',   public.pricing__runner_fee_kobo(null));

update public.admin_settings set value = '80'::jsonb where key = 'pricing.runner_fee_pct_of_delivery';
insert into _r select 5, 'pricing__runner_fee_kobo at 80', jsonb_build_object('of_96450', public.pricing__runner_fee_kobo(96450), 'of_1', public.pricing__runner_fee_kobo(1));
update public.admin_settings set value = '100'::jsonb where key = 'pricing.runner_fee_pct_of_delivery';

-- a setting edited into the wrong jsonb type falls back instead of raising
update public.admin_settings set value = '"not a number"'::jsonb where key = 'pricing.per_km_kobo';
insert into _r
select 6, 'per_km edited to a string falls back to 15000',
  public.quote_order_pricing((select vendor_id from _fixture), (select drop_2430 from _fixture), 1100000, null, timestamptz '2026-09-11 13:00:00+01') -> 'breakdown';
update public.admin_settings set value = '15000'::jsonb where key = 'pricing.per_km_kobo';

-- surge keyed by village id rather than name, and a junk multiplier
update public.admin_settings
   set value = jsonb_build_object((select (public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01') -> 'breakdown' ->> 'village_id') from _fixture f), 2.0)
 where key = 'pricing.surge_zones';
insert into _r
select 7, 'surge keyed by village id',
  (select public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01') -> 'breakdown' from _fixture f);

update public.admin_settings set value = '{"Nkwelle":"very high"}'::jsonb where key = 'pricing.surge_zones';
insert into _r
select 8, 'junk surge value falls back to 1.0',
  (select public.quote_order_pricing(f.vendor_id, f.drop_2430, 1100000, null, timestamptz '2026-09-11 13:00:00+01') -> 'breakdown' -> 'surge_multiplier' from _fixture f);
update public.admin_settings set value = '{}'::jsonb where key = 'pricing.surge_zones';

-- grants
insert into _r
select 9, 'grants', (
  select jsonb_object_agg(p.proname || '/' || r.rolname, has_function_privilege(r.rolname, p.oid, 'execute'))
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   cross join (select rolname from pg_roles where rolname in ('anon','authenticated','service_role')) r
   where n.nspname = 'public'
     and p.proname in ('quote_order_pricing','pricing__runner_fee_kobo','pricing__setting_num'));

-- security definer + search_path on every new function
insert into _r
select 10, 'definer and search_path', (
  select jsonb_object_agg(p.proname, jsonb_build_object('definer', p.prosecdef, 'config', p.proconfig, 'volatility', p.provolatile))
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.proname like 'pricing\_\_%' or p.proname = 'quote_order_pricing'));

select jsonb_pretty(jsonb_build_object(
  'worked_examples', (select jsonb_agg(jsonb_build_object('case', name, 'note', note, 'quote', result) order by ord) from _q),
  'checks',          (select jsonb_agg(jsonb_build_object('case', name, 'result', result) order by ord) from _r)
)) as pricing_engine;

rollback;
