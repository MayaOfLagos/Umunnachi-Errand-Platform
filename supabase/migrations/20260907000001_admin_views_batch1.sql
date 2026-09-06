-- Admin console batch 1: column additions, new tables, wallet ledger trigger,
-- auth helper, config defaults, and every admin_* read view.
-- ============================================================================
-- Contract: docs/agents/02-CONTRACT.md (shapes as refined by each page owner
-- on 2026-09-06). Everything here is additive and idempotent. Every view is
-- security_invoker so the caller's RLS applies: admins see everything through
-- the *_admin_all policies; nobody else sees platform-wide data.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Column additions on existing tables
-- ----------------------------------------------------------------------------

-- vendors: verification / featuring / suspension reason / nullable commission
alter table public.vendors
  add column if not exists is_verified      boolean not null default false,
  add column if not exists verified_at      timestamptz,
  add column if not exists is_featured      boolean not null default false,
  add column if not exists suspended_reason text;

-- null commission_pct = platform default (admin_settings.pricing.vendor_commission_pct).
-- The only non-null reader was the phase-0 /vendors page, which is being replaced.
alter table public.vendors alter column commission_pct drop not null;
alter table public.vendors alter column commission_pct drop default;

-- runners: suspension
alter table public.runners
  add column if not exists suspended_at     timestamptz,
  add column if not exists suspended_reason text;

-- profiles: soft ban (the server action may additionally ban at the auth layer)
alter table public.profiles
  add column if not exists banned_at     timestamptz,
  add column if not exists banned_reason text;

-- payouts: settlement period (weekly payouts)
alter table public.payouts
  add column if not exists period_start date,
  add column if not exists period_end   date;

-- wallet_transactions: who issued a manual movement (null = system) and the
-- referral a referral_credit row pays for
alter table public.wallet_transactions
  add column if not exists actor_id            uuid references public.profiles(id) on delete set null,
  add column if not exists related_referral_id uuid references public.referrals(id) on delete set null;

create index if not exists wallet_tx_referral_idx on public.wallet_transactions (related_referral_id)
  where related_referral_id is not null;

-- referrals: admin review trail
alter table public.referrals
  add column if not exists admin_note text,
  add column if not exists flagged_by uuid references public.profiles(id) on delete set null,
  add column if not exists flagged_at timestamptz;

-- ----------------------------------------------------------------------------
-- 2. Config defaults documented in docs/CONFIG.md but never seeded
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('pricing.rain_multiplier',             '1.15'::jsonb,   'Optional weather-based uplift (manual toggle via features.rain_multiplier_active)', true),
  ('pricing.surge_zones',                 '{}'::jsonb,     'Per-village multipliers, e.g. {"Ozzuh": 1.5}',                 true),
  ('pricing.min_order_kobo',              '{"food":100000,"groceries":200000,"pharmacy":100000}'::jsonb, 'Category-specific minimum order', true),
  ('dispatch.parallel_offers',            'false'::jsonb,  'Offer to top-N runners in parallel (post-MVP)',               false),
  ('orders.ready_pickup_timeout_minutes', '30'::jsonb,     'Escalate to admin if no pickup after this many minutes',      true),
  ('referral.max_earnings_per_user_kobo', '5000000'::jsonb,'Anti-fraud cap on referral earnings per user (₦50k)',         false),
  ('hours.night_surge_start',             '"22:00"'::jsonb,'Night uplift starts here',                                    true),
  ('hours.night_surge_end',               '"06:00"'::jsonb,'Night uplift ends here',                                      true),
  ('support.hours',                       '"Mon–Sun 07:00–22:00"'::jsonb, 'Support hours display copy',                   true),
  ('features.fuel_category',              'false'::jsonb,  'Coming soon flag',                                            true),
  ('features.parcels_category',           'false'::jsonb,  'Coming soon flag',                                            true),
  ('features.rain_multiplier_active',     'false'::jsonb,  'Manual weather trigger for pricing.rain_multiplier',          true)
on conflict (key) do nothing;

-- feature_flags mirrors features.* (key = the full settings key). admin_settings
-- is the on/off source of truth; feature_flags is the rollout layer.
insert into public.feature_flags (key, enabled, rollout_percentage, description)
select s.key, (s.value)::boolean, case when (s.value)::boolean then 100 else 0 end, s.description
from public.admin_settings s
where s.key like 'features.%' and jsonb_typeof(s.value) = 'boolean'
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 3. New tables
-- ----------------------------------------------------------------------------

-- categories ---------------------------------------------------------------
create table if not exists public.categories (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique,
  name            text not null,
  description     text,
  icon            text,                       -- lucide icon name
  sort_order      int  not null default 0,
  is_enabled      boolean not null default true,
  vendor_category public.vendor_category,     -- null = not mapped to a vendor enum yet
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

insert into public.categories (slug, name, description, icon, sort_order, is_enabled, vendor_category) values
  ('food',      'Food',      'Prepared meals from kitchens and restaurants', 'utensils',        10, true,  'food'),
  ('groceries', 'Groceries', 'Market produce, staples and household goods',  'shopping-basket', 20, true,  'groceries'),
  ('pharmacy',  'Pharmacy',  'Medicines and health essentials',              'pill',            30, true,  'pharmacy'),
  ('other',     'Other',     'Everything else',                              'package',         40, true,  'other'),
  ('fuel',      'Fuel',      'Petrol and diesel delivery — coming soon',     'fuel',            50, false, null),
  ('parcels',   'Parcels',   'Point-to-point parcel delivery — coming soon', 'package-check',   60, false, null)
on conflict (slug) do nothing;

alter table public.categories enable row level security;

drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select using (is_enabled = true);

drop policy if exists categories_admin_all on public.categories;
create policy categories_admin_all on public.categories
  for all using (public.has_role(auth.uid(), 'admin'));

grant select on public.categories to anon, authenticated;
grant all on public.categories to authenticated, service_role;

-- announcements --------------------------------------------------------------
create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(title) between 1 and 120),
  body_md    text not null check (length(body_md) <= 5000),
  audience   public.app_role[] not null default '{customer}' check (cardinality(audience) >= 1),
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz check (ends_at is null or ends_at > starts_at),
  is_active  boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists announcements_window_idx on public.announcements (is_active, starts_at, ends_at);

