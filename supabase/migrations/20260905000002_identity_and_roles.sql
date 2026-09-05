-- Identity & Roles
-- ============================================================================
-- profiles extends auth.users. Roles are many-to-many so a user can be both
-- customer and runner. See docs/DATA-MODEL.md.
-- ============================================================================

-- Preferred language enum
create type public.locale as enum ('en', 'ig');

-- Role enum
create type public.app_role as enum ('customer', 'runner', 'vendor_owner', 'admin');

-- profiles table
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  phone        text unique,
  language     public.locale not null default 'en',
  village_id   uuid,  -- FK added in 20260905000003_geography.sql
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.profiles is 'Extends auth.users with app-specific profile fields.';

-- user_roles: one user can hold multiple roles
create table public.user_roles (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       public.app_role not null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

comment on table public.user_roles is 'Many-to-many between users and app roles.';

-- Helper: does user have a given role?
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles where user_id = _user_id and role = _role
  );
$$;

-- Web Push subscriptions per user per device
create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  endpoint     text not null,
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

-- updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create profile row when auth.users row is inserted
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', 'New user'),
    new.phone
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Enable RLS (policies added in 20260905000004_rls_baseline.sql)
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.push_subscriptions enable row level security;
