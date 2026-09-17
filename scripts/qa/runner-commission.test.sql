-- Runner commission — acceptance criteria, re-runnable against the live schema.
-- ============================================================================
-- docs/money-build/04-TASKS/chidi.md. Every case below is asserted, not
-- eyeballed: the last statement prints one row per case with ok = true/false
-- and raises if any of them failed.
--
--   after 20260911000003 is applied:
--     node scripts/qa/migration-dry-run.mjs scripts/qa/runner-commission.test.sql
--
--   before it is applied, prepend the migration:
--     node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000003_runner_commission.sql \
--         scripts/qa/runner-commission.test.sql
--
-- It changes settings, sets per-rider overrides, invents Amaka's plan tables
-- (20260911000004) to prove the to_regclass path, and settles a real delivery
-- TWICE. Every bit of that is rolled back at the end; nothing is left behind.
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

set local search_path = public, extensions;

create temporary table _t (
  n        serial,
  scenario text,
  expected text,
  got      text
) on commit drop;

create temporary table _who (k text primary key, id uuid) on commit drop;

insert into _who (k, id)
select 'default', r.user_id from public.runners r
  join public.profiles p on p.id = r.user_id
 where p.display_name = 'Kingsley Agu';
insert into _who (k, id)
select 'override', r.user_id from public.runners r
  join public.profiles p on p.id = r.user_id
 where p.display_name = 'Obiora Nwankwo';
insert into _who (k, id)
select 'exempt', r.user_id from public.runners r
  join public.profiles p on p.id = r.user_id
 where p.display_name = 'Uchenna Nnaji';
insert into _who (k, id)
select 'plan', r.user_id from public.runners r
  join public.profiles p on p.id = r.user_id
 where p.display_name = 'Tobe Onwuka';

-- Settings at the shipped defaults, whatever the live values happen to be.
update public.admin_settings set value = '10.0'::jsonb  where key = 'pricing.runner_commission_pct';
update public.admin_settings set value = '20000'::jsonb where key = 'pricing.runner_commission_max_kobo';

-- ----------------------------------------------------------------------------
-- 1. The arithmetic: one rounding, then the cap
-- ----------------------------------------------------------------------------

insert into _t (scenario, expected, got) values
  ('₦810 fee @ 10%, ₦200 cap',
   '8100',  public.runner__commission_amount(81000, 10.0, 20000)::text),
  ('₦4,000 fee @ 10%, ₦200 cap — the cap binds, not ₦400',
   '20000', public.runner__commission_amount(400000, 10.0, 20000)::text),
  ('₦9,000 fee @ 10%, ₦200 cap — a 10 km run costs the rider ₦200, not ₦900',
   '20000', public.runner__commission_amount(900000, 10.0, 20000)::text),
  ('rate 0% — nothing, at any fee',
   '0',     public.runner__commission_amount(900000, 0, 20000)::text),
  ('cap 0 — nothing, at any rate',
   '0',     public.runner__commission_amount(900000, 10.0, 0)::text),
  ('no cap (null) — the full percentage',
   '90000', public.runner__commission_amount(900000, 10.0, null)::text),
  ('fee 0',
   '0',     public.runner__commission_amount(0, 10.0, 20000)::text),
  ('fee null',
   '0',     public.runner__commission_amount(null, 10.0, 20000)::text),
  ('rate above 100 is clamped to the whole fee',
   '81000', public.runner__commission_amount(81000, 500, null)::text),
  ('negative rate is clamped to 0',
   '0',     public.runner__commission_amount(81000, -5, null)::text),
  ('rounded ONCE: ₦812.34 @ 7.5% = 6092.55 -> 6093',
   '6093',  public.runner__commission_amount(81234, 7.5, null)::text);

-- ----------------------------------------------------------------------------
-- 2. The resolver ladder
-- ----------------------------------------------------------------------------

-- 2a. platform default
insert into _t (scenario, expected, got)
select 'default rider: source/rate/cap',
       'default|10.0|20000',
       concat_ws('|', c.source, c.rate_pct::text, c.cap_kobo::text)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'default';

