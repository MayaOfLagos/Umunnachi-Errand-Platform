-- Saved delivery addresses (Nneka · checkout build)
-- ============================================================================
-- An address is a POINT, not a string.
--
-- `orders.dropoff_location geography(point,4326)` is what dispatch measures a
-- runner against and what `quote_order_pricing` measures the distance from. The
-- text lines are for the rider's eyes only — nothing in this platform can find
-- a house from them. So an address saved without a usable point is worse than
-- no address at all: it still produces a delivery fee, for a place nobody can
-- reach. `location` is therefore `not null` and every write goes through a
-- function that proves the point is inside the service area before it lands.
--
-- Umunnachi is a village cluster, not a street grid. The real shape of an
-- address here is "behind the school, Umueze", so `villages` carries the
-- structure and `line1` carries the landmark. `village_id` is DERIVED from the
-- point rather than taken from the client — see section 2 for why.
--
-- There is deliberately no cart table. The cart is localStorage, keyed per
-- vendor, and the server prices it at checkout every time (contract §3.2).
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The table
-- ----------------------------------------------------------------------------

create table if not exists public.customer_addresses (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.profiles(id) on delete cascade,
  label        text not null,
  line1        text not null,
  line2        text,
  village_id   uuid references public.villages(id),
  location     geography(point, 4326) not null,
  is_default   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists customer_addresses_customer_idx
  on public.customer_addresses (customer_id, created_at desc);

create index if not exists customer_addresses_location_gix
  on public.customer_addresses using gist (location);

create index if not exists customer_addresses_village_idx
  on public.customer_addresses (village_id) where village_id is not null;

-- ONE DEFAULT PER CUSTOMER, enforced here and not in application code.
-- Application code cannot enforce it: two concurrent "make this my default"
-- requests both read "no other default", both write one, and the customer ends
-- up with two. This index makes the second writer fail instead. The RPCs take a
-- per-customer advisory lock as well (address__lock), so the two requests
-- serialise and the loser reads the winner's row rather than meeting a 23505 —
-- but the index is the enforcement, and it holds against a writer that forgets
-- the lock, which is the whole point of putting it here.
create unique index if not exists customer_addresses_one_default_per_customer
  on public.customer_addresses (customer_id) where is_default;

drop trigger if exists customer_addresses_set_updated_at on public.customer_addresses;
create trigger customer_addresses_set_updated_at
  before update on public.customer_addresses
  for each row execute function public.set_updated_at();

comment on table public.customer_addresses is
  'A customer''s saved delivery points. `location` is what dispatch and pricing use; line1/line2 are the landmark the rider reads. Writes only through customer_add_address / customer_update_address / customer_delete_address / customer_set_default_address.';
comment on column public.customer_addresses.line1 is
  'The landmark, e.g. "Behind the primary school". Not a street number — Umunnachi does not have them.';
comment on column public.customer_addresses.village_id is
  'Derived from `location` on every write, never taken from the client: `pricing.surge_zones` is keyed by village, so a client-chosen village is a client-chosen price.';
comment on column public.customer_addresses.is_default is
  'At most one true row per customer, held by customer_addresses_one_default_per_customer.';

-- ----------------------------------------------------------------------------
-- 2. RLS
-- ----------------------------------------------------------------------------
-- A customer reads only their own. Admins read all (support answering "where
-- was this meant to go?"). Nobody writes directly — the four RPCs below are the
-- only writers, so validation of the point cannot be skipped by talking to
-- PostgREST instead.

alter table public.customer_addresses enable row level security;

drop policy if exists customer_addresses_self_read on public.customer_addresses;
create policy customer_addresses_self_read on public.customer_addresses
  for select to authenticated
  using (customer_id = (select auth.uid()));

drop policy if exists customer_addresses_admin_read on public.customer_addresses;
create policy customer_addresses_admin_read on public.customer_addresses
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.customer_addresses from anon;
revoke insert, update, delete, truncate on public.customer_addresses from authenticated;
grant select on public.customer_addresses to authenticated;
grant all on public.customer_addresses to service_role;

-- ----------------------------------------------------------------------------
-- 3. Internal helpers (customer__* / address__*: execute revoked below)
-- ----------------------------------------------------------------------------

-- The caller, from the JWT and nowhere else. `forbidden` when signed out.
create or replace function public.customer__resolve()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  return v_uid;
end;
$$;

-- One audit_log row. Same shape as admin__audit, kept separate so the customer
-- slice never edits a shipped admin function.
create or replace function public.customer__audit(
  _action      text,
  _entity_type text,
  _entity_id   uuid,
  _before      jsonb,
  _after       jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
  values (auth.uid(), _action, _entity_type, _entity_id, _before, _after)
  returning id into v_id;
  return v_id;
end;
$$;

-- How far from the nearest active village a delivery point may be.
--
-- 10 km is not a number I picked: it is the radius `quote_order_pricing`
-- already uses to decide which village a dropoff belongs to. Past it the
-- pricing engine cannot name a surge zone and dispatch — whose widest ring is
-- `dispatch.radius_expansion_km` = 8 km — has no runner to offer the job to. A
-- point further out than this is not a hard address, it is a delivery fee for
-- somewhere nobody is going.
create or replace function public.address__service_radius_m()
returns int
language sql
immutable
security definer
set search_path = public
as $$ select 10000; $$;

-- A validated delivery point, or an exception. Raises:
--   point_required            — no coordinates at all
--   invalid_point             — not a finite lng/lat, or null island
--   point_outside_service_area — no active village within the service radius
--
-- The null-island and swapped-coordinate cases are the ones that actually
-- happen: `lng` and `lat` the wrong way round for Umunnachi (6.90, 6.18) lands
-- about 100 km away, which the service-area check catches, and a dropped form
-- field gives 0,0 in the Gulf of Guinea.
create or replace function public.address__point(_lng double precision, _lat double precision)
returns geography(point, 4326)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_point geography(point, 4326);
  v_near  text;
  v_m     int;
begin
  if _lng is null or _lat is null then
    raise exception 'point_required' using errcode = 'P0001',
      detail = 'a saved address without a point still produces a delivery fee, for a place no runner can find';
  end if;
  if _lng <> _lng or _lat <> _lat                       -- NaN
     or _lng not between -180 and 180
     or _lat not between -90 and 90
     or (abs(_lng) < 0.0001 and abs(_lat) < 0.0001) then -- null island
    raise exception 'invalid_point' using errcode = 'P0001',
      detail = format('lng=%s lat=%s', _lng, _lat);
  end if;

  v_point := ST_SetSRID(ST_MakePoint(_lng, _lat), 4326)::geography;

  select v.name, round(ST_Distance(v.location, v_point))::int
    into v_near, v_m
    from public.villages v
   where v.active
   order by ST_Distance(v.location, v_point) asc
   limit 1;

  if v_near is null then
    raise exception 'point_outside_service_area' using errcode = 'P0001',
      detail = 'no active village is configured to measure against';
  end if;
  if v_m > public.address__service_radius_m() then
    raise exception 'point_outside_service_area' using errcode = 'P0001',
      detail = format('%s km from %s; Errand delivers within %s km of a village',
                      round(v_m / 1000.0, 1), v_near,
                      round(public.address__service_radius_m() / 1000.0, 1));
  end if;
  return v_point;
end;
$$;

-- Which village a point is in. Boundary first, then nearest active village,
-- which is exactly the order quote_order_pricing resolves in so an address and
-- its order price agree about where it is.
--
-- The client's own `village_id` is not an input. `pricing.surge_zones` is keyed
-- by village, so letting a client name its village lets a client pick a cheaper
-- multiplier. The picker anchors the pin on the village the customer chose, so
-- deriving it back from that pin gives the same answer without the hole.
create or replace function public.address__village(_point geography(point, 4326))
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
begin
  if _point is null then return null; end if;

  select v.id into v_id
    from public.villages v
   where v.active and v.boundary is not null and ST_Covers(v.boundary, _point)
   limit 1;
  if v_id is not null then return v_id; end if;

  select v.id into v_id
    from public.villages v
   where v.active
     and ST_DWithin(v.location, _point, public.address__service_radius_m())
   order by ST_Distance(v.location, _point) asc
   limit 1;
  return v_id;
end;
$$;

-- One address as the client sees it: the point split back into lng/lat,
-- because a geography column reaches PostgREST as WKB hex and no UI can use it.
create or replace function public.address__row(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'id',           a.id,
    'label',        a.label,
    'line1',        a.line1,
    'line2',        a.line2,
    'village_id',   a.village_id,
    'village_name', v.name,
    'lng',          ST_X(a.location::geometry),
    'lat',          ST_Y(a.location::geometry),
    'is_default',   a.is_default,
    'created_at',   a.created_at,
    'updated_at',   a.updated_at
  )
  from public.customer_addresses a
  left join public.villages v on v.id = a.village_id
  where a.id = _id;
$$;

-- Trim to null, and cap, so a pasted essay cannot become a rider's directions.
create or replace function public.address__text(_raw text, _max int)
returns text
language sql
immutable
security definer
set search_path = public
as $$ select nullif(left(btrim(coalesce(_raw, '')), _max), ''); $$;

-- Serialise every address write for one customer, for the length of the
-- transaction.
--
-- The partial unique index is the enforcement of one-default-per-customer and
-- it holds with or without this. What it cannot do on its own is make two
-- honest concurrent requests BOTH succeed: a first-time customer adding two
-- addresses from two tabs has each request read "no default yet", each write
-- one, and the index turns the second into a 23505 the customer did not
-- deserve. This lock makes them queue instead, so the loser reads the winner's
-- row and takes the right branch.
--
-- Keyed on the first 32 bits of the customer's uuid, which is random in a v4.
-- A collision between two different customers costs a moment of queueing and
-- nothing else, so there is no correctness claim resting on it.
create or replace function public.address__lock(_customer_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  select pg_advisory_xact_lock(20260912, ('x' || substr(_customer_id::text, 1, 8))::bit(32)::int);
$$;

-- ----------------------------------------------------------------------------
-- 4. Customer-callable RPCs
-- ----------------------------------------------------------------------------
-- All four resolve the caller from the JWT. None of them takes a customer id:
-- `customer_add_address(_customer_id => someone_else)` is not a mistake anyone
-- can make here because the argument does not exist.

create or replace function public.customer_addresses_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_customer uuid := public.customer__resolve();
  v_out      jsonb;
begin
  select coalesce(jsonb_agg(s.r order by s.r_is_default desc, s.r_created_at desc), '[]'::jsonb)
    into v_out
  from (
    select public.address__row(a.id) as r,
           a.is_default              as r_is_default,
           a.created_at              as r_created_at
      from public.customer_addresses a
     where a.customer_id = v_customer
  ) s;
  return v_out;
end;
$$;

comment on function public.customer_addresses_list() is
  'The caller''s saved addresses, default first then newest. lng/lat are split out of the geography point. Codes: forbidden, no_profile.';

-- The villages the address picker offers, with their centre points.
--
-- `villages` is public reference data and already has a public read policy, so
-- this is not about access — it is about the point. A geography column reaches
-- PostgREST as WKB hex, and the alternatives to this function are a view (which
-- does not launder function EXECUTE, and would need ST_X/ST_Y anyway) or
-- decoding WKB by hand in TypeScript, which is a byte-order assumption waiting
-- to be wrong on somebody's phone.
--
-- Every village centre is by definition inside the service area, so a pin
-- anchored on one always passes address__point. That is what makes "I do not
-- want to share my location" a supported answer rather than a dead end.
create or replace function public.customer_villages()
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',   v.id,
      'name', v.name,
      'lng',  ST_X(v.location::geometry),
      'lat',  ST_Y(v.location::geometry)
    ) order by v.name
  ), '[]'::jsonb)
  from public.villages v
  where v.active;
$$;

comment on function public.customer_villages() is
  'Active villages with their centre points, for the address picker. Public reference data — readable signed out, because a customer picking where to deliver before signing in is a reasonable thing to let them do.';

create or replace function public.customer_add_address(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer uuid := public.customer__resolve();
  v_label    text;
  v_line1    text;
  v_line2    text;
  v_point    geography(point, 4326);
  v_village  uuid;
  v_default  boolean;
  v_count    int;
  v_id       uuid;
  v_row      jsonb;
begin
  if _payload is null or jsonb_typeof(_payload) <> 'object' then
    raise exception 'payload_required' using errcode = 'P0001';
  end if;

  v_label := public.address__text(_payload ->> 'label', 40);
  v_line1 := public.address__text(_payload ->> 'line1', 120);
  v_line2 := public.address__text(_payload ->> 'line2', 120);

  if v_label is null then
    raise exception 'label_required' using errcode = 'P0001', detail = 'e.g. Home, Mama''s compound';
  end if;
  if v_line1 is null or length(v_line1) < 3 then
    raise exception 'line1_required' using errcode = 'P0001',
      detail = 'the landmark a rider will actually navigate by, e.g. "behind the primary school"';
  end if;

  v_point   := public.address__point((_payload ->> 'lng')::double precision,
                                     (_payload ->> 'lat')::double precision);
  v_village := public.address__village(v_point);

  -- Before deciding anything about the default, so two concurrent adds cannot
  -- both conclude "there is no default yet" and both write one.
  perform public.address__lock(v_customer);

  select count(*) into v_count from public.customer_addresses a where a.customer_id = v_customer;
  if v_count >= 20 then
    raise exception 'too_many_addresses' using errcode = 'P0001', detail = '20 saved addresses is the limit';
  end if;

  -- The first address is always the default: a customer with addresses and no
  -- default gets an empty "Deliver to" at checkout, which reads as a bug.
  v_default := coalesce((_payload ->> 'is_default')::boolean, false) or v_count = 0;

  if v_default then
    update public.customer_addresses
       set is_default = false
     where customer_id = v_customer and is_default;
  end if;

  insert into public.customer_addresses (customer_id, label, line1, line2, village_id, location, is_default)
  values (v_customer, v_label, v_line1, v_line2, v_village, v_point, v_default)
  returning id into v_id;

  v_row := public.address__row(v_id);
  perform public.customer__audit('address.added', 'customer_address', v_id, null, v_row);
  return v_row;
end;
$$;

comment on function public.customer_add_address(jsonb) is
  'Save a delivery address for the calling customer. Keys: label, line1, line2, lng, lat, is_default. village_id is derived from the point and ignored if sent. The first address is always the default. Codes: forbidden, no_profile, payload_required, label_required, line1_required, point_required, invalid_point, point_outside_service_area, too_many_addresses.';

create or replace function public.customer_update_address(_address_id uuid, _payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer uuid := public.customer__resolve();
  v_before   jsonb;
  v_row      public.customer_addresses%rowtype;
  v_label    text;
  v_line1    text;
  v_line2    text;
  v_point    geography(point, 4326);
  v_village  uuid;
  v_changed  text[] := array[]::text[];
  v_after    jsonb;
begin
  if _payload is null or jsonb_typeof(_payload) <> 'object' then
    raise exception 'payload_required' using errcode = 'P0001';
  end if;

  perform public.address__lock(v_customer);

  select * into v_row from public.customer_addresses a
   where a.id = _address_id and a.customer_id = v_customer
   for update;
  -- Not "forbidden": another customer's address is indistinguishable from one
  -- that does not exist, which is the answer that leaks nothing.
  if v_row.id is null then
    raise exception 'address_not_found' using errcode = 'P0001';
  end if;
  v_before := public.address__row(v_row.id);

  if _payload ? 'label' then
    v_label := public.address__text(_payload ->> 'label', 40);
    if v_label is null then
      raise exception 'label_required' using errcode = 'P0001';
    end if;
    update public.customer_addresses set label = v_label where id = v_row.id;
    v_changed := array_append(v_changed, 'label');
  end if;

  if _payload ? 'line1' then
    v_line1 := public.address__text(_payload ->> 'line1', 120);
    if v_line1 is null or length(v_line1) < 3 then
      raise exception 'line1_required' using errcode = 'P0001';
    end if;
    update public.customer_addresses set line1 = v_line1 where id = v_row.id;
    v_changed := array_append(v_changed, 'line1');
  end if;

  if _payload ? 'line2' then
    v_line2 := public.address__text(_payload ->> 'line2', 120);
    update public.customer_addresses set line2 = v_line2 where id = v_row.id;
    v_changed := array_append(v_changed, 'line2');
  end if;

  -- Moving the pin re-derives the village. Half-moving it does not: a payload
  -- with one of lng/lat is a bug in the caller, not a request to guess.
  if _payload ? 'lng' or _payload ? 'lat' then
    v_point   := public.address__point((_payload ->> 'lng')::double precision,
                                       (_payload ->> 'lat')::double precision);
    v_village := public.address__village(v_point);
    update public.customer_addresses
       set location = v_point, village_id = v_village
     where id = v_row.id;
    v_changed := array_append(v_changed, 'location');
  end if;

  if array_length(v_changed, 1) is null then
    raise exception 'nothing_to_update' using errcode = 'P0001';
  end if;

  v_after := public.address__row(v_row.id);
  perform public.customer__audit('address.updated', 'customer_address', v_row.id, v_before,
                                 v_after || jsonb_build_object('changed', to_jsonb(v_changed)));
  return v_after;
end;
$$;

comment on function public.customer_update_address(uuid, jsonb) is
  'Edit one of the caller''s addresses. Keys: label, line1, line2, lng+lat (both, together — moving the pin re-derives village_id). is_default is not settable here; use customer_set_default_address. Codes: forbidden, no_profile, payload_required, address_not_found, label_required, line1_required, point_required, invalid_point, point_outside_service_area, nothing_to_update.';

create or replace function public.customer_set_default_address(_address_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer uuid := public.customer__resolve();
  v_exists   uuid;
begin
  -- The partial unique index is what guarantees one default; this lock is what
  -- stops two honest concurrent requests from meeting it as an error.
  perform public.address__lock(v_customer);

  select a.id into v_exists from public.customer_addresses a
   where a.id = _address_id and a.customer_id = v_customer;
  if v_exists is null then
    raise exception 'address_not_found' using errcode = 'P0001';
  end if;

  -- Clear, then set. Never the other way round, and never both in one UPDATE:
  -- a non-deferrable unique index is checked row by row, so a single statement
  -- that swaps the flag can trip over itself depending on the row order it
  -- happens to visit.
  update public.customer_addresses
     set is_default = false
   where customer_id = v_customer and is_default and id <> _address_id;

  update public.customer_addresses
     set is_default = true
   where id = _address_id and not is_default;

  perform public.customer__audit('address.updated', 'customer_address', _address_id, null,
                                 jsonb_build_object('is_default', true));
  return public.address__row(_address_id);
end;
$$;

comment on function public.customer_set_default_address(uuid) is
  'Make one of the caller''s addresses the default, clearing the previous one in the same transaction. Codes: forbidden, no_profile, address_not_found.';

create or replace function public.customer_delete_address(_address_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer uuid := public.customer__resolve();
  v_before   jsonb;
  v_was_def  boolean;
  v_next     uuid;
begin
  perform public.address__lock(v_customer);

  select a.is_default into v_was_def from public.customer_addresses a
   where a.id = _address_id and a.customer_id = v_customer;
  if v_was_def is null then
    raise exception 'address_not_found' using errcode = 'P0001';
  end if;
  v_before := public.address__row(_address_id);

  -- Orders snapshot the address into orders.dropoff_* at placement, so deleting
  -- one never rewrites the history of a delivery that already happened.
  delete from public.customer_addresses where id = _address_id and customer_id = v_customer;

  -- Promote the newest survivor, so deleting the default does not leave the
  -- customer with addresses and nothing selected at checkout.
  if v_was_def then
    select a.id into v_next from public.customer_addresses a
     where a.customer_id = v_customer
     order by a.created_at desc limit 1;
    if v_next is not null then
      update public.customer_addresses set is_default = true where id = v_next;
    end if;
  end if;

  perform public.customer__audit('address.deleted', 'customer_address', _address_id, v_before,
                                 jsonb_build_object('promoted_default', v_next));
  return jsonb_build_object('deleted', true, 'id', _address_id, 'promoted_default', v_next);
end;
$$;

comment on function public.customer_delete_address(uuid) is
  'Delete one of the caller''s addresses. If it was the default, the newest remaining address becomes the default. Orders keep their own snapshot of the dropoff, so history is untouched. Codes: forbidden, no_profile, address_not_found.';

-- ----------------------------------------------------------------------------
-- 5. Grants
-- ----------------------------------------------------------------------------
-- A double underscore means "not for clients"; the revoke is what makes that
-- true rather than a naming convention.
--
-- `from public` is the load-bearing word. Postgres grants EXECUTE on every new
-- function to PUBLIC, and `authenticated` inherits it, so revoking from anon
-- and authenticated alone leaves every internal wide open — which is exactly
-- what scripts/qa/customer-addresses-access.sql case 11 caught on the first
-- run of this migration. Every other slice on this platform writes
-- `from public, anon, authenticated` for the same reason.
--
-- Revoking does NOT break the customer_* functions: they are security definer,
-- so inside them the database role is the owner, not the caller.

revoke all on function public.customer__resolve()                                from public, anon, authenticated;
revoke all on function public.customer__audit(text, text, uuid, jsonb, jsonb)    from public, anon, authenticated;
revoke all on function public.address__service_radius_m()                        from public, anon, authenticated;
revoke all on function public.address__point(double precision, double precision) from public, anon, authenticated;
revoke all on function public.address__village(geography)                        from public, anon, authenticated;
revoke all on function public.address__row(uuid)                                 from public, anon, authenticated;
revoke all on function public.address__text(text, int)                           from public, anon, authenticated;
revoke all on function public.address__lock(uuid)                                from public, anon, authenticated;

revoke all on function public.customer_addresses_list()                          from public, anon;
revoke all on function public.customer_villages()                                from public;
revoke all on function public.customer_add_address(jsonb)                        from public, anon;
revoke all on function public.customer_update_address(uuid, jsonb)               from public, anon;
revoke all on function public.customer_set_default_address(uuid)                 from public, anon;
revoke all on function public.customer_delete_address(uuid)                      from public, anon;

grant execute on function public.customer_addresses_list()                       to authenticated;
grant execute on function public.customer_villages()                             to anon, authenticated;
grant execute on function public.customer_add_address(jsonb)                     to authenticated;
grant execute on function public.customer_update_address(uuid, jsonb)            to authenticated;
grant execute on function public.customer_set_default_address(uuid)              to authenticated;
grant execute on function public.customer_delete_address(uuid)                   to authenticated;
