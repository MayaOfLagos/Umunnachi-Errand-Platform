-- Orders, order items, order events, dispatch
-- ============================================================================
-- The core of the platform. See docs/FLOWS.md for the state machine.
-- ============================================================================

set local search_path = public, extensions;

create type public.order_type as enum ('vendor_order', 'custom_errand', 'diaspora');

create type public.order_status as enum (
  'created',
  'vendor_pending',
  'vendor_accepted',
  'preparing',
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
  'picked_up',
  'en_route',
  'delivered',
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'failed_no_runner',
  'disputed'
);

create type public.currency as enum ('NGN', 'GBP', 'USD', 'EUR');

-- Orders --------------------------------------------------------------------

create table public.orders (
  id                    uuid primary key default gen_random_uuid(),
  ref                   text not null unique,   -- human-friendly, e.g. E1029
  type                  public.order_type not null,
  status                public.order_status not null default 'created',
  customer_id           uuid not null references public.profiles(id) on delete restrict,
  vendor_id             uuid references public.vendors(id) on delete restrict,   -- null for custom_errand
  runner_id             uuid references public.runners(user_id) on delete restrict,
  pickup_location       geography(point, 4326),
  dropoff_location      geography(point, 4326) not null,
  delivery_village_id   uuid references public.villages(id),
  dropoff_address_line1 text not null,
  dropoff_address_line2 text,
  dropoff_label         text,       -- "Home", "Mama's compound"
  distance_meters       int,
  subtotal_kobo         bigint not null default 0,
  delivery_fee_kobo     bigint not null default 0,
  service_fee_kobo      bigint not null default 0,
  tip_kobo              bigint not null default 0,
  total_kobo            bigint not null default 0,
  currency              public.currency not null default 'NGN',
  pickup_code           text,       -- 4-digit code shown by vendor to runner
  delivery_otp_hash     text,       -- diaspora only — hash of the 4-digit OTP
  notes_for_runner      text,
  notes_for_vendor      text,
  placed_at             timestamptz not null default now(),
  accepted_at           timestamptz,
  ready_at              timestamptz,
  picked_up_at          timestamptz,
  delivered_at          timestamptz,
  cancelled_at          timestamptz,
  cancel_reason         text,
  eta_minutes           int,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index orders_customer_idx on public.orders (customer_id, placed_at desc);
create index orders_vendor_idx on public.orders (vendor_id, placed_at desc) where vendor_id is not null;
create index orders_runner_idx on public.orders (runner_id, placed_at desc) where runner_id is not null;
create index orders_status_idx on public.orders (status)
  where status not in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'failed_no_runner');
create index orders_ref_idx on public.orders (ref);
create index orders_pickup_gix on public.orders using gist (pickup_location);
create index orders_dropoff_gix on public.orders using gist (dropoff_location);

create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- Auto-generate friendly ref like E10001
create sequence public.orders_ref_seq start 10001;
create or replace function public.generate_order_ref()
returns trigger language plpgsql as $$
begin
  if new.ref is null then
    new.ref := 'E' || nextval('public.orders_ref_seq')::text;
  end if;
  return new;
end;
$$;
create trigger orders_generate_ref before insert on public.orders
  for each row execute function public.generate_order_ref();

-- Order items (snapshot at order time) --------------------------------------

create table public.order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders(id) on delete cascade,
  -- snapshot fields — never join back to menu_items for historical accuracy
  source_type      text not null check (source_type in ('menu_item', 'inventory_item', 'custom')),
  source_id        uuid,
  name             text not null,
  qty              int not null check (qty > 0),
  unit             text,
  unit_price_kobo  bigint not null,
  subtotal_kobo    bigint not null,
  notes            text,
  created_at       timestamptz not null default now()
);

create index order_items_order_idx on public.order_items (order_id);

-- Order events (append-only audit log) --------------------------------------

create type public.order_event_type as enum (
  'created', 'vendor_accepted', 'vendor_declined', 'preparing_started',
  'ready_for_pickup', 'runner_offered', 'runner_accepted', 'runner_declined',
  'picked_up', 'en_route', 'delivered', 'cancelled_by_customer',
  'cancelled_by_vendor', 'failed_no_runner', 'refunded', 'disputed', 'note_added'
);

create table public.order_events (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  type       public.order_event_type not null,
  actor_id   uuid references public.profiles(id),
  payload    jsonb,
  created_at timestamptz not null default now()
);

create index order_events_order_idx on public.order_events (order_id, created_at);

-- Custom errand details -----------------------------------------------------

create table public.custom_errand_details (
  order_id           uuid primary key references public.orders(id) on delete cascade,
  description        text not null,
  photo_urls         text[] not null default '{}',
  voice_note_url     text,
  budget_kobo        bigint not null,
  reimbursement_kobo bigint,   -- actual amount runner spent (recorded post-delivery)
  created_at         timestamptz not null default now()
);