-- 2b. per-rider override columns (runners.commission_pct / _max_kobo)
update public.runners
   set commission_pct = 5.00, commission_max_kobo = 10000,
       commission_note = 'Founding rider — half rate for the first year',
       commission_set_at = now()
 where user_id = (select id from _who where k = 'override');

insert into _t (scenario, expected, got)
select 'runners.commission_pct 5% cap ₦100',
       'override|5.00|10000|Founding rider — half rate for the first year',
       concat_ws('|', c.source, c.rate_pct::text, c.cap_kobo::text, c.override_note)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'override';

-- 2c. exempt flag
update public.runners
   set commission_exempt = true, commission_note = 'Walks every delivery; no commission'
 where user_id = (select id from _who where k = 'exempt');

insert into _t (scenario, expected, got)
select 'commission_exempt: 0%, no cap, mode reads exempt too',
       'exempt|0|<null>|exempt',
       concat_ws('|', c.source, c.rate_pct::text, coalesce(c.cap_kobo::text, '<null>'), c.mode)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'exempt';

insert into _t (scenario, expected, got)
select 'exempt rider on a ₦4,000 fee is charged nothing',
       '0',
       (public.runner__commission_on(w.id, 400000) ->> 'commission_kobo')
from _who w where w.k = 'exempt';

insert into _t (scenario, expected, got)
select 'exempt rider: show_commission is false — nothing renders',
       'false',
       (public.runner__commission_on(w.id, 400000) ->> 'show_commission')
from _who w where w.k = 'exempt';

-- 2d. a runner id that is not a runner
insert into _t (scenario, expected, got)
select 'a customer is not a runner: no rows, and the seam answers zero',
       '0|0',
       concat_ws('|',
         (select count(*)::text from public.runner_commission_resolve(c.id)),
         (public.settle__runner_commission(null, c.id, 81000) ->> 'commission_kobo'))
from (select p.id from public.profiles p
       where not exists (select 1 from public.runners r where r.user_id = p.id)
       limit 1) c;

insert into _t (scenario, expected, got) values
  ('seam 2 with a null runner', '0|none',
   concat_ws('|',
     public.settle__runner_commission(null, null, 81000) ->> 'commission_kobo',
     public.settle__runner_commission(null, null, 81000) ->> 'source'));

-- ----------------------------------------------------------------------------
-- 3. Zero is a complete no-op
-- ----------------------------------------------------------------------------

update public.admin_settings set value = '0'::jsonb where key = 'pricing.runner_commission_pct';

insert into _t (scenario, expected, got)
select 'rate 0: commission, show_commission, and the whole fee kept',
       '0|false|81000',
       concat_ws('|',
         public.runner__commission_on(w.id, 81000) ->> 'commission_kobo',
         public.runner__commission_on(w.id, 81000) ->> 'show_commission',
         public.runner__commission_on(w.id, 81000) ->> 'net_kobo')
from _who w where w.k = 'default';

update public.admin_settings set value = '10.0'::jsonb where key = 'pricing.runner_commission_pct';

-- A negative cap is the "no cap at all" escape hatch.
update public.admin_settings set value = '-1'::jsonb where key = 'pricing.runner_commission_max_kobo';

insert into _t (scenario, expected, got)
select 'negative default cap means uncapped: ₦9,000 @ 10% = ₦900',
       '<null>|90000',
       concat_ws('|',
         coalesce(public.runner__commission_on(w.id, 900000) ->> 'cap_kobo', '<null>'),
         public.runner__commission_on(w.id, 900000) ->> 'commission_kobo')
from _who w where w.k = 'default';

update public.admin_settings set value = '20000'::jsonb where key = 'pricing.runner_commission_max_kobo';

-- ----------------------------------------------------------------------------
-- 4. Amaka's tables (20260911000004) — the to_regclass path
-- ----------------------------------------------------------------------------
-- Built here exactly as contract §2.3 specifies, to prove the resolver starts
-- reading plans the moment they exist without an edit. All of it is rolled back.

do $$
begin
  create type public.plan_audience as enum ('vendor', 'runner');
exception when duplicate_object then null;
end $$;

alter table public.subscription_plans
  add column if not exists audience public.plan_audience not null default 'vendor',
  add column if not exists commission_max_kobo bigint,
  add column if not exists payout_speed text not null default 'next_day',
  add column if not exists payout_fee_kobo bigint not null default 0,
  add column if not exists dispatch_boost int not null default 0;

