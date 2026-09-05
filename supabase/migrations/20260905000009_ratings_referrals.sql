-- Ratings, tips, referrals
-- ============================================================================

create table public.ratings (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders(id) on delete cascade,
  rater_id        uuid not null references public.profiles(id) on delete cascade,
  rated_user_id   uuid references public.profiles(id) on delete cascade,   -- runner
  rated_vendor_id uuid references public.vendors(id) on delete cascade,    -- OR vendor
  stars           int not null check (stars between 1 and 5),
  tags            text[] not null default '{}',
  comment         text,
  created_at      timestamptz not null default now(),
  check (rated_user_id is not null or rated_vendor_id is not null),
  unique (order_id, rater_id, rated_user_id, rated_vendor_id)
);

create index ratings_vendor_idx on public.ratings (rated_vendor_id) where rated_vendor_id is not null;
create index ratings_runner_idx on public.ratings (rated_user_id) where rated_user_id is not null;

-- Trigger: refresh vendor / runner aggregate ratings on insert
create or replace function public.refresh_rating_aggregates()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.rated_vendor_id is not null then
    update public.vendors
    set rating_avg = (select round(avg(stars)::numeric, 2)
                      from public.ratings where rated_vendor_id = new.rated_vendor_id),
        ratings_count = (select count(*)
                         from public.ratings where rated_vendor_id = new.rated_vendor_id)
    where id = new.rated_vendor_id;
  end if;
  if new.rated_user_id is not null then
    update public.runners
    set rating_avg = (select round(avg(stars)::numeric, 2)
                      from public.ratings where rated_user_id = new.rated_user_id),
        ratings_count = (select count(*)
                         from public.ratings where rated_user_id = new.rated_user_id)
    where user_id = new.rated_user_id;
  end if;
  return new;
end;
$$;
create trigger ratings_refresh_aggregates after insert on public.ratings
  for each row execute function public.refresh_rating_aggregates();

-- Tips ----------------------------------------------------------------------

create table public.tips (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders(id) on delete cascade,
  from_user_id   uuid not null references public.profiles(id),
  to_runner_id   uuid not null references public.runners(user_id),
  amount_kobo    bigint not null check (amount_kobo > 0),
  created_at     timestamptz not null default now(),
  unique (order_id, from_user_id)   -- one tip per order
);

create index tips_runner_idx on public.tips (to_runner_id, created_at desc);

-- Referrals -----------------------------------------------------------------

create table public.referral_codes (
  code       text primary key,
  user_id    uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create type public.referral_status as enum ('pending', 'credited', 'ineligible', 'fraud_flagged');

create table public.referrals (
  id                       uuid primary key default gen_random_uuid(),
  referrer_id              uuid not null references public.profiles(id) on delete cascade,
  invitee_id               uuid not null references public.profiles(id) on delete cascade,
  code_used                text not null references public.referral_codes(code),
  invitee_first_order_id   uuid references public.orders(id),
  status                   public.referral_status not null default 'pending',
  fraud_signals            text[] not null default '{}',
  rewarded_at              timestamptz,
  created_at               timestamptz not null default now(),
  unique (invitee_id)   -- an invitee can only be referred once
);

create index referrals_referrer_idx on public.referrals (referrer_id, created_at desc);
create index referrals_status_idx on public.referrals (status)
  where status = 'pending';

-- RLS -----------------------------------------------------------------------

alter table public.ratings enable row level security;
alter table public.tips enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;

-- Ratings public read (drives vendor/runner cards); authors read own; admin all
create policy ratings_public_read on public.ratings
  for select using (true);
create policy ratings_self_insert on public.ratings
  for insert with check (rater_id = auth.uid());
create policy ratings_admin_all on public.ratings
  for all using (public.has_role(auth.uid(), 'admin'));

create policy tips_self_read on public.tips
  for select using (from_user_id = auth.uid() or to_runner_id = auth.uid());
create policy tips_admin_all on public.tips
  for all using (public.has_role(auth.uid(), 'admin'));

create policy referral_codes_self_read on public.referral_codes
  for select using (user_id = auth.uid());
create policy referral_codes_admin_all on public.referral_codes
  for all using (public.has_role(auth.uid(), 'admin'));

create policy referrals_self_read on public.referrals
  for select using (referrer_id = auth.uid() or invitee_id = auth.uid());
create policy referrals_admin_all on public.referrals
  for all using (public.has_role(auth.uid(), 'admin'));