drop trigger if exists announcements_set_updated_at on public.announcements;
create trigger announcements_set_updated_at before update on public.announcements
  for each row execute function public.set_updated_at();

alter table public.announcements enable row level security;

drop policy if exists announcements_audience_read on public.announcements;
create policy announcements_audience_read on public.announcements
  for select using (
    is_active
    and starts_at <= now()
    and (ends_at is null or ends_at > now())
    and audience && (select coalesce(array_agg(ur.role), '{}') from public.user_roles ur where ur.user_id = auth.uid())
  );

drop policy if exists announcements_admin_all on public.announcements;
create policy announcements_admin_all on public.announcements
  for all using (public.has_role(auth.uid(), 'admin'));

grant select on public.announcements to authenticated;
grant all on public.announcements to authenticated, service_role;

-- admin_settings_pending (dual-approval queue) -------------------------------
create table if not exists public.admin_settings_pending (
  id              uuid primary key default gen_random_uuid(),
  key             text not null references public.admin_settings(key) on delete cascade,
  current_value   jsonb,
  proposed_value  jsonb not null,
  note            text,
  proposed_by     uuid not null references public.profiles(id) on delete cascade,
  proposed_at     timestamptz not null default now(),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  resolved_by     uuid references public.profiles(id) on delete set null,
  resolved_at     timestamptz,
  resolution_note text
);

create unique index if not exists admin_settings_pending_one_open
  on public.admin_settings_pending (key) where status = 'pending';

alter table public.admin_settings_pending enable row level security;

drop policy if exists admin_settings_pending_admin_all on public.admin_settings_pending;
create policy admin_settings_pending_admin_all on public.admin_settings_pending
  for all using (public.has_role(auth.uid(), 'admin'));

grant all on public.admin_settings_pending to authenticated, service_role;

-- wallet reconciliation runs + per-wallet results ----------------------------
create table if not exists public.wallet_recon_runs (
  id                   uuid primary key default gen_random_uuid(),
  ran_at               timestamptz not null default now(),
  ran_by               uuid references public.profiles(id) on delete set null,
  scope                text not null check (scope in ('all', 'wallet')),
  wallets_checked      int not null,
  wallets_with_drift   int not null,
  total_abs_drift_kobo bigint not null
);

create table if not exists public.wallet_recon_results (
  run_id        uuid not null references public.wallet_recon_runs(id) on delete cascade,
  wallet_id     uuid not null references public.wallets(user_id) on delete cascade,
  balance_kobo  bigint not null,
  computed_kobo bigint not null,
  drift_kobo    bigint not null,
  checked_at    timestamptz not null default now(),
  primary key (run_id, wallet_id)
);

create index if not exists wallet_recon_results_wallet_idx on public.wallet_recon_results (wallet_id, checked_at desc);
create index if not exists wallet_recon_runs_ran_at_idx on public.wallet_recon_runs (ran_at desc);

alter table public.wallet_recon_runs enable row level security;
alter table public.wallet_recon_results enable row level security;

drop policy if exists wallet_recon_runs_admin_all on public.wallet_recon_runs;
create policy wallet_recon_runs_admin_all on public.wallet_recon_runs
  for all using (public.has_role(auth.uid(), 'admin'));

drop policy if exists wallet_recon_results_admin_all on public.wallet_recon_results;
create policy wallet_recon_results_admin_all on public.wallet_recon_results
  for all using (public.has_role(auth.uid(), 'admin'));

grant all on public.wallet_recon_runs, public.wallet_recon_results to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Wallet ledger trigger — wallets.balance_kobo is derived from completed
--    wallet_transactions. No trigger existed before, so balances were never
--    updated. Every wallet write now goes through an insert here.
-- ----------------------------------------------------------------------------

create or replace function public.apply_wallet_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
  v_delta   bigint;
begin
  insert into public.wallets (user_id) values (new.wallet_id) on conflict do nothing;

  select balance_kobo into v_balance
  from public.wallets where user_id = new.wallet_id for update;

  -- Only completed rows move money. A row that becomes completed later (via
  -- update of status) is applied at that moment.
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    v_delta := case new.direction when '+' then new.amount_kobo else -new.amount_kobo end;
    if v_balance + v_delta < 0 then
      raise exception 'insufficient_funds'
        using errcode = 'P0001',
              detail  = format('wallet %s balance %s, attempted %s', new.wallet_id, v_balance, v_delta),
              hint    = 'The wallet balance cannot go below zero.';
    end if;
    update public.wallets
       set balance_kobo = balance_kobo + v_delta
     where user_id = new.wallet_id;
    new.balance_after := v_balance + v_delta;
  elsif tg_op = 'INSERT' then
    new.balance_after := v_balance;
  end if;
  return new;
end;
$$;

drop trigger if exists wallet_transactions_apply on public.wallet_transactions;
create trigger wallet_transactions_apply
  before insert or update of status on public.wallet_transactions
  for each row execute function public.apply_wallet_transaction();

comment on trigger wallet_transactions_apply on public.wallet_transactions is
  'Maintains wallets.balance_kobo and stamps balance_after for every completed transaction.';

-- ----------------------------------------------------------------------------
-- 5. Auth helper: email / last sign-in / auth ban, admins only.
--    security_invoker views cannot read auth.users; this definer function
--    returns rows only when the caller is an admin (or the service role).
-- ----------------------------------------------------------------------------

