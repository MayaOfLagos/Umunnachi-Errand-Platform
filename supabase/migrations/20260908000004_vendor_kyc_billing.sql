-- Vendor build batch 2: Know-Your-Vendor (KYC), billing, subscriptions,
-- feature entitlements.
-- ============================================================================
-- Contract: docs/vendor-build/02-CONTRACT.md §Onboarding and §Billing.
--
-- Resolution (vendor_billing_resolve, one row per vendor):
--   mode      = override.mode ?? billing.default_mode
--   plan      = override.plan_id ?? current subscription's plan
--   status    = EFFECTIVE subscription status: an active/trialing row whose
--               period has ended is past_due (or cancelled when
--               cancel_at_period_end), and past_due beyond billing.grace_days
--               is expired — computed live so a lapse locks features at once;
--               billing_expire_due() (nightly cron) only materialises it and
--               notifies. 'none' when there is no subscription.
--   lapsed    = mode = subscription and (status in suspended/cancelled/expired
--               or (status = none and billing.subscription_required))
--   exempt    = override.mode = exempt
--   fee_pct   = exempt → 0 · custom_pct override → its fee · subscription in
--               good standing → plan.commission_pct · vendors.commission_pct ·
--               pricing.vendor_commission_pct
--
-- Entitlements (vendor__entitlements), per feature key, first rule wins:
--   admin feature override → onboarding not approved (reason onboarding) →
--   exempt (all on) → subscription mode: in plan? lapsed and in
--   billing.locked_features_when_lapsed → locked (reason lapsed); not in plan
--   → locked (reason plan); no plan → all keys except locked_when_lapsed →
--   platform_pct / custom_pct mode: locked_features_on_platform_pct →
--   locked (reason plan).
--
-- Every new table: RLS owner read + admin read, no client writes (RPCs only).
-- billing_apply_payment / billing_expire_due: service role only.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Enums and settings
-- ----------------------------------------------------------------------------