create table if not exists public.runner_subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  runner_id            uuid not null references public.runners(user_id) on delete cascade,
  plan_id              uuid not null references public.subscription_plans(id) on delete restrict,
  status               public.sub_status not null default 'active',
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz not null,
  cancel_at_period_end boolean not null default false,
  source               text not null default 'self',
  note                 text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.runner_billing_overrides (
  runner_id       uuid primary key references public.runners(user_id) on delete cascade,
  mode            text,
  custom_fee_pct  numeric(5,2),
  custom_max_kobo bigint,
  plan_id         uuid references public.subscription_plans(id) on delete set null,
  note            text,
  set_by          uuid references public.profiles(id) on delete set null,
  set_at          timestamptz not null default now()
);

insert into public.subscription_plans
  (code, name, price_kobo, interval, features, commission_pct, commission_max_kobo, audience, is_active)
values
  ('runner_plus', 'Runner Plus', 200000, 'month', array['trips','wallet','analytics'], 5.00, 15000, 'runner', true),
  ('runner_pro',  'Runner Pro',  500000, 'month', array['trips','wallet','analytics','instant_payout'], 0.00, 0, 'runner', true)
on conflict (code) do update
  set commission_pct = excluded.commission_pct,
      commission_max_kobo = excluded.commission_max_kobo,
      audience = excluded.audience;

-- 4a. live Plus subscription
insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_end)
select (select id from _who where k = 'plan'), p.id, 'active', now() + interval '20 days'
from public.subscription_plans p where p.code = 'runner_plus';

insert into _t (scenario, expected, got)
select 'active Runner Plus: 5%, ₦150 cap, plan named',
       'plan|5.00|15000|runner_plus|subscription',
       concat_ws('|', c.source, c.rate_pct::text, c.cap_kobo::text, c.plan_code, c.mode)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

insert into _t (scenario, expected, got)
select 'Runner Plus on a ₦4,000 fee: cap ₦150 binds before 5% (₦200)',
       '15000',
       (public.runner__commission_on(w.id, 400000) ->> 'commission_kobo')
from _who w where w.k = 'plan';

-- 4b. Runner Pro is a genuine 0% — and still invisible
update public.runner_subscriptions
   set plan_id = (select id from public.subscription_plans where code = 'runner_pro')
 where runner_id = (select id from _who where k = 'plan');

insert into _t (scenario, expected, got)
select 'Runner Pro: 0%, and show_commission false',
       'plan|0.00|0|false',
       concat_ws('|', c.source, c.rate_pct::text, c.cap_kobo::text,
                 public.runner__commission_on(w.id, 400000) ->> 'show_commission')
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

-- 4c. lapsed falls back to the DEFAULT, never to the plan and never to 0
update public.runner_subscriptions
   set status = 'past_due',
       current_period_start = now() - interval '40 days',
       current_period_end   = now() - interval '10 days'
 where runner_id = (select id from _who where k = 'plan');

insert into _t (scenario, expected, got)
select 'lapsed Runner Pro (10 days past, 3 grace days): the platform default, not 0%',
       'default|10.0|20000',
       concat_ws('|', c.source, c.rate_pct::text, c.cap_kobo::text)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

-- 4d. inside the grace window it is still live
update public.runner_subscriptions
   set status = 'active',
       current_period_end = now() - interval '1 day'
 where runner_id = (select id from _who where k = 'plan');

insert into _t (scenario, expected, got)
select 'one day past the period end, inside the 3-day grace: still the plan',
       'plan|0.00',
       concat_ws('|', c.source, c.rate_pct::text)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

-- 4e. an admin override outranks the plan
update public.runner_subscriptions
   set status = 'active', current_period_end = now() + interval '20 days'
 where runner_id = (select id from _who where k = 'plan');

insert into public.runner_billing_overrides (runner_id, mode, custom_fee_pct, custom_max_kobo, note)
values ((select id from _who where k = 'plan'), 'platform_pct', 12.50, 30000,
        'Repeated late deliveries — reviewed monthly');