-- Diaspora orders -----------------------------------------------------------

create table public.diaspora_orders (
  order_id                     uuid primary key references public.orders(id) on delete cascade,
  payer_id                     uuid not null references public.profiles(id) on delete restrict,
  payer_country                text not null,
  payer_currency               public.currency not null,
  payer_amount_minor           bigint not null,   -- in payer's currency minor units (pence, cents)
  fx_rate_snapshot             numeric(10,4) not null,   -- e.g. 1450.5000 NGN per GBP
  fx_source                    text not null default 'wise',
  recipient_name               text not null,
  recipient_phone              text not null,     -- pgsodium-encrypted in prod
  recipient_relationship       text,
  recipient_message            text,
  otp_delivered_at             timestamptz,
  created_at                   timestamptz not null default now()
);

create index diaspora_orders_payer_idx on public.diaspora_orders (payer_id);

-- Runner offers (dispatch) --------------------------------------------------

create type public.offer_status as enum ('pending', 'accepted', 'declined', 'expired');

create table public.runner_offers (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders(id) on delete cascade,
  runner_id   uuid not null references public.runners(user_id) on delete cascade,
  status      public.offer_status not null default 'pending',
  offered_at  timestamptz not null default now(),
  responded_at timestamptz,
  expires_at  timestamptz not null,
  distance_meters int,
  attempt_number int not null default 1,
  radius_km   int not null,
  unique (order_id, runner_id)
);

create index runner_offers_pending_idx on public.runner_offers (runner_id, expires_at)
  where status = 'pending';
create index runner_offers_order_idx on public.runner_offers (order_id, offered_at desc);

-- Dispatch events (debug + admin dispatch monitor) --------------------------

create table public.dispatch_events (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders(id) on delete cascade,
  attempt_number    int not null,
  radius_km         int not null,
  candidates_count  int not null,
  winner_runner_id  uuid references public.runners(user_id),
  outcome           text not null,   -- 'accepted', 'all_declined', 'all_expired', 'no_candidates'
  duration_ms       int,
  created_at        timestamptz not null default now()
);

create index dispatch_events_order_idx on public.dispatch_events (order_id, created_at);

-- Now that orders exists, link inventory_events.related_order
alter table public.inventory_events
  add constraint inventory_events_related_order_fkey
  foreign key (related_order) references public.orders(id) on delete set null;

-- RLS -----------------------------------------------------------------------

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.custom_errand_details enable row level security;
alter table public.diaspora_orders enable row level security;
alter table public.runner_offers enable row level security;
alter table public.dispatch_events enable row level security;

-- Orders: customer sees own, vendor sees own, runner sees own + offered
create policy orders_customer_read on public.orders
  for select using (customer_id = auth.uid());

create policy orders_vendor_read on public.orders
  for select using (
    vendor_id in (select id from public.vendors where owner_id = auth.uid())
  );

create policy orders_runner_read on public.orders
  for select using (
    runner_id = auth.uid()
    or id in (
      select order_id from public.runner_offers
      where runner_id = auth.uid() and status in ('pending', 'accepted')
    )
  );

create policy orders_diaspora_payer_read on public.orders
  for select using (
    id in (select order_id from public.diaspora_orders where payer_id = auth.uid())
  );

create policy orders_admin_all on public.orders
  for all using (public.has_role(auth.uid(), 'admin'));

-- Order items: same visibility as parent order
create policy order_items_visible on public.order_items
  for select using (
    order_id in (select id from public.orders)   -- delegates to orders' RLS
  );
create policy order_items_admin_all on public.order_items
  for all using (public.has_role(auth.uid(), 'admin'));

-- Order events: same visibility as parent order
create policy order_events_visible on public.order_events
  for select using (order_id in (select id from public.orders));
create policy order_events_admin_all on public.order_events
  for all using (public.has_role(auth.uid(), 'admin'));

-- Custom errand + diaspora details follow parent
create policy custom_errand_visible on public.custom_errand_details
  for select using (order_id in (select id from public.orders));
create policy custom_errand_admin on public.custom_errand_details
  for all using (public.has_role(auth.uid(), 'admin'));

create policy diaspora_visible on public.diaspora_orders
  for select using (
    payer_id = auth.uid()
    or order_id in (select id from public.orders)
  );
create policy diaspora_admin on public.diaspora_orders
  for all using (public.has_role(auth.uid(), 'admin'));

-- Runner offers: runner sees own, admin sees all
create policy runner_offers_self_read on public.runner_offers
  for select using (runner_id = auth.uid());
create policy runner_offers_admin_all on public.runner_offers
  for all using (public.has_role(auth.uid(), 'admin'));

-- Dispatch events: admin only
create policy dispatch_events_admin_read on public.dispatch_events
  for select using (public.has_role(auth.uid(), 'admin'));
