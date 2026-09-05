-- Geography (villages + markets)
-- ============================================================================
-- PostGIS point columns with GiST indexes. Boundaries are polygons we can
-- populate later from GeoJSON. See docs/DATA-MODEL.md.
--
-- Supabase Cloud installs PostGIS in the `extensions` schema, so we set
-- search_path here to resolve unqualified `geography` and `ST_*` symbols.
-- ============================================================================

set local search_path = public, extensions;

create table public.villages (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  location   geography(point, 4326) not null,
  boundary   geography(polygon, 4326),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index villages_location_gix on public.villages using gist (location);
create index villages_boundary_gix on public.villages using gist (boundary);

create trigger villages_set_updated_at
  before update on public.villages
  for each row execute function public.set_updated_at();

create table public.markets (
  id         uuid primary key default gen_random_uuid(),
  village_id uuid references public.villages(id) on delete restrict,
  name       text not null unique,
  location   geography(point, 4326) not null,
  opens_at   time,
  closes_at  time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index markets_location_gix on public.markets using gist (location);
create index markets_village_idx on public.markets (village_id);

create trigger markets_set_updated_at
  before update on public.markets
  for each row execute function public.set_updated_at();

-- Now that villages exists, add the FK from profiles.village_id
alter table public.profiles
  add constraint profiles_village_id_fkey
  foreign key (village_id) references public.villages(id) on delete set null;

-- Enable RLS (policies added in 20260905000004_rls_baseline.sql)
alter table public.villages enable row level security;
alter table public.markets enable row level security;