insert into _t (scenario, expected, got)
select 'override 12.5% beats an active Runner Pro',
       'override|12.50|30000|<null>',
       concat_ws('|', c.source, c.rate_pct::text, c.cap_kobo::text, coalesce(c.plan_code, '<null>'))
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

-- 4f. exempt beats everything
update public.runner_billing_overrides
   set mode = 'exempt', custom_fee_pct = null, custom_max_kobo = null
 where runner_id = (select id from _who where k = 'plan');

insert into _t (scenario, expected, got)
select 'override exempt beats an active plan and an override rate',
       'exempt|0|<null>',
       concat_ws('|', c.source, c.rate_pct::text, coalesce(c.cap_kobo::text, '<null>'))
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

-- 4g. a forced plan with no subscription of its own
delete from public.runner_subscriptions where runner_id = (select id from _who where k = 'plan');
update public.runner_billing_overrides
   set mode = null,
       plan_id = (select id from public.subscription_plans where code = 'runner_plus')
 where runner_id = (select id from _who where k = 'plan');

insert into _t (scenario, expected, got)
select 'admin forces Runner Plus with no subscription row: the plan applies',
       'plan|5.00|15000|runner_plus',
       concat_ws('|', c.source, c.rate_pct::text, c.cap_kobo::text, c.plan_code)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

-- 4h. the per-rider column sits BELOW the plan, so a paying rider keeps the plan rate
update public.runners set commission_pct = 10.00
 where user_id = (select id from _who where k = 'plan');

insert into _t (scenario, expected, got)
select 'a stale runners.commission_pct does not overcharge a rider on a plan',
       'plan|5.00',
       concat_ws('|', c.source, c.rate_pct::text)
from _who w, lateral public.runner_commission_resolve(w.id) c
where w.k = 'plan';

-- ----------------------------------------------------------------------------
-- 5. Settlement, twice, on a real order
-- ----------------------------------------------------------------------------
-- The rider is the 'default' rider at 10% capped ₦200. auth.uid() is set to
-- them so runner__resolve() and every RLS-ish guard sees the real caller —
-- security definer changes the database role, not the JWT.

do $$
declare
  v_runner uuid := (select id from _who where k = 'default');
  v_order  uuid;
  v_fee    bigint;
  v_tip    bigint;
  v_before jsonb;
  v_after  jsonb;
  v_res    jsonb;
  v_chk    jsonb;
  v_err    text;
