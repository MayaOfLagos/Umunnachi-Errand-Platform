-- Vendors, menu items, inventory
-- ============================================================================
-- Vendors are the supply side of the marketplace. A vendor is owned by a
-- profile with the `vendor_owner` role. Menu items belong to food-type vendors;
-- inventory items to grocery/pharmacy-type vendors with stock counts and
-- local Nigerian units (paint, custard, bottle, tuber, basket, bag).
-- ============================================================================

set local search_path = public, extensions;

create type public.vendor_category as enum ('food', 'groceries', 'pharmacy', 'other');
create type public.vendor_status as enum ('open', 'closed', 'suspended', 'pending_review');
create type public.inventory_unit as enum (
  'piece', 'paint', 'custard', 'bottle', 'tuber', 'basket', 'bag',
  'kg', 'gram', 'litre', 'pack', 'crate', 'bunch', 'roll', 'tin'
);

-- Vendors -------------------------------------------------------------------

create table public.vendors (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references public.profiles(id) on delete restrict,
  name                text not null,
  slug                text not null unique,
  tagline             text,
  category            public.vendor_category not null,
  market_id           uuid references public.markets(id) on delete restrict,
  village_id          uuid references public.villages(id) on delete restrict,
  location            geography(point, 4326) not null,
  phone               text,
  status              public.vendor_status not null default 'pending_review',
  logo_url            text,
  cover_url           text,
  commission_pct      numeric(5,2) not null default 10.00,
  rating_avg          numeric(3,2) not null default 0.00,
  ratings_count       int not null default 0,
  min_order_kobo      bigint not null default 100000,
  bank_name           text,
  bank_account_number text,   -- pgsodium-encrypted in prod
  bank_account_name   text,
  opens_at            time,
  closes_at           time,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

comment on table public.vendors is 'Supply-side businesses on the platform. status=pending_review by default; admin must approve.';
create index vendors_owner_idx on public.vendors (owner_id);
create index vendors_category_idx on public.vendors (category) where status = 'open';
create index vendors_location_gix on public.vendors using gist (location);
create index vendors_village_idx on public.vendors (village_id);
create trigger vendors_set_updated_at before update on public.vendors
  for each row execute function public.set_updated_at();

-- Menu items (food-type vendors) --------------------------------------------

create type public.menu_section as enum ('starter', 'main', 'side', 'drink', 'dessert', 'combo', 'other');

create table public.menu_items (
  id             uuid primary key default gen_random_uuid(),
  vendor_id      uuid not null references public.vendors(id) on delete cascade,
  name           text not null,
  name_ig        text,
  description    text,
  section        public.menu_section not null default 'main',
  price_kobo     bigint not null check (price_kobo > 0),
  image_url      text,
  is_available   boolean not null default true,
  is_popular     boolean not null default false,
  is_spicy       boolean not null default false,
  is_new         boolean not null default false,
  display_order  int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index menu_items_vendor_idx on public.menu_items (vendor_id, section, display_order)
  where is_available = true;
create trigger menu_items_set_updated_at before update on public.menu_items
  for each row execute function public.set_updated_at();

-- Inventory items (grocery/pharmacy vendors) --------------------------------

create table public.inventory_items (
  id                    uuid primary key default gen_random_uuid(),
  vendor_id             uuid not null references public.vendors(id) on delete cascade,
  name                  text not null,
  name_ig               text,
  description           text,
  unit                  public.inventory_unit not null,
  price_kobo            bigint not null check (price_kobo > 0),
  stock_qty             int not null default 0 check (stock_qty >= 0),
  low_stock_threshold   int not null default 5,
  image_url             text,
  is_available          boolean not null default true,
  category_tag          text,        -- free-form for filters (e.g. "staples", "produce")
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index inventory_items_vendor_idx on public.inventory_items (vendor_id)
  where is_available = true;
create trigger inventory_items_set_updated_at before update on public.inventory_items
  for each row execute function public.set_updated_at();

-- Auto-flip is_available when stock hits 0
create or replace function public.check_inventory_availability()
returns trigger language plpgsql as $$
begin
  if new.stock_qty = 0 then
    new.is_available = false;
  elsif new.stock_qty > 0 and old.stock_qty = 0 then
    new.is_available = true;
  end if;
  return new;
end;
$$;
create trigger inventory_items_availability
  before update of stock_qty on public.inventory_items
  for each row execute function public.check_inventory_availability();

-- Inventory events (append-only stock movement log) -------------------------

create type public.inventory_event_type as enum ('restock', 'sale', 'waste', 'adjustment', 'return');

create table public.inventory_events (
  id            uuid primary key default gen_random_uuid(),
  item_id       uuid not null references public.inventory_items(id) on delete cascade,
  type          public.inventory_event_type not null,
  qty_delta     int not null,
  qty_after     int not null,
  related_order uuid,   -- references orders(id) — FK added after orders migration
  note          text,
  actor_id      uuid references public.profiles(id),
  created_at    timestamptz not null default now()
);

create index inventory_events_item_idx on public.inventory_events (item_id, created_at desc);

-- RLS (writes restricted to owner + admin, reads public where appropriate) --

alter table public.vendors enable row level security;
alter table public.menu_items enable row level security;
alter table public.inventory_items enable row level security;
alter table public.inventory_events enable row level security;

-- vendors: public read for open + admin sees all + owner sees own
create policy vendors_public_read on public.vendors
  for select using (status = 'open');

create policy vendors_owner_read on public.vendors
  for select using (owner_id = auth.uid());

create policy vendors_admin_all on public.vendors
  for all using (public.has_role(auth.uid(), 'admin'));

create policy vendors_owner_update on public.vendors
  for update using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- menu_items: public read available + owner CRUD their own
create policy menu_items_public_read on public.menu_items
  for select using (
    is_available = true and vendor_id in (select id from public.vendors where status = 'open')
  );

create policy menu_items_owner_all on public.menu_items
  for all using (vendor_id in (select id from public.vendors where owner_id = auth.uid()));

create policy menu_items_admin_all on public.menu_items
  for all using (public.has_role(auth.uid(), 'admin'));

-- inventory_items: same pattern
create policy inventory_items_public_read on public.inventory_items
  for select using (
    is_available = true and vendor_id in (select id from public.vendors where status = 'open')
  );

create policy inventory_items_owner_all on public.inventory_items
  for all using (vendor_id in (select id from public.vendors where owner_id = auth.uid()));

create policy inventory_items_admin_all on public.inventory_items
  for all using (public.has_role(auth.uid(), 'admin'));

-- inventory_events: owner + admin read; no direct client writes (server-side only)
create policy inventory_events_owner_read on public.inventory_events
  for select using (item_id in (
    select id from public.inventory_items
    where vendor_id in (select id from public.vendors where owner_id = auth.uid())
  ));

create policy inventory_events_admin_read on public.inventory_events
  for select using (public.has_role(auth.uid(), 'admin'));
