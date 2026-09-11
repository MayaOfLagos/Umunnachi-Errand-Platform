-- Money build 4/8: runner subscription plans and entitlements.
-- ============================================================================
-- Contract: docs/money-build/02-CONTRACT.md §2.3 (schema) and §4 (resolvers).
-- Design:   docs/money-build/01-DESIGN.md §4.3 (the plans) and ADR-004.
--
-- This is an EXTENSION of the vendor billing stack, not a second one.
-- `subscription_plans` was never vendor-specific -- its columns are code, name,
-- price_kobo, interval, trial_days, features[], commission_pct, and only
-- `vendor_subscriptions.vendor_id` ever bound a plan to a vendor. So the plan
-- table gains an `audience`, the runner gets his own subscription and override
-- tables, and `billing_apply_payment` / `billing_expire_due` / the grace logic
-- are reused rather than copied.
--
-- What is deliberately NOT mirrored from the vendor stack:
--
--   * There is no onboarding tier. `vendor__entitlements` locks every feature
--     for a vendor whose KYC is not approved. A rider whose KYC is not approved
--     cannot go online at all, and locking his wallet, payouts or ratings on top
--     of that would break the one rule this slice must not break.
--
--   * Nothing a rider needs to work, be paid, be rated or be safe is sellable.
--     `runner__never_gated()` is a hard-coded floor -- not a setting -- and every
--     lock list is filtered through it. An operator who puts `payouts` in
--     `billing.runner_locked_features_when_lapsed` gets a no-op. `support` is not
--     a feature key in either audience, which is the strongest form of the rule:
--     there is no switch to throw.
--
--   * `dispatch_boost` is capped at 2 by a check constraint (ADR-004) and the
--     grade gap in `dispatch_rank` is 10, so a plan can never out-rank
--     performance. `dispatch__plan_boost` clamps a second time and
--     `find_dispatch_candidates` clamps a third. Do not raise the cap and do not
--     add a second boost path.
--
-- Resolution (runner_billing_resolve, mirroring vendor_billing_resolve):
--   mode     = override.mode ?? 'subscription' when ANY runner_subscriptions row
--              exists ?? billing.runner_default_mode. The middle term is the fix
--              20260908000007 had to make for vendors: without it a rider who
--              paid for a plan resolves to platform_pct and gets none of it.
--   status   = EFFECTIVE, computed live -- an active row past its period end is
--              past_due (or cancelled when cancel_at_period_end), and past_due
--              beyond billing.runner_grace_days is expired.
--   fee_pct  = exempt -> 0 | custom override -> its rate | a live plan ->
--              plan.commission_pct | else pricing.runner_commission_pct
--   cap_kobo = exempt -> null | custom override -> custom_max_kobo ?? default |
--              a live plan -> plan.commission_max_kobo | else
--              pricing.runner_commission_max_kobo
--
-- `runner_commission_resolve` (contract §4, Chidi's signature) is replaced here
-- with the plan-aware version, by agreement recorded in 06-LOG.md. It is a
-- projection of the same internal state function `runner_billing_resolve` reads,
-- so the two cannot disagree on fee_pct or cap_kobo. `scripts/qa/runner-plans.mjs`
-- asserts it anyway.
--
-- Every new table: RLS on, owner read + admin read, no client writes.
-- Every new function: security definer, search_path pinned, caller resolved
-- server-side, audit row written on every mutation.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. plan_audience, and the plan columns a runner plan needs
-- ----------------------------------------------------------------------------

do $$
begin
  create type public.plan_audience as enum ('vendor', 'runner');
exception when duplicate_object then null;
end $$;

alter table public.subscription_plans
  add column if not exists audience public.plan_audience not null default 'vendor';

-- The three plans that exist today are vendor plans. The column default already
-- says so; this is here so a re-run after somebody has edited one is still right.
update public.subscription_plans set audience = 'vendor'
 where code in ('free', 'starter', 'pro') and audience <> 'vendor';

alter table public.subscription_plans
  add column if not exists commission_max_kobo bigint check (commission_max_kobo is null or commission_max_kobo >= 0),
  add column if not exists payout_speed        text    not null default 'next_day'
    check (payout_speed in ('next_day', 'same_day', 'instant')),
  add column if not exists payout_fee_kobo     bigint  not null default 0 check (payout_fee_kobo >= 0),
  add column if not exists dispatch_boost      int     not null default 0 check (dispatch_boost between 0 and 2);

comment on column public.subscription_plans.audience is
  'Who the plan is sold to. A vendor plan must never be offered to a runner or a runner plan to a vendor -- every read site filters on this.';
comment on column public.subscription_plans.commission_max_kobo is
  'Per-order ceiling on commission, in kobo. null = uncapped. The cap is what riders repeat to each other, and it costs Errand margin on exactly the long trips that are hardest to fill anyway.';
comment on column public.subscription_plans.dispatch_boost is
  'ADR-004. A tie-break INSIDE one distance band and one grade, 0..2, against a grade gap of 10. Money buys rate and speed; performance buys reach. Raising this cap makes Errand pay-to-play.';

create index if not exists subscription_plans_audience_idx
  on public.subscription_plans (audience, sort_order, price_kobo);

-- ----------------------------------------------------------------------------
-- 2. Feature keys, scoped by audience
-- ----------------------------------------------------------------------------
-- Contract §2.3 says to add `instant_payout` and `surge_access` to
-- `billing.feature_keys`, and the runner plans also need `trips`. That list is
-- what `admin_upsert_plan` validates a plan's features against, so it has to be
-- the union. But `vendor__entitlements` loops over EVERY key in it and locks
-- anything the vendor's plan does not list -- so appending three runner keys to
-- the shared list would silently have given all twelve vendors three new locked
-- features and the admin vendor editor three nonsense toggles.
--
-- So the union stays the union, and the two entitlement functions loop over an
-- audience-scoped list instead. The vendor list is seeded byte-for-byte with the
-- eleven keys vendors have today: vendor behaviour does not move.

do $$
declare
  v_union text[];
  v_desc  text := 'Every feature key the platform knows about, across both audiences. A plan may only list keys from here. Vendor and runner surfaces each read their own subset (billing.vendor_feature_keys / billing.runner_feature_keys).';
begin
  select array_agg(distinct k order by k)
    into v_union
    from unnest(
      -- billing__feature_keys() falls back to the eleven vendor keys when the
      -- row is missing, so this is a union in every case, never a replacement.
      coalesce(public.billing__feature_keys(), '{}'::text[])
      || array['trips', 'instant_payout', 'surge_access']
    ) k;

  insert into public.admin_settings (key, value, description, is_public)
  values ('billing.feature_keys', to_jsonb(v_union), v_desc, true)
  on conflict (key) do update set value = to_jsonb(v_union), description = v_desc;
end $$;

insert into public.admin_settings (key, value, description, is_public) values
  ('billing.vendor_feature_keys',
   '["orders","menu","inventory","wallet","payouts","ratings","analytics","branding","notifications","priority_dispatch","featured_listing"]'::jsonb,
   'The feature keys that mean something to a vendor. vendor__entitlements resolves exactly these and nothing else.',
   false),
  ('billing.runner_feature_keys',
   '["trips","wallet","payouts","ratings","notifications","analytics","instant_payout","priority_dispatch","surge_access"]'::jsonb,
   'The feature keys that mean something to a runner. Note what is absent: there is no key for support, because support is never withheld from a rider.',
   false),
  ('billing.runner_locked_features_when_lapsed',
   '["analytics","instant_payout","priority_dispatch","surge_access"]'::jsonb,
   'What a rider loses when a subscription lapses. Only rate, payout speed, insight and the dispatch tie-break are sellable -- trips, wallet, payouts, ratings and notifications are filtered back in whatever this says, by runner__never_gated().',
   false),
  ('billing.runner_locked_features_on_platform_pct',
   '["analytics","instant_payout","priority_dispatch","surge_access"]'::jsonb,
   'What a rider on no plan at all does not get. The same floor applies: the basics are never in this list, whatever it says.',
   false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 3. Settings (contract §6)
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('billing.runner_default_mode', '"platform_pct"'::jsonb,
   'How a rider is charged when there is no override and no subscription. platform_pct = the per-trip commission rate from Pricing. subscription = a plan is expected.',
   false),
  ('billing.runner_grace_days', '3'::jsonb,
   'How many days after a runner plan period ends before the plan is treated as lapsed. During grace the rider keeps the plan rate and every plan feature.',
   false),
  ('billing.runner_subscription_required', 'false'::jsonb,
   'When on, a rider with no plan at all counts as lapsed. Off is how this ships: the free plan is a real plan and nobody is forced onto a paid one.',
   false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 4. The three runner plans (contract §2.3)
-- ----------------------------------------------------------------------------

insert into public.subscription_plans
  (code, name, description, price_kobo, interval, trial_days, features, commission_pct,
   commission_max_kobo, payout_speed, payout_fee_kobo, dispatch_boost, audience, is_active, sort_order)
values
  ('runner_free', 'Runner',
   'Ride on Errand and pay the standard commission on each trip. Your wallet, payouts, ratings and trip history are yours on every plan, including this one.',
   0, 'month', 0,
   '{trips,wallet,payouts,ratings,notifications}', 10.00, 20000, 'next_day', 0, 0, 'runner', true, 110),
  ('runner_plus', 'Runner Plus',
   'Half the commission, a lower cap, same-day payouts and a weekly breakdown of where your money came from.',
   200000, 'month', 0,
   '{trips,wallet,payouts,ratings,notifications,analytics,instant_payout}', 5.00, 15000, 'same_day', 5000, 1, 'runner', true, 120),
  ('runner_pro', 'Runner Pro',
   'No commission at all, instant payouts with no fee, and your best hours and zones. You keep every naira of every fee.',
   500000, 'month', 0,
   '{trips,wallet,payouts,ratings,notifications,analytics,instant_payout,priority_dispatch,surge_access}', 0.00, 0, 'instant', 0, 2, 'runner', true, 130)
on conflict (code) do nothing;

-- A re-run against a database where somebody edited a plan by hand: the numbers
-- that decide money and dispatch are restored, the wording is left alone.
update public.subscription_plans p
   set audience            = 'runner',
       commission_pct      = v.commission_pct,
       commission_max_kobo = v.commission_max_kobo,
       payout_speed        = v.payout_speed,
       payout_fee_kobo     = v.payout_fee_kobo,
       dispatch_boost      = v.dispatch_boost
  from (values
    ('runner_free', 10.00::numeric, 20000::bigint, 'next_day',    0::bigint, 0),
    ('runner_plus',  5.00::numeric, 15000::bigint, 'same_day', 5000::bigint, 1),
    ('runner_pro',   0.00::numeric,     0::bigint, 'instant',     0::bigint, 2)
  ) as v(code, commission_pct, commission_max_kobo, payout_speed, payout_fee_kobo, dispatch_boost)
 where p.code = v.code
   and (p.audience is distinct from 'runner'::public.plan_audience
        or p.commission_pct is distinct from v.commission_pct
        or p.commission_max_kobo is distinct from v.commission_max_kobo
        or p.payout_speed is distinct from v.payout_speed
        or p.payout_fee_kobo is distinct from v.payout_fee_kobo
        or p.dispatch_boost is distinct from v.dispatch_boost);

-- ----------------------------------------------------------------------------
-- 5. runner_subscriptions / runner_billing_overrides / runner_feature_overrides
-- ----------------------------------------------------------------------------
-- Column for column with the vendor tables, `vendor_id` swapped for `runner_id`,
-- reusing `public.sub_status` rather than a parallel enum (contract §2.3).

create table if not exists public.runner_subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  runner_id            uuid not null references public.runners(user_id) on delete cascade,
  plan_id              uuid not null references public.subscription_plans(id) on delete restrict,
  status               public.sub_status not null default 'active',
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz not null,
  cancel_at_period_end boolean not null default false,
  source               text not null default 'self' check (source in ('self', 'admin')),
  note                 text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

drop trigger if exists runner_subscriptions_set_updated_at on public.runner_subscriptions;
create trigger runner_subscriptions_set_updated_at before update on public.runner_subscriptions
  for each row execute function public.set_updated_at();

create unique index if not exists runner_subscriptions_one_live
  on public.runner_subscriptions (runner_id) where status not in ('cancelled', 'expired');
create index if not exists runner_subscriptions_runner_idx on public.runner_subscriptions (runner_id, created_at desc);
create index if not exists runner_subscriptions_due_idx on public.runner_subscriptions (current_period_end)
  where status in ('trialing', 'active', 'past_due');

alter table public.runner_subscriptions enable row level security;

drop policy if exists runner_subscriptions_owner_read on public.runner_subscriptions;
create policy runner_subscriptions_owner_read on public.runner_subscriptions
  for select to authenticated
  using (runner_id = (select auth.uid()));

drop policy if exists runner_subscriptions_admin_read on public.runner_subscriptions;
create policy runner_subscriptions_admin_read on public.runner_subscriptions
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_subscriptions from public, anon, authenticated;
grant select on public.runner_subscriptions to authenticated;
grant all on public.runner_subscriptions to service_role;

create table if not exists public.runner_billing_overrides (
  runner_id       uuid primary key references public.runners(user_id) on delete cascade,
  mode            text check (mode in ('platform_pct', 'subscription', 'exempt')),
  custom_fee_pct  numeric(5,2) check (custom_fee_pct is null or custom_fee_pct between 0 and 100),
  custom_max_kobo bigint check (custom_max_kobo is null or custom_max_kobo >= 0),
  plan_id         uuid references public.subscription_plans(id) on delete set null,
  note            text,
  set_by          uuid references public.profiles(id) on delete set null,
  set_at          timestamptz not null default now()
);

comment on table public.runner_billing_overrides is
  'Admin control over one rider''s rate, mirroring vendor_billing_overrides. Note that a custom rate is keyed off custom_fee_pct being set rather than a custom_pct mode (contract §2.3) -- so an admin can pin a rate without taking the rider off their plan.';

alter table public.runner_billing_overrides enable row level security;

drop policy if exists runner_billing_overrides_owner_read on public.runner_billing_overrides;
create policy runner_billing_overrides_owner_read on public.runner_billing_overrides
  for select to authenticated
  using (runner_id = (select auth.uid()));

drop policy if exists runner_billing_overrides_admin_read on public.runner_billing_overrides;
create policy runner_billing_overrides_admin_read on public.runner_billing_overrides
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_billing_overrides from public, anon, authenticated;
grant select on public.runner_billing_overrides to authenticated;
grant all on public.runner_billing_overrides to service_role;

-- Design §4.5 asks for per-rider feature overrides alongside the rate override.
-- The table and the read path are here so that the entitlement engine is whole;
-- the admin RPC that writes it is Uche's (`admin_set_runner_feature`), and it is
-- flagged to him in 07-REQUESTS.md.
create table if not exists public.runner_feature_overrides (
  runner_id uuid not null references public.runners(user_id) on delete cascade,
  feature   text not null,
  enabled   boolean not null,
  note      text,
  set_by    uuid references public.profiles(id) on delete set null,
  set_at    timestamptz not null default now(),
  primary key (runner_id, feature)
);

alter table public.runner_feature_overrides enable row level security;

drop policy if exists runner_feature_overrides_owner_read on public.runner_feature_overrides;
create policy runner_feature_overrides_owner_read on public.runner_feature_overrides
  for select to authenticated
  using (runner_id = (select auth.uid()));

drop policy if exists runner_feature_overrides_admin_read on public.runner_feature_overrides;
create policy runner_feature_overrides_admin_read on public.runner_feature_overrides
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_feature_overrides from public, anon, authenticated;
grant select on public.runner_feature_overrides to authenticated;
grant all on public.runner_feature_overrides to service_role;

-- ----------------------------------------------------------------------------
-- 6. subscription_payments carries a runner as well as a vendor
-- ----------------------------------------------------------------------------
-- Extending the existing payments table rather than forking it is what keeps
-- `billing_apply_payment`, the Paystack webhook, billing-verify and the admin
-- revenue-per-plan figure working for both audiences with one code path.
-- `subscription_id` keeps its FK to vendor_subscriptions and stays null for a
-- runner payment, which gets `runner_subscription_id` instead.

alter table public.subscription_payments alter column vendor_id drop not null;

alter table public.subscription_payments
  add column if not exists runner_id uuid references public.runners(user_id) on delete cascade,
  add column if not exists runner_subscription_id uuid references public.runner_subscriptions(id) on delete set null;

alter table public.subscription_payments drop constraint if exists subscription_payments_one_party;
alter table public.subscription_payments
  add constraint subscription_payments_one_party
  check ((vendor_id is not null) <> (runner_id is not null));

create index if not exists subscription_payments_runner_idx
  on public.subscription_payments (runner_id, created_at desc) where runner_id is not null;

drop policy if exists subscription_payments_runner_read on public.subscription_payments;
create policy subscription_payments_runner_read on public.subscription_payments
  for select to authenticated
  using (runner_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- 7. Helpers
-- ----------------------------------------------------------------------------

-- `billing__feature_keys()` gains an audience, defaulting to 'vendor'.
--
-- Taking a default parameter rather than adding a second function is what keeps
-- this change off the vendor stack entirely: `vendor__entitlements` and
-- `admin_set_vendor_feature` both call `billing__feature_keys()` with no
-- arguments, and both keep resolving to exactly the eleven keys vendors have
-- today, with not one character edited in either of them. The zero-argument
-- version has to be dropped first, or a bare call is ambiguous between the two.
drop function if exists public.billing__feature_keys();

create or replace function public.billing__feature_keys(_audience text default 'vendor')
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select case
    when _audience = 'runner' then
      public.billing__setting_array('billing.runner_feature_keys',
        array['trips', 'wallet', 'payouts', 'ratings', 'notifications', 'analytics', 'instant_payout', 'priority_dispatch', 'surge_access'])
    when _audience = 'all' then
      public.billing__setting_array('billing.feature_keys',
        array['orders', 'menu', 'inventory', 'wallet', 'payouts', 'ratings', 'analytics', 'branding', 'notifications', 'priority_dispatch', 'featured_listing', 'trips', 'instant_payout', 'surge_access'])
    else
      public.billing__setting_array('billing.vendor_feature_keys',
        array['orders', 'menu', 'inventory', 'wallet', 'payouts', 'ratings', 'analytics', 'branding', 'notifications', 'priority_dispatch', 'featured_listing'])
  end;
$$;

comment on function public.billing__feature_keys(text) is
  'The feature keys one audience resolves; ''all'' returns the union, which is the registry a plan''s features are validated against. Defaults to ''vendor'' so that every pre-existing zero-argument call site keeps its exact behaviour.';

-- The floor. NOT a setting, on purpose: an operator cannot lower it, an admin
-- feature override cannot beat it, and a lapse cannot take it away. If you find
-- yourself adding to this list, you are probably right; if you find yourself
-- taking something out of it, stop and read 04-TASKS/amaka.md.
create or replace function public.runner__never_gated()
returns text[]
language sql
immutable
as $$
  select array['trips', 'wallet', 'payouts', 'ratings', 'notifications']::text[];
$$;

comment on function public.runner__never_gated() is
  'Features a rider keeps at every tier, on a lapse, on a cancellation and against an admin override: trips, wallet, payouts, ratings, notifications. Support is not listed because it is not a feature key at all in either audience -- there is no switch to throw.';

-- ----------------------------------------------------------------------------
-- 8. Resolution: runner__billing_state (internal) and runner_billing_resolve
-- ----------------------------------------------------------------------------
-- Two functions rather than one, on purpose. `runner_billing_resolve` is the
-- read model a rider's own app calls, so it carries a caller check;
-- `runner__billing_state` is the unguarded internal that the entitlement engine
-- and the views read.
--
-- THE RATE IS NOT COMPUTED HERE. Contract §4: "runner_commission_resolve is the
-- single source of truth for the rate ... Amaka's runner_billing_resolve is the
-- richer read model for UI; it must agree with Chidi's resolver on fee_pct and
-- cap_kobo." So `mode`, `fee_pct`, `cap_kobo`, `fee_source`, `exempt` and
-- `override_note` are read straight out of `runner_commission_resolve` rather
-- than recomputed from the same tables. Two ladders that must agree is the
-- failure this slice was most likely to ship; one ladder, read twice, cannot
-- disagree. `scripts/qa/runner-plans.mjs` asserts it across every rider anyway,
-- because "cannot disagree by construction" is an argument and an assertion is
-- evidence. What this function adds is everything his resolver does not carry:
-- the held plan whether or not it sets the rate, the effective status, grace,
-- the period, and the plan's payout and dispatch columns.

create or replace function public.runner__billing_state(_runner_id uuid)
returns table (
  runner_id               uuid,
  mode                    text,
  default_mode            text,
  override_mode           text,
  override_fee_pct        numeric,
  override_max_kobo       bigint,
  override_plan_id        uuid,
  override_note           text,
  override_set_by         uuid,
  override_set_at         timestamptz,
  plan_id                 uuid,
  plan_code               text,
  plan_name               text,
  plan_price_kobo         bigint,
  plan_interval           text,
  plan_features           text[],
  plan_commission_pct     numeric,
  plan_commission_max_kobo bigint,
  plan_payout_speed       text,
  plan_payout_fee_kobo    bigint,
  plan_dispatch_boost     int,
  subscription_id         uuid,
  raw_status              text,
  status                  text,
  current_period_start    timestamptz,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean,
  subscription_source     text,
  grace_days              int,
  grace_ends_at           timestamptz,
  in_grace                boolean,
  lapsed                  boolean,
  exempt                  boolean,
  fee_pct                 numeric,
  cap_kobo                bigint,
  fee_source              text,
  days_left               int,
  rate_from_plan          boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with cfg as (
    select
      public.billing__setting_text('billing.runner_default_mode', 'platform_pct')                           as default_mode,
      coalesce(public.billing__setting_text('billing.runner_grace_days', '3')::int, 3)                       as grace_days,
      coalesce(public.billing__setting_text('billing.runner_subscription_required', 'false')::boolean, false) as subscription_required
  ),
  cr as (
    -- Chidi's resolver, 20260911000003. The one ladder.
    select * from public.runner_commission_resolve(_runner_id)
  ),
  r as (
    select x.user_id from public.runners x where x.user_id = _runner_id
  ),
  o as (
    select * from public.runner_billing_overrides b where b.runner_id = _runner_id
  ),
  s as (
    select t.*, pl.price_kobo as sub_plan_price_kobo
    from public.runner_subscriptions t
    join public.subscription_plans pl on pl.id = t.plan_id
    where t.runner_id = _runner_id
    order by (t.status not in ('cancelled', 'expired')) desc, t.created_at desc
    limit 1
  ),
  eff as (
    select
      s.id, s.plan_id, s.status::text as raw_status, s.current_period_start,
      s.current_period_end, s.cancel_at_period_end, s.source,
      case
        when s.id is null then 'none'
        -- A free plan cannot lapse. It costs nothing, so there is no payment to
        -- miss and no grace period to run out -- it just renews. Without this a
        -- rider on the free Runner plan reads as `past_due` the day after their
        -- period end and `expired` three days later, which would be a lapse
        -- notification, a locked feature list and a support call, all for a plan
        -- nobody was ever billed for. billing_expire_due rolls the stored period
        -- forward so the row does not drift; this keeps the live answer right in
        -- between two cron runs.
        when s.sub_plan_price_kobo = 0 and s.status in ('active', 'trialing')
             and not s.cancel_at_period_end then 'active'
        when s.status in ('active', 'trialing') and s.current_period_end < now() then
          case when s.cancel_at_period_end then 'cancelled'
               when s.current_period_end + make_interval(days => cfg.grace_days) < now() then 'expired'
               else 'past_due' end
        when s.status = 'past_due' and s.current_period_end + make_interval(days => cfg.grace_days) < now() then 'expired'
        else s.status::text
      end as status
    from cfg left join s on true
  ),
  m as (
    -- The plan the rider HOLDS (or has been forced onto), whether or not it is
    -- the thing setting the rate -- a lapsed Pro plan still has to be nameable
    -- on the plan screen. `mode` comes from the resolver, not from here.
    select coalesce(o.plan_id, eff.plan_id) as plan_id
    from eff left join o on true
  ),
  p as (
    select pl.* from public.subscription_plans pl, m where pl.id = m.plan_id
  )
  select
    r.user_id,
    cr.mode,
    cfg.default_mode,
    o.mode,
    o.custom_fee_pct,
    o.custom_max_kobo,
    o.plan_id,
    -- The resolver already coalesces the override note with runners.commission_note,
    -- so an admin note set either way reaches the screen.
    cr.override_note,
    o.set_by,
    o.set_at,
    p.id,
    p.code,
    p.name,
    p.price_kobo,
    p.interval,
    p.features,
    p.commission_pct,
    p.commission_max_kobo,
    p.payout_speed,
    p.payout_fee_kobo,
    p.dispatch_boost,
    eff.id,
    eff.raw_status,
    eff.status,
    eff.current_period_start,
    eff.current_period_end,
    eff.cancel_at_period_end,
    eff.source,
    cfg.grace_days,
    case when eff.current_period_end is not null then eff.current_period_end + make_interval(days => cfg.grace_days) end,
    (eff.status = 'past_due'),
    -- Lapsed is a fact about the SUBSCRIPTION, not about the rate mode. The
    -- vendor mirror keys this off `mode = 'subscription'`, which works there
    -- because a vendor's mode cannot be anything else while they hold a plan.
    -- A runner's can: `runner_commission_resolve` reports mode 'exempt' for a
    -- rider an admin has exempted from commission, and that rider may still be
    -- holding -- or have just lost -- a paid plan. Reading the mode would have
    -- said an exempted rider's expired Pro plan had not lapsed.
    ((eff.id is not null and eff.status in ('suspended', 'cancelled', 'expired'))
      or (eff.id is null and o.plan_id is null and cfg.subscription_required)),
    (cr.source = 'exempt'),
    cr.rate_pct,
    cr.cap_kobo,
    cr.source,
    case when eff.current_period_end is not null
         then greatest(0, ceil(extract(epoch from (eff.current_period_end - now())) / 86400.0))::int end,
    (cr.source = 'plan')
  from r
  cross join cfg
  cross join eff
  cross join m
  left join cr on true
  left join o on true
  left join p on true;
$$;

comment on function public.runner__billing_state(uuid) is
  'Internal, unguarded. The one expression for a rider''s rate, cap, plan and status. runner_billing_resolve wraps it with a caller check for the app; runner_commission_resolve projects it for settlement.';

create or replace function public.runner_billing_resolve(_runner_id uuid)
returns table (
  runner_id               uuid,
  mode                    text,
  default_mode            text,
  override_mode           text,
  override_fee_pct        numeric,
  override_max_kobo       bigint,
  override_plan_id        uuid,
  override_note           text,
  override_set_by         uuid,
  override_set_at         timestamptz,
  plan_id                 uuid,
  plan_code               text,
  plan_name               text,
  plan_price_kobo         bigint,
  plan_interval           text,
  plan_features           text[],
  plan_commission_pct     numeric,
  plan_commission_max_kobo bigint,
  plan_payout_speed       text,
  plan_payout_fee_kobo    bigint,
  plan_dispatch_boost     int,
  subscription_id         uuid,
  raw_status              text,
  status                  text,
  current_period_start    timestamptz,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean,
  subscription_source     text,
  grace_days              int,
  grace_ends_at           timestamptz,
  in_grace                boolean,
  lapsed                  boolean,
  exempt                  boolean,
  fee_pct                 numeric,
  cap_kobo                bigint,
  fee_source              text,
  days_left               int
)
language sql
stable
security definer
set search_path = public
as $$
  -- Exactly the 37 columns contract §4 freezes, in that order. The internal
  -- carries one more (`rate_from_plan`); the frozen signature does not move for
  -- my convenience.
  select
    s.runner_id, s.mode, s.default_mode,
    s.override_mode, s.override_fee_pct, s.override_max_kobo,
    s.override_plan_id, s.override_note, s.override_set_by, s.override_set_at,
    s.plan_id, s.plan_code, s.plan_name, s.plan_price_kobo, s.plan_interval,
    s.plan_features, s.plan_commission_pct, s.plan_commission_max_kobo,
    s.plan_payout_speed, s.plan_payout_fee_kobo, s.plan_dispatch_boost,
    s.subscription_id, s.raw_status, s.status,
    s.current_period_start, s.current_period_end,
    s.cancel_at_period_end, s.subscription_source,
    s.grace_days, s.grace_ends_at, s.in_grace, s.lapsed,
    s.exempt, s.fee_pct, s.cap_kobo, s.fee_source, s.days_left
  from public.runner__billing_state(_runner_id) s
  where (auth.jwt() ->> 'role') is distinct from 'anon'
    and (auth.uid() is null or _runner_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
$$;

comment on function public.runner_billing_resolve(uuid) is
  'Contract §4. One row: the rider''s resolved billing state -- mode, plan, effective status, grace, rate and cap. Readable by that rider, an admin, or an internal context with no user JWT. Agrees with runner_commission_resolve on fee_pct and cap_kobo by construction: both read runner__billing_state.';

revoke all on function public.runner_billing_resolve(uuid) from public, anon;
grant execute on function public.runner_billing_resolve(uuid) to authenticated, service_role;
revoke all on function public.runner__billing_state(uuid) from public, anon, authenticated;
grant execute on function public.runner__billing_state(uuid) to service_role;

create or replace function public.runner__billing_row(_runner_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select to_jsonb(s) from public.runner__billing_state(_runner_id) s;
$$;

-- ----------------------------------------------------------------------------
-- 9. Entitlements
-- ----------------------------------------------------------------------------
-- First rule wins, per feature key:
--   admin feature override -> holds a plan: not in the plan -> locked (reason
--   'plan'); lapsed and sellable -> locked (reason 'lapsed') -> no plan:
--   sellable -> locked (reason 'plan').
--
-- Note what is NOT a branch here, and is one in `vendor__entitlements`: being
-- exempt does not turn every feature on. An exemption is a concession on the
-- RATE -- "this rider pays us nothing" -- and reading it as "give this rider
-- everything" handed the one exempt rider in the seeded data surge access and
-- the priority-dispatch badge that nobody had bought for them. An admin who
-- wants a rider to have features has two ways to say so explicitly:
-- `runner_feature_overrides`, or `runner_billing_overrides.plan_id` to put them
-- on a plan for free.
--
-- For the same reason the plan branch keys off holding a plan rather than off
-- `mode`: an exempted rider on Pro has mode 'exempt', and must still get what
-- Pro includes.
--
-- Then the floor is applied over the top of ALL of it: every key in
-- runner__never_gated() is forced on, whatever a plan, a lapse, a setting or an
-- admin override said. That is the rule in 04-TASKS/amaka.md made unbreakable
-- rather than merely followed.

create or replace function public.runner__entitlements(_runner_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st            record;
  v_keys        text[] := public.billing__feature_keys('runner');
  v_floor       text[] := public.runner__never_gated();
  v_lapsed_lock text[];
  v_pct_lock    text[];
  v_plan_feats  text[];
  v_features    jsonb := '{}'::jsonb;
  v_reasons     jsonb := '{}'::jsonb;
  v_locked      text[] := '{}';
  v_enabled     text[] := '{}';
  k             text;
  v_on          boolean;
  v_reason      text;
  v_ov          record;
begin
  select * into st from public.runner__billing_state(_runner_id);
  if st.runner_id is null then raise exception 'runner_not_found' using errcode = 'P0001'; end if;

  -- The floor is subtracted from both lock lists here, once, so nothing below
  -- has to remember it.
  select coalesce(array_agg(x), '{}') into v_lapsed_lock
    from unnest(public.billing__setting_array('billing.runner_locked_features_when_lapsed',
                array['analytics', 'instant_payout', 'priority_dispatch', 'surge_access'])) x
   where x <> all (v_floor);
  select coalesce(array_agg(x), '{}') into v_pct_lock
    from unnest(public.billing__setting_array('billing.runner_locked_features_on_platform_pct',
                array['analytics', 'instant_payout', 'priority_dispatch', 'surge_access'])) x
   where x <> all (v_floor);

  -- Only read when a plan is held; the no-plan branch below uses v_pct_lock.
  v_plan_feats := coalesce(st.plan_features, '{}');

  foreach k in array v_keys loop
    v_reason := null;
    select * into v_ov from public.runner_feature_overrides f where f.runner_id = _runner_id and f.feature = k;
    if found then
      v_on := v_ov.enabled;
      if not v_on then v_reason := 'admin'; end if;
    elsif st.plan_id is not null then
      if not (k = any (v_plan_feats)) then
        v_on := false; v_reason := 'plan';
      elsif st.lapsed and k = any (v_lapsed_lock) then
        v_on := false; v_reason := 'lapsed';
      else
        v_on := true;
      end if;
    else -- no plan at all
      if k = any (v_pct_lock) then
        v_on := false; v_reason := 'plan';
      else
        v_on := true;
      end if;
    end if;

    -- The floor, last and unconditional.
    if k = any (v_floor) then
      v_on := true; v_reason := null;
    end if;

    v_features := v_features || jsonb_build_object(k, v_on);
    if v_on then
      v_enabled := v_enabled || k;
    else
      v_reasons := v_reasons || jsonb_build_object(k, v_reason);
      v_locked  := v_locked || k;
    end if;
  end loop;

  return jsonb_build_object(
    'runner_id',       _runner_id,
    'mode',            st.mode,
    'plan',            case when st.plan_id is not null then jsonb_build_object(
                            'id', st.plan_id, 'code', st.plan_code, 'name', st.plan_name,
                            'price_kobo', st.plan_price_kobo, 'interval', st.plan_interval) end,
    'status',          st.status,
    'period_end',      st.current_period_end,
    'grace_ends_at',   st.grace_ends_at,
    'in_grace',        st.in_grace,
    'lapsed',          st.lapsed,
    'exempt',          st.exempt,
    'fee_pct',         st.fee_pct,
    'cap_kobo',        st.cap_kobo,
    'fee_source',      st.fee_source,
    'features',        v_features,
    'reasons',         v_reasons,
    'locked_features', to_jsonb(v_locked),
    'enabled_features', to_jsonb(v_enabled),
    'never_gated',     to_jsonb(v_floor)
  );
end;
$$;

-- Whose rider is this call about? The caller themselves, or -- for an admin or
-- an internal context with no user JWT -- whoever the argument names. The same
-- three-way answer Chidi's resolver gives, in one place, because three functions
-- below need it and a fourth copy of an authorisation check is how one of them
-- ends up subtly different from the others.
create or replace function public.runner__whose(_runner_id uuid default null)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then
    if _runner_id is null then
      raise exception 'runner_id_required' using errcode = 'P0001',
        detail = 'There is no signed-in rider to resolve, so the rider must be named.';
    end if;
    if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
      raise exception 'no_runner' using errcode = 'P0001';
    end if;
    return _runner_id;
  end if;

  v_id := public.runner__resolve();
  if _runner_id is not null and _runner_id <> v_id then
    if not public.has_role(v_uid, 'admin') then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    return _runner_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.runner_entitlements(_runner_id uuid default null)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  -- contract §7: never trust a _runner_id from a client. The argument is
  -- honoured only for an admin, for a caller naming themselves, or for an
  -- internal context with no user JWT at all (cron, service role, settlement).
  return array(select jsonb_array_elements_text(
    public.runner__entitlements(public.runner__whose(_runner_id)) -> 'enabled_features'));
end;
$$;

comment on function public.runner_entitlements(uuid) is
  'Contract §4. The feature keys this rider has today. Always contains trips, wallet, payouts, ratings and notifications -- a lapse cannot remove them.';

create or replace function public.runner_has_feature(_runner_id uuid, _feature text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return coalesce((public.runner__entitlements(public.runner__whose(_runner_id))
                   -> 'features' ->> _feature)::boolean, false);
end;
$$;

create or replace function public.runner__feature_reason(_runner_id uuid, _feature text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select public.runner__entitlements(_runner_id) -> 'reasons' ->> _feature;
$$;

-- ----------------------------------------------------------------------------
-- 10. runner_commission_resolve -- NOT redefined here, deliberately
-- ----------------------------------------------------------------------------
-- 07-REQUESTS.md carried an open question: Chidi's resolver is created in
-- 000003, before these tables exist, so either he guards with `to_regclass` or
-- this migration replaces it. I claimed it; by the time I came to write it he
-- had already pushed 000003 with the guarded version, and it is not a stub -- it
-- reads `runner_subscriptions` and `runner_billing_overrides` through dynamic
-- SQL, and it carries a tier this migration does not know about at all
-- (`runners.commission_pct` / `commission_max_kobo` / `commission_exempt`, his
-- per-rider override columns, already seeded).
--
-- Replacing it would have deleted that tier without anybody noticing until a
-- rider's rate quietly moved. So the decision is reversed and recorded that way
-- in 06-LOG.md: HIS resolver stands, and `runner__billing_state` above reads the
-- rate out of it instead of computing a second ladder that has to agree.
--
-- Nothing here touches it. If you are looking for the precedence, it is in
-- `20260911000003_runner_commission.sql`.

-- ----------------------------------------------------------------------------
-- 11. Seam 6 -- dispatch__plan_boost (contract §3)
-- ----------------------------------------------------------------------------
-- ADR-004, the single most important product decision in this build. The boost
-- is a tie-break inside one distance band and one grade. The grade gap is 10,
-- the band multiplier is 1,000, and this returns 0..2. A Platinum rider on the
-- free plan outranks a Bronze rider on Pro, always.
--
-- It follows the plan's standing, not just the plan: in grace the rider keeps
-- the boost because they keep the plan rate, and on a lapse it is 0. A free plan
-- never lapses, and its boost is 0 anyway. Ngozi's stub in 000006 is created
-- only when absent, so this survives a replay from scratch.
--
-- It reads the tables directly rather than going through runner__billing_state.
-- Two reasons. Dispatch is the hot path and runs under the dispatch-order edge
-- function; a raise from an authorisation check three functions down would take
-- an order's dispatch with it, and `runner_commission_resolve` has one. And the
-- boost is a different question from the rate: an exempt rider is exempt from
-- commission, not from their plan's tie-break, so it must not key off
-- `fee_source`. QA asserts the two stay consistent.

create or replace function public.dispatch__plan_boost(_runner_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select least(2, greatest(0, coalesce((
    select pl.dispatch_boost
    from public.runner_subscriptions s
    join public.subscription_plans pl on pl.id = s.plan_id
    where s.runner_id = _runner_id
      and s.status in ('trialing', 'active', 'past_due')
      and (not s.cancel_at_period_end or s.current_period_end > now())
      and (pl.price_kobo = 0
           or s.current_period_end
              + make_interval(days => coalesce(public.billing__setting_text('billing.runner_grace_days', '3')::int, 3))
              > now())
    order by s.created_at desc
    limit 1
  ), (
    -- an admin who forces a plan onto a rider gives them the plan, tie-break included
    select pl.dispatch_boost
    from public.runner_billing_overrides o
    join public.subscription_plans pl on pl.id = o.plan_id
    where o.runner_id = _runner_id
  ), 0)));
$$;

comment on function public.dispatch__plan_boost(uuid) is
  'Seam 6 (contract §3). The runner plan dispatch tie-break: 0..2, never more, and 0 the moment the subscription stops being in good standing. ADR-004 -- money buys rate and speed, performance buys reach.';

revoke all on function public.dispatch__plan_boost(uuid) from public, anon, authenticated;
grant execute on function public.dispatch__plan_boost(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 12. The plan screen's read model, including its copy
-- ----------------------------------------------------------------------------
-- The date a rider still has, and the date they do not, are different things,
-- and getting that wrong is the one bug this slice was warned about twice:
-- `vendor_cancel_subscription` has two deliberate paths and the vendor app spent
-- a release telling a cancelled vendor their features would continue until a
-- date that had already stopped meaning anything.
--
-- So the copy is computed here rather than left to the client. `period_at` is
-- null for every status where the stored `current_period_end` is not a date the
-- rider still holds, and `period_kind` names what the date means when there is
-- one. A screen that renders `period_kind` + `period_at` cannot promise a date
-- that is gone.

create or replace function public.runner__plan_state(_runner_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st          record;
  ent         jsonb := public.runner__entitlements(_runner_id);
  v_feats     jsonb;
  v_free      boolean;
  v_when      timestamptz;
  v_kind      text;
  v_day       text;
  v_headline  text;
  v_body      text;
  v_tone      text := 'neutral';
  v_speed     text;
  v_fee       bigint;
begin
  select * into st from public.runner__billing_state(_runner_id);
  if st.runner_id is null then raise exception 'runner_not_found' using errcode = 'P0001'; end if;
  v_feats := ent -> 'features';
  v_free  := coalesce(st.plan_price_kobo, 0) = 0;

  -- Effective payout terms: a locked instant_payout means next day, free, and
  -- next-day payouts are never withheld from anybody (runner__never_gated).
  if coalesce((v_feats ->> 'instant_payout')::boolean, false) then
    v_speed := coalesce(st.plan_payout_speed, 'next_day');
    v_fee   := case when v_speed = 'instant' then coalesce(st.plan_payout_fee_kobo, 0) else 0 end;
  else
    v_speed := 'next_day';
    v_fee   := 0;
  end if;

  -- Which date, if any, the rider still has. Keyed off the subscription rather
  -- than the rate mode for the same reason as `lapsed`: an exempted rider can be
  -- holding a live plan, and hiding its renewal date would be wrong.
  if st.subscription_id is null or st.status in ('none', 'cancelled', 'suspended', 'expired') then
    v_when := null; v_kind := null;
  elsif v_free then
    v_when := null; v_kind := null;          -- nothing renews visibly on a free plan
  elsif st.status = 'trialing' then
    v_when := st.current_period_end; v_kind := 'trial_ends';
  elsif st.status = 'past_due' then
    v_when := st.grace_ends_at; v_kind := 'grace_ends';
  elsif st.cancel_at_period_end then
    v_when := st.current_period_end; v_kind := 'ends';
  else
    v_when := st.current_period_end; v_kind := 'renews';
  end if;

  v_day := case when v_when is not null then to_char(v_when at time zone 'Africa/Lagos', 'DD Mon YYYY') end;

  if st.exempt then
    v_headline := 'No commission';
    v_body := 'Errand support has waived your commission. You keep the whole fee on every trip.';
    v_tone := 'good';
  elsif st.status = 'cancelled' then
    -- No date. By the time the resolver says cancelled the plan is over either
    -- way: an immediate cancel ends it now, a scheduled one only reads as
    -- cancelled once the paid period has actually passed.
    v_headline := 'Plan cancelled';
    v_body := 'You are on the standard rate from now. Your wallet, payouts, ratings and trip history are not affected. Pick a plan any time.';
    v_tone := 'warn';
  elsif st.status = 'expired' then
    v_headline := 'Plan lapsed';
    v_body := 'Your plan ended and you are on the standard rate. Your wallet, payouts, ratings and trip history are not affected. Renew to get your rate back.';
    v_tone := 'warn';
  elsif st.status = 'suspended' then
    v_headline := 'Plan suspended';
    v_body := 'Errand support suspended this plan. Talk to support to find out why.';
    v_tone := 'warn';
  elsif st.status = 'past_due' then
    v_headline := 'Payment did not go through';
    v_body := 'You have until ' || coalesce(v_day, 'the end of the grace period') ||
              ' to pay before your plan features pause. Nothing has changed yet.';
    v_tone := 'warn';
  elsif st.status = 'trialing' then
    v_headline := coalesce(st.plan_name, 'Plan') || ' trial';
    v_body := 'Your trial ends and billing starts on ' || coalesce(v_day, 'the trial end date') || '.';
    v_tone := 'good';
  elsif st.subscription_id is not null and st.cancel_at_period_end then
    v_headline := 'Ends on ' || coalesce(v_day, 'your period end');
    -- `FM990.99` on 5.00 gives '5.', not '5' -- FM strips the trailing zeros and
    -- leaves the point behind. Read out of the live database as "You keep your
    -- 5.% rate", which is not a sentence anybody should be shown.
    v_body := 'It will not renew. You keep your ' ||
              trim(trailing '.' from trim(to_char(st.fee_pct, 'FM990.99'))) ||
              '% rate and every plan feature until then.';
    v_tone := 'warn';
  elsif st.subscription_id is not null and v_free then
    v_headline := coalesce(st.plan_name, 'Runner');
    v_body := 'The free plan. You pay the standard commission on each trip, and it never expires.';
  elsif st.subscription_id is not null then
    v_headline := coalesce(st.plan_name, 'Plan');
    v_body := 'Renews on ' || coalesce(v_day, 'your period end') || '.';
    v_tone := 'good';
  else
    v_headline := 'Standard rate';
    v_body := 'No subscription. Errand takes the standard commission from each delivered trip, capped per trip.';
  end if;

  return jsonb_build_object(
    'runner_id',       _runner_id,
    'mode',            st.mode,
    'status',          st.status,
    'lapsed',          st.lapsed,
    'in_grace',        st.in_grace,
    'exempt',          st.exempt,
    'fee_pct',         st.fee_pct,
    'cap_kobo',        st.cap_kobo,
    'fee_source',      st.fee_source,
    'plan',            case when st.plan_id is not null then jsonb_build_object(
                         'id', st.plan_id, 'code', st.plan_code, 'name', st.plan_name,
                         'price_kobo', st.plan_price_kobo, 'interval', st.plan_interval,
                         'commission_pct', st.plan_commission_pct,
                         'commission_max_kobo', st.plan_commission_max_kobo,
                         'payout_speed', st.plan_payout_speed,
                         'payout_fee_kobo', st.plan_payout_fee_kobo,
                         'dispatch_boost', st.plan_dispatch_boost,
                         'features', to_jsonb(st.plan_features)) end,
    'cancel_at_period_end', coalesce(st.cancel_at_period_end, false),
    'period_kind',     v_kind,
    'period_at',       v_when,
    'days_left',       case when v_kind is null then null else st.days_left end,
    'payout_speed',    v_speed,
    'payout_fee_kobo', v_fee,
    'dispatch_boost',  public.dispatch__plan_boost(_runner_id),
    'notice',          jsonb_build_object('tone', v_tone, 'headline', v_headline, 'body', v_body),
    'features',        v_feats,
    'reasons',         ent -> 'reasons',
    'locked_features', ent -> 'locked_features',
    'never_gated',     ent -> 'never_gated',
    'plans',           coalesce((
                         select jsonb_agg(jsonb_build_object(
                           'id', pl.id, 'code', pl.code, 'name', pl.name, 'description', pl.description,
                           'price_kobo', pl.price_kobo, 'interval', pl.interval,
                           'commission_pct', pl.commission_pct, 'commission_max_kobo', pl.commission_max_kobo,
                           'payout_speed', pl.payout_speed, 'payout_fee_kobo', pl.payout_fee_kobo,
                           'dispatch_boost', pl.dispatch_boost, 'features', to_jsonb(pl.features),
                           'is_current', pl.id = st.plan_id) order by pl.sort_order, pl.price_kobo)
                         from public.subscription_plans pl
                         where pl.audience = 'runner' and pl.is_active), '[]'::jsonb)
  );
end;
$$;

create or replace function public.runner_plan_state(_runner_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
begin
  return public.runner__plan_state(public.runner__whose(_runner_id));
end;
$$;

comment on function public.runner_plan_state(uuid) is
  'Everything the runner plan screen needs in one call: resolved rate and cap, the plan, the effective status, entitlements, the runner-audience plan list, and the plain-English notice. `period_at` is null whenever the stored period end is not a date the rider still has.';

-- ----------------------------------------------------------------------------
-- 13. Runner-facing plan RPCs
-- ----------------------------------------------------------------------------

create or replace function public.runner__plan_or_raise(_plan_id uuid)
returns public.subscription_plans
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan public.subscription_plans%rowtype;
begin
  select * into v_plan from public.subscription_plans where id = _plan_id;
  if not found then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
  -- The whole point of `audience`. A vendor plan is never a thing a rider can buy.
  if v_plan.audience <> 'runner' then
    raise exception 'wrong_audience' using errcode = 'P0001', detail = 'That plan is not sold to runners.';
  end if;
  if not v_plan.is_active then raise exception 'plan_not_available' using errcode = 'P0001'; end if;
  return v_plan;
end;
$$;

-- A free plan is applied at once. A paid plan is NOT started here: it goes
-- through the existing Paystack path (billing-checkout -> billing-verify /
-- paystack-webhook -> billing_apply_payment), which is the only thing that may
-- start a paid period. Building a second way in would be building a second
-- payment integration.
create or replace function public.runner_subscribe_to_plan(_plan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id   uuid := public.runner__resolve();
  v_plan public.subscription_plans%rowtype;
  v_sub  public.runner_subscriptions%rowtype;
  v_ref  text;
  v_res  jsonb;
begin
  perform public.runner__require_active(v_id);
  v_plan := public.runner__plan_or_raise(_plan_id);

  select * into v_sub from public.runner_subscriptions s
   where s.runner_id = v_id and s.status not in ('cancelled', 'expired') for update;
  if found and v_sub.plan_id = _plan_id and not v_sub.cancel_at_period_end
     and v_sub.status in ('trialing', 'active') and v_sub.current_period_end > now() then
    raise exception 'already_on_plan' using errcode = 'P0001', detail = v_plan.name;
  end if;

  if v_plan.price_kobo = 0 then
    v_ref := 'free:runner:' || v_id::text || ':' || extract(epoch from clock_timestamp())::bigint::text;
    v_res := public.billing_apply_payment(v_ref, null, _plan_id, 0, now(),
               jsonb_build_object('provider', 'internal', 'kind', 'free_plan', 'via', 'runner_subscribe_to_plan'),
               v_id);
    perform public.runner__audit(v_id, 'plan.subscribed', 'subscription_plan', _plan_id,
              jsonb_build_object('plan_code', v_plan.code, 'price_kobo', 0, 'reference', v_ref));
    return public.runner__plan_state(v_id) || jsonb_build_object('applied', true, 'requires_payment', false);
  end if;

  perform public.runner__audit(v_id, 'plan.checkout_started', 'subscription_plan', _plan_id,
            jsonb_build_object('plan_code', v_plan.code, 'price_kobo', v_plan.price_kobo));
  return public.runner__plan_state(v_id) || jsonb_build_object(
    'applied', false,
    'requires_payment', true,
    'checkout', jsonb_build_object(
      'function', 'billing-checkout',
      'body', jsonb_build_object('plan_id', _plan_id),
      'amount_kobo', v_plan.price_kobo,
      'plan', jsonb_build_object('id', v_plan.id, 'code', v_plan.code, 'name', v_plan.name)));
end;
$$;

-- Two paths, exactly as vendor_cancel_subscription has two, and they are not the
-- same bug twice: a scheduled cancellation keeps every feature and the plan rate
-- until the paid period ends, an immediate one gives them up now. The copy is
-- different for the same reason -- only one of these has a date left to name.
create or replace function public.runner_cancel_subscription(_at_period_end boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id   uuid := public.runner__resolve();
  v_sub  public.runner_subscriptions%rowtype;
  v_plan public.subscription_plans%rowtype;
  v_day  text;
begin
  select * into v_sub from public.runner_subscriptions s
   where s.runner_id = v_id and s.status not in ('cancelled', 'expired') for update;
  if not found then raise exception 'no_subscription' using errcode = 'P0001'; end if;
  select * into v_plan from public.subscription_plans where id = v_sub.plan_id;

  if coalesce(_at_period_end, true) and v_sub.current_period_end > now()
     and v_sub.status in ('trialing', 'active') and coalesce(v_plan.price_kobo, 0) > 0 then
    update public.runner_subscriptions set cancel_at_period_end = true where id = v_sub.id;
    v_day := to_char(v_sub.current_period_end at time zone 'Africa/Lagos', 'DD Mon YYYY');
    perform public.runner__audit(v_id, 'plan.cancelled', 'subscription', v_sub.id,
              jsonb_build_object('plan_id', v_sub.plan_id, 'plan_code', v_plan.code,
                                 'scheduled', true, 'ends_at', v_sub.current_period_end));
    perform public.runner__notify(v_id, 'plan_cancel_scheduled',
      'Plan ends ' || v_day,
      'It will not renew. You keep your ' || coalesce(v_plan.name, 'plan') ||
      ' rate and every plan feature until then.',
      null, jsonb_build_object('subscription_id', v_sub.id, 'ends_at', v_sub.current_period_end), false);
  else
    update public.runner_subscriptions
       set status = 'cancelled', cancel_at_period_end = false where id = v_sub.id;
    perform public.runner__audit(v_id, 'plan.cancelled', 'subscription', v_sub.id,
              jsonb_build_object('plan_id', v_sub.plan_id, 'plan_code', v_plan.code, 'scheduled', false));
    -- Deliberately no date: an immediate cancellation ends the plan now, and the
    -- stored period end is not a date this rider still has.
    perform public.runner__notify(v_id, 'plan_cancelled',
      'Plan cancelled',
      'You are on the standard rate from now. Your wallet, payouts, ratings and trip history are not affected. Pick a plan any time.',
      null, jsonb_build_object('subscription_id', v_sub.id), false);
  end if;

  return public.runner__plan_state(v_id);
end;
$$;

-- Moving DOWN to the free plan while a paid period is still running is the same
-- movement as a scheduled cancellation -- the rider has paid for those days and
-- should keep them, and the free plan's terms and the platform default are the
-- same numbers by design, so they land in the same place either way. Moving up
-- or sideways to a paid plan goes through Paystack like any other purchase.
create or replace function public.runner_change_plan(_plan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id   uuid := public.runner__resolve();
  v_plan public.subscription_plans%rowtype;
  v_sub  public.runner_subscriptions%rowtype;
  v_cur  public.subscription_plans%rowtype;
  v_res  jsonb;
begin
  perform public.runner__require_active(v_id);
  v_plan := public.runner__plan_or_raise(_plan_id);

  select * into v_sub from public.runner_subscriptions s
   where s.runner_id = v_id and s.status not in ('cancelled', 'expired') for update;
  if found then
    select * into v_cur from public.subscription_plans where id = v_sub.plan_id;
    if v_sub.plan_id = _plan_id and not v_sub.cancel_at_period_end
       and v_sub.status in ('trialing', 'active') and v_sub.current_period_end > now() then
      raise exception 'already_on_plan' using errcode = 'P0001', detail = v_plan.name;
    end if;

    if v_plan.price_kobo = 0 and coalesce(v_cur.price_kobo, 0) > 0
       and v_sub.current_period_end > now() and v_sub.status in ('trialing', 'active') then
      update public.runner_subscriptions set cancel_at_period_end = true where id = v_sub.id;
      perform public.runner__audit(v_id, 'plan.changed', 'subscription', v_sub.id,
                jsonb_build_object('from', v_cur.code, 'to', v_plan.code, 'scheduled', true,
                                   'effective_at', v_sub.current_period_end));
      perform public.runner__notify(v_id, 'plan_change_scheduled',
        'Moving to ' || v_plan.name || ' on ' || to_char(v_sub.current_period_end at time zone 'Africa/Lagos', 'DD Mon YYYY'),
        'You paid for ' || coalesce(v_cur.name, 'your plan') || ' until then, so you keep its rate and features until that day.',
        null, jsonb_build_object('to_plan_id', _plan_id, 'effective_at', v_sub.current_period_end), false);
      return public.runner__plan_state(v_id) || jsonb_build_object(
        'applied', false, 'requires_payment', false, 'scheduled', true,
        'effective_at', to_jsonb(v_sub.current_period_end));
    end if;
  end if;

  v_res := public.runner_subscribe_to_plan(_plan_id);
  if coalesce((v_res ->> 'applied')::boolean, false) then
    perform public.runner__audit(v_id, 'plan.changed', 'subscription_plan', _plan_id,
              jsonb_build_object('from', v_cur.code, 'to', v_plan.code, 'scheduled', false));
  end if;
  return v_res;
end;
$$;

-- ----------------------------------------------------------------------------
-- 14. billing_apply_payment -- extended, not forked
-- ----------------------------------------------------------------------------
-- It assumed a vendor: `_vendor_id` was mandatory, `subscription_payments.vendor_id`
-- was not-null, and nothing checked the plan's audience. It now takes an optional
-- `_runner_id`, applies to whichever party is named, and refuses a plan sold to
-- the other one. The vendor branch is the 20260908000006 body unchanged apart
-- from that audience check, so vendor billing behaviour does not move.
--
-- The six-argument version is dropped rather than left alongside: a call with
-- six arguments would otherwise be ambiguous between the two. Every existing
-- caller (billing-checkout, billing-verify, paystack-webhook) uses named
-- arguments through PostgREST and keeps working against the seven-argument
-- function with its default.

drop function if exists public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb);

create or replace function public.billing_apply_payment(
  _reference   text,
  _vendor_id   uuid,
  _plan_id     uuid,
  _amount_kobo bigint,
  _paid_at     timestamptz default now(),
  _raw         jsonb default '{}'::jsonb,
  _runner_id   uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor  public.vendors%rowtype;
  v_plan    public.subscription_plans%rowtype;
  v_sub     public.vendor_subscriptions%rowtype;
  v_rsub    public.runner_subscriptions%rowtype;
  v_pay     public.subscription_payments%rowtype;
  v_start   timestamptz;
  v_end     timestamptz;
  v_len     interval;
begin
  if coalesce(_reference, '') = '' then raise exception 'reference_required' using errcode = 'P0001'; end if;
  if (_vendor_id is null) = (_runner_id is null) then
    raise exception 'one_party_required' using errcode = 'P0001', detail = 'Pass exactly one of _vendor_id and _runner_id.';
  end if;

  select * into v_pay from public.subscription_payments where provider_ref = _reference for update;
  if found and v_pay.status = 'paid' then
    return case when v_pay.runner_id is not null
                then public.runner__billing_row(v_pay.runner_id)
                else public.vendor__billing_row(v_pay.vendor_id) end
           || jsonb_build_object('applied', false, 'payment_id', v_pay.id);
  end if;

  select * into v_plan from public.subscription_plans where id = _plan_id;
  if not found then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
  if _amount_kobo is null or _amount_kobo < 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
  v_len := case when v_plan.interval = 'year' then interval '1 year' else interval '1 month' end;

  -- --------------------------------------------------------------- runner ---
  if _runner_id is not null then
    if v_plan.audience <> 'runner' then
      raise exception 'wrong_audience' using errcode = 'P0001', detail = 'That plan is not sold to runners.';
    end if;
    if not exists (select 1 from public.runners where user_id = _runner_id) then
      raise exception 'runner_not_found' using errcode = 'P0001';
    end if;

    select * into v_rsub from public.runner_subscriptions s
     where s.runner_id = _runner_id and s.status not in ('cancelled', 'expired') for update;

    if found and v_rsub.plan_id = _plan_id then
      v_start := case when v_rsub.status in ('active', 'trialing', 'past_due') and v_rsub.current_period_end > now()
                      then v_rsub.current_period_end else now() end;
      v_end   := v_start + v_len;
      update public.runner_subscriptions
         set status = 'active', current_period_start = v_start, current_period_end = v_end,
             cancel_at_period_end = false, source = 'self'
       where id = v_rsub.id;
    elsif found then
      v_start := now(); v_end := v_start + v_len;
      update public.runner_subscriptions
         set plan_id = _plan_id, status = 'active', current_period_start = v_start, current_period_end = v_end,
             cancel_at_period_end = false, source = 'self'
       where id = v_rsub.id;
    else
      v_start := now(); v_end := v_start + v_len;
      insert into public.runner_subscriptions (runner_id, plan_id, status, current_period_start, current_period_end, source)
      values (_runner_id, _plan_id, 'active', v_start, v_end, 'self')
      returning * into v_rsub;
    end if;

    insert into public.subscription_payments
      (runner_subscription_id, runner_id, plan_id, amount_kobo, provider, provider_ref, status, period_start, period_end, paid_at, raw)
    values (v_rsub.id, _runner_id, _plan_id, _amount_kobo, coalesce(_raw ->> 'provider', 'paystack'), _reference,
            'paid', v_start, v_end, coalesce(_paid_at, now()), _raw)
    on conflict (provider_ref) do update
      set runner_subscription_id = excluded.runner_subscription_id,
          plan_id                = excluded.plan_id,
          amount_kobo            = excluded.amount_kobo,
          status                 = 'paid',
          period_start           = excluded.period_start,
          period_end             = excluded.period_end,
          paid_at                = excluded.paid_at,
          raw                    = coalesce(public.subscription_payments.raw, '{}'::jsonb) || excluded.raw
    returning * into v_pay;

    perform public.runner__notify(_runner_id, 'plan_active',
      v_plan.name || ' is active',
      case when _amount_kobo > 0 then 'Payment received. ' else '' end ||
      case when v_plan.price_kobo = 0
           then 'You are on the free plan. It does not expire.'
           else 'Your plan runs until ' || to_char(v_end at time zone 'Africa/Lagos', 'DD Mon YYYY') || '.' end,
      null, jsonb_build_object('payment_id', v_pay.id, 'plan_id', _plan_id, 'amount_kobo', _amount_kobo), _amount_kobo > 0);
    perform public.runner__audit(_runner_id, 'plan.subscribed', 'subscription', v_rsub.id,
      jsonb_build_object('reference', _reference, 'plan_code', v_plan.code, 'amount_kobo', _amount_kobo,
                         'period_start', v_start, 'period_end', v_end));

    return public.runner__billing_row(_runner_id) || jsonb_build_object('applied', true, 'payment_id', v_pay.id);
  end if;

  -- --------------------------------------------------------------- vendor ---
  if v_plan.audience <> 'vendor' then
    raise exception 'wrong_audience' using errcode = 'P0001', detail = 'That plan is not sold to vendors.';
  end if;
  select * into v_vendor from public.vendors where id = _vendor_id for update;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  select * into v_sub from public.vendor_subscriptions s
   where s.vendor_id = _vendor_id and s.status not in ('cancelled', 'expired') for update;

  if found and v_sub.plan_id = _plan_id then
    v_start := case when v_sub.status in ('active', 'trialing', 'past_due') and v_sub.current_period_end > now() then v_sub.current_period_end else now() end;
    v_end   := v_start + v_len;
    update public.vendor_subscriptions
       set status = 'active', current_period_start = v_start, current_period_end = v_end,
           cancel_at_period_end = false, source = 'self'
     where id = v_sub.id;
  elsif found then
    v_start := now(); v_end := v_start + v_len;
    update public.vendor_subscriptions
       set plan_id = _plan_id, status = 'active', current_period_start = v_start, current_period_end = v_end,
           cancel_at_period_end = false, source = 'self'
     where id = v_sub.id;
  else
    v_start := now(); v_end := v_start + v_len;
    insert into public.vendor_subscriptions (vendor_id, plan_id, status, current_period_start, current_period_end, source)
    values (_vendor_id, _plan_id, 'active', v_start, v_end, 'self')
    returning * into v_sub;
  end if;

  insert into public.subscription_payments (subscription_id, vendor_id, plan_id, amount_kobo, provider, provider_ref, status, period_start, period_end, paid_at, raw)
  values (v_sub.id, _vendor_id, _plan_id, _amount_kobo, coalesce(_raw ->> 'provider', 'paystack'), _reference, 'paid', v_start, v_end, coalesce(_paid_at, now()), _raw)
  on conflict (provider_ref) do update
    set subscription_id = excluded.subscription_id,
        plan_id         = excluded.plan_id,
        amount_kobo     = excluded.amount_kobo,
        status          = 'paid',
        period_start    = excluded.period_start,
        period_end      = excluded.period_end,
        paid_at         = excluded.paid_at,
        raw             = coalesce(public.subscription_payments.raw, '{}'::jsonb) || excluded.raw
  returning * into v_pay;

  perform public.vendor__notify(v_vendor.owner_id, 'subscription_paid',
    v_plan.name || ' plan active',
    case when _amount_kobo > 0 then 'Payment received. ' else '' end || 'Your plan runs until ' || to_char(v_end at time zone 'Africa/Lagos', 'DD Mon YYYY') || '.',
    null, jsonb_build_object('payment_id', v_pay.id, 'plan_id', _plan_id, 'amount_kobo', _amount_kobo), _amount_kobo > 0);
  perform public.vendor__audit(_vendor_id, 'subscription.paid', 'subscription', v_sub.id,
                               jsonb_build_object('reference', _reference, 'plan_code', v_plan.code, 'amount_kobo', _amount_kobo, 'period_start', v_start, 'period_end', v_end));

  return public.vendor__billing_row(_vendor_id) || jsonb_build_object('applied', true, 'payment_id', v_pay.id);
end;
$$;

comment on function public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb, uuid) is
  'Idempotent on _reference, for a vendor or a runner -- exactly one of _vendor_id / _runner_id. Refuses a plan whose audience does not match the party. Service role only; the Paystack edge functions are its only callers.';

revoke all on function public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 15. billing_expire_due -- now covers runners as well
-- ----------------------------------------------------------------------------
-- The vendor loop is 20260908000004's, character for character. The runner loop
-- is the same shape with `billing.runner_grace_days`, runner notifications and
-- runner audit rows, plus one thing the vendor loop does not have: a free plan
-- is rolled forward instead of being expired. Nobody misses a payment they were
-- never asked for.

create or replace function public.billing_expire_due()
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_grace  int := coalesce(public.billing__setting_text('billing.grace_days', '3')::int, 3);
  v_rgrace int := coalesce(public.billing__setting_text('billing.runner_grace_days', '3')::int, 3);
  v_sub    record;
  v_n      int := 0;
begin
  for v_sub in
    select s.*, v.owner_id
    from public.vendor_subscriptions s
    join public.vendors v on v.id = s.vendor_id
    where (s.status in ('active', 'trialing') and s.current_period_end < now())
       or (s.status = 'past_due' and s.current_period_end + make_interval(days => v_grace) < now())
    order by s.current_period_end
    for update of s skip locked
  loop
    if v_sub.status in ('active', 'trialing') and v_sub.cancel_at_period_end then
      update public.vendor_subscriptions set status = 'cancelled' where id = v_sub.id;
      perform public.vendor__notify(v_sub.owner_id, 'subscription_cancelled', 'Subscription ended', 'Your plan ended as scheduled. Gated features are locked until you choose a plan again.', null, '{}'::jsonb, false);
      perform public.vendor__audit(v_sub.vendor_id, 'subscription.ended', 'subscription', v_sub.id, jsonb_build_object('reason', 'cancel_at_period_end'));
    elsif v_sub.status in ('active', 'trialing') then
      if v_sub.current_period_end + make_interval(days => v_grace) < now() then
        update public.vendor_subscriptions set status = 'expired' where id = v_sub.id;
        perform public.vendor__notify(v_sub.owner_id, 'subscription_expired', 'Subscription expired', 'Your plan expired. Renew in Billing to unlock your features.', null, '{}'::jsonb, true);
        perform public.vendor__audit(v_sub.vendor_id, 'subscription.expired', 'subscription', v_sub.id, jsonb_build_object('grace_days', v_grace));
      else
        update public.vendor_subscriptions set status = 'past_due' where id = v_sub.id;
        perform public.vendor__notify(v_sub.owner_id, 'subscription_past_due', 'Payment due', 'Your plan period ended. Renew within ' || v_grace::text || ' days to keep your features.', null, '{}'::jsonb, true);
        perform public.vendor__audit(v_sub.vendor_id, 'subscription.past_due', 'subscription', v_sub.id, jsonb_build_object('grace_days', v_grace));
      end if;
    else -- past_due beyond grace
      update public.vendor_subscriptions set status = 'expired' where id = v_sub.id;
      perform public.vendor__notify(v_sub.owner_id, 'subscription_expired', 'Subscription expired', 'The grace period ended. Renew in Billing to unlock your features.', null, '{}'::jsonb, true);
      perform public.vendor__audit(v_sub.vendor_id, 'subscription.expired', 'subscription', v_sub.id, jsonb_build_object('grace_days', v_grace));
    end if;
    v_n := v_n + 1;
  end loop;

  for v_sub in
    select s.*, p.price_kobo as plan_price_kobo, p.interval as plan_interval, p.name as plan_name
    from public.runner_subscriptions s
    join public.subscription_plans p on p.id = s.plan_id
    where (s.status in ('active', 'trialing') and s.current_period_end < now())
       or (s.status = 'past_due' and s.current_period_end + make_interval(days => v_rgrace) < now())
    order by s.current_period_end
    for update of s skip locked
  loop
    if v_sub.status in ('active', 'trialing') and v_sub.cancel_at_period_end then
      update public.runner_subscriptions set status = 'cancelled' where id = v_sub.id;
      perform public.runner__notify(v_sub.runner_id, 'plan_cancelled', 'Plan ended',
        'Your plan ended as scheduled and you are on the standard rate. Your wallet, payouts, ratings and trip history are not affected.',
        null, '{}'::jsonb, false);
      perform public.runner__audit(v_sub.runner_id, 'plan.cancelled', 'subscription', v_sub.id,
        jsonb_build_object('reason', 'cancel_at_period_end', 'scheduled', true));
    elsif v_sub.plan_price_kobo = 0 then
      -- A free plan renews itself. No notification: nothing happened to a rider.
      -- The new end is one interval from NOW rather than from the old end, so a
      -- row that has sat stale for months lands in the future in one pass
      -- instead of needing one cron run per month it was behind. A free plan has
      -- no billing anniversary to preserve.
      update public.runner_subscriptions
         set current_period_start = v_sub.current_period_end,
             current_period_end = now() +
               case when v_sub.plan_interval = 'year' then interval '1 year' else interval '1 month' end,
             status = 'active'
       where id = v_sub.id;
    elsif v_sub.status in ('active', 'trialing') then
      if v_sub.current_period_end + make_interval(days => v_rgrace) < now() then
        update public.runner_subscriptions set status = 'expired' where id = v_sub.id;
        perform public.runner__notify(v_sub.runner_id, 'plan_expired', 'Plan lapsed',
          'Your plan ended and you are back on the standard rate. Your wallet, payouts, ratings and trip history are not affected. Renew in Money to get your rate back.',
          null, '{}'::jsonb, true);
        perform public.runner__audit(v_sub.runner_id, 'plan.expired', 'subscription', v_sub.id, jsonb_build_object('grace_days', v_rgrace));
      else
        update public.runner_subscriptions set status = 'past_due' where id = v_sub.id;
        perform public.runner__notify(v_sub.runner_id, 'plan_past_due', 'Payment due',
          'Your plan period ended. Pay within ' || v_rgrace::text || ' days to keep your rate. Nothing has changed yet.',
          null, '{}'::jsonb, true);
        perform public.runner__audit(v_sub.runner_id, 'plan.past_due', 'subscription', v_sub.id, jsonb_build_object('grace_days', v_rgrace));
      end if;
    else -- past_due beyond grace
      update public.runner_subscriptions set status = 'expired' where id = v_sub.id;
      perform public.runner__notify(v_sub.runner_id, 'plan_expired', 'Plan lapsed',
        'The grace period ended and you are back on the standard rate. Your wallet, payouts, ratings and trip history are not affected.',
        null, '{}'::jsonb, true);
      perform public.runner__audit(v_sub.runner_id, 'plan.expired', 'subscription', v_sub.id, jsonb_build_object('grace_days', v_rgrace));
    end if;
    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;

revoke all on function public.billing_expire_due() from public, anon, authenticated;
grant execute on function public.billing_expire_due() to service_role;

-- ----------------------------------------------------------------------------
-- 16. Audience is enforced at the table, not at each call site
-- ----------------------------------------------------------------------------
-- The obvious way this slice goes wrong is a vendor plan appearing in a runner's
-- picker, or a runner plan in the vendor's. Filtering the read sites is half of
-- it -- and it is the half that rots, because the next person to write a query
-- has to remember. A trigger on the four tables that bind a plan to a party
-- closes every write path at once: the admin RPCs, the seed, a service-role
-- script, and whatever gets written next year.

create or replace function public.billing__assert_plan_audience()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_want public.plan_audience := tg_argv[0]::public.plan_audience;
  v_have public.plan_audience;
begin
  if new.plan_id is null then return new; end if;
  select p.audience into v_have from public.subscription_plans p where p.id = new.plan_id;
  if v_have is distinct from v_want then
    raise exception 'wrong_audience'
      using errcode = 'P0001',
            detail = format('Plan %s is sold to %s, not %s.', new.plan_id, coalesce(v_have::text, 'nobody'), v_want::text);
  end if;
  return new;
end;
$$;

drop trigger if exists vendor_subscriptions_plan_audience on public.vendor_subscriptions;
create trigger vendor_subscriptions_plan_audience
  before insert or update of plan_id on public.vendor_subscriptions
  for each row execute function public.billing__assert_plan_audience('vendor');

drop trigger if exists vendor_billing_overrides_plan_audience on public.vendor_billing_overrides;
create trigger vendor_billing_overrides_plan_audience
  before insert or update of plan_id on public.vendor_billing_overrides
  for each row execute function public.billing__assert_plan_audience('vendor');

drop trigger if exists runner_subscriptions_plan_audience on public.runner_subscriptions;
create trigger runner_subscriptions_plan_audience
  before insert or update of plan_id on public.runner_subscriptions
  for each row execute function public.billing__assert_plan_audience('runner');

drop trigger if exists runner_billing_overrides_plan_audience on public.runner_billing_overrides;
create trigger runner_billing_overrides_plan_audience
  before insert or update of plan_id on public.runner_billing_overrides
  for each row execute function public.billing__assert_plan_audience('runner');

-- And a plan cannot change sides once anybody is on it.
create or replace function public.billing__freeze_plan_audience()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.audience is distinct from old.audience then
    if exists (select 1 from public.vendor_subscriptions s where s.plan_id = old.id)
       or exists (select 1 from public.runner_subscriptions s where s.plan_id = old.id) then
      raise exception 'audience_locked'
        using errcode = 'P0001',
              detail = 'This plan already has subscribers. Deactivate it and create a new plan for the other audience.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists subscription_plans_freeze_audience on public.subscription_plans;
create trigger subscription_plans_freeze_audience
  before update of audience on public.subscription_plans
  for each row execute function public.billing__freeze_plan_audience();

-- ----------------------------------------------------------------------------
-- 17. Views
-- ----------------------------------------------------------------------------
-- `admin_subscription_plans` gains the audience and the four runner columns, and
-- its subscriber counts stop being vendor-only -- a runner plan showed 0
-- subscribers however many riders were on it, which is worse than no number.
-- Column names, types and order for the first nineteen columns are unchanged, so
-- `create or replace view` is legal and the admin /plans page keeps working.

create or replace view public.admin_subscription_plans
with (security_invoker = true) as
  select
    p.id,
    p.code,
    p.name,
    p.description,
    p.price_kobo,
    p.interval,
    p.trial_days,
    p.features,
    p.commission_pct,
    p.is_active,
    p.sort_order,
    coalesce(st.live, 0)::int                 as subscribers_live,
    coalesce(st.trialing, 0)::int             as subscribers_trialing,
    coalesce(st.past_due, 0)::int             as subscribers_past_due,
    coalesce(st.ever, 0)::int                 as subscribers_ever,
    coalesce(ov.n, 0)::int                    as override_assignments,
    coalesce(rev.revenue_30d_kobo, 0)::bigint as revenue_30d_kobo,
    p.created_at,
    p.updated_at,
    p.audience,
    p.commission_max_kobo,
    p.payout_speed,
    p.payout_fee_kobo,
    p.dispatch_boost
  from public.subscription_plans p
  left join lateral (
    select count(*) filter (where x.status in ('trialing', 'active', 'past_due')) as live,
           count(*) filter (where x.status = 'trialing')                          as trialing,
           count(*) filter (where x.status = 'past_due')                          as past_due,
           count(distinct x.party_id)                                             as ever
    from (
      select s.status, s.vendor_id as party_id
        from public.vendor_subscriptions s where s.plan_id = p.id and p.audience = 'vendor'
      union all
      select s.status, s.runner_id as party_id
        from public.runner_subscriptions s where s.plan_id = p.id and p.audience = 'runner'
    ) x
  ) st on true
  left join lateral (
    select count(*) as n from (
      select 1 from public.vendor_billing_overrides o where o.plan_id = p.id
      union all
      select 1 from public.runner_billing_overrides o where o.plan_id = p.id
    ) y
  ) ov on true
  left join lateral (
    select sum(sp.amount_kobo) as revenue_30d_kobo
    from public.subscription_payments sp
    where sp.plan_id = p.id and sp.status = 'paid' and sp.paid_at >= now() - interval '30 days'
  ) rev on true
  where public.has_role((select auth.uid()), 'admin')
  order by p.sort_order, p.price_kobo;

revoke all on public.admin_subscription_plans from anon;
grant select on public.admin_subscription_plans to authenticated, service_role;

create or replace view public.runner_billing_state
with (security_invoker = true) as
  select s.*
  from public.runners r
  cross join lateral public.runner__billing_state(r.user_id) s
  where r.user_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.runner_billing_state from anon;
grant select on public.runner_billing_state to authenticated, service_role;

create or replace view public.runner_subscription_history
with (security_invoker = true) as
  select
    sp.id,
    sp.runner_id,
    sp.runner_subscription_id,
    sp.plan_id,
    p.code        as plan_code,
    p.name        as plan_name,
    sp.amount_kobo,
    sp.currency,
    sp.provider,
    sp.provider_ref,
    sp.status,
    sp.period_start,
    sp.period_end,
    sp.paid_at,
    sp.created_at
  from public.subscription_payments sp
  left join public.subscription_plans p on p.id = sp.plan_id
  where sp.runner_id is not null
    and (sp.runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_subscription_history from anon;
grant select on public.runner_subscription_history to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 18. admin_upsert_plan understands audience and the runner columns
-- ----------------------------------------------------------------------------
-- The 20260908000004 body with four things added: `audience` on create, the four
-- runner columns, feature validation against the plan's OWN audience rather than
-- the union (so a vendor plan cannot be given `surge_access`), and a dispatch
-- boost that is refused above 2 with the reason spelled out.
--
-- `admin_set_plan_active` is deliberately NOT changed: it takes a plan id and
-- flips `is_active`, which means the same thing in both audiences. There is no
-- audience filter to add that would not be decoration.

create or replace function public.admin_upsert_plan(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id       uuid := (_payload ->> 'id')::uuid;
  v_code     text := _payload ->> 'code';
  v_feats    text[];
  v_audience public.plan_audience;
  v_keys     text[];
  v_before   jsonb;
  v_row      jsonb;
  f          text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if v_id is null and v_code is not null then
    select p.id into v_id from public.subscription_plans p where p.code = v_code;
  end if;

  if _payload ? 'audience' then
    if (_payload ->> 'audience') not in ('vendor', 'runner') then
      raise exception 'invalid_audience' using errcode = 'P0001', detail = coalesce(_payload ->> 'audience', '');
    end if;
    v_audience := (_payload ->> 'audience')::public.plan_audience;
  else
    select p.audience into v_audience from public.subscription_plans p where p.id = v_id;
    v_audience := coalesce(v_audience, 'vendor');
  end if;
  v_keys := public.billing__feature_keys(v_audience::text);

  if _payload ? 'features' then
    select coalesce(array_agg(x), '{}') into v_feats from jsonb_array_elements_text(_payload -> 'features') x;
    foreach f in array v_feats loop
      if not (f = any (v_keys)) then
        raise exception 'unknown_feature' using errcode = 'P0001',
          detail = f || ' is not a ' || v_audience::text || ' feature.';
      end if;
    end loop;
  end if;
  if _payload ? 'interval' and (_payload ->> 'interval') not in ('month', 'year') then raise exception 'invalid_interval' using errcode = 'P0001'; end if;
  if _payload ? 'price_kobo' and coalesce((_payload ->> 'price_kobo')::bigint, 0) < 0 then raise exception 'invalid_price' using errcode = 'P0001'; end if;
  if _payload ? 'commission_pct' and (_payload ->> 'commission_pct') is not null
     and ((_payload ->> 'commission_pct')::numeric < 0 or (_payload ->> 'commission_pct')::numeric > 100) then
    raise exception 'commission_out_of_range' using errcode = 'P0001';
  end if;
  if _payload ? 'commission_max_kobo' and (_payload ->> 'commission_max_kobo') is not null
     and (_payload ->> 'commission_max_kobo')::bigint < 0 then
    raise exception 'invalid_commission_cap' using errcode = 'P0001';
  end if;
  if _payload ? 'payout_speed' and (_payload ->> 'payout_speed') not in ('next_day', 'same_day', 'instant') then
    raise exception 'invalid_payout_speed' using errcode = 'P0001';
  end if;
  if _payload ? 'payout_fee_kobo' and coalesce((_payload ->> 'payout_fee_kobo')::bigint, 0) < 0 then
    raise exception 'invalid_payout_fee' using errcode = 'P0001';
  end if;
  if _payload ? 'dispatch_boost' then
    if coalesce((_payload ->> 'dispatch_boost')::int, 0) < 0 or coalesce((_payload ->> 'dispatch_boost')::int, 0) > 2 then
      raise exception 'dispatch_boost_out_of_range' using errcode = 'P0001',
        detail = 'The dispatch boost is 0, 1 or 2. The gap between two grades is 10, and a plan must never be able to cross it (ADR-004): money buys rate and speed, performance buys reach.';
    end if;
  end if;

  if v_id is null then
    if coalesce(v_code, '') !~ '^[a-z][a-z0-9_-]{1,40}$' then raise exception 'invalid_code' using errcode = 'P0001'; end if;
    if coalesce(_payload ->> 'name', '') = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
    insert into public.subscription_plans
      (code, name, description, price_kobo, interval, trial_days, features, commission_pct,
       commission_max_kobo, payout_speed, payout_fee_kobo, dispatch_boost, audience, is_active, sort_order)
    values (v_code, _payload ->> 'name', _payload ->> 'description',
            coalesce((_payload ->> 'price_kobo')::bigint, 0),
            coalesce(_payload ->> 'interval', 'month'),
            coalesce((_payload ->> 'trial_days')::int, 0),
            coalesce(v_feats, '{}'),
            (_payload ->> 'commission_pct')::numeric,
            (_payload ->> 'commission_max_kobo')::bigint,
            coalesce(_payload ->> 'payout_speed', 'next_day'),
            coalesce((_payload ->> 'payout_fee_kobo')::bigint, 0),
            coalesce((_payload ->> 'dispatch_boost')::int, 0),
            v_audience,
            coalesce((_payload ->> 'is_active')::boolean, true),
            coalesce((_payload ->> 'sort_order')::int, (select coalesce(max(sort_order), 0) + 10 from public.subscription_plans)))
    returning id into v_id;
  else
    select to_jsonb(x) into v_before from public.admin_subscription_plans x where x.id = v_id;
    if v_before is null then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
    update public.subscription_plans p
       set code                = case when _payload ? 'code' and v_code is not null then v_code                       else p.code end,
           name                = case when _payload ? 'name'                then _payload ->> 'name'                  else p.name end,
           description         = case when _payload ? 'description'         then _payload ->> 'description'           else p.description end,
           price_kobo          = case when _payload ? 'price_kobo'          then (_payload ->> 'price_kobo')::bigint  else p.price_kobo end,
           interval            = case when _payload ? 'interval'            then _payload ->> 'interval'              else p.interval end,
           trial_days          = case when _payload ? 'trial_days'          then (_payload ->> 'trial_days')::int     else p.trial_days end,
           features            = case when _payload ? 'features'            then v_feats                              else p.features end,
           commission_pct      = case when _payload ? 'commission_pct'      then (_payload ->> 'commission_pct')::numeric else p.commission_pct end,
           commission_max_kobo = case when _payload ? 'commission_max_kobo' then (_payload ->> 'commission_max_kobo')::bigint else p.commission_max_kobo end,
           payout_speed        = case when _payload ? 'payout_speed'        then _payload ->> 'payout_speed'          else p.payout_speed end,
           payout_fee_kobo     = case when _payload ? 'payout_fee_kobo'     then (_payload ->> 'payout_fee_kobo')::bigint else p.payout_fee_kobo end,
           dispatch_boost      = case when _payload ? 'dispatch_boost'      then (_payload ->> 'dispatch_boost')::int else p.dispatch_boost end,
           audience            = case when _payload ? 'audience'            then v_audience                           else p.audience end,
           is_active           = case when _payload ? 'is_active'           then (_payload ->> 'is_active')::boolean  else p.is_active end,
           sort_order          = case when _payload ? 'sort_order'          then (_payload ->> 'sort_order')::int     else p.sort_order end
     where p.id = v_id;
  end if;

  select to_jsonb(x) into v_row from public.admin_subscription_plans x where x.id = v_id;
  perform public.admin__audit(case when v_before is null then 'plan_created' else 'plan_updated' end, 'subscription_plan', v_id, v_before, v_row);
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- 19. Grants
-- ----------------------------------------------------------------------------

revoke all on function public.runner__billing_row(uuid)                     from public, anon, authenticated;
revoke all on function public.runner__entitlements(uuid)                    from public, anon, authenticated;
revoke all on function public.runner__feature_reason(uuid, text)            from public, anon, authenticated;
revoke all on function public.runner__plan_state(uuid)                      from public, anon, authenticated;
revoke all on function public.runner__plan_or_raise(uuid)                   from public, anon, authenticated;
revoke all on function public.runner__never_gated()                         from public, anon, authenticated;
revoke all on function public.runner__whose(uuid)                           from public, anon, authenticated;
revoke all on function public.billing__feature_keys(text)                   from public, anon, authenticated;
revoke all on function public.billing__assert_plan_audience()               from public, anon, authenticated;
revoke all on function public.billing__freeze_plan_audience()               from public, anon, authenticated;

grant execute on function public.runner__billing_row(uuid)                  to service_role;
grant execute on function public.runner__entitlements(uuid)                 to service_role;
grant execute on function public.runner__feature_reason(uuid, text)         to service_role;
grant execute on function public.runner__plan_state(uuid)                   to service_role;
grant execute on function public.runner__plan_or_raise(uuid)                to service_role;
grant execute on function public.runner__never_gated()                      to service_role;
grant execute on function public.runner__whose(uuid)                        to service_role;
grant execute on function public.billing__feature_keys(text)                to service_role;

revoke all on function public.runner_entitlements(uuid)                     from public, anon;
revoke all on function public.runner_has_feature(uuid, text)                from public, anon;
revoke all on function public.runner_plan_state(uuid)                       from public, anon;
revoke all on function public.runner_subscribe_to_plan(uuid)                from public, anon;
revoke all on function public.runner_cancel_subscription(boolean)           from public, anon;
revoke all on function public.runner_change_plan(uuid)                      from public, anon;
grant execute on function public.runner_entitlements(uuid)                  to authenticated, service_role;
grant execute on function public.runner_has_feature(uuid, text)             to authenticated, service_role;
grant execute on function public.runner_plan_state(uuid)                    to authenticated, service_role;
grant execute on function public.runner_subscribe_to_plan(uuid)             to authenticated, service_role;
grant execute on function public.runner_cancel_subscription(boolean)        to authenticated, service_role;
grant execute on function public.runner_change_plan(uuid)                   to authenticated, service_role;

revoke all on function public.admin_upsert_plan(jsonb)                      from public, anon;
grant execute on function public.admin_upsert_plan(jsonb)                   to authenticated, service_role;

comment on table public.runner_subscriptions is
  'One rider''s plan history. At most one row is live at a time (unique index where status not in cancelled/expired), mirroring vendor_subscriptions.';
comment on table public.runner_feature_overrides is
  'Per-rider feature switches set by an admin. They cannot beat runner__never_gated(): trips, wallet, payouts, ratings and notifications stay on whatever a row here says.';
