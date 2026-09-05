-- Admin settings, audit log, notification log, feature flags
-- ============================================================================
-- Business config (not secrets — see docs/CONFIG.md).
-- All secrets live in .env / Supabase Vault.
-- ============================================================================

create table public.admin_settings (
  key                     text primary key,
  value                   jsonb not null,
  description             text,
  is_public               boolean not null default false,   -- exposed to client via admin_settings_public view
  requires_dual_approval  boolean not null default false,
  updated_by              uuid references public.profiles(id),
  updated_at              timestamptz not null default now()
);

create trigger admin_settings_set_updated_at before update on public.admin_settings
  for each row execute function public.set_updated_at();

-- History (append-only audit of every change)
create table public.admin_settings_history (
  id          uuid primary key default gen_random_uuid(),
  key         text not null,
  from_value  jsonb,
  to_value    jsonb not null,
  changed_by  uuid references public.profiles(id),
  changed_at  timestamptz not null default now()
);

create index admin_settings_history_key_idx on public.admin_settings_history (key, changed_at desc);

create or replace function public.log_admin_setting_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.admin_settings_history (key, from_value, to_value, changed_by)
  values (new.key, old.value, new.value, auth.uid());
  return new;
end;
$$;
create trigger admin_settings_log after update on public.admin_settings
  for each row when (old.value is distinct from new.value)
  execute function public.log_admin_setting_change();

-- Public view for client-safe settings
create or replace view public.admin_settings_public as
  select key, value from public.admin_settings where is_public = true;

grant select on public.admin_settings_public to anon, authenticated;

-- Notification log ----------------------------------------------------------

create type public.notification_channel as enum ('push', 'sms', 'whatsapp', 'email', 'in_app');
create type public.notification_status as enum ('pending', 'sent', 'failed', 'delivered', 'bounced');

create table public.notification_log (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references public.profiles(id) on delete set null,
  channel         public.notification_channel not null,
  template_key    text not null,
  payload         jsonb not null,
  destination     text,   -- phone, email, endpoint
  provider        text,   -- 'termii', 'resend', 'web_push'
  provider_ref    text,
  status          public.notification_status not null default 'pending',
  error           text,
  related_order_id uuid references public.orders(id) on delete set null,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);

create index notification_log_user_idx on public.notification_log (user_id, created_at desc);
create index notification_log_order_idx on public.notification_log (related_order_id)
  where related_order_id is not null;
create index notification_log_status_idx on public.notification_log (status)
  where status in ('pending', 'failed');

-- Audit log (admin actions) -------------------------------------------------

create table public.audit_log (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references public.profiles(id) on delete set null,
  action       text not null,   -- 'vendor_suspended', 'refund_issued', 'role_granted'
  entity_type  text,
  entity_id    uuid,
  before       jsonb,
  after        jsonb,
  ip_address   inet,
  user_agent   text,
  created_at   timestamptz not null default now()
);

create index audit_log_actor_idx on public.audit_log (actor_id, created_at desc);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id, created_at desc);

-- Feature flags (finer-grained than admin_settings booleans) ----------------

create table public.feature_flags (
  key                  text primary key,
  enabled              boolean not null default false,
  rollout_percentage   int not null default 0 check (rollout_percentage between 0 and 100),
  targeting_rules      jsonb,   -- e.g. { "role": ["admin"], "village": ["Ozzuh"] }
  description          text,
  updated_by           uuid references public.profiles(id),
  updated_at           timestamptz not null default now()
);

create trigger feature_flags_set_updated_at before update on public.feature_flags
  for each row execute function public.set_updated_at();