create or replace function public.admin_auth_users()
returns table (
  user_id          uuid,
  email            text,
  last_sign_in_at  timestamptz,
  banned_until     timestamptz,
  auth_created_at  timestamptz
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text, u.last_sign_in_at, u.banned_until, u.created_at
  from auth.users u
  where public.has_role(auth.uid(), 'admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role';
$$;

revoke all on function public.admin_auth_users() from public, anon;
grant execute on function public.admin_auth_users() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. Existing dashboard views: exclude the new cancelled_by_admin status
-- ----------------------------------------------------------------------------

create or replace view public.admin_orders_by_hour_today
with (security_invoker = true) as
  select
    h.hour::int                                                          as hour,
    count(o.id)::int                                                     as orders,
    coalesce(sum(o.total_kobo) filter (where o.status = 'delivered'), 0)::bigint as revenue_kobo
  from generate_series(0, 23) as h(hour)
  left join public.orders o
    on extract(hour from (o.placed_at at time zone 'Africa/Lagos'))::int = h.hour
   and (o.placed_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
   and o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  group by h.hour
  order by h.hour;

create or replace view public.admin_village_heatmap
with (security_invoker = true) as
  select
    v.id as village_id,
    v.name,
    count(o.id) as orders_today,
    coalesce(sum(o.total_kobo), 0) as revenue_today_kobo
  from public.villages v
  left join public.orders o on o.delivery_village_id = v.id
    and o.placed_at::date = current_date
    and o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  group by v.id, v.name
  order by orders_today desc;

-- ----------------------------------------------------------------------------
-- 7. Orders & dispatch views (Okoro)
-- ----------------------------------------------------------------------------

create or replace view public.admin_orders
with (security_invoker = true) as
  select
    -- identity
    o.id,
    o.ref,
    o.type,
    o.status,
    o.currency,
    -- parties
    o.customer_id,
    c.display_name                          as customer_name,
    c.phone                                 as customer_phone,
    o.vendor_id,
    v.name                                  as vendor_name,
    v.phone                                 as vendor_phone,
    o.runner_id,
    r.display_name                          as runner_name,
    r.phone                                 as runner_phone,
    -- place
    o.delivery_village_id                   as village_id,
    vil.name                                as village_name,
    o.dropoff_label,
    concat_ws(', ', o.dropoff_address_line1, o.dropoff_address_line2) as dropoff_address,
    o.dropoff_address_line1,
    o.dropoff_address_line2,
    o.distance_meters,
    o.eta_minutes,
    -- money
    o.subtotal_kobo,
    o.delivery_fee_kobo,
    o.service_fee_kobo,
    o.tip_kobo,
    o.total_kobo,
    coalesce(rf.refunded_kobo, 0)::bigint   as refunded_kobo,
    -- payment
    pi.id                                   as payment_intent_id,
    pi.provider                             as payment_provider,
    pi.status                               as payment_status,
    case
      when sp.has_spend            then 'wallet'
      when pi.provider is not null then pi.provider::text
      else 'unknown'
    end                                     as paid_with,
    -- times
    o.placed_at,
    o.accepted_at,
    o.ready_at,
    o.picked_up_at,
    o.delivered_at,
    o.cancelled_at,
    o.cancel_reason,
    o.created_at,
    o.updated_at,
    -- derived
    (o.status not in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as is_active,
    iss.issue,
    (iss.issue is not null)                 as has_issue,
    le.type                                 as last_event_type,
    le.created_at                           as last_event_at,
    coalesce(it.items_count, 0)::int        as items_count,
    -- notes + misc
    o.notes_for_vendor,
    o.notes_for_runner,
    o.pickup_code,
    ST_Y(o.pickup_location::geometry)       as pickup_lat,
    ST_X(o.pickup_location::geometry)       as pickup_lng,
    ST_Y(o.dropoff_location::geometry)      as dropoff_lat,
    ST_X(o.dropoff_location::geometry)      as dropoff_lng
  from public.orders o
  join public.profiles c        on c.id = o.customer_id
  left join public.vendors v    on v.id = o.vendor_id
  left join public.profiles r   on r.id = o.runner_id
  left join public.villages vil on vil.id = o.delivery_village_id
  left join lateral (
    select p.id, p.provider, p.status
    from public.payment_intents p
    where p.order_id = o.id
    order by p.created_at desc
    limit 1
  ) pi on true
  left join lateral (
    select exists (
      select 1 from public.wallet_transactions t
      where t.related_order_id = o.id and t.type = 'spend'
    ) as has_spend
  ) sp on true
  left join lateral (
    select sum(t.amount_kobo) as refunded_kobo
    from public.wallet_transactions t
    where t.related_order_id = o.id and t.type = 'refund' and t.status = 'completed'
  ) rf on true
  left join lateral (
    select e.type, e.created_at
    from public.order_events e
    where e.order_id = o.id
    order by e.created_at desc, e.id desc
    limit 1
  ) le on true
  left join lateral (
    select count(*) as items_count from public.order_items i where i.order_id = o.id
  ) it on true
  cross join lateral (
    select coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = 'orders.vendor_accept_timeout_minutes'), 5) as accept_timeout_min
  ) cfg
  cross join lateral (
    select case
      when o.status = 'disputed'         then 'disputed'
      when o.status = 'failed_no_runner' then 'no_runner'
      when o.status in ('ready_for_pickup', 'runner_offered')
       and coalesce(o.ready_at, o.updated_at) < now() - interval '10 minutes' then 'stuck_dispatch'
      when o.status = 'vendor_pending'
       and o.placed_at < now() - make_interval(mins => cfg.accept_timeout_min) then 'vendor_slow'
      when o.status not in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
       and o.updated_at < now() - interval '2 hours' then 'stale'
    end as issue
  ) iss;

grant select on public.admin_orders to authenticated, service_role;

create or replace view public.admin_order_timeline
with (security_invoker = true) as
  select
    e.order_id,
    e.id,
    e.type,
    e.actor_id,
    p.display_name    as actor_name,
    case
      when e.actor_id is null                    then 'system'
      when e.actor_id = o.customer_id            then 'customer'
      when e.actor_id = o.runner_id              then 'runner'
      when e.actor_id = v.owner_id               then 'vendor'
      when public.has_role(e.actor_id, 'admin')  then 'admin'
      else 'user'
    end               as actor_role,
    e.payload,
    e.created_at
  from public.order_events e
  join public.orders o        on o.id = e.order_id
  left join public.vendors v  on v.id = o.vendor_id
  left join public.profiles p on p.id = e.actor_id;

grant select on public.admin_order_timeline to authenticated, service_role;

create or replace view public.admin_dispatch_attempts
with (security_invoker = true) as
  select
    d.id,
    d.order_id,
    o.ref                                   as order_ref,
    o.status                                as order_status,
    v.name                                  as vendor_name,
    vil.name                                as village_name,
    d.attempt_number,
    d.radius_km,
    d.candidates_count,
    d.outcome,
    d.winner_runner_id,
    w.display_name                          as winner_name,
    d.duration_ms,
    coalesce(oc.offers_count, 0)::int       as offers_count,
    d.created_at
  from public.dispatch_events d
  join public.orders o          on o.id = d.order_id
  left join public.vendors v    on v.id = o.vendor_id
  left join public.villages vil on vil.id = o.delivery_village_id
  left join public.profiles w   on w.id = d.winner_runner_id
  left join lateral (
    select count(*) as offers_count
    from public.runner_offers ro
    where ro.order_id = d.order_id and ro.attempt_number = d.attempt_number
  ) oc on true;

grant select on public.admin_dispatch_attempts to authenticated, service_role;

create or replace view public.admin_dispatch_offers
with (security_invoker = true) as
  select
    ro.id,
    ro.order_id,
    o.ref                                   as order_ref,
    ro.attempt_number,
    ro.radius_km,
    ro.runner_id,
    p.display_name                          as runner_name,
    p.phone                                 as runner_phone,
    rn.rating_avg                           as runner_rating,
    rs.status                               as runner_status,
    ro.status,
    ro.distance_meters,
    ro.offered_at,
    ro.responded_at,
    ro.expires_at,
    case when ro.responded_at is not null
         then (extract(epoch from (ro.responded_at - ro.offered_at)) * 1000)::int end as response_ms
  from public.runner_offers ro
  join public.orders o              on o.id = ro.order_id
  join public.profiles p            on p.id = ro.runner_id
  left join public.runners rn       on rn.user_id = ro.runner_id
  left join public.runner_status rs on rs.user_id = ro.runner_id;

grant select on public.admin_dispatch_offers to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. Commerce views (Adaeze)
-- ----------------------------------------------------------------------------

create or replace view public.admin_vendors
with (security_invoker = true) as
  select
    v.id,
    v.name,
    v.slug,
    v.tagline,
    v.owner_id,
    op.display_name                         as owner_name,
    op.phone                                as owner_phone,
    v.category,
    v.market_id,
    m.name                                  as market_name,
    v.village_id,
    vil.name                                as village_name,
    v.status,
    v.phone,
    v.logo_url,
    v.rating_avg,
    v.ratings_count,
    v.commission_pct,
    coalesce(v.commission_pct, cfg.platform_commission_pct) as effective_commission_pct,
    v.is_verified,
    v.verified_at,
    v.is_featured,
    v.suspended_reason,
    v.opens_at,
    v.closes_at,
    ST_Y(v.location::geometry)              as lat,
    ST_X(v.location::geometry)              as lng,
    v.min_order_kobo,
    coalesce(st.orders_7d, 0)::int          as orders_7d,
    coalesce(st.revenue_7d_kobo, 0)::bigint as revenue_7d_kobo,
    coalesce(st.orders_30d, 0)::int         as orders_30d,
    coalesce(st.revenue_30d_kobo, 0)::bigint as revenue_30d_kobo,
    (coalesce(mi.n, 0) + coalesce(ii.n, 0))::int as items_count,
    v.created_at,
    v.updated_at
  from public.vendors v
  join public.profiles op       on op.id = v.owner_id
  left join public.markets m    on m.id = v.market_id
  left join public.villages vil on vil.id = v.village_id
  cross join lateral (
    select coalesce((select (s.value #>> '{}')::numeric from public.admin_settings s where s.key = 'pricing.vendor_commission_pct'), 10.0) as platform_commission_pct
  ) cfg
  left join lateral (
    select
      count(*) filter (where o.placed_at >= now() - interval '7 days'
                         and o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as orders_7d,
      sum(o.total_kobo) filter (where o.status = 'delivered' and o.delivered_at >= now() - interval '7 days') as revenue_7d_kobo,
      count(*) filter (where o.placed_at >= now() - interval '30 days'
                         and o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as orders_30d,
      sum(o.total_kobo) filter (where o.status = 'delivered' and o.delivered_at >= now() - interval '30 days') as revenue_30d_kobo
    from public.orders o where o.vendor_id = v.id
  ) st on true
  left join lateral (select count(*) as n from public.menu_items x where x.vendor_id = v.id) mi on true
  left join lateral (select count(*) as n from public.inventory_items x where x.vendor_id = v.id) ii on true;

grant select on public.admin_vendors to authenticated, service_role;

create or replace view public.admin_menu_items
with (security_invoker = true) as
  select
    'menu'::text            as kind,
    mi.id,
    mi.vendor_id,
    v.name                  as vendor_name,
    v.category              as vendor_category,
    v.status                as vendor_status,
    mi.name,
    mi.name_ig,
    mi.description,
    mi.section::text        as section,
    null::public.inventory_unit as unit,
    mi.price_kobo,
    mi.is_available,
    null::int               as stock_qty,
    null::int               as low_stock_threshold,
    false                   as is_low_stock,
    mi.image_url,
    mi.is_popular,
    mi.is_spicy,
    mi.is_new,
    mi.display_order,
    mi.created_at,
    mi.updated_at
  from public.menu_items mi
  join public.vendors v on v.id = mi.vendor_id
  union all
  select
    'inventory'::text       as kind,
    ii.id,
    ii.vendor_id,
    v.name,
    v.category,
    v.status,
    ii.name,
    ii.name_ig,
    ii.description,
    ii.category_tag         as section,
    ii.unit,
    ii.price_kobo,
    ii.is_available,
    ii.stock_qty,
    ii.low_stock_threshold,
    (ii.stock_qty <= ii.low_stock_threshold) as is_low_stock,
    ii.image_url,
    false,
    false,
    false,
    0,
    ii.created_at,
    ii.updated_at
  from public.inventory_items ii
  join public.vendors v on v.id = ii.vendor_id;

grant select on public.admin_menu_items to authenticated, service_role;

create or replace view public.admin_categories
with (security_invoker = true) as
  select
    c.id,
    c.slug,
    c.name,
    c.description,
    c.icon,
    c.sort_order,
    c.is_enabled,
    c.vendor_category,
    coalesce(vc.n, 0)::int as vendors_count,
    c.created_at,
    c.updated_at
  from public.categories c
  left join lateral (
    select count(*) as n from public.vendors v
    where c.vendor_category is not null and v.category = c.vendor_category
  ) vc on true
  order by c.sort_order, c.name;

grant select on public.admin_categories to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 9. Fulfillment & people views (Emeka)
-- ----------------------------------------------------------------------------

create or replace view public.admin_runner_fleet
with (security_invoker = true) as
  select
    r.user_id,
    p.display_name                          as name,
    p.phone,
    coalesce(rs.status, 'offline'::public.runner_availability) as status,
    r.rating_avg,
    r.ratings_count,
    r.trips_count,
    r.vehicle_type,
    r.plate_number,
    ao.id                                   as active_order_id,
    ao.ref                                  as active_order_ref,
    ao.status                               as active_order_status,
    rs.last_seen_at,
    ST_Y(ll.location::geometry)             as last_lat,
    ST_X(ll.location::geometry)             as last_lng,
    ll.recorded_at                          as location_recorded_at,
    p.village_id,
    vil.name                                as village_name,
    (r.suspended_at is not null)            as is_suspended,
    r.suspended_at,
    r.suspended_reason,
    r.verified_at,
    coalesce(td.trips_today, 0)::int        as trips_today,
    coalesce(td.earnings_today_kobo, 0)::bigint as earnings_today_kobo,
    r.created_at                            as joined_at
  from public.runners r
  join public.profiles p             on p.id = r.user_id
  left join public.runner_status rs  on rs.user_id = r.user_id
  left join public.villages vil      on vil.id = p.village_id
  left join lateral (
    select o.id, o.ref, o.status
    from public.orders o
    where o.runner_id = r.user_id
      and o.status in ('runner_accepted', 'picked_up', 'en_route')
    order by o.accepted_at desc nulls last, o.placed_at desc
    limit 1
  ) ao on true
  left join lateral (
    select l.location, l.recorded_at
    from public.runner_locations l
    where l.user_id = r.user_id
    order by l.recorded_at desc
    limit 1
  ) ll on true
  left join lateral (
    select count(*) as trips_today,
           sum(o.delivery_fee_kobo + o.tip_kobo) as earnings_today_kobo
    from public.orders o
    where o.runner_id = r.user_id and o.status = 'delivered'
      and (o.delivered_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
  ) td on true;

grant select on public.admin_runner_fleet to authenticated, service_role;

create or replace view public.admin_runner_trips
with (security_invoker = true) as
  select
    o.runner_id,
    o.id                                    as order_id,
    o.ref,
    o.status,
    o.type,
    v.name                                  as vendor_name,
    c.display_name                          as customer_name,
    vil.name                                as village_name,
    o.placed_at,
    o.picked_up_at,
    o.delivered_at,
    o.distance_meters,
    o.delivery_fee_kobo,
    o.tip_kobo,
    (o.delivery_fee_kobo + o.tip_kobo)      as earnings_kobo,
    rt.stars                                as rating,
    rt.comment                              as rating_comment
  from public.orders o
  join public.profiles c        on c.id = o.customer_id
  left join public.vendors v    on v.id = o.vendor_id
  left join public.villages vil on vil.id = o.delivery_village_id
  left join lateral (
    select x.stars, x.comment from public.ratings x
    where x.order_id = o.id and x.rated_user_id = o.runner_id
    order by x.created_at desc limit 1
  ) rt on true
  where o.runner_id is not null;

grant select on public.admin_runner_trips to authenticated, service_role;

create or replace view public.admin_customers
with (security_invoker = true) as
  select
    p.id,
    p.display_name                          as name,
    p.phone,
    au.email,
    p.language,
    p.village_id,
    vil.name                                as village_name,
    p.created_at                            as joined_at,
    coalesce(os.orders_count, 0)::int       as orders_count,
    coalesce(os.delivered_count, 0)::int    as delivered_count,
    coalesce(os.ltv_kobo, 0)::bigint        as ltv_kobo,
    os.last_order_at,
    coalesce(w.balance_kobo, 0)             as wallet_balance_kobo,
    (p.banned_at is not null)               as is_banned,
    p.banned_at,
    p.banned_reason,
    rc.code                                 as referral_code,
    coalesce(rf.n, 0)::int                  as referrals_count,
    au.last_sign_in_at
  from public.profiles p
  join public.user_roles ur          on ur.user_id = p.id and ur.role = 'customer'
  left join public.villages vil      on vil.id = p.village_id
  left join public.wallets w         on w.user_id = p.id
  left join public.referral_codes rc on rc.user_id = p.id
  left join public.admin_auth_users() au on au.user_id = p.id
  left join lateral (
    select count(*)                                          as orders_count,
           count(*) filter (where o.status = 'delivered')    as delivered_count,
           sum(o.total_kobo) filter (where o.status = 'delivered') as ltv_kobo,
           max(o.placed_at)                                  as last_order_at
    from public.orders o where o.customer_id = p.id
  ) os on true
  left join lateral (select count(*) as n from public.referrals x where x.referrer_id = p.id) rf on true;

grant select on public.admin_customers to authenticated, service_role;

create or replace view public.admin_users_roles
with (security_invoker = true) as
  select
    p.id                                    as user_id,
    p.display_name                          as name,
    p.phone,
    au.email,
    coalesce(
      (select array_agg(ur.role order by ur.role) from public.user_roles ur where ur.user_id = p.id),
      '{}'::public.app_role[]
    )                                       as roles,
    p.language,
    p.created_at                            as joined_at,
    au.last_sign_in_at,
    (p.banned_at is not null)               as is_banned,
    p.banned_at,
    au.banned_until                         as auth_banned_until
  from public.profiles p
  left join public.admin_auth_users() au on au.user_id = p.id;

grant select on public.admin_users_roles to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 10. Money views (Ngozi)
-- ----------------------------------------------------------------------------

create or replace view public.admin_payments
with (security_invoker = true) as
  select
    pi.id,
    pi.provider,
    pi.external_ref,
    pi.amount_minor,
    pi.currency,
    pi.status,
    pi.purpose,
    pi.user_id,
    p.display_name                          as user_name,
    p.phone                                 as user_phone,
    pi.order_id,
    o.ref                                   as order_ref,
    o.status                                as order_status,
    o.total_kobo                            as order_total_kobo,
    pi.authorized_at,
    pi.captured_at,
    pi.settled_at,
    pi.refunded_at,
    pi.created_at,
    pi.updated_at,
    coalesce(fe.failure_reason, pi.raw_metadata ->> 'failure_reason') as failure_reason,
    coalesce(rf.refunded_kobo, 0)::bigint   as refunded_kobo,
    coalesce(ec.n, 0)::int                  as events_count
  from public.payment_intents pi
  join public.profiles p    on p.id = pi.user_id
  left join public.orders o on o.id = pi.order_id
  left join lateral (
    select coalesce(pe.raw_payload ->> 'gateway_response', pe.raw_payload ->> 'message', pe.raw_payload ->> 'reason') as failure_reason
    from public.payment_events pe
    where pe.intent_id = pi.id and pe.to_status = 'failed'
    order by pe.created_at desc
    limit 1
  ) fe on true
  left join lateral (
    select sum(t.amount_kobo) as refunded_kobo
    from public.wallet_transactions t
    where t.related_intent_id = pi.id and t.type = 'refund' and t.status = 'completed'
  ) rf on true
  left join lateral (select count(*) as n from public.payment_events pe where pe.intent_id = pi.id) ec on true;

grant select on public.admin_payments to authenticated, service_role;

create or replace view public.admin_payouts
with (security_invoker = true) as
  select
    po.id,
    po.user_id,
    p.display_name                          as user_name,
    p.phone                                 as user_phone,
    case
      when exists (select 1 from public.user_roles ur where ur.user_id = po.user_id and ur.role = 'runner')       then 'runner'
      when exists (select 1 from public.user_roles ur where ur.user_id = po.user_id and ur.role = 'vendor_owner') then 'vendor'
      else 'customer'
    end                                     as kind,
    po.amount_kobo,
    po.currency,
    po.provider,
    po.destination_bank,
    po.destination_account_name,
    '••••' || right(po.destination_account_number, 4) as destination_account_masked,
    po.external_ref,
    po.status,
    po.failure_reason,
    po.requested_at,
    po.processed_at,
    po.paid_at,
    po.updated_at,
    po.period_start,
    po.period_end,
    coalesce(w.balance_kobo, 0)             as wallet_balance_kobo
  from public.payouts po
  join public.profiles p        on p.id = po.user_id
  left join public.wallets w    on w.user_id = po.user_id;

grant select on public.admin_payouts to authenticated, service_role;

create or replace view public.admin_refunds
with (security_invoker = true) as
  select
    t.id,
    t.wallet_id                             as user_id,
    p.display_name                          as user_name,
    p.phone                                 as user_phone,
    t.amount_kobo,
    t.status,
    t.note                                  as reason,
    t.related_order_id                      as order_id,
    o.ref                                   as order_ref,
    o.status                                as order_status,
    o.total_kobo                            as order_total_kobo,
    t.related_intent_id                     as intent_id,
    pi.external_ref                         as intent_external_ref,
    pi.provider                             as intent_provider,
    t.actor_id                              as issued_by_id,
    a.display_name                          as issued_by_name,
    t.created_at
  from public.wallet_transactions t
  join public.profiles p              on p.id = t.wallet_id
  left join public.orders o           on o.id = t.related_order_id
  left join public.payment_intents pi on pi.id = t.related_intent_id
  left join public.profiles a         on a.id = t.actor_id
  where t.type = 'refund';

grant select on public.admin_refunds to authenticated, service_role;

create or replace view public.admin_wallet_recon
with (security_invoker = true) as
  select
    w.user_id                               as wallet_id,
    w.user_id,
    p.display_name                          as user_name,
    p.phone                                 as user_phone,
    coalesce((
      select case
        when bool_or(ur.role = 'admin')        then 'admin'
        when bool_or(ur.role = 'vendor_owner') then 'vendor_owner'
        when bool_or(ur.role = 'runner')       then 'runner'
        when bool_or(ur.role = 'customer')     then 'customer'
      end from public.user_roles ur where ur.user_id = w.user_id
    ), 'none')                              as role,
    w.currency,
    w.balance_kobo,
    coalesce(t.computed_kobo, 0)::bigint    as computed_kobo,
    (w.balance_kobo - coalesce(t.computed_kobo, 0))::bigint as drift_kobo,
    (w.balance_kobo <> coalesce(t.computed_kobo, 0)) as has_drift,
    coalesce(t.tx_count, 0)::int            as tx_count,
    t.last_tx_at,
    lr.checked_at                           as last_checked_at,
    lr.drift_kobo                           as last_checked_drift_kobo,
    w.updated_at
  from public.wallets w
  join public.profiles p on p.id = w.user_id
  left join lateral (
    select sum(case x.direction when '+' then x.amount_kobo else -x.amount_kobo end) as computed_kobo,
           count(*)          as tx_count,
           max(x.created_at) as last_tx_at
    from public.wallet_transactions x
    where x.wallet_id = w.user_id and x.status = 'completed'
  ) t on true
  left join lateral (
    select rr.checked_at, rr.drift_kobo
    from public.wallet_recon_results rr
    where rr.wallet_id = w.user_id
    order by rr.checked_at desc
    limit 1
  ) lr on true;

grant select on public.admin_wallet_recon to authenticated, service_role;

create or replace view public.admin_wallet_recon_summary
with (security_invoker = true) as
  select
    (select count(*) from public.wallets)::int                                   as wallets_total,
    (select count(*) from public.admin_wallet_recon x where x.has_drift)::int     as wallets_with_drift,
    (select coalesce(sum(abs(x.drift_kobo)), 0) from public.admin_wallet_recon x)::bigint as total_abs_drift_kobo,
    lr.ran_at                               as last_run_at,
    lp.display_name                         as last_run_by_name,
    lr.wallets_checked                      as last_run_wallets_checked,
    lr.wallets_with_drift                   as last_run_wallets_with_drift
  from (select 1) as one
  left join lateral (
    select * from public.wallet_recon_runs order by ran_at desc limit 1
  ) lr on true
  left join public.profiles lp on lp.id = lr.ran_by;

grant select on public.admin_wallet_recon_summary to authenticated, service_role;

create or replace view public.admin_wallet_ledger
with (security_invoker = true) as
  with ledger as (
    select
      t.*,
      case when t.status = 'completed'
           then (case t.direction when '+' then t.amount_kobo else -t.amount_kobo end)
           else 0 end as signed_kobo
    from public.wallet_transactions t
  ),
  running as (
    select
      l.*,
      sum(l.signed_kobo) over (partition by l.wallet_id order by l.created_at, l.id
                               rows between unbounded preceding and current row) as running_kobo
    from ledger l
  )
  select
    r.id,
    r.wallet_id,
    r.type,
    r.status,
    r.direction,
    r.amount_kobo,
    r.signed_kobo,
    r.running_kobo::bigint                  as running_kobo,
    r.balance_after,
    (r.status = 'completed' and r.running_kobo <> r.balance_after) as mismatch,
    r.related_order_id,
    o.ref                                   as order_ref,
    r.related_payout_id,
    r.related_intent_id,
    r.related_referral_id,
    r.idempotency_key,
    r.note,
    r.actor_id,
    a.display_name                          as actor_name,
    r.created_at
  from running r
  left join public.orders o   on o.id = r.related_order_id
  left join public.profiles a on a.id = r.actor_id;

grant select on public.admin_wallet_ledger to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 11. Growth & platform views (Chidi)
-- ----------------------------------------------------------------------------

create or replace view public.admin_referrals
with (security_invoker = true) as
  select
    r.id,
    r.referrer_id,
    rp.display_name                         as referrer_name,
    rp.phone                                as referrer_phone,
    r.invitee_id,
    ip.display_name                         as invitee_name,
    ip.phone                                as invitee_phone,
    r.code_used                             as code,
    r.status,
    r.invitee_first_order_id,
    fo.ref                                  as invitee_first_order_ref,
    fo.status                               as invitee_first_order_status,
    fo.placed_at                            as invitee_first_order_at,
    fo.total_kobo                           as invitee_first_order_total_kobo,
    case
      when r.rewarded_at is not null                                   then 'paid'
      when r.status = 'ineligible' and r.admin_note is not null        then 'voided'
      when r.status = 'fraud_flagged' and r.rewarded_at is null        then 'withheld'
      when r.status = 'pending' and r.invitee_first_order_id is not null then 'due'
      else 'pending'
    end                                     as reward_status,
    case when r.rewarded_at is not null then coalesce(rw.paid_kobo, cfg.reward_kobo) else cfg.reward_kobo end::bigint as reward_kobo,
    r.rewarded_at,
    r.fraud_signals                         as manual_flags,
    cf.computed_flags,
    (select coalesce(array_agg(distinct f order by f), '{}'::text[])
       from unnest(r.fraud_signals || cf.computed_flags) as f) as flags,
    (r.status = 'fraud_flagged' or cardinality(r.fraud_signals || cf.computed_flags) > 0) as is_flagged,
    r.admin_note,
    r.flagged_by,
    r.flagged_at,
    coalesce(cnt.total, 0)::int             as referrer_referral_count,
    coalesce(cnt.within_24h, 0)::int        as referrer_referrals_24h,
    r.created_at
  from public.referrals r
  join public.profiles rp       on rp.id = r.referrer_id
  join public.profiles ip       on ip.id = r.invitee_id
  left join public.orders fo    on fo.id = r.invitee_first_order_id
  cross join lateral (
    select coalesce((select (s.value #>> '{}')::bigint from public.admin_settings s where s.key = 'referral.reward_referrer_kobo'), 50000) as reward_kobo
  ) cfg
  left join lateral (
    select sum(t.amount_kobo) as paid_kobo
    from public.wallet_transactions t
    where t.related_referral_id = r.id and t.type = 'referral_credit' and t.status = 'completed'
  ) rw on true
  left join lateral (
    select count(*) as total,
           count(*) filter (where r2.created_at between r.created_at - interval '24 hours'
                                                    and r.created_at + interval '24 hours') as within_24h
    from public.referrals r2
    where r2.referrer_id = r.referrer_id
  ) cnt on true
  cross join lateral (
    select array_remove(array[
      case when rp.phone is not null and rp.phone = ip.phone then 'same_phone' end,
      case when rp.phone is not null and ip.phone is not null and rp.phone <> ip.phone
            and regexp_replace(rp.phone, '\D', '', 'g') <> ''
            and regexp_replace(ip.phone, '\D', '', 'g') <> ''
            and abs(regexp_replace(rp.phone, '\D', '', 'g')::numeric - regexp_replace(ip.phone, '\D', '', 'g')::numeric) <= 3
           then 'sequential_phone' end,
      case when cnt.within_24h > 5 then 'rapid_chain' end,
      case when fo.status in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
           then 'invitee_cancelled_first_order' end,
      case when exists (select 1 from public.referrals r3 where r3.referrer_id = r.invitee_id and r3.invitee_id = r.referrer_id)
           then 'circular_referral' end,
      case when r.invitee_first_order_id is null and r.created_at < now() - interval '30 days'
           then 'invitee_never_ordered' end
    ]::text[], null) as computed_flags
  ) cf;

grant select on public.admin_referrals to authenticated, service_role;

create or replace view public.admin_notifications
with (security_invoker = true) as
  select
    n.id,
    n.channel,
    n.user_id,
    p.display_name                          as user_name,
    p.phone                                 as user_phone,
    n.destination,
    n.template_key,
    n.payload,
    n.provider,
    n.provider_ref,
    n.status,
    n.error,
    n.related_order_id,
    o.ref                                   as related_order_ref,
    n.created_at,
    n.sent_at
  from public.notification_log n
  left join public.profiles p on p.id = n.user_id
  left join public.orders o   on o.id = n.related_order_id;

grant select on public.admin_notifications to authenticated, service_role;

create or replace view public.admin_notification_templates
with (security_invoker = true) as
  select
    n.template_key,
    n.channel,
    count(*)                                as sent_count,
    max(n.sent_at)                          as last_sent_at
  from public.notification_log n
  group by n.template_key, n.channel
  order by n.template_key, n.channel;

grant select on public.admin_notification_templates to authenticated, service_role;

create or replace view public.admin_audit_log
with (security_invoker = true) as
  select
    a.id,
    a.actor_id,
    p.display_name                          as actor_name,
    p.phone                                 as actor_phone,
    a.action,
    a.entity_type,
    a.entity_id,
    a.before,
    a.after,
    host(a.ip_address)                      as ip_address,
    a.user_agent,
    a.created_at
  from public.audit_log a
  left join public.profiles p on p.id = a.actor_id;

grant select on public.admin_audit_log to authenticated, service_role;

create or replace view public.admin_audit_actors
with (security_invoker = true) as
  select
    a.actor_id,
    p.display_name                          as actor_name,
    count(*)                                as entries,
    max(a.created_at)                       as last_at
  from public.audit_log a
  left join public.profiles p on p.id = a.actor_id
  group by a.actor_id, p.display_name
  order by entries desc;

grant select on public.admin_audit_actors to authenticated, service_role;

create or replace view public.admin_audit_actions
with (security_invoker = true) as
  select
    a.action,
    a.entity_type,
    count(*)                                as entries,
    max(a.created_at)                       as last_at
  from public.audit_log a
  group by a.action, a.entity_type
  order by a.action, a.entity_type;

grant select on public.admin_audit_actions to authenticated, service_role;

create or replace view public.admin_announcements
with (security_invoker = true) as
  select
    a.id,
    a.title,
    a.body_md,
    a.audience,
    a.starts_at,
    a.ends_at,
    a.is_active,
    case
      when not a.is_active                              then 'inactive'
      when a.starts_at > now()                          then 'scheduled'
      when a.ends_at is not null and a.ends_at <= now() then 'ended'
      else 'live'
    end                                     as state,
    a.created_by,
    cp.display_name                         as author_name,
    a.updated_by,
    up.display_name                         as updated_by_name,
    a.created_at,
    a.updated_at
  from public.announcements a
  left join public.profiles cp on cp.id = a.created_by
  left join public.profiles up on up.id = a.updated_by;

grant select on public.admin_announcements to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 12. Settings views (Ifeoma)
-- ----------------------------------------------------------------------------

create or replace view public.admin_settings_with_pending
with (security_invoker = true) as
  select
    s.key,
    s.value,
    s.description,
    s.is_public,
    s.requires_dual_approval,
    s.updated_at,
    s.updated_by,
    up.display_name                         as updated_by_name,
    pd.id                                   as pending_id,
    pd.proposed_value                       as pending_value,
    pd.current_value                        as pending_current_value,
    pd.note                                 as pending_note,
    pd.proposed_by                          as pending_by,
    pp.display_name                         as pending_by_name,
    pd.proposed_at                          as pending_at
  from public.admin_settings s
  left join public.profiles up on up.id = s.updated_by
  left join public.admin_settings_pending pd on pd.key = s.key and pd.status = 'pending'
  left join public.profiles pp on pp.id = pd.proposed_by
  order by s.key;

grant select on public.admin_settings_with_pending to authenticated, service_role;

create or replace view public.admin_settings_history_view
with (security_invoker = true) as
  select
    h.id,
    h.key,
    h.from_value,
    h.to_value,
    h.changed_by,
    p.display_name                          as changed_by_name,
    h.changed_at
  from public.admin_settings_history h
  left join public.profiles p on p.id = h.changed_by
  order by h.changed_at desc;

grant select on public.admin_settings_history_view to authenticated, service_role;

create or replace view public.admin_settings_pending_view
with (security_invoker = true) as
  select
    pd.id,
    pd.key,
    pd.current_value,
    pd.proposed_value,
    pd.note,
    pd.status,
    pd.proposed_by,
    pp.display_name                         as proposed_by_name,
    pd.proposed_at,
    pd.resolved_by,
    rp.display_name                         as resolved_by_name,
    pd.resolved_at,
    pd.resolution_note,
    s.description,
    s.requires_dual_approval
  from public.admin_settings_pending pd
  join public.admin_settings s   on s.key = pd.key
  left join public.profiles pp   on pp.id = pd.proposed_by
  left join public.profiles rp   on rp.id = pd.resolved_by
  order by pd.proposed_at desc;

grant select on public.admin_settings_pending_view to authenticated, service_role;

create or replace view public.admin_feature_flags
with (security_invoker = true) as
  select
    s.key,
    (case when jsonb_typeof(s.value) = 'boolean' then (s.value)::boolean else false end) as enabled,
    s.description,
    s.is_public,
    s.requires_dual_approval,
    f.rollout_percentage,
    f.targeting_rules,
    s.updated_at,
    s.updated_by,
    p.display_name                          as updated_by_name,
    pd.id                                   as pending_id,
    pd.proposed_value                       as pending_value
  from public.admin_settings s
  left join public.feature_flags f  on f.key = s.key
  left join public.profiles p       on p.id = s.updated_by
  left join public.admin_settings_pending pd on pd.key = s.key and pd.status = 'pending'
  where s.key like 'features.%'
  order by s.key;

grant select on public.admin_feature_flags to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 13. Realtime publication for the live pages
-- ----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['orders', 'order_events', 'runner_offers', 'dispatch_events', 'runner_status']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