begin
  -- A delivered order of this rider's, rewound to en_route with its money rows
  -- removed, so settlement runs for real on real data.
  select o.id into v_order
  from public.orders o
  where o.runner_id = v_runner and o.status = 'delivered'
    and o.vendor_id is not null and coalesce(o.tip_kobo, 0) > 0
  order by o.delivered_at desc limit 1;

  if v_order is null then
    insert into _t (scenario, expected, got) values ('settlement', 'an order to settle', 'none found');
    return;
  end if;

  delete from public.wallet_transactions where related_order_id = v_order;
  delete from public.platform_ledger      where related_order_id = v_order;
  update public.orders set status = 'en_route', delivered_at = null where id = v_order;

  select o.runner_fee_kobo, o.tip_kobo into v_fee, v_tip from public.orders o where o.id = v_order;

  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_runner, 'role', 'authenticated')::text, true);

  -- the disclosure the rider saw before accepting
  insert into _t (scenario, expected, got)
  select 'disclosure before acceptance: fee, 10%, net, tip untouched, payout',
         concat_ws('|', v_fee::text, '10.0',
                        (v_fee - least(round(v_fee * 0.10), 20000))::text,
                        v_tip::text,
                        (v_fee - least(round(v_fee * 0.10), 20000) + v_tip)::text),
         concat_ws('|', d ->> 'fee_kobo', d ->> 'rate_pct', d ->> 'net_fee_kobo',
                        d ->> 'tip_kobo', d ->> 'payout_kobo')
  from public.runner_trip_earnings(v_order, v_runner) d;

  -- `runner.delivery_photo_required` is on, and the path must be
  -- <runner_id>/<file> inside the runner-media bucket.
  v_res := public.runner_confirm_delivery(v_order, null, v_runner::text || '/proof.jpg');

  select jsonb_build_object(
    'wallet',   (select coalesce(sum(amount_kobo), 0) from public.wallet_transactions
                  where related_order_id = v_order and wallet_id = v_runner),
    'ledger',   (select coalesce(sum(signed_kobo), 0) from public.platform_ledger
                  where related_order_id = v_order),
    'comm',     (select coalesce(sum(signed_kobo), 0) from public.platform_ledger
                  where related_order_id = v_order and source = 'runner_commission'),
    'rows',     (select count(*) from public.platform_ledger where related_order_id = v_order)
  ) into v_before;

  insert into _t (scenario, expected, got) values
    ('settled: commission = min(10% of fee, ₦200)',
     least(round(v_fee * 0.10), 20000)::text,
     v_res ->> 'commission_kobo'),
    ('settled: the rider is credited the NET fee',
     (v_fee - least(round(v_fee * 0.10), 20000))::text,
     v_res ->> 'net_fee_kobo'),
    ('settled: the tip is untouched',
     v_tip::text,
     v_res ->> 'tip_kobo'),
    ('settled: platform_ledger holds the commission',
     least(round(v_fee * 0.10), 20000)::text,
     (v_before ->> 'comm')),
    ('settled: three platform_ledger rows (vendor commission, service fee, runner commission)',
     '3', (v_before ->> 'rows'));

  v_chk := public.order_settlement_check(v_order);
  insert into _t (scenario, expected, got) values
    ('order_settlement_check balances', 'true', v_chk ->> 'balanced');

  -- second run: a no-op, not a double credit
  begin
    perform public.runner_confirm_delivery(v_order, null, v_runner::text || '/proof.jpg');
    v_err := 'no error';
  exception when others then
    v_err := sqlerrm;
  end;

  select jsonb_build_object(
    'wallet',   (select coalesce(sum(amount_kobo), 0) from public.wallet_transactions
                  where related_order_id = v_order and wallet_id = v_runner),
    'ledger',   (select coalesce(sum(signed_kobo), 0) from public.platform_ledger
                  where related_order_id = v_order),
    'comm',     (select coalesce(sum(signed_kobo), 0) from public.platform_ledger
                  where related_order_id = v_order and source = 'runner_commission'),
    'rows',     (select count(*) from public.platform_ledger where related_order_id = v_order)
  ) into v_after;

  insert into _t (scenario, expected, got) values
    ('second settlement is refused', 'bad_status', v_err),
    ('second settlement changed nothing', v_before::text, v_after::text);

  perform set_config('request.jwt.claims', null, true);
end $$;

-- ----------------------------------------------------------------------------
-- 5b. Contract §4 — Chidi's resolver and Amaka's read model must agree
-- ----------------------------------------------------------------------------
-- "Amaka's runner_billing_resolve is the richer read model for UI; it must agree
-- with Chidi's resolver on fee_pct and cap_kobo for every runner, and a QA
-- assertion checks exactly that." This is that assertion. It runs against the
-- REAL seeded riders (the overrides set above have been rolled into this
-- transaction, which is the point — they must agree in every state, not just
-- the default one). Skipped, not failed, before 20260911000004 lands.

do $$
begin
  if to_regprocedure('public.runner_billing_resolve(uuid)') is null then
    insert into _t (scenario, expected, got)
    values ('Chidi and Amaka agree on fee_pct and cap_kobo for every runner',
            'skipped', 'skipped');
    return;
  end if;

  insert into _t (scenario, expected, got)
  select 'Chidi and Amaka agree on fee_pct and cap_kobo for every runner',
         count(*)::text || ' of ' || count(*)::text,
         count(*) filter (
           where c.rate_pct = a.fee_pct
             and c.cap_kobo is not distinct from a.cap_kobo
         )::text || ' of ' || count(*)::text
  from public.runners r
  cross join lateral public.runner_commission_resolve(r.user_id) c
  cross join lateral public.runner_billing_resolve(r.user_id)    a;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Results
-- ----------------------------------------------------------------------------

do $$
declare
  v_fail int;
begin
  select count(*) into v_fail from _t where expected is distinct from got;
  if v_fail > 0 then
    raise warning 'runner-commission: % case(s) FAILED', v_fail;
  end if;
end $$;

select n, scenario, expected, got, (expected is not distinct from got) as ok
from _t order by n;

rollback;