-- Seed defaults -------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  -- Pricing
  ('pricing.base_delivery_fee_kobo',    '60000'::jsonb, 'Flat base delivery fee (₦600)', true),
  ('pricing.per_km_kobo',               '15000'::jsonb, '₦150 per km travelled', true),
  ('pricing.min_delivery_fee_kobo',     '60000'::jsonb, 'Never go below ₦600', true),
  ('pricing.max_delivery_fee_kobo',    '350000'::jsonb, 'Cap at ₦3500', true),
  ('pricing.service_fee_pct',              '2.5'::jsonb, 'Percentage on order total', true),
  ('pricing.service_fee_max_kobo',      '30000'::jsonb, 'Cap service fee at ₦300', true),
  ('pricing.night_multiplier',             '1.3'::jsonb, '22:00–06:00 uplift', true),
  ('pricing.vendor_commission_pct',       '10.0'::jsonb, 'Platform take from vendors', false),
  ('pricing.custom_errand_service_fee_kobo', '50000'::jsonb, 'Flat ₦500 on Zipu m', true),
  -- Dispatch
  ('dispatch.radius_expansion_km',      '[3,5,8]'::jsonb, 'Search radius per attempt', false),
  ('dispatch.max_attempts',                  '3'::jsonb, 'Total dispatch attempts', false),
  ('dispatch.candidates_per_attempt',        '5'::jsonb, 'Runners to try per attempt', false),
  ('dispatch.offer_ttl_seconds',            '15'::jsonb, 'Runner accept window', false),
  ('dispatch.location_freshness_seconds',   '90'::jsonb, 'Runner ping must be newer', false),
  -- Timings
  ('orders.vendor_accept_timeout_minutes',   '5'::jsonb, 'Auto-cancel unaccepted orders', true),
  ('orders.max_active_per_customer',         '3'::jsonb, 'Concurrent orders limit', true),
  -- Cancellation
  ('cancellation.refund_pct',
    '{"created":100,"vendor_pending":100,"vendor_accepted":50,"preparing":50,"ready_for_pickup":20,"picked_up":0}'::jsonb,
    'Refund percentage by cancellation stage', true),
  -- Referrals
  ('referral.reward_referrer_kobo',      '50000'::jsonb, '₦500 for referrer', true),
  ('referral.reward_invitee_kobo',       '50000'::jsonb, '₦500 for invitee', true),
  ('referral.min_order_kobo',           '100000'::jsonb, 'Min invitee order to qualify', true),
  -- Recs weights
  ('recs.weights',
    '{"rating":1.0,"distance":1.0,"past_orders":0.1,"open_now":3.3}'::jsonb,
    'Recommendation ranker weights', false),
  ('recs.refresh_interval_minutes',         '15'::jsonb, 'Materialized view refresh', false),
  -- Hours + brand + support
  ('hours.platform_open',              '"06:00"'::jsonb, 'Below this, no orders', true),
  ('hours.platform_close',             '"23:00"'::jsonb, 'Above this, night surge kicks in', true),
  ('hours.timezone',            '"Africa/Lagos"'::jsonb, 'Reference timezone', true),
  ('support.phone',       '"+2348012345678"'::jsonb, 'Displayed to customers', true),
  ('support.whatsapp',    '"+2348012345678"'::jsonb, 'Support WhatsApp deeplink', true),
  ('brand.name',                    '"Errand"'::jsonb, 'Displayed everywhere', true),
  ('brand.tagline',        '"Errands, done."'::jsonb, 'Marketing tagline', true),
  -- Feature flags
  ('features.diaspora_mode',              'true'::jsonb, 'Master toggle for diaspora mode', true),
  ('features.custom_errands',             'true'::jsonb, 'Zipu m availability', true),
  ('features.pharmacy_category',          'true'::jsonb, 'Show pharmacy category', true)
on conflict (key) do nothing;

-- Mark high-impact keys as requiring dual approval
update public.admin_settings set requires_dual_approval = true
where key in (
  'pricing.vendor_commission_pct',
  'referral.reward_referrer_kobo',
  'referral.reward_invitee_kobo',
  'dispatch.offer_ttl_seconds',
  'dispatch.max_attempts'
);

-- RLS -----------------------------------------------------------------------

alter table public.admin_settings enable row level security;
alter table public.admin_settings_history enable row level security;
alter table public.notification_log enable row level security;
alter table public.audit_log enable row level security;
alter table public.feature_flags enable row level security;

-- admin_settings: authenticated can read is_public keys; admins full access
create policy admin_settings_public_read on public.admin_settings
  for select using (is_public = true);
create policy admin_settings_admin_all on public.admin_settings
  for all using (public.has_role(auth.uid(), 'admin'));

create policy admin_settings_history_admin_read on public.admin_settings_history
  for select using (public.has_role(auth.uid(), 'admin'));

create policy notification_log_self_read on public.notification_log
  for select using (user_id = auth.uid());
create policy notification_log_admin_all on public.notification_log
  for all using (public.has_role(auth.uid(), 'admin'));

create policy audit_log_admin_read on public.audit_log
  for select using (public.has_role(auth.uid(), 'admin'));

create policy feature_flags_read on public.feature_flags
  for select using (true);
create policy feature_flags_admin_write on public.feature_flags
  for all using (public.has_role(auth.uid(), 'admin'));
