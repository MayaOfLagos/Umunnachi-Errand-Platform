-- Runners, runner status, runner locations
-- ============================================================================
-- A runner is a profile with the `runner` role who has been onboarded by ops.
-- We keep runner metadata (vehicle, bank) separate from status (online/offline)
-- and locations (frequent inserts, partitioned by day).
-- ============================================================================

set local search_path = public, extensions;

create type public.vehicle_type as enum ('motorcycle', 'bicycle', 'car', 'foot');
create type public.runner_availability as enum ('offline', 'online', 'on_delivery', 'break', 'suspended');

-- Runners -------------------------------------------------------------------

create table public.runners (
  user_id             uuid primary key references public.profiles(id) on delete cascade,
  vehicle_type        public.vehicle_type not null default 'motorcycle',
  plate_number        text,
  license_photo_url   text,
  vehicle_photo_url   text,
  bank_name           text,
  bank_account_number text,   -- pgsodium-encrypted in prod
  bank_account_name   text,
  rating_avg          numeric(3,2) not null default 0.00,
  ratings_count       int not null default 0,
  trips_count         int not null default 0,
  verified_at         timestamptz,
  verified_by         uuid references public.profiles(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create trigger runners_set_updated_at before update on public.runners
  for each row execute function public.set_updated_at();

-- Runner status (small, hot table) ------------------------------------------

create table public.runner_status (
  user_id      uuid primary key references public.runners(user_id) on delete cascade,
  status       public.runner_availability not null default 'offline',
  last_seen_at timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index runner_status_online_idx on public.runner_status (status)
  where status = 'online';

create trigger runner_status_set_updated_at before update on public.runner_status
  for each row execute function public.set_updated_at();

-- Runner locations (high-write, day-partitioned) ---------------------------
-- Partitioning strategy: one partition per day, dropped after 30 days.
-- Postgres range partitioning by recorded_at.

create table public.runner_locations (
  id           uuid not null default gen_random_uuid(),
  user_id      uuid not null,
  location     geography(point, 4326) not null,
  heading      real,
  speed        real,
  accuracy     real,
  recorded_at  timestamptz not null default now(),
  primary key (id, recorded_at)
) partition by range (recorded_at);

-- Bootstrap partitions: today + tomorrow (background job will maintain the rest)
create table public.runner_locations_default partition of public.runner_locations
  default;
create index runner_locations_default_user_idx on public.runner_locations_default (user_id, recorded_at desc);
create index runner_locations_default_gix on public.runner_locations_default using gist (location);

comment on table public.runner_locations is
  'High-write. Managed by a daily job that creates tomorrow''s partition + drops partitions >30 days.';

-- RLS -----------------------------------------------------------------------

alter table public.runners enable row level security;
alter table public.runner_status enable row level security;
alter table public.runner_locations enable row level security;

-- runners: user reads own, admin reads all
create policy runners_self_read on public.runners
  for select using (user_id = auth.uid());
create policy runners_self_update on public.runners
  for update using (user_id = auth.uid());
create policy runners_admin_all on public.runners
  for all using (public.has_role(auth.uid(), 'admin'));

-- runner_status: user manages own; admin reads all; anyone can read whether a
-- runner is online via anon-safe SQL function (server-side dispatch only).
create policy runner_status_self_all on public.runner_status
  for all using (user_id = auth.uid());
create policy runner_status_admin_all on public.runner_status
  for all using (public.has_role(auth.uid(), 'admin'));

-- runner_locations: runner writes own; customer + admin read via server fn
-- (never direct client SELECT — bandwidth control).
create policy runner_locations_self_insert on public.runner_locations
  for insert with check (user_id = auth.uid());
create policy runner_locations_admin_read on public.runner_locations
  for select using (public.has_role(auth.uid(), 'admin'));