do $$ begin
  create type public.kyc_status as enum ('not_started', 'in_progress', 'submitted', 'changes_requested', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.sub_status as enum ('trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired');
exception when duplicate_object then null; end $$;

insert into public.admin_settings (key, value, description, is_public) values
  ('billing.default_mode',                     '"platform_pct"'::jsonb, 'How vendors pay the platform by default: platform_pct (commission) or subscription. Per-vendor overrides win.', false),
  ('billing.grace_days',                       '3'::jsonb,               'Days after a subscription period ends before past_due becomes expired and gated features lock.', false),
  ('billing.locked_features_when_lapsed',      '["branding","analytics","priority_dispatch","featured_listing"]'::jsonb, 'Features that lock when a subscription lapses (past_due beyond grace, suspended, cancelled, expired).', false),
  ('billing.locked_features_on_platform_pct',  '["branding","analytics","priority_dispatch","featured_listing"]'::jsonb, 'Features vendors on the commission model do not get (they need a plan).', false),
  ('billing.subscription_required',            'false'::jsonb,           'When true, a vendor in subscription mode with no subscription is treated as lapsed.', false),
  ('billing.feature_keys',                     '["orders","menu","inventory","wallet","payouts","ratings","analytics","branding","notifications","priority_dispatch","featured_listing"]'::jsonb, 'The vocabulary of gated features (plans, overrides and the Gate component use these keys).', true)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 1. KYC tables
-- ----------------------------------------------------------------------------

create table if not exists public.kyc_requirements (
  id         uuid primary key default gen_random_uuid(),
  key        text not null unique check (key ~ '^[a-z][a-z0-9_]{1,60}$'),
  label      text not null,
  help       text,
  type       text not null check (type in ('text', 'textarea', 'number', 'phone', 'date', 'select', 'file', 'checkbox')),
  options    jsonb,
  required   boolean not null default true,
  sort_order int not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.kyc_requirements is 'What a vendor must provide before the account unlocks. Admin-editable (admin_upsert_kyc_requirement).';

drop trigger if exists kyc_requirements_set_updated_at on public.kyc_requirements;
create trigger kyc_requirements_set_updated_at before update on public.kyc_requirements
  for each row execute function public.set_updated_at();

alter table public.kyc_requirements enable row level security;

drop policy if exists kyc_requirements_read on public.kyc_requirements;
create policy kyc_requirements_read on public.kyc_requirements
  for select to authenticated
  using (is_active or public.has_role((select auth.uid()), 'admin'));

revoke all on public.kyc_requirements from anon;
revoke insert, update, delete, truncate on public.kyc_requirements from authenticated;
grant select on public.kyc_requirements to authenticated;
grant all on public.kyc_requirements to service_role;

insert into public.kyc_requirements (key, label, help, type, options, required, sort_order) values
  ('business_name',      'Business name',                'The name customers know your stall or kitchen by.',                         'text',     null, true,  10),
  ('owner_id_document',  'Owner ID (NIN slip or voter card)', 'A clear photo of your National ID slip or voter card.',                'file',     null, true,  20),
  ('shop_photo',         'Photo of your shop',           'The front of your stall, kitchen or shop, taken today.',                    'file',     null, true,  30),
  ('cac_number',         'CAC registration number',      'Only if your business is registered with the CAC.',                         'text',     null, false, 40),
  ('address',            'Shop address',                 'Street, landmark and village.',                                             'textarea', null, true,  50),
  ('market',             'Market',                       'The market you trade in.',                                                  'select',
     (select coalesce(jsonb_agg(jsonb_build_object('value', m.id, 'label', m.name) order by m.name), '[]'::jsonb) from public.markets m), true, 60),
  ('bank_details_ack',   'Bank details',                 'I understand payouts go to a bank account I verify in Payouts.',            'checkbox', null, true,  70),
  ('terms_accepted',     'Vendor terms',                 'I accept the Errand vendor terms and commission schedule.',                 'checkbox', null, true,  80)
on conflict (key) do nothing;

create table if not exists public.vendor_kyc (
  vendor_id    uuid primary key references public.vendors(id) on delete cascade,
  status       public.kyc_status not null default 'not_started',
  submitted_at timestamptz,
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  review_note  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists vendor_kyc_set_updated_at on public.vendor_kyc;
create trigger vendor_kyc_set_updated_at before update on public.vendor_kyc
  for each row execute function public.set_updated_at();

create index if not exists vendor_kyc_status_idx on public.vendor_kyc (status, submitted_at);

alter table public.vendor_kyc enable row level security;

drop policy if exists vendor_kyc_owner_read on public.vendor_kyc;
create policy vendor_kyc_owner_read on public.vendor_kyc
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_kyc_admin_read on public.vendor_kyc;
create policy vendor_kyc_admin_read on public.vendor_kyc
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_kyc from anon;
revoke insert, update, delete, truncate on public.vendor_kyc from authenticated;
grant select on public.vendor_kyc to authenticated;
grant all on public.vendor_kyc to service_role;

create table if not exists public.vendor_kyc_answers (
  id              uuid primary key default gen_random_uuid(),
  vendor_id       uuid not null references public.vendors(id) on delete cascade,
  requirement_key text not null references public.kyc_requirements(key) on delete restrict on update cascade,
  value           jsonb,
  file_path       text,
  updated_at      timestamptz not null default now(),
  unique (vendor_id, requirement_key)
);

alter table public.vendor_kyc_answers enable row level security;

drop policy if exists vendor_kyc_answers_owner_read on public.vendor_kyc_answers;
create policy vendor_kyc_answers_owner_read on public.vendor_kyc_answers
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_kyc_answers_admin_read on public.vendor_kyc_answers;
create policy vendor_kyc_answers_admin_read on public.vendor_kyc_answers
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_kyc_answers from anon;
revoke insert, update, delete, truncate on public.vendor_kyc_answers from authenticated;
grant select on public.vendor_kyc_answers to authenticated;
grant all on public.vendor_kyc_answers to service_role;

-- Backfill: vendors verified by the admin before KYC existed count as approved
-- (otherwise every existing vendor locks with reason `onboarding`).
insert into public.vendor_kyc (vendor_id, status, submitted_at, reviewed_at, review_note)
select v.id,
       case when v.is_verified then 'approved'::public.kyc_status else 'not_started'::public.kyc_status end,
       case when v.is_verified then coalesce(v.verified_at, v.created_at) end,
       case when v.is_verified then coalesce(v.verified_at, v.created_at) end,
       case when v.is_verified then 'Approved before Know-Your-Vendor existed (admin verification carried over).' end
from public.vendors v
on conflict (vendor_id) do nothing;

-- ----------------------------------------------------------------------------
-- 2. Billing tables
-- ----------------------------------------------------------------------------

create table if not exists public.subscription_plans (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[a-z][a-z0-9_-]{1,40}$'),
  name           text not null,
  description    text,
  price_kobo     bigint not null default 0 check (price_kobo >= 0),
  interval       text not null default 'month' check (interval in ('month', 'year')),
  trial_days     int not null default 0 check (trial_days >= 0),
  features       text[] not null default '{}',
  commission_pct numeric(5,2) check (commission_pct is null or commission_pct between 0 and 100),
  is_active      boolean not null default true,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

drop trigger if exists subscription_plans_set_updated_at on public.subscription_plans;
create trigger subscription_plans_set_updated_at before update on public.subscription_plans
  for each row execute function public.set_updated_at();

alter table public.subscription_plans enable row level security;

drop policy if exists subscription_plans_read on public.subscription_plans;
create policy subscription_plans_read on public.subscription_plans
  for select to authenticated
  using (is_active or public.has_role((select auth.uid()), 'admin'));

revoke all on public.subscription_plans from anon;
revoke insert, update, delete, truncate on public.subscription_plans from authenticated;
grant select on public.subscription_plans to authenticated;
grant all on public.subscription_plans to service_role;

insert into public.subscription_plans (code, name, description, price_kobo, interval, trial_days, features, commission_pct, sort_order) values
  ('free',    'Free',    'Run your stall on Errand and pay the platform commission on each order.',            0,        'month', 0,  '{orders,menu,inventory,wallet,payouts,ratings,notifications}', null, 10),
  ('starter', 'Starter', 'Lower commission and sales analytics.',                                            500000,   'month', 14, '{orders,menu,inventory,wallet,payouts,ratings,notifications,analytics}', 8.00, 20),
  ('pro',     'Pro',     'Lowest commission, your own branding, priority dispatch and a featured listing.',  1500000,  'month', 14, '{orders,menu,inventory,wallet,payouts,ratings,notifications,analytics,branding,priority_dispatch,featured_listing}', 5.00, 30)
on conflict (code) do nothing;

create table if not exists public.vendor_subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  vendor_id            uuid not null references public.vendors(id) on delete cascade,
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

drop trigger if exists vendor_subscriptions_set_updated_at on public.vendor_subscriptions;
create trigger vendor_subscriptions_set_updated_at before update on public.vendor_subscriptions
  for each row execute function public.set_updated_at();

create unique index if not exists vendor_subscriptions_one_live
  on public.vendor_subscriptions (vendor_id) where status not in ('cancelled', 'expired');
create index if not exists vendor_subscriptions_vendor_idx on public.vendor_subscriptions (vendor_id, created_at desc);
create index if not exists vendor_subscriptions_due_idx on public.vendor_subscriptions (current_period_end)
  where status in ('trialing', 'active', 'past_due');

alter table public.vendor_subscriptions enable row level security;

drop policy if exists vendor_subscriptions_owner_read on public.vendor_subscriptions;
create policy vendor_subscriptions_owner_read on public.vendor_subscriptions
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_subscriptions_admin_read on public.vendor_subscriptions;
create policy vendor_subscriptions_admin_read on public.vendor_subscriptions
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_subscriptions from anon;
revoke insert, update, delete, truncate on public.vendor_subscriptions from authenticated;
grant select on public.vendor_subscriptions to authenticated;
grant all on public.vendor_subscriptions to service_role;

create table if not exists public.subscription_payments (
  id              uuid primary key default gen_random_uuid(),
  subscription_id uuid references public.vendor_subscriptions(id) on delete set null,
  vendor_id       uuid not null references public.vendors(id) on delete cascade,
  plan_id         uuid references public.subscription_plans(id) on delete set null,
  amount_kobo     bigint not null check (amount_kobo >= 0),
  currency        public.currency not null default 'NGN',
  provider        text not null default 'paystack',
  provider_ref    text not null unique,
  status          text not null default 'paid' check (status in ('pending', 'paid', 'failed')),
  period_start    timestamptz,
  period_end      timestamptz,
  paid_at         timestamptz,
  raw             jsonb,
  created_at      timestamptz not null default now()
);

create index if not exists subscription_payments_vendor_idx on public.subscription_payments (vendor_id, created_at desc);

alter table public.subscription_payments enable row level security;

drop policy if exists subscription_payments_owner_read on public.subscription_payments;
create policy subscription_payments_owner_read on public.subscription_payments
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists subscription_payments_admin_read on public.subscription_payments;
create policy subscription_payments_admin_read on public.subscription_payments
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.subscription_payments from anon;
revoke insert, update, delete, truncate on public.subscription_payments from authenticated;
grant select on public.subscription_payments to authenticated;
grant all on public.subscription_payments to service_role;

create table if not exists public.vendor_billing_overrides (
  vendor_id      uuid primary key references public.vendors(id) on delete cascade,
  mode           text not null check (mode in ('platform_pct', 'subscription', 'custom_pct', 'exempt')),
  custom_fee_pct numeric(5,2) check (custom_fee_pct is null or custom_fee_pct between 0 and 100),
  plan_id        uuid references public.subscription_plans(id) on delete set null,
  note           text,
  set_by         uuid references public.profiles(id) on delete set null,
  set_at         timestamptz not null default now(),
  check (mode <> 'custom_pct' or custom_fee_pct is not null)
);

alter table public.vendor_billing_overrides enable row level security;

drop policy if exists vendor_billing_overrides_owner_read on public.vendor_billing_overrides;
create policy vendor_billing_overrides_owner_read on public.vendor_billing_overrides
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_billing_overrides_admin_read on public.vendor_billing_overrides;
create policy vendor_billing_overrides_admin_read on public.vendor_billing_overrides
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_billing_overrides from anon;
revoke insert, update, delete, truncate on public.vendor_billing_overrides from authenticated;
grant select on public.vendor_billing_overrides to authenticated;
grant all on public.vendor_billing_overrides to service_role;

create table if not exists public.vendor_feature_overrides (
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  feature   text not null,
  enabled   boolean not null,
  note      text,
  set_by    uuid references public.profiles(id) on delete set null,
  set_at    timestamptz not null default now(),
  primary key (vendor_id, feature)
);

alter table public.vendor_feature_overrides enable row level security;

drop policy if exists vendor_feature_overrides_owner_read on public.vendor_feature_overrides;
create policy vendor_feature_overrides_owner_read on public.vendor_feature_overrides
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_feature_overrides_admin_read on public.vendor_feature_overrides;
create policy vendor_feature_overrides_admin_read on public.vendor_feature_overrides
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_feature_overrides from anon;
revoke insert, update, delete, truncate on public.vendor_feature_overrides from authenticated;
grant select on public.vendor_feature_overrides to authenticated;
grant all on public.vendor_feature_overrides to service_role;

-- ----------------------------------------------------------------------------
-- 3. Resolution: billing state and entitlements
-- ----------------------------------------------------------------------------

create or replace function public.billing__setting_text(_key text, _default text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select s.value #>> '{}' from public.admin_settings s where s.key = _key), _default);
$$;

create or replace function public.billing__setting_array(_key text, _default text[])
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select array_agg(x) from jsonb_array_elements_text(
       (select s.value from public.admin_settings s where s.key = _key and jsonb_typeof(s.value) = 'array')) x),
    _default);
$$;

create or replace function public.billing__feature_keys()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select public.billing__setting_array('billing.feature_keys',
    array['orders', 'menu', 'inventory', 'wallet', 'payouts', 'ratings', 'analytics', 'branding', 'notifications', 'priority_dispatch', 'featured_listing']);
$$;

-- One row: the vendor's resolved billing state. Callable by the vendor's
-- owner, an admin, or internal contexts (cron / service role, no user JWT).
create or replace function public.vendor_billing_resolve(_vendor_id uuid)
returns table (
  vendor_id            uuid,
  mode                 text,
  default_mode         text,
  override_mode        text,
  override_fee_pct     numeric,
  override_plan_id     uuid,
  override_note        text,
  override_set_by      uuid,
  override_set_at      timestamptz,
  plan_id              uuid,
  plan_code            text,
  plan_name            text,
  plan_price_kobo      bigint,
  plan_interval        text,
  plan_features        text[],
  plan_commission_pct  numeric,
  subscription_id      uuid,
  raw_status           text,
  status               text,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  cancel_at_period_end boolean,
  subscription_source  text,
  grace_days           int,
  grace_ends_at        timestamptz,
  in_grace             boolean,
  lapsed               boolean,
  exempt               boolean,
  subscription_required boolean,
  fee_pct              numeric,
  fee_source           text,
  days_left            int
)
language sql
stable
security definer
set search_path = public
as $$
  with cfg as (
    select
      public.billing__setting_text('billing.default_mode', 'platform_pct')                       as default_mode,
      coalesce(public.billing__setting_text('billing.grace_days', '3')::int, 3)                  as grace_days,
      coalesce(public.billing__setting_text('billing.subscription_required', 'false')::boolean, false) as subscription_required,
      coalesce(public.billing__setting_text('pricing.vendor_commission_pct', '10')::numeric, 10)  as platform_pct
  ),
  v as (
    select x.id, x.owner_id, x.commission_pct from public.vendors x where x.id = _vendor_id
  ),
  o as (
    select * from public.vendor_billing_overrides b where b.vendor_id = _vendor_id
  ),
  s as (
    select * from public.vendor_subscriptions t
    where t.vendor_id = _vendor_id
    order by (t.status not in ('cancelled', 'expired')) desc, t.created_at desc
    limit 1
  ),
  eff as (
    select
      s.id, s.plan_id, s.status::text as raw_status, s.current_period_start, s.current_period_end, s.cancel_at_period_end, s.source,
      case
        when s.id is null then 'none'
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
    select
      coalesce(o.mode, cfg.default_mode) as mode,
      coalesce(o.plan_id, eff.plan_id)   as plan_id
    from cfg, eff left join o on true
  )
  select
    v.id,
    m.mode,
    cfg.default_mode,
    o.mode,
    o.custom_fee_pct,
    o.plan_id,
    o.note,
    o.set_by,
    o.set_at,
    p.id,
    p.code,
    p.name,
    p.price_kobo,
    p.interval,
    p.features,
    p.commission_pct,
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
    (m.mode = 'subscription' and (eff.status in ('suspended', 'cancelled', 'expired') or (eff.status = 'none' and cfg.subscription_required))),
    coalesce(o.mode = 'exempt', false),
    cfg.subscription_required,
    case
      when o.mode = 'exempt'                                                   then 0
      when o.mode = 'custom_pct' and o.custom_fee_pct is not null              then o.custom_fee_pct
      when m.mode = 'subscription' and p.commission_pct is not null
           and eff.status in ('trialing', 'active', 'past_due')                then p.commission_pct
      when v.commission_pct is not null                                        then v.commission_pct
      else cfg.platform_pct
    end,
    case
      when o.mode = 'exempt'                                                   then 'exempt'
      when o.mode = 'custom_pct' and o.custom_fee_pct is not null              then 'override'
      when m.mode = 'subscription' and p.commission_pct is not null
           and eff.status in ('trialing', 'active', 'past_due')                then 'plan'
      when v.commission_pct is not null                                        then 'vendor'
      else 'platform'
    end,
    case when eff.current_period_end is not null then greatest(0, ceil(extract(epoch from (eff.current_period_end - now())) / 86400.0))::int end
  from v
  cross join cfg
  cross join eff
  cross join m
  left join o on true
  left join public.subscription_plans p on p.id = m.plan_id
  where (auth.jwt() ->> 'role') is distinct from 'anon'
    and (auth.uid() is null or v.owner_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
$$;

revoke all on function public.vendor_billing_resolve(uuid) from public, anon;
grant execute on function public.vendor_billing_resolve(uuid) to authenticated, service_role;

-- Entitlements without an ownership check (internal).
create or replace function public.vendor__entitlements(_vendor_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st            record;
  v_kyc         public.kyc_status;
  v_onboarded   boolean;
  v_keys        text[] := public.billing__feature_keys();
  v_lapsed_lock text[] := public.billing__setting_array('billing.locked_features_when_lapsed', array['branding', 'analytics', 'priority_dispatch', 'featured_listing']);
  v_pct_lock    text[] := public.billing__setting_array('billing.locked_features_on_platform_pct', array['branding', 'analytics', 'priority_dispatch', 'featured_listing']);
  v_plan_feats  text[];
  v_features    jsonb := '{}'::jsonb;
  v_reasons     jsonb := '{}'::jsonb;
  v_locked      text[] := '{}';
  k             text;
  v_on          boolean;
  v_reason      text;
  v_ov          record;
begin
  select * into st from public.vendor_billing_resolve(_vendor_id);
  if st.vendor_id is null then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  select k2.status into v_kyc from public.vendor_kyc k2 where k2.vendor_id = _vendor_id;
  v_kyc := coalesce(v_kyc, 'not_started');
  v_onboarded := (v_kyc = 'approved');

  -- no plan in subscription mode: the baseline is everything a lapse would not lock
  v_plan_feats := case when st.plan_id is not null then st.plan_features
                       else (select coalesce(array_agg(x), '{}') from unnest(v_keys) x where x <> all (v_lapsed_lock)) end;

  foreach k in array v_keys loop
    v_reason := null;
    select * into v_ov from public.vendor_feature_overrides f where f.vendor_id = _vendor_id and f.feature = k;
    if found then
      v_on := v_ov.enabled;
      if not v_on then v_reason := 'admin'; end if;
    elsif not v_onboarded then
      v_on := false; v_reason := 'onboarding';
    elsif st.exempt then
      v_on := true;
    elsif st.mode = 'subscription' then
      if not (k = any (v_plan_feats)) then
        v_on := false; v_reason := 'plan';
      elsif st.lapsed and k = any (v_lapsed_lock) then
        v_on := false; v_reason := 'lapsed';
      else
        v_on := true;
      end if;
    else -- platform_pct / custom_pct
      if k = any (v_pct_lock) then
        v_on := false; v_reason := 'plan';
      else
        v_on := true;
      end if;
    end if;

    v_features := v_features || jsonb_build_object(k, v_on);
    if v_reason is not null then
      v_reasons := v_reasons || jsonb_build_object(k, v_reason);
      v_locked := v_locked || k;
    end if;
  end loop;

  return jsonb_build_object(
    'vendor_id', _vendor_id,
    'onboarding_complete', v_onboarded,
    'kyc_status', v_kyc,
    'mode', st.mode,
    'plan', case when st.plan_id is not null then jsonb_build_object('id', st.plan_id, 'code', st.plan_code, 'name', st.plan_name, 'price_kobo', st.plan_price_kobo, 'interval', st.plan_interval) end,
    'status', st.status,
    'period_end', st.current_period_end,
    'grace_ends_at', st.grace_ends_at,
    'in_grace', st.in_grace,
    'lapsed', st.lapsed,
    'exempt', st.exempt,
    'fee_pct', st.fee_pct,
    'fee_source', st.fee_source,
    'features', v_features,
    'reasons', v_reasons,
    'locked_features', to_jsonb(v_locked)
  );
end;
$$;

create or replace function public.vendor_entitlements(_vendor_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid := public.vendor__resolve(_vendor_id);
begin
  return public.vendor__entitlements(v_id);
end;
$$;

-- Real feature gate (replaces the batch 1 stubs).
create or replace function public.vendor_has_feature(_vendor_id uuid, _feature text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid := public.vendor__resolve(_vendor_id);
begin
  return coalesce((public.vendor__entitlements(v_id) -> 'features' ->> _feature)::boolean, false);
end;
$$;

create or replace function public.vendor__feature_reason(_vendor_id uuid, _feature text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select public.vendor__entitlements(_vendor_id) -> 'reasons' ->> _feature;
$$;

-- ----------------------------------------------------------------------------
-- 4. Views
-- ----------------------------------------------------------------------------

create or replace view public.vendor_billing_state
with (security_invoker = true) as
  select s.*
  from public.vendors v
  cross join lateral public.vendor_billing_resolve(v.id) s
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_billing_state from anon;
grant select on public.vendor_billing_state to authenticated, service_role;

create or replace view public.vendor_subscription_history
with (security_invoker = true) as
  select
    sp.id,
    sp.vendor_id,
    sp.subscription_id,
    sp.plan_id,
    p.code                                  as plan_code,
    p.name                                  as plan_name,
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
  join public.vendors v on v.id = sp.vendor_id
  left join public.subscription_plans p on p.id = sp.plan_id
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_subscription_history from anon;
grant select on public.vendor_subscription_history to authenticated, service_role;

create or replace view public.admin_vendor_billing
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    v.name                                  as vendor_name,
    v.status                                as vendor_status,
    v.owner_id,
    op.display_name                         as owner_name,
    op.phone                                as owner_phone,
    coalesce(k.status, 'not_started'::public.kyc_status) as kyc_status,
    v.is_verified,
    v.commission_pct                        as vendor_commission_pct,
    s.mode,
    s.default_mode,
    s.override_mode,
    s.override_fee_pct,
    s.override_plan_id,
    s.override_note,
    s.override_set_by,
    ob.display_name                         as override_set_by_name,
    s.override_set_at,
    s.plan_id,
    s.plan_code,
    s.plan_name,
    s.plan_price_kobo,
    s.plan_interval,
    s.plan_features,
    s.subscription_id,
    s.raw_status,
    s.status,
    s.current_period_start,
    s.current_period_end,
    s.cancel_at_period_end,
    s.subscription_source,
    s.grace_days,
    s.grace_ends_at,
    s.in_grace,
    s.lapsed,
    s.exempt,
    s.fee_pct,
    s.fee_source,
    s.days_left,
    coalesce(fo.overrides, '[]'::jsonb)     as feature_overrides,
    coalesce(fo.n, 0)::int                  as feature_overrides_count,
    pay.last_paid_at,
    coalesce(pay.paid_kobo_total, 0)::bigint as paid_kobo_total,
    coalesce(pay.payments_count, 0)::int    as payments_count
  from public.vendors v
  join public.profiles op on op.id = v.owner_id
  left join public.vendor_kyc k on k.vendor_id = v.id
  cross join lateral public.vendor_billing_resolve(v.id) s
  left join public.profiles ob on ob.id = s.override_set_by
  left join lateral (
    select jsonb_agg(jsonb_build_object('feature', f.feature, 'enabled', f.enabled, 'note', f.note, 'set_by', f.set_by, 'set_at', f.set_at) order by f.feature) as overrides,
           count(*) as n
    from public.vendor_feature_overrides f where f.vendor_id = v.id
  ) fo on true
  left join lateral (
    select max(sp.paid_at) as last_paid_at, sum(sp.amount_kobo) filter (where sp.status = 'paid') as paid_kobo_total, count(*) as payments_count
    from public.subscription_payments sp where sp.vendor_id = v.id
  ) pay on true
  where public.has_role((select auth.uid()), 'admin');

revoke all on public.admin_vendor_billing from anon;
grant select on public.admin_vendor_billing to authenticated, service_role;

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
    coalesce(st.live, 0)::int               as subscribers_live,
    coalesce(st.trialing, 0)::int           as subscribers_trialing,
    coalesce(st.past_due, 0)::int           as subscribers_past_due,
    coalesce(st.ever, 0)::int               as subscribers_ever,
    coalesce(ov.n, 0)::int                  as override_assignments,
    coalesce(rev.revenue_30d_kobo, 0)::bigint as revenue_30d_kobo,
    p.created_at,
    p.updated_at
  from public.subscription_plans p
  left join lateral (
    select count(*) filter (where s.status in ('trialing', 'active', 'past_due')) as live,
           count(*) filter (where s.status = 'trialing')                          as trialing,
           count(*) filter (where s.status = 'past_due')                          as past_due,
           count(distinct s.vendor_id)                                            as ever
    from public.vendor_subscriptions s where s.plan_id = p.id
  ) st on true
  left join lateral (select count(*) as n from public.vendor_billing_overrides o where o.plan_id = p.id) ov on true
  left join lateral (
    select sum(sp.amount_kobo) as revenue_30d_kobo
    from public.subscription_payments sp
    where sp.plan_id = p.id and sp.status = 'paid' and sp.paid_at >= now() - interval '30 days'
  ) rev on true
  where public.has_role((select auth.uid()), 'admin')
  order by p.sort_order, p.price_kobo;

revoke all on public.admin_subscription_plans from anon;
grant select on public.admin_subscription_plans to authenticated, service_role;

create or replace view public.vendor_kyc_progress
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    coalesce(k.status, 'not_started'::public.kyc_status) as kyc_status,
    k.submitted_at,
    k.reviewed_at,
    k.review_note,
    r.key,
    r.label,
    r.help,
    r.type,
    r.options,
    r.required,
    r.sort_order,
    a.value,
    a.file_path,
    (a.id is not null and (a.value is not null or a.file_path is not null)) as is_answered,
    a.updated_at                            as answered_at
  from public.vendors v
  left join public.vendor_kyc k on k.vendor_id = v.id
  cross join public.kyc_requirements r
  left join public.vendor_kyc_answers a on a.vendor_id = v.id and a.requirement_key = r.key
  where r.is_active
    and (v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'))
  order by v.id, r.sort_order, r.key;

revoke all on public.vendor_kyc_progress from anon;
grant select on public.vendor_kyc_progress to authenticated, service_role;

create or replace view public.admin_kyc_queue
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    v.name                                  as vendor_name,
    v.category                              as vendor_category,
    v.status                                as vendor_status,
    v.is_verified,
    v.owner_id,
    op.display_name                         as owner_name,
    op.phone                                as owner_phone,
    coalesce(k.status, 'not_started'::public.kyc_status) as status,
    k.submitted_at,
    case when k.status = 'submitted' and k.submitted_at is not null
         then round(extract(epoch from (now() - k.submitted_at)) / 3600.0, 1) end as waiting_hours,
    k.reviewed_by,
    rp.display_name                         as reviewer_name,
    k.reviewed_at,
    k.review_note,
    coalesce(c.answered, 0)::int            as answered_count,
    coalesce(c.answered_required, 0)::int   as answered_required_count,
    coalesce(c.required_total, 0)::int      as required_count,
    coalesce(c.total, 0)::int               as requirements_count,
    v.created_at                            as vendor_created_at,
    k.updated_at
  from public.vendors v
  join public.profiles op on op.id = v.owner_id
  left join public.vendor_kyc k on k.vendor_id = v.id
  left join public.profiles rp on rp.id = k.reviewed_by
  left join lateral (
    select count(*) filter (where a.id is not null and (a.value is not null or a.file_path is not null)) as answered,
           count(*) filter (where r.required and a.id is not null and (a.value is not null or a.file_path is not null)) as answered_required,
           count(*) filter (where r.required) as required_total,
           count(*) as total
    from public.kyc_requirements r
    left join public.vendor_kyc_answers a on a.vendor_id = v.id and a.requirement_key = r.key
    where r.is_active
  ) c on true
  where public.has_role((select auth.uid()), 'admin');

revoke all on public.admin_kyc_queue from anon;
grant select on public.admin_kyc_queue to authenticated, service_role;

create or replace view public.admin_kyc_answers
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    r.key                                   as requirement_key,
    r.label,
    r.help,
    r.type,
    r.options,
    r.required,
    r.sort_order,
    r.is_active,
    a.id                                    as answer_id,
    a.value,
    a.file_path,
    (a.id is not null and (a.value is not null or a.file_path is not null)) as is_answered,
    a.updated_at                            as answered_at
  from public.vendors v
  cross join public.kyc_requirements r
  left join public.vendor_kyc_answers a on a.vendor_id = v.id and a.requirement_key = r.key
  where (r.is_active or a.id is not null)
    and public.has_role((select auth.uid()), 'admin')
  order by v.id, r.sort_order, r.key;

revoke all on public.admin_kyc_answers from anon;
grant select on public.admin_kyc_answers to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. KYC RPCs
-- ----------------------------------------------------------------------------

create or replace function public.vendor__kyc_summary(_vendor_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'vendor_id', _vendor_id,
    'status', coalesce((select k.status from public.vendor_kyc k where k.vendor_id = _vendor_id), 'not_started'),
    'submitted_at', (select k.submitted_at from public.vendor_kyc k where k.vendor_id = _vendor_id),
    'reviewed_at', (select k.reviewed_at from public.vendor_kyc k where k.vendor_id = _vendor_id),
    'review_note', (select k.review_note from public.vendor_kyc k where k.vendor_id = _vendor_id),
    'answered', (select count(*) from public.vendor_kyc_answers a join public.kyc_requirements r on r.key = a.requirement_key
                 where a.vendor_id = _vendor_id and r.is_active and (a.value is not null or a.file_path is not null)),
    'required', (select count(*) from public.kyc_requirements r where r.is_active and r.required),
    'missing', (select coalesce(jsonb_agg(r.key order by r.sort_order), '[]'::jsonb)
                from public.kyc_requirements r
                left join public.vendor_kyc_answers a on a.vendor_id = _vendor_id and a.requirement_key = r.key
                where r.is_active and r.required and (a.id is null or (a.value is null and a.file_path is null))),
    'can_submit', not exists (
                select 1 from public.kyc_requirements r
                left join public.vendor_kyc_answers a on a.vendor_id = _vendor_id and a.requirement_key = r.key
                where r.is_active and r.required and (a.id is null or (a.value is null and a.file_path is null)))
  );
$$;

create or replace function public.vendor_save_kyc_answer(_key text, _value jsonb default null, _file_path text default null, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.vendor__resolve(_vendor_id);
  v_req    public.kyc_requirements%rowtype;
  v_status public.kyc_status;
  v_text   text;
begin
  select * into v_req from public.kyc_requirements r where r.key = _key and r.is_active;
  if not found then raise exception 'requirement_not_found' using errcode = 'P0001', detail = coalesce(_key, ''); end if;

  insert into public.vendor_kyc (vendor_id) values (v_id) on conflict (vendor_id) do nothing;
  select k.status into v_status from public.vendor_kyc k where k.vendor_id = v_id for update;
  if v_status = 'approved'  then raise exception 'kyc_approved_locked' using errcode = 'P0001'; end if;
  if v_status = 'submitted' then raise exception 'kyc_under_review' using errcode = 'P0001'; end if;

  -- validate by type
  v_text := case when _value is null or jsonb_typeof(_value) = 'null' then null else _value #>> '{}' end;
  case v_req.type
    when 'text', 'textarea' then
      if _value is not null and jsonb_typeof(_value) not in ('string', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'text expected'; end if;
      if v_text is not null and length(v_text) > (case when v_req.type = 'text' then 200 else 2000 end) then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'too long'; end if;
    when 'number' then
      if _value is not null and jsonb_typeof(_value) not in ('number', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'number expected'; end if;
    when 'phone' then
      if v_text is not null and v_text !~ '^\+?[0-9]{7,15}$' then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'phone expected'; end if;
    when 'date' then
      if v_text is not null then begin perform v_text::date; exception when others then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'date expected'; end; end if;
    when 'select' then
      if v_text is not null and not exists (select 1 from jsonb_array_elements(coalesce(v_req.options, '[]'::jsonb)) o where o ->> 'value' = v_text) then
        raise exception 'invalid_answer' using errcode = 'P0001', detail = 'not an option';
      end if;
    when 'checkbox' then
      if _value is not null and jsonb_typeof(_value) not in ('boolean', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'boolean expected'; end if;
      if v_req.required and _value is not null and jsonb_typeof(_value) = 'boolean' and not (_value)::boolean then
        raise exception 'invalid_answer' using errcode = 'P0001', detail = 'must be accepted';
      end if;
    when 'file' then
      if _file_path is not null and _file_path !~ ('^' || v_id::text || '/[^/].{0,250}$') then
        raise exception 'invalid_file_path' using errcode = 'P0001', detail = 'must be <vendor_id>/<file> inside vendor-kyc';
      end if;
    else null;
  end case;

  insert into public.vendor_kyc_answers (vendor_id, requirement_key, value, file_path, updated_at)
  values (v_id, _key, case when _value is null or jsonb_typeof(_value) = 'null' then null else _value end, _file_path, now())
  on conflict (vendor_id, requirement_key) do update
    set value = excluded.value, file_path = coalesce(excluded.file_path, case when v_req.type = 'file' then null else public.vendor_kyc_answers.file_path end), updated_at = now();

  if v_status in ('not_started', 'rejected') then
    update public.vendor_kyc set status = 'in_progress', review_note = null where vendor_id = v_id;
  end if;

  perform public.vendor__audit(v_id, 'kyc.answer_saved', 'kyc_requirement', v_req.id,
                               jsonb_build_object('key', _key, 'has_file', _file_path is not null));
  return public.vendor__kyc_summary(v_id);
end;
$$;

create or replace function public.vendor_submit_kyc(_vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.vendor__resolve(_vendor_id);
  v_status  public.kyc_status;
  v_summary jsonb;
begin
  insert into public.vendor_kyc (vendor_id) values (v_id) on conflict (vendor_id) do nothing;
  select k.status into v_status from public.vendor_kyc k where k.vendor_id = v_id for update;
  if v_status = 'approved'  then raise exception 'kyc_approved_locked' using errcode = 'P0001'; end if;
  if v_status = 'submitted' then raise exception 'kyc_under_review' using errcode = 'P0001'; end if;

  v_summary := public.vendor__kyc_summary(v_id);
  if not (v_summary ->> 'can_submit')::boolean then
    raise exception 'kyc_incomplete' using errcode = 'P0001', detail = (v_summary -> 'missing')::text;
  end if;

  update public.vendor_kyc set status = 'submitted', submitted_at = now(), reviewed_by = null, reviewed_at = null, review_note = null
   where vendor_id = v_id;

  perform public.vendor__audit(v_id, 'kyc.submitted', 'vendor', v_id, jsonb_build_object('answered', v_summary -> 'answered', 'required', v_summary -> 'required'));
  return public.vendor__kyc_summary(v_id);
end;
$$;

create or replace function public.admin_upsert_kyc_requirement(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key    text := coalesce(_payload ->> 'key', '');
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_key !~ '^[a-z][a-z0-9_]{1,60}$' then raise exception 'invalid_key' using errcode = 'P0001', detail = 'lowercase letters, digits, underscores'; end if;
  if _payload ? 'type' and (_payload ->> 'type') not in ('text', 'textarea', 'number', 'phone', 'date', 'select', 'file', 'checkbox') then
    raise exception 'invalid_type' using errcode = 'P0001';
  end if;
  if _payload ? 'options' and _payload -> 'options' is not null and jsonb_typeof(_payload -> 'options') not in ('array', 'null') then
    raise exception 'invalid_options' using errcode = 'P0001', detail = 'array of {value,label}';
  end if;

  select to_jsonb(r) into v_before from public.kyc_requirements r where r.key = v_key;

  if v_before is null then
    if coalesce(_payload ->> 'label', '') = '' then raise exception 'label_required' using errcode = 'P0001'; end if;
    if not (_payload ? 'type') then raise exception 'type_required' using errcode = 'P0001'; end if;
    insert into public.kyc_requirements (key, label, help, type, options, required, sort_order, is_active)
    values (v_key, _payload ->> 'label', _payload ->> 'help', _payload ->> 'type', _payload -> 'options',
            coalesce((_payload ->> 'required')::boolean, true),
            coalesce((_payload ->> 'sort_order')::int, (select coalesce(max(sort_order), 0) + 10 from public.kyc_requirements)),
            coalesce((_payload ->> 'is_active')::boolean, true));
  else
    update public.kyc_requirements r
       set label      = case when _payload ? 'label'      then _payload ->> 'label'                  else r.label end,
           help       = case when _payload ? 'help'       then _payload ->> 'help'                   else r.help end,
           type       = case when _payload ? 'type'       then _payload ->> 'type'                   else r.type end,
           options    = case when _payload ? 'options'    then _payload -> 'options'                 else r.options end,
           required   = case when _payload ? 'required'   then (_payload ->> 'required')::boolean    else r.required end,
           sort_order = case when _payload ? 'sort_order' then (_payload ->> 'sort_order')::int      else r.sort_order end,
           is_active  = case when _payload ? 'is_active'  then (_payload ->> 'is_active')::boolean   else r.is_active end
     where r.key = v_key;
  end if;

  select to_jsonb(r) into v_row from public.kyc_requirements r where r.key = v_key;
  perform public.admin__audit(case when v_before is null then 'kyc_requirement_created' else 'kyc_requirement_updated' end,
                              'kyc_requirement', (v_row ->> 'id')::uuid, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_delete_kyc_requirement(_key text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  select to_jsonb(r) into v_before from public.kyc_requirements r where r.key = _key;
  if v_before is null then raise exception 'requirement_not_found' using errcode = 'P0001'; end if;
  if exists (select 1 from public.vendor_kyc_answers a where a.requirement_key = _key) then
    raise exception 'requirement_in_use' using errcode = 'P0001', detail = 'vendors have answered it — deactivate instead';
  end if;
  delete from public.kyc_requirements where key = _key;
  perform public.admin__audit('kyc_requirement_deleted', 'kyc_requirement', (v_before ->> 'id')::uuid, v_before, null);
end;
$$;

create or replace function public.admin_review_kyc(_vendor_id uuid, _decision text, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor public.vendors%rowtype;
  v_before jsonb;
  v_row    jsonb;
  v_status public.kyc_status;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _decision not in ('approved', 'rejected', 'changes_requested') then raise exception 'bad_decision' using errcode = 'P0001'; end if;
  if _decision <> 'approved' and nullif(trim(coalesce(_note, '')), '') is null then raise exception 'note_required' using errcode = 'P0001'; end if;

  select * into v_vendor from public.vendors where id = _vendor_id for update;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  insert into public.vendor_kyc (vendor_id) values (_vendor_id) on conflict (vendor_id) do nothing;
  select to_jsonb(x) into v_before from public.admin_kyc_queue x where x.vendor_id = _vendor_id;
  select k.status into v_status from public.vendor_kyc k where k.vendor_id = _vendor_id for update;
  if v_status = 'not_started' then raise exception 'kyc_not_submitted' using errcode = 'P0001'; end if;

  update public.vendor_kyc
     set status = _decision::public.kyc_status,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         review_note = nullif(trim(coalesce(_note, '')), '')
   where vendor_id = _vendor_id;

  update public.vendors
     set is_verified = (_decision = 'approved'),
         verified_at = case when _decision = 'approved' then now() end
   where id = _vendor_id;

  perform public.vendor__notify(v_vendor.owner_id,
    case _decision when 'approved' then 'kyc_approved' when 'rejected' then 'kyc_rejected' else 'kyc_changes_requested' end,
    case _decision when 'approved' then 'Your stall is verified' when 'rejected' then 'Verification was not approved' else 'Verification needs a change' end,
    case _decision when 'approved' then 'Everything on Errand is now unlocked for ' || v_vendor.name || '.'
                   else coalesce(nullif(trim(_note), ''), 'Open Onboarding to see what to change.') end,
    null, jsonb_build_object('decision', _decision), true);

  perform public.vendor__audit(_vendor_id, 'kyc.' || _decision, 'vendor', _vendor_id,
                               jsonb_build_object('note', nullif(trim(coalesce(_note, '')), ''), 'previous_status', v_status));

  select to_jsonb(x) into v_row from public.admin_kyc_queue x where x.vendor_id = _vendor_id;
  perform public.admin__audit('kyc_reviewed', 'vendor', _vendor_id, v_before, v_row || jsonb_build_object('decision', _decision, 'note', _note));
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Billing RPCs — vendor
-- ----------------------------------------------------------------------------

create or replace function public.vendor__billing_row(_vendor_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select to_jsonb(s) from public.vendor_billing_resolve(_vendor_id) s;
$$;

create or replace function public.vendor_cancel_subscription(_at_period_end boolean default true, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id  uuid := public.vendor__resolve(_vendor_id);
  v_sub public.vendor_subscriptions%rowtype;
  v_vendor public.vendors%rowtype;
begin
  select * into v_sub from public.vendor_subscriptions s
   where s.vendor_id = v_id and s.status not in ('cancelled', 'expired')
   for update;
  if not found then raise exception 'no_subscription' using errcode = 'P0001'; end if;
  select * into v_vendor from public.vendors where id = v_id;

  if coalesce(_at_period_end, true) and v_sub.current_period_end > now() and v_sub.status in ('trialing', 'active') then
    update public.vendor_subscriptions set cancel_at_period_end = true where id = v_sub.id;
    perform public.vendor__audit(v_id, 'subscription.cancel_scheduled', 'subscription', v_sub.id,
                                 jsonb_build_object('plan_id', v_sub.plan_id, 'ends_at', v_sub.current_period_end));
    perform public.vendor__notify(v_vendor.owner_id, 'subscription_cancel_scheduled', 'Subscription ends ' || to_char(v_sub.current_period_end at time zone 'Africa/Lagos', 'DD Mon'),
      'Your plan stays active until then. Renew any time to keep your features.', null, jsonb_build_object('subscription_id', v_sub.id), false);
  else
    update public.vendor_subscriptions set status = 'cancelled', cancel_at_period_end = false where id = v_sub.id;
    perform public.vendor__audit(v_id, 'subscription.cancelled', 'subscription', v_sub.id,
                                 jsonb_build_object('plan_id', v_sub.plan_id, 'immediate', true));
    perform public.vendor__notify(v_vendor.owner_id, 'subscription_cancelled', 'Subscription cancelled',
      'Gated features are locked from now. Choose a plan in Billing to unlock them again.', null, jsonb_build_object('subscription_id', v_sub.id), false);
  end if;

  return public.vendor__billing_row(v_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Billing RPCs — admin
-- ----------------------------------------------------------------------------

create or replace function public.admin_upsert_plan(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := (_payload ->> 'id')::uuid;
  v_code   text := _payload ->> 'code';
  v_feats  text[];
  v_keys   text[] := public.billing__feature_keys();
  v_before jsonb;
  v_row    jsonb;
  f        text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if _payload ? 'features' then
    select coalesce(array_agg(x), '{}') into v_feats from jsonb_array_elements_text(_payload -> 'features') x;
    foreach f in array v_feats loop
      if not (f = any (v_keys)) then raise exception 'unknown_feature' using errcode = 'P0001', detail = f; end if;
    end loop;
  end if;
  if _payload ? 'interval' and (_payload ->> 'interval') not in ('month', 'year') then raise exception 'invalid_interval' using errcode = 'P0001'; end if;
  if _payload ? 'price_kobo' and coalesce((_payload ->> 'price_kobo')::bigint, 0) < 0 then raise exception 'invalid_price' using errcode = 'P0001'; end if;
  if _payload ? 'commission_pct' and (_payload ->> 'commission_pct') is not null
     and ((_payload ->> 'commission_pct')::numeric < 0 or (_payload ->> 'commission_pct')::numeric > 100) then
    raise exception 'commission_out_of_range' using errcode = 'P0001';
  end if;

  if v_id is null and v_code is not null then
    select p.id into v_id from public.subscription_plans p where p.code = v_code;
  end if;

  if v_id is null then
    if coalesce(v_code, '') !~ '^[a-z][a-z0-9_-]{1,40}$' then raise exception 'invalid_code' using errcode = 'P0001'; end if;
    if coalesce(_payload ->> 'name', '') = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
    insert into public.subscription_plans (code, name, description, price_kobo, interval, trial_days, features, commission_pct, is_active, sort_order)
    values (v_code, _payload ->> 'name', _payload ->> 'description',
            coalesce((_payload ->> 'price_kobo')::bigint, 0),
            coalesce(_payload ->> 'interval', 'month'),
            coalesce((_payload ->> 'trial_days')::int, 0),
            coalesce(v_feats, '{}'),
            (_payload ->> 'commission_pct')::numeric,
            coalesce((_payload ->> 'is_active')::boolean, true),
            coalesce((_payload ->> 'sort_order')::int, (select coalesce(max(sort_order), 0) + 10 from public.subscription_plans)))
    returning id into v_id;
  else
    select to_jsonb(x) into v_before from public.admin_subscription_plans x where x.id = v_id;
    if v_before is null then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
    update public.subscription_plans p
       set code           = case when _payload ? 'code' and v_code is not null then v_code                    else p.code end,
           name           = case when _payload ? 'name'           then _payload ->> 'name'                    else p.name end,
           description    = case when _payload ? 'description'    then _payload ->> 'description'             else p.description end,
           price_kobo     = case when _payload ? 'price_kobo'     then (_payload ->> 'price_kobo')::bigint    else p.price_kobo end,
           interval       = case when _payload ? 'interval'       then _payload ->> 'interval'                else p.interval end,
           trial_days     = case when _payload ? 'trial_days'     then (_payload ->> 'trial_days')::int       else p.trial_days end,
           features       = case when _payload ? 'features'       then v_feats                                else p.features end,
           commission_pct = case when _payload ? 'commission_pct' then (_payload ->> 'commission_pct')::numeric else p.commission_pct end,
           is_active      = case when _payload ? 'is_active'      then (_payload ->> 'is_active')::boolean    else p.is_active end,
           sort_order     = case when _payload ? 'sort_order'     then (_payload ->> 'sort_order')::int       else p.sort_order end
     where p.id = v_id;
  end if;

  select to_jsonb(x) into v_row from public.admin_subscription_plans x where x.id = v_id;
  perform public.admin__audit(case when v_before is null then 'plan_created' else 'plan_updated' end, 'subscription_plan', v_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_plan_active(_id uuid, _active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  select to_jsonb(x) into v_before from public.admin_subscription_plans x where x.id = _id;
  if v_before is null then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
  update public.subscription_plans set is_active = _active where id = _id;
  select to_jsonb(x) into v_row from public.admin_subscription_plans x where x.id = _id;
  perform public.admin__audit(case when _active then 'plan_activated' else 'plan_deactivated' end, 'subscription_plan', _id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_vendor_billing_override(
  _vendor_id      uuid,
  _mode           text,
  _custom_fee_pct numeric default null,
  _plan_id        uuid default null,
  _note           text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.vendors where id = _vendor_id) then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;
  if _mode is not null and _mode not in ('platform_pct', 'subscription', 'custom_pct', 'exempt') then raise exception 'bad_mode' using errcode = 'P0001'; end if;
  if _mode = 'custom_pct' and (_custom_fee_pct is null or _custom_fee_pct < 0 or _custom_fee_pct > 100) then
    raise exception 'fee_required' using errcode = 'P0001', detail = '0 to 100';
  end if;
  if _plan_id is not null and not exists (select 1 from public.subscription_plans where id = _plan_id) then raise exception 'plan_not_found' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_vendor_billing x where x.vendor_id = _vendor_id;

  if _mode is null then
    delete from public.vendor_billing_overrides where vendor_id = _vendor_id;
  else
    insert into public.vendor_billing_overrides (vendor_id, mode, custom_fee_pct, plan_id, note, set_by, set_at)
    values (_vendor_id, _mode, case when _mode = 'custom_pct' then _custom_fee_pct end, case when _mode = 'subscription' then _plan_id end, _note, auth.uid(), now())
    on conflict (vendor_id) do update
      set mode = excluded.mode, custom_fee_pct = excluded.custom_fee_pct, plan_id = excluded.plan_id,
          note = excluded.note, set_by = excluded.set_by, set_at = excluded.set_at;
  end if;

  select to_jsonb(x) into v_row from public.admin_vendor_billing x where x.vendor_id = _vendor_id;
  perform public.vendor__audit(_vendor_id, case when _mode is null then 'billing.override_cleared' else 'billing.override_set' end, 'vendor', _vendor_id,
                               jsonb_build_object('mode', _mode, 'custom_fee_pct', _custom_fee_pct, 'plan_id', _plan_id, 'note', _note));
  perform public.admin__audit(case when _mode is null then 'vendor_billing_override_cleared' else 'vendor_billing_override_set' end, 'vendor', _vendor_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_vendor_subscription(
  _vendor_id  uuid,
  _plan_id    uuid,
  _status     public.sub_status default 'active',
  _period_end timestamptz default null,
  _note       text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor public.vendors%rowtype;
  v_plan   public.subscription_plans%rowtype;
  v_sub    public.vendor_subscriptions%rowtype;
  v_end    timestamptz;
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_vendor from public.vendors where id = _vendor_id for update;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;
  select * into v_plan from public.subscription_plans where id = _plan_id;
  if not found then raise exception 'plan_not_found' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_vendor_billing x where x.vendor_id = _vendor_id;

  v_end := coalesce(_period_end,
                    case when _status = 'trialing' then now() + make_interval(days => greatest(v_plan.trial_days, 1))
                         when v_plan.interval = 'year' then now() + interval '1 year'
                         else now() + interval '1 month' end);

  select * into v_sub from public.vendor_subscriptions s
   where s.vendor_id = _vendor_id and s.status not in ('cancelled', 'expired') for update;

  if found and coalesce(_status, 'active') in ('cancelled', 'expired') then
    update public.vendor_subscriptions
       set status = _status, plan_id = _plan_id, note = coalesce(_note, note), source = 'admin', cancel_at_period_end = false
     where id = v_sub.id;
  elsif found then
    update public.vendor_subscriptions
       set plan_id = _plan_id, status = coalesce(_status, 'active'), current_period_end = v_end,
           current_period_start = case when v_sub.plan_id <> _plan_id then now() else current_period_start end,
           cancel_at_period_end = false, note = coalesce(_note, note), source = 'admin'
     where id = v_sub.id;
  else
    insert into public.vendor_subscriptions (vendor_id, plan_id, status, current_period_start, current_period_end, source, note)
    values (_vendor_id, _plan_id, coalesce(_status, 'active'), now(), v_end, 'admin', _note)
    returning * into v_sub;
  end if;

  perform public.vendor__notify(v_vendor.owner_id, 'subscription_assigned',
    'Your plan is now ' || v_plan.name,
    case when coalesce(_status, 'active') in ('cancelled', 'expired', 'suspended') then 'Errand support changed your subscription (' || _status::text || '). Check Billing.'
         else 'Errand support put you on the ' || v_plan.name || ' plan until ' || to_char(v_end at time zone 'Africa/Lagos', 'DD Mon YYYY') || '.' end,
    null, jsonb_build_object('plan_id', _plan_id, 'status', coalesce(_status, 'active')), false);

  perform public.vendor__audit(_vendor_id, 'subscription.set_by_admin', 'subscription', v_sub.id,
                               jsonb_build_object('plan_id', _plan_id, 'plan_code', v_plan.code, 'status', coalesce(_status, 'active'), 'period_end', v_end, 'note', _note));
  select to_jsonb(x) into v_row from public.admin_vendor_billing x where x.vendor_id = _vendor_id;
  perform public.admin__audit('vendor_subscription_set', 'vendor', _vendor_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_vendor_feature(_vendor_id uuid, _feature text, _enabled boolean default null, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_after  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.vendors where id = _vendor_id) then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;
  if _feature is null or not (_feature = any (public.billing__feature_keys())) then raise exception 'unknown_feature' using errcode = 'P0001', detail = coalesce(_feature, ''); end if;

  v_before := public.vendor__entitlements(_vendor_id);

  if _enabled is null then
    delete from public.vendor_feature_overrides where vendor_id = _vendor_id and feature = _feature;
  else
    insert into public.vendor_feature_overrides (vendor_id, feature, enabled, note, set_by, set_at)
    values (_vendor_id, _feature, _enabled, _note, auth.uid(), now())
    on conflict (vendor_id, feature) do update
      set enabled = excluded.enabled, note = excluded.note, set_by = excluded.set_by, set_at = excluded.set_at;
  end if;

  v_after := public.vendor__entitlements(_vendor_id);
  perform public.vendor__audit(_vendor_id, case when _enabled is null then 'feature.override_cleared' else 'feature.override_set' end, 'vendor', _vendor_id,
                               jsonb_build_object('feature', _feature, 'enabled', _enabled, 'note', _note));
  perform public.admin__audit('vendor_feature_override', 'vendor', _vendor_id,
                              jsonb_build_object('feature', _feature, 'features', v_before -> 'features'),
                              jsonb_build_object('feature', _feature, 'enabled', _enabled, 'note', _note, 'features', v_after -> 'features'));
  return v_after;
end;
$$;

create or replace function public.admin_extend_subscription(_vendor_id uuid, _days int, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor public.vendors%rowtype;
  v_sub    public.vendor_subscriptions%rowtype;
  v_before jsonb;
  v_row    jsonb;
  v_new_end timestamptz;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _days is null or _days = 0 or _days < -365 or _days > 3650 then raise exception 'invalid_days' using errcode = 'P0001'; end if;
  select * into v_vendor from public.vendors where id = _vendor_id;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  select * into v_sub from public.vendor_subscriptions s
   where s.vendor_id = _vendor_id
   order by (s.status not in ('cancelled', 'expired')) desc, s.created_at desc
   limit 1 for update;
  if not found then raise exception 'no_subscription' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_vendor_billing x where x.vendor_id = _vendor_id;

  v_new_end := greatest(v_sub.current_period_end, now()) + make_interval(days => _days);
  update public.vendor_subscriptions
     set current_period_end = v_new_end,
         status = case when v_sub.status in ('past_due', 'expired', 'suspended', 'cancelled') and v_new_end > now() then 'active'::public.sub_status else v_sub.status end,
         cancel_at_period_end = false,
         note = coalesce(_note, note)
   where id = v_sub.id;

  perform public.vendor__notify(v_vendor.owner_id, 'subscription_extended',
    'Subscription extended',
    'Errand support extended your plan by ' || _days::text || ' days, to ' || to_char(v_new_end at time zone 'Africa/Lagos', 'DD Mon YYYY') || '.',
    null, jsonb_build_object('days', _days), false);
  perform public.vendor__audit(_vendor_id, 'subscription.extended_by_admin', 'subscription', v_sub.id,
                               jsonb_build_object('days', _days, 'new_period_end', v_new_end, 'previous_status', v_sub.status, 'note', _note));
  select to_jsonb(x) into v_row from public.admin_vendor_billing x where x.vendor_id = _vendor_id;
  perform public.admin__audit('vendor_subscription_extended', 'vendor', _vendor_id, v_before, v_row);
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Internal billing (service role only)
-- ----------------------------------------------------------------------------

-- Idempotent on _reference. Extends the live subscription for the same plan
-- (from the later of now and the current period end), switches plan from now
-- otherwise, or starts one. Returns the billing state with `applied`.
create or replace function public.billing_apply_payment(
  _reference   text,
  _vendor_id   uuid,
  _plan_id     uuid,
  _amount_kobo bigint,
  _paid_at     timestamptz default now(),
  _raw         jsonb default '{}'::jsonb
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
  v_pay     public.subscription_payments%rowtype;
  v_start   timestamptz;
  v_end     timestamptz;
  v_len     interval;
begin
  if coalesce(_reference, '') = '' then raise exception 'reference_required' using errcode = 'P0001'; end if;
  select * into v_pay from public.subscription_payments where provider_ref = _reference;
  if found then
    return public.vendor__billing_row(v_pay.vendor_id) || jsonb_build_object('applied', false, 'payment_id', v_pay.id);
  end if;

  select * into v_vendor from public.vendors where id = _vendor_id for update;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;
  select * into v_plan from public.subscription_plans where id = _plan_id;
  if not found then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
  if _amount_kobo is null or _amount_kobo < 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;

  v_len := case when v_plan.interval = 'year' then interval '1 year' else interval '1 month' end;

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
  returning * into v_pay;

  perform public.vendor__notify(v_vendor.owner_id, 'subscription_paid',
    v_plan.name || ' plan active',
    'Payment received. Your plan runs until ' || to_char(v_end at time zone 'Africa/Lagos', 'DD Mon YYYY') || '.',
    null, jsonb_build_object('payment_id', v_pay.id, 'plan_id', _plan_id, 'amount_kobo', _amount_kobo), true);
  perform public.vendor__audit(_vendor_id, 'subscription.paid', 'subscription', v_sub.id,
                               jsonb_build_object('reference', _reference, 'plan_code', v_plan.code, 'amount_kobo', _amount_kobo, 'period_start', v_start, 'period_end', v_end));

  return public.vendor__billing_row(_vendor_id) || jsonb_build_object('applied', true, 'payment_id', v_pay.id);
end;
$$;

-- Materialises what vendor_billing_resolve already computes live, and notifies.
create or replace function public.billing_expire_due()
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_grace int := coalesce(public.billing__setting_text('billing.grace_days', '3')::int, 3);
  v_sub   record;
  v_n     int := 0;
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
  return v_n;
end;
$$;

revoke all on function public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb) to service_role;
revoke all on function public.billing_expire_due() from public, anon, authenticated;
grant execute on function public.billing_expire_due() to service_role;

select cron.schedule('billing-expire-due', '5 0 * * *', $$select public.billing_expire_due();$$);

-- ----------------------------------------------------------------------------
-- 9. Grants
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname like 'vendor\_%' or p.proname like 'admin\_%' or p.proname like 'billing\_\_%')
      and p.proname <> 'vendor_billing_resolve'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'vendor\_\_%' or f.proname like 'admin\_\_%' or f.proname like 'billing\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;
