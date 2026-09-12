-- Order creation — the front door
-- ============================================================================
-- Ifeoma's slice of the checkout build. See docs/checkout-build/01-CONTRACT.md.
--
-- Before this file, Errand could not take an order from a customer. There is a
-- vendor app, a runner app, an admin console, a dispatch engine and a settled
-- money system, and no RPC anywhere in thirty-nine migrations that writes an
-- `orders` row. `orders` has read policies and deliberately no insert policy,
-- so every one of the 404 orders in the database was written by the seed or by
-- a QA script holding the service key.
--
-- `place_order` is that front door, and it is built on four rules:
--
--   1. THE CLIENT NEVER SENDS A PRICE. The payload carries {menu_item_id, qty};
--      unit prices are read from `menu_items` and the order is priced through
--      `quote_order_pricing`. Any `*_kobo` key anywhere in the payload other
--      than `tip_kobo` (and `errand.budget_kobo`, see §0) is refused outright.
--      A checkout that accepts a client total is a shop where customers set
--      what they pay, and no amount of UI validation closes that.
--
--   2. IDEMPOTENCY IS NOT OPTIONAL. `idempotency_key` is required, unique per
--      customer, and a repeat returns the existing order having written
--      nothing. Someone on a bad connection double-taps Pay.
--
--   3. AN ORDER NEVER REACHES A VENDOR BEFORE ITS MONEY IS REAL. A settled
--      payment moves the order to `vendor_pending` in the same transaction; a
--      redirect leaves it `created`. `created` has sat unused in `order_status`
--      since the first schema and `vendor_orders_queue` already filters it out
--      (20260908000001:471), so this costs no change to the vendor app.
--
--   4. ONE TRANSACTION. A plpgsql function is one transaction by construction.
--      If pricing, the price check or payment initiation fails, no order row
--      survives.
--
-- The three seams (contract §2.1) exist so that payment and the custom-errand
-- flow can be built without anyone editing `place_order`. That pattern is from
-- the money build and it is why eight agents could work on one money system at
-- once. Only Ifeoma edits `place_order`.
--
--   order__validate_cart  · seam 1 · Ifeoma        · real here
--   order__price          · seam 2 · Ifeoma/Adanna · real for vendor orders
--   order__take_payment   · seam 3 · Ekene         · stub here, see §7
--
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Settings (contract §4)
-- ----------------------------------------------------------------------------
-- `orders.min_basket_kobo` is deliberately NOT created. The contract's own
-- default for it is "reuse existing pricing.min_order_kobo", and that key
-- already exists as a per-category object that `quote_order_pricing` reads and
-- reports as `meets_minimum`. A second key holding the same policy would be a
-- second answer to one question, and the two would drift. The minimum basket
-- is enforced here from the quote. -- 07-LOG.md

insert into public.admin_settings (key, value, description, is_public) values
  ('orders.max_items_per_order', '40'::jsonb,
   'The most units one order may contain, counted as the sum of the quantities rather than the number of lines — forty lines of one is a shopping list, one line of forty is the abuse. A basket over this is refused at checkout with too_many_items.',
   false),
  ('orders.allow_scheduled', 'false'::jsonb,
   'Whether a customer may schedule an order for later. Ships off: nothing downstream — not dispatch, not the vendor queue, not the rider app — understands an order that should not be worked yet, so a scheduled order would simply be a late one. Checkout refuses a payload carrying scheduled_for while this is false.',
   true)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 1. The idempotency key lives on the order
-- ----------------------------------------------------------------------------
-- The platform's existing pattern for "never twice" is a unique
-- `idempotency_key` column on the row itself (wallet_transactions,
-- platform_ledger, runner_debt_ledger). An order follows it, so the key is
-- visible to anyone auditing the order rather than hidden in a side table.
--
-- Uniqueness is per customer, not global: two customers may genuinely generate
-- the same client-side key, and the contract scopes replay to "the same key AND
-- the same customer".

alter table public.orders
  add column if not exists idempotency_key text;

comment on column public.orders.idempotency_key is
  'The client-generated key that created this order through place_order. Unique per customer; a repeat returns this order untouched. Null on every order written before the checkout build.';

create unique index if not exists orders_customer_idempotency_uidx
  on public.orders (customer_id, idempotency_key)
  where idempotency_key is not null;

-- ----------------------------------------------------------------------------
-- 2. Audit (contract §5)
-- ----------------------------------------------------------------------------
-- audit_log with the caller as actor. `admin__audit` writes the same table but
-- is named for a console that is not the one placing orders; this one carries
-- the request's IP and user agent the way `vendor__audit` does, because a
-- checkout is exactly where a fraud question gets asked later.
--
-- Actions written here: order.placed · order.payment_initiated ·
-- order.payment_settled. (order.payment_failed is in the contract's list but
-- cannot be written from this transaction — see §9.)

create or replace function public.order__audit(
  _action      text,
  _entity_type text,
  _entity_id   uuid,
  _after       jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id  uuid;
  v_hdr jsonb;
  v_ip  inet;
  v_ua  text;
begin
  begin
    v_hdr := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_hdr := null;
  end;
  begin
    v_ip := nullif(trim(coalesce(split_part(v_hdr ->> 'x-forwarded-for', ',', 1),
                                 v_hdr ->> 'cf-connecting-ip')), '')::inet;
  exception when others then
    v_ip := null;
  end;
  v_ua := v_hdr ->> 'user-agent';

  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after, ip_address, user_agent)
  values (auth.uid(), _action, _entity_type, _entity_id, null, coalesce(_after, '{}'::jsonb), v_ip, left(v_ua, 512))
  returning id into v_id;
  return v_id;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. The client never sends a price
-- ----------------------------------------------------------------------------
-- A recursive scan of the whole payload, not a check of the keys we happen to
-- read. The difference matters: ignoring an unknown key is safe today and
-- becomes a silent acceptance the moment someone adds a field that reads it.
-- Refusing the payload outright means the client cannot even ask.
--
-- Two keys are allowed, and both are instructions rather than prices:
--   tip_kobo           — at the top level only. What the customer chooses to
--                        add; there is no server-side source for a gratuity.
--   errand.budget_kobo — a custom errand's spending cap ("buy me 5,000 naira of
--                        yam"). custom_errand_details.budget_kobo is NOT NULL
--                        and has no server source either. Raised with the
--                        supervisor and Adanna in 05-REQUESTS.md; until it is
--                        ruled on, the allowance is exactly this one path and
--                        nothing else.
--
-- Returns the dotted path of the first offending key, or null when clean.

create or replace function public.order__scan_client_prices(_node jsonb, _path text default '')
returns text
language plpgsql
immutable
security definer
set search_path = public
as $fn$
declare
  v_key   text;
  v_val   jsonb;
  v_here  text;
  v_found text;
begin
  if _node is null then
    return null;
  end if;

  if jsonb_typeof(_node) = 'object' then
    for v_key, v_val in select key, value from jsonb_each(_node) loop
      v_here := case when _path = '' then v_key else _path || '.' || v_key end;
      if v_key like '%kobo'
         and not (v_here = 'tip_kobo' or v_here = 'errand.budget_kobo') then
        return v_here;
      end if;
      v_found := public.order__scan_client_prices(v_val, v_here);
      if v_found is not null then
        return v_found;
      end if;
    end loop;
  elsif jsonb_typeof(_node) = 'array' then
    for v_val in select value from jsonb_array_elements(_node) loop
      v_found := public.order__scan_client_prices(v_val, _path || '[]');
      if v_found is not null then
        return v_found;
      end if;
    end loop;
  end if;

  return null;
end;
$fn$;

comment on function public.order__scan_client_prices(jsonb, text) is
  'Walks a place_order payload and returns the dotted path of the first *_kobo key that is not tip_kobo or errand.budget_kobo, or null when the payload carries no client-supplied money. Contract §2.';

-- ----------------------------------------------------------------------------
-- 4. Where the order is going
-- ----------------------------------------------------------------------------
-- Either a saved address (Nneka's `customer_addresses`, migration
-- 20260912000003) or four literal fields. That table does not exist yet at this
-- migration's number and this file must not depend on anything above it, so the
-- saved-address branch is resolved through `to_regclass` and dynamic SQL: no
-- dependency, no broken push, and it starts working the moment Nneka lands
-- without a line changing here.
--
-- The address is matched on `customer_id = _customer_id` as well as its id, so
-- one customer cannot deliver an order to another customer's saved address by
-- guessing a uuid.

create or replace function public.order__resolve_dropoff(_customer_id uuid, _dropoff jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_addr_id uuid;
  v_row     jsonb;
  v_lng     numeric;
  v_lat     numeric;
  v_line1   text;
begin
  if _dropoff is null or jsonb_typeof(_dropoff) <> 'object' then
    raise exception 'dropoff_required' using errcode = 'P0001',
      detail = 'payload.dropoff is missing',
      hint   = 'Send either { "address_id": uuid } or { "line1", "lng", "lat" }.';
  end if;

  -- a saved address ----------------------------------------------------------
  if nullif(trim(coalesce(_dropoff ->> 'address_id', '')), '') is not null then
    begin
      v_addr_id := (_dropoff ->> 'address_id')::uuid;
    exception when others then
      raise exception 'bad_address_id' using errcode = 'P0001',
        detail = _dropoff ->> 'address_id';
    end;

    if to_regclass('public.customer_addresses') is null then
      raise exception 'addresses_not_available' using errcode = 'P0001',
        detail = 'public.customer_addresses does not exist yet',
        hint   = 'Saved addresses land in migration 20260912000003 (Nneka). Send line1/lng/lat until then.';
    end if;

    execute $q$
      select jsonb_build_object(
               'lng',        ST_X(a.location::geometry),
               'lat',        ST_Y(a.location::geometry),
               'line1',      a.line1,
               'line2',      a.line2,
               'label',      a.label,
               'village_id', a.village_id,
               'address_id', a.id)
        from public.customer_addresses a
       where a.id = $1 and a.customer_id = $2
    $q$
    into v_row using v_addr_id, _customer_id;

    if v_row is null then
      raise exception 'address_not_found' using errcode = 'P0001',
        detail = v_addr_id::text,
        hint   = 'That address does not exist, or it belongs to another customer.';
    end if;

    return v_row;
  end if;

  -- four literal fields ------------------------------------------------------
  v_line1 := nullif(trim(coalesce(_dropoff ->> 'line1', '')), '');
  if v_line1 is null then
    raise exception 'dropoff_line1_required' using errcode = 'P0001',
      hint = 'A rider has to be told where to knock. orders.dropoff_address_line1 is NOT NULL.';
  end if;

  begin
    v_lng := (_dropoff ->> 'lng')::numeric;
    v_lat := (_dropoff ->> 'lat')::numeric;
  exception when others then
    v_lng := null; v_lat := null;
  end;

  if v_lng is null or v_lat is null then
    raise exception 'dropoff_point_required' using errcode = 'P0001',
      hint = 'The delivery fee is measured with PostGIS from the vendor to this point, so it cannot be guessed.';
  end if;

  if v_lat < -90 or v_lat > 90 or v_lng < -180 or v_lng > 180 then
    raise exception 'dropoff_point_out_of_range' using errcode = 'P0001',
      detail = format('lng %s, lat %s', v_lng, v_lat);
  end if;

  return jsonb_build_object(
    'lng',        v_lng,
    'lat',        v_lat,
    'line1',      v_line1,
    'line2',      nullif(trim(coalesce(_dropoff ->> 'line2', '')), ''),
    'label',      nullif(trim(coalesce(_dropoff ->> 'label', '')), ''),
    'village_id', nullif(trim(coalesce(_dropoff ->> 'village_id', '')), '')::uuid,
    'address_id', null);
end;
$fn$;

comment on function public.order__resolve_dropoff(uuid, jsonb) is
  'Turns a place_order dropoff block into { lng, lat, line1, line2, label, village_id, address_id }. A saved address is read through dynamic SQL guarded by to_regclass, so this file carries no dependency on 20260912000003, and is matched on the caller''s own customer_id. Codes: dropoff_required, bad_address_id, addresses_not_available, address_not_found, dropoff_line1_required, dropoff_point_required, dropoff_point_out_of_range.';

-- ----------------------------------------------------------------------------
-- 5. SEAM 1 — order__validate_cart (contract §2.1)
-- ----------------------------------------------------------------------------
-- Validates the cart and returns the normalised lines with unit prices read
-- from the database. The client's job is to say which item and how many; every
-- figure in the result comes from `menu_items`.
--
-- Refuses: an empty cart, a malformed line, a quantity that is not a positive
-- integer, an item that does not exist, an item belonging to another vendor, an
-- unavailable item, a basket over `orders.max_items_per_order` units, and a
-- basket under the vendor's own minimum. The platform's category floor is the
-- stricter of the two and is applied in seam 2, where the quote reports it.

create or replace function public.order__validate_cart(_vendor_id uuid, _items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_vendor  public.vendors%rowtype;
  v_el      jsonb;
  v_id      uuid;
  v_qty     int;
  v_note    text;
  v_item    public.menu_items%rowtype;
  v_lines   jsonb := '[]'::jsonb;
  v_sub     bigint := 0;
  v_units   bigint := 0;
  v_count   int := 0;
  v_max     int := greatest(round(public.pricing__setting_num('orders.max_items_per_order', 40))::int, 1);
  v_pos     int := 0;
begin
  if _vendor_id is null then
    raise exception 'vendor_required' using errcode = 'P0001',
      hint = 'A vendor order needs a vendor. Custom errands do not come through this seam.';
  end if;

  select * into v_vendor from public.vendors where id = _vendor_id;
  if v_vendor.id is null then
    raise exception 'vendor_not_found' using errcode = 'P0001', detail = _vendor_id::text;
  end if;
  if v_vendor.status <> 'open' then
    raise exception 'vendor_not_open' using errcode = 'P0001',
      detail = v_vendor.status::text,
      hint   = format('%s is %s and is not taking orders.', v_vendor.name, v_vendor.status);
  end if;

  if _items is null or jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) = 0 then
    raise exception 'empty_cart' using errcode = 'P0001',
      hint = 'payload.items must be a non-empty array of { menu_item_id, qty }.';
  end if;

  for v_el in select value from jsonb_array_elements(_items) loop
    v_pos := v_pos + 1;

    if jsonb_typeof(v_el) <> 'object' then
      raise exception 'bad_cart_line' using errcode = 'P0001',
        detail = format('items[%s] is not an object', v_pos);
    end if;

    begin
      v_id := (v_el ->> 'menu_item_id')::uuid;
    exception when others then
      v_id := null;
    end;
    if v_id is null then
      raise exception 'bad_cart_line' using errcode = 'P0001',
        detail = format('items[%s].menu_item_id is missing or is not a uuid', v_pos);
    end if;

    -- a quantity must be a whole number, and "2.9" must not quietly become 2
    if (v_el ->> 'qty') !~ '^[0-9]+$' then
      raise exception 'bad_quantity' using errcode = 'P0001',
        detail = format('items[%s].qty = %s', v_pos, coalesce(v_el ->> 'qty', 'null')),
        hint   = 'A quantity is a whole number of one or more.';
    end if;
    v_qty := (v_el ->> 'qty')::int;
    if v_qty < 1 then
      raise exception 'bad_quantity' using errcode = 'P0001',
        detail = format('items[%s].qty = %s', v_pos, v_qty);
    end if;

    v_note := left(nullif(trim(coalesce(v_el ->> 'note', '')), ''), 280);

    select * into v_item from public.menu_items where id = v_id;
    if v_item.id is null then
      raise exception 'item_not_found' using errcode = 'P0001', detail = v_id::text;
    end if;
    if v_item.vendor_id <> _vendor_id then
      raise exception 'item_wrong_vendor' using errcode = 'P0001',
        detail = format('%s (%s) belongs to vendor %s, not %s', v_item.name, v_item.id, v_item.vendor_id, _vendor_id),
        hint   = 'One order, one vendor. A cart spanning two stalls is two orders.';
    end if;
    if not v_item.is_available then
      raise exception 'item_not_available' using errcode = 'P0001',
        detail = v_item.name,
        hint   = format('%s has been taken off the menu.', v_item.name);
    end if;

    v_units := v_units + v_qty;
    v_count := v_count + 1;
    v_sub   := v_sub + (v_item.price_kobo * v_qty);

    v_lines := v_lines || jsonb_build_object(
      'menu_item_id',    v_item.id,
      'source_type',     'menu_item',
      'source_id',       v_item.id,
      'name',            v_item.name,
      'section',         v_item.section::text,
      'unit',            null,
      'qty',             v_qty,
      'unit_price_kobo', v_item.price_kobo,
      'line_total_kobo', v_item.price_kobo * v_qty,
      'note',            v_note);
  end loop;

  if v_units > v_max then
    raise exception 'too_many_items' using errcode = 'P0001',
      detail = format('%s units, the cap is %s', v_units, v_max),
      hint   = 'orders.max_items_per_order counts units, not lines.';
  end if;

  if v_sub < coalesce(v_vendor.min_order_kobo, 0) then
    raise exception 'below_minimum_basket' using errcode = 'P0001',
      detail = format('subtotal %s, %s''s minimum %s', v_sub, v_vendor.name, v_vendor.min_order_kobo),
      hint   = 'Add a little more to the basket.';
  end if;

  return jsonb_build_object(
    'vendor_id',     v_vendor.id,
    'vendor_name',   v_vendor.name,
    'lines',         v_lines,
    'lines_count',   v_count,
    'units',         v_units,
    'subtotal_kobo', v_sub);
end;
$fn$;

comment on function public.order__validate_cart(uuid, jsonb) is
  'Seam 1 (contract §2.1, Ifeoma). Validates a cart against the database and returns { vendor_id, lines, lines_count, units, subtotal_kobo } with every price read from menu_items. Codes: vendor_required, vendor_not_found, vendor_not_open, empty_cart, bad_cart_line, bad_quantity, item_not_found, item_wrong_vendor, item_not_available, too_many_items, below_minimum_basket.';

-- ----------------------------------------------------------------------------
-- 6. SEAM 2 — order__price (contract §2.1)
-- ----------------------------------------------------------------------------
-- Vendor orders delegate to `quote_order_pricing`, which until now had no
-- consumer anywhere in the platform. Custom errands raise; ADANNA replaces the
-- BODY of this function in 20260912000006 with one that can price an errand.
--
-- ADANNA, three things this function's caller relies on:
--   * `total_kobo` here EXCLUDES the tip. place_order adds it, and cross-checks
--     that your total equals subtotal + delivery + service before it writes a
--     row — so a total that includes the tip raises price_mismatch rather than
--     overcharging somebody.
--   * `_payload -> 'dropoff'` always carries resolved numeric `lng`/`lat`.
--     place_order resolves a saved `address_id` before calling you.
--   * `_lines` is seam 1's whole result object. An array is accepted too.

create or replace function public.order__price(_payload jsonb, _lines jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_type      text := coalesce(nullif(_payload ->> 'type', ''), 'vendor_order');
  v_vendor_id uuid;
  v_lines     jsonb;
  v_sub       bigint;
  v_point     geography(point, 4326);
  v_village   uuid;
  v_quote     jsonb;
begin
  if v_type <> 'vendor_order' then
    raise exception 'custom_errand_pricing_not_implemented' using errcode = 'P0001',
      detail = v_type,
      hint   = 'Seam 2 prices vendor orders. Adanna replaces the body of order__price in 20260912000006 to price a custom errand.';
  end if;

  begin
    v_vendor_id := (_payload ->> 'vendor_id')::uuid;
  exception when others then
    v_vendor_id := null;
  end;

  v_lines := case when jsonb_typeof(_lines) = 'array' then _lines else coalesce(_lines -> 'lines', '[]'::jsonb) end;

  if jsonb_typeof(_lines) = 'object' and (_lines ? 'subtotal_kobo') then
    v_sub := (_lines ->> 'subtotal_kobo')::bigint;
  else
    select coalesce(sum((l ->> 'line_total_kobo')::bigint), 0) into v_sub
      from jsonb_array_elements(v_lines) l;
  end if;

  v_point := ST_SetSRID(ST_MakePoint((_payload #>> '{dropoff,lng}')::double precision,
                                     (_payload #>> '{dropoff,lat}')::double precision), 4326)::geography;
  v_village := nullif(_payload #>> '{dropoff,village_id}', '')::uuid;

  v_quote := public.quote_order_pricing(v_vendor_id, v_point, v_sub, v_village, now());

  -- The platform's category floor is the stricter of the two minimums and only
  -- the quote knows it. Seam 1 has already applied the vendor's own.
  if not coalesce((v_quote ->> 'meets_minimum')::boolean, true) then
    raise exception 'below_minimum_basket' using errcode = 'P0001',
      detail = format('subtotal %s, minimum %s (%s)',
                      v_quote ->> 'subtotal_kobo', v_quote ->> 'min_order_kobo',
                      v_quote #>> '{breakdown,min_order_source}'),
      hint   = 'Add a little more to the basket.';
  end if;

  return jsonb_build_object(
    'subtotal_kobo',     (v_quote ->> 'subtotal_kobo')::bigint,
    'delivery_fee_kobo', (v_quote ->> 'delivery_fee_kobo')::bigint,
    'runner_fee_kobo',   (v_quote ->> 'runner_fee_kobo')::bigint,
    'service_fee_kobo',  (v_quote ->> 'service_fee_kobo')::bigint,
    'total_kobo',        (v_quote ->> 'total_kobo')::bigint,   -- excludes the tip
    'distance_meters',   (v_quote ->> 'distance_meters')::int,
    'village_id',        nullif(v_quote #>> '{breakdown,village_id}', '')::uuid,
    'min_order_kobo',    (v_quote ->> 'min_order_kobo')::bigint,
    'breakdown',         coalesce(v_quote -> 'breakdown', '{}'::jsonb)
                         || jsonb_build_object('priced_by', 'quote_order_pricing',
                                               'quoted_at', v_quote -> 'quoted_at'));
end;
$fn$;

comment on function public.order__price(jsonb, jsonb) is
  'Seam 2 (contract §2.1). Vendor orders delegate to quote_order_pricing; total_kobo EXCLUDES the tip, which place_order adds. Adanna replaces the body for custom errands in 20260912000006. Codes: custom_errand_pricing_not_implemented, below_minimum_basket, plus quote_order_pricing''s own.';

-- ----------------------------------------------------------------------------
-- 7. SEAM 3 — order__take_payment (contract §2.1) — STUB, EKENE OWNS THE BODY
-- ----------------------------------------------------------------------------
-- EKENE: replace the BODY only, with `create or replace function` in your own
-- migration (20260912000004). Do not change the signature and do not edit
-- place_order — it already does everything the four states need:
--
--   settled  -> the order moves to 'vendor_pending' in this same transaction,
--               the vendor is notified and order.payment_settled is audited.
--   redirect -> the order stays 'created', invisible to the vendor queue, and
--               order.payment_initiated is audited. Return authorization_url
--               and reference; both are handed straight back to the client.
--   pending  -> treated exactly as redirect minus the url.
--   failed   -> place_order raises payment_failed and the whole transaction is
--               discarded, order row included (contract §2: "If payment
--               initiation fails, no order row survives"). Which means you
--               CANNOT record a failed attempt from inside this call — the row
--               would roll back with everything else. See 06-FINDINGS.md.
--
-- `_idem` is the customer's own idempotency key for the order. Use it as the
-- idempotency_key on whatever money row you write, and a retried settlement is
-- a no-op rather than a double debit.
--
-- Returning 'pending' is not a placeholder standing in for something that
-- exists — no payment method is wired at this migration, and 'pending' is the
-- honest description of that. An order placed against this stub is 'created',
-- unpaid, and correctly invisible to the vendor.

create or replace function public.order__take_payment(
  _order_id    uuid,
  _method      public.payment_method,
  _amount_kobo bigint,
  _idem        text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
begin
  return jsonb_build_object(
    'state',             'pending',
    'authorization_url', null,
    'reference',         null,
    'intent_id',         null,
    'stub',              true,
    'owner',             'ekene',
    'method',            _method::text,
    'amount_kobo',       _amount_kobo);
end;
$fn$;

comment on function public.order__take_payment(uuid, public.payment_method, bigint, text) is
  'Seam 3 (contract §2.1). STUB — Ekene implements the body in 20260912000004. Returns { state: settled|redirect|pending|failed, authorization_url, reference, intent_id }. settled moves the order to vendor_pending inside place_order''s transaction; failed discards the whole order.';

-- ----------------------------------------------------------------------------
-- 8. order__price_check (contract §2.2) and its admin wrapper
-- ----------------------------------------------------------------------------
-- The build's invariant, made checkable: a customer is charged exactly what the
-- server priced. Runs inside place_order before payment is taken, and stands
-- alone so an order can be audited long afterwards.
--
-- NOTE ON A CONTRACT SLIP: §2.2 names `order_items.line_total_kobo`. That column
-- does not exist and never has — the column is `order_items.subtotal_kobo`
-- (20260905000007:110). The arithmetic is the contract's; the column name is
-- the database's. Raised in 05-REQUESTS.md and 06-FINDINGS.md. The seams speak
-- the contract's vocabulary (`line_total_kobo` in seam 1's jsonb) and this
-- function maps it onto the real column at the one place it is written.

create or replace function public.order__price_check(_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_o     public.orders%rowtype;
  v_items bigint;
  v_rows  int;
  v_sum   bigint;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  select count(*), coalesce(sum(i.subtotal_kobo), 0)
    into v_rows, v_items
    from public.order_items i where i.order_id = _order_id;

  v_sum := v_o.subtotal_kobo + v_o.delivery_fee_kobo + v_o.service_fee_kobo + v_o.tip_kobo;

  -- A custom errand has no menu lines. Zero rows summing to zero against a
  -- non-zero subtotal is the errand's budget, not a mismatch.
  if v_o.type = 'vendor_order' and v_items <> v_o.subtotal_kobo then
    raise exception 'price_mismatch' using errcode = 'P0001',
      detail = format(
        'order %s (%s): sum(order_items.subtotal_kobo) %s <> orders.subtotal_kobo %s over %s line(s)',
        v_o.ref, _order_id, v_items, v_o.subtotal_kobo, v_rows),
      hint = 'The order that reaches the vendor must be the order the customer saw.';
  end if;

  if v_sum <> v_o.total_kobo then
    raise exception 'price_mismatch' using errcode = 'P0001',
      detail = format(
        'order %s (%s): subtotal %s + delivery %s + service %s + tip %s = %s <> total_kobo %s (drift %s)',
        v_o.ref, _order_id, v_o.subtotal_kobo, v_o.delivery_fee_kobo, v_o.service_fee_kobo,
        v_o.tip_kobo, v_sum, v_o.total_kobo, v_o.total_kobo - v_sum),
      hint = 'A customer is charged exactly what the server priced.';
  end if;

  return jsonb_build_object(
    'balanced',          true,
    'order_id',          _order_id,
    'ref',               v_o.ref,
    'type',              v_o.type::text,
    'status',            v_o.status::text,
    'lines',             v_rows,
    'items_sum_kobo',    v_items,
    'subtotal_kobo',     v_o.subtotal_kobo,
    'delivery_fee_kobo', v_o.delivery_fee_kobo,
    'service_fee_kobo',  v_o.service_fee_kobo,
    'tip_kobo',          v_o.tip_kobo,
    'total_kobo',        v_o.total_kobo,
    'runner_fee_kobo',   v_o.runner_fee_kobo);
end;
$fn$;

comment on function public.order__price_check(uuid) is
  'Contract §2.2. Raises price_mismatch, naming every component, when sum(order_items.subtotal_kobo) <> orders.subtotal_kobo or subtotal + delivery + service + tip <> total_kobo. Called last inside place_order and callable standalone to audit any order. Internal: admins reach it through admin_order_price_check.';

-- A view does not launder EXECUTE and neither does a revoke fix itself by being
-- granted away (02-GUIDELINES.md). `order__price_check` stays internal; admins
-- audit an order through a gated wrapper, which needs its own guard because
-- `security definer` changes the database role, not the JWT.
create or replace function public.admin_order_price_check(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_result jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  begin
    v_result := public.order__price_check(_order_id);
  exception when others then
    -- An audit surface reports an imbalance; it does not fall over on one.
    perform public.order__audit('order.price_mismatch', 'order', _order_id,
                                jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm));
    return jsonb_build_object('balanced', false, 'order_id', _order_id,
                              'error', sqlerrm, 'sqlstate', sqlstate);
  end;

  return v_result;
end;
$fn$;

comment on function public.admin_order_price_check(uuid) is
  'Audit one order''s pricing from the admin console. Same arithmetic as order__price_check, but reports an imbalance (and audits it) instead of raising. Admin only.';

-- ----------------------------------------------------------------------------
-- 9. What the payment looks like from outside
-- ----------------------------------------------------------------------------
-- Rebuilt from the database rather than cached, so an idempotent replay answers
-- with the truth as it stands now and not with a stale copy of the first reply.
-- That matters for the case the replay exists for: a customer double-taps Pay,
-- and the second tap must hand them the same checkout url the first one did.

create or replace function public.order__payment_view(_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_o     public.orders%rowtype;
  v_pi    public.payment_intents%rowtype;
  v_state text;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    return jsonb_build_object('state', 'pending');
  end if;

  select * into v_pi
    from public.payment_intents p
   where p.order_id = _order_id
   order by p.created_at desc
   limit 1;

  v_state := case
    when v_o.status <> 'created'                                             then 'settled'
    when v_pi.status in ('captured', 'settled', 'authorized')                then 'settled'
    when v_pi.status = 'failed'                                              then 'failed'
    when v_pi.hosted_checkout_url is not null                                then 'redirect'
    else 'pending'
  end;

  return jsonb_build_object(
    'state',             v_state,
    'authorization_url', v_pi.hosted_checkout_url,
    'reference',         v_pi.external_ref,
    'intent_id',         v_pi.id,
    'method',            v_o.payment_method::text);
end;
$fn$;

comment on function public.order__payment_view(uuid) is
  'The payment block of a place_order response, rebuilt from orders.status and the order''s latest payment_intent. Used on an idempotent replay so the second tap of Pay gets the same checkout url as the first.';

-- The response, one shape, built once and used by both the fresh path and the
-- replay so the two can never drift apart.
create or replace function public.order__response(_order_id uuid, _payment jsonb, _replayed boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_o public.orders%rowtype;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  return jsonb_build_object(
    'order_id',          v_o.id,
    'ref',               v_o.ref,
    'status',            v_o.status::text,
    'currency',          v_o.currency::text,
    'subtotal_kobo',     v_o.subtotal_kobo,
    'delivery_fee_kobo', v_o.delivery_fee_kobo,
    'service_fee_kobo',  v_o.service_fee_kobo,
    'tip_kobo',          v_o.tip_kobo,
    'total_kobo',        v_o.total_kobo,
    'payment',           coalesce(_payment, public.order__payment_view(_order_id)),
    'replayed',          coalesce(_replayed, false));
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 10. Everything place_order does before it writes a row
-- ----------------------------------------------------------------------------
-- Split out because `customer_price_cart` (§12) has to do exactly the same work
-- and get exactly the same numbers. One function, one answer: the price the
-- checkout page shows is the price place_order is about to charge, because it
-- is literally the same call.

create or replace function public.order__prepare(_customer_id uuid, _payload jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_bad     text;
  v_type    text;
  v_method  text;
  v_tip     bigint;
  v_vendor  uuid;
  v_drop    jsonb;
  v_cart    jsonb;
  v_priced  jsonb;
  v_sub     bigint;
  v_del     bigint;
  v_svc     bigint;
  v_total   bigint;
begin
  if jsonb_typeof(_payload) <> 'object' then
    raise exception 'bad_payload' using errcode = 'P0001',
      hint = 'place_order takes one jsonb object. See contract §2.';
  end if;

  -- 1. the client never sends a price ---------------------------------------
  v_bad := public.order__scan_client_prices(_payload);
  if v_bad is not null then
    raise exception 'client_price_forbidden' using errcode = 'P0001',
      detail = v_bad,
      hint   = 'The cart is priced on the server. Send { menu_item_id, qty }; the only money a client may name is tip_kobo.';
  end if;

  -- 2. type ------------------------------------------------------------------
  v_type := coalesce(nullif(trim(_payload ->> 'type'), ''), 'vendor_order');
  if v_type not in ('vendor_order', 'custom_errand') then
    raise exception 'unknown_order_type' using errcode = 'P0001',
      detail = v_type,
      hint   = 'vendor_order or custom_errand. A diaspora order is not placed through this RPC.';
  end if;

  -- 3. scheduling, which nothing downstream understands yet -------------------
  if nullif(trim(coalesce(_payload ->> 'scheduled_for', '')), '') is not null
     and not public.pricing__setting_bool('orders.allow_scheduled', false) then
    raise exception 'scheduled_orders_disabled' using errcode = 'P0001',
      hint = 'orders.allow_scheduled is off. Nothing downstream knows how to hold an order back, so a scheduled one would just be late.';
  end if;

  -- 4. the tip — the one price a client may name ------------------------------
  if _payload ? 'tip_kobo' and jsonb_typeof(_payload -> 'tip_kobo') <> 'null' then
    if (_payload ->> 'tip_kobo') !~ '^[0-9]+$' then
      raise exception 'bad_tip' using errcode = 'P0001',
        detail = coalesce(_payload ->> 'tip_kobo', 'null'),
        hint   = 'tip_kobo is a whole number of kobo, zero or more.';
    end if;
    v_tip := (_payload ->> 'tip_kobo')::bigint;
  else
    v_tip := 0;
  end if;
  if v_tip > 100000000 then   -- one million naira of gratitude is a typo
    raise exception 'bad_tip' using errcode = 'P0001', detail = v_tip::text,
      hint = 'That tip is larger than any order on this platform. Check the units — tip_kobo is kobo, not naira.';
  end if;

  -- 5. how it is being paid for ----------------------------------------------
  v_method := coalesce(nullif(trim(_payload ->> 'payment_method'), ''), 'wallet');
  if v_method not in ('wallet', 'card', 'transfer', 'cash') then
    raise exception 'bad_payment_method' using errcode = 'P0001', detail = v_method;
  end if;
  -- The orders trigger refuses a cash row anyway (20260911000005), but it would
  -- refuse it after the cart had been priced and with a message written for a
  -- seed script. Say it here, where a customer is standing.
  if v_method = 'cash' and not public.debt__cash_enabled() then
    raise exception 'cash_disabled' using errcode = 'P0001',
      detail = 'runner.cash_enabled is false',
      hint   = 'Cash on delivery is switched off. Checkout should not be offering it.';
  end if;

  -- 6. where it is going ------------------------------------------------------
  v_drop := public.order__resolve_dropoff(_customer_id, _payload -> 'dropoff');

  -- 7. the cart ---------------------------------------------------------------
  if v_type = 'vendor_order' then
    begin
      v_vendor := (_payload ->> 'vendor_id')::uuid;
    exception when others then
      v_vendor := null;
    end;
    if v_vendor is null then
      raise exception 'vendor_required' using errcode = 'P0001',
        hint = 'A vendor order needs vendor_id.';
    end if;
    v_cart := public.order__validate_cart(v_vendor, _payload -> 'items');
  else
    v_cart := jsonb_build_object('vendor_id', null, 'lines', '[]'::jsonb,
                                 'lines_count', 0, 'units', 0, 'subtotal_kobo', 0);
  end if;

  -- 8. the price --------------------------------------------------------------
  -- Seam 2 always sees a resolved dropoff and the normalised type, whoever owns
  -- its body.
  v_priced := public.order__price(
    _payload || jsonb_build_object('type', v_type, 'dropoff', v_drop),
    v_cart);

  v_sub := (v_priced ->> 'subtotal_kobo')::bigint;
  v_del := (v_priced ->> 'delivery_fee_kobo')::bigint;
  v_svc := (v_priced ->> 'service_fee_kobo')::bigint;

  -- Seam 2's own total is cross-checked rather than trusted: it is the one part
  -- of this path somebody else replaces, and a body that folded the tip into its
  -- total would otherwise overcharge silently.
  if (v_priced ->> 'total_kobo')::bigint <> v_sub + v_del + v_svc then
    raise exception 'price_mismatch' using errcode = 'P0001',
      detail = format('order__price returned total_kobo %s but subtotal %s + delivery %s + service %s = %s',
                      v_priced ->> 'total_kobo', v_sub, v_del, v_svc, v_sub + v_del + v_svc),
      hint = 'Seam 2 returns the total EXCLUDING the tip; place_order adds it.';
  end if;

  -- A vendor order's lines must add up to the subtotal being charged, before
  -- any of it is written down.
  if v_type = 'vendor_order' and (v_cart ->> 'subtotal_kobo')::bigint <> v_sub then
    raise exception 'price_mismatch' using errcode = 'P0001',
      detail = format('cart subtotal %s <> priced subtotal %s', v_cart ->> 'subtotal_kobo', v_sub);
  end if;

  v_total := v_sub + v_del + v_svc + v_tip;

  return jsonb_build_object(
    'type',              v_type,
    'vendor_id',         v_vendor,
    'payment_method',    v_method,
    'tip_kobo',          v_tip,
    'dropoff',           v_drop,
    'cart',              v_cart,
    'priced',            v_priced,
    'subtotal_kobo',     v_sub,
    'delivery_fee_kobo', v_del,
    'service_fee_kobo',  v_svc,
    'runner_fee_kobo',   coalesce((v_priced ->> 'runner_fee_kobo')::bigint, v_del),
    'distance_meters',   (v_priced ->> 'distance_meters')::int,
    'village_id',        coalesce(nullif(v_priced ->> 'village_id', ''), v_drop ->> 'village_id'),
    'total_kobo',        v_total);
end;
$fn$;

comment on function public.order__prepare(uuid, jsonb) is
  'Everything place_order does before it writes a row: refuse client prices, validate the payload, resolve the dropoff, run seam 1 and seam 2, cross-check seam 2''s total and add the tip. Writes nothing, so customer_price_cart can call it to show the customer exactly what they are about to be charged.';

-- ----------------------------------------------------------------------------
-- 11. place_order (contract §2) — THE FRONT DOOR
-- ----------------------------------------------------------------------------
-- ONLY IFEOMA EDITS THIS FUNCTION. Everything another slice needs to change is
-- behind a seam: payment in order__take_payment (Ekene), custom-errand pricing
-- in order__price (Adanna), saved addresses resolved dynamically (Nneka).

create or replace function public.place_order(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_uid      uuid := auth.uid();
  v_idem     text;
  v_prep     jsonb;
  v_existing public.orders%rowtype;
  v_order    public.orders%rowtype;
  v_vendor   public.vendors%rowtype;
  v_drop     jsonb;
  v_cart     jsonb;
  v_pay      jsonb;
  v_state    text;
  v_type     public.order_type;
  v_method   public.payment_method;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501',
      hint = 'place_order resolves the customer from the JWT. It never takes a customer id.';
  end if;

  -- 1. idempotency ------------------------------------------------------------
  v_idem := nullif(trim(coalesce(_payload ->> 'idempotency_key', '')), '');
  if v_idem is null then
    raise exception 'idempotency_key_required' using errcode = 'P0001',
      hint = 'Generate one per checkout attempt and send the same one on every retry. Two orders from one double-tap is a real bug with real money.';
  end if;
  if length(v_idem) > 200 then
    raise exception 'idempotency_key_too_long' using errcode = 'P0001', detail = length(v_idem)::text;
  end if;

  -- Two taps a few milliseconds apart would both find no existing order and both
  -- insert; the unique index would then fail the second with a 23505 the customer
  -- has no use for. This lock makes the second tap wait for the first and take
  -- the replay path. The index stays as the structural guarantee underneath.
  perform pg_advisory_xact_lock(hashtextextended('place_order:' || v_uid::text || ':' || v_idem, 0));

  select * into v_existing
    from public.orders
   where customer_id = v_uid and idempotency_key = v_idem;

  if found then
    -- Untouched: nothing is written on this path, not even an audit row.
    return public.order__response(v_existing.id, null, true);
  end if;

  -- 2. validate and price, writing nothing yet --------------------------------
  v_prep   := public.order__prepare(v_uid, _payload);
  v_type   := (v_prep ->> 'type')::public.order_type;
  v_method := (v_prep ->> 'payment_method')::public.payment_method;
  v_drop   := v_prep -> 'dropoff';
  v_cart   := v_prep -> 'cart';

  if v_type = 'vendor_order' then
    select * into v_vendor from public.vendors where id = (v_prep ->> 'vendor_id')::uuid;
  end if;

  -- 3. the order --------------------------------------------------------------
  -- `ref` is never set here: generate_order_ref is a before-insert trigger.
  -- `status` is 'created', which means "placed but not paid for" and is filtered
  -- out of vendor_orders_queue. It moves at step 7, if the money is real.
  insert into public.orders (
    type, status, customer_id, vendor_id,
    pickup_location, dropoff_location, delivery_village_id,
    dropoff_address_line1, dropoff_address_line2, dropoff_label,
    distance_meters,
    subtotal_kobo, delivery_fee_kobo, service_fee_kobo, tip_kobo, total_kobo,
    runner_fee_kobo, currency, payment_method,
    notes_for_vendor, notes_for_runner, idempotency_key, placed_at
  ) values (
    v_type, 'created', v_uid, v_vendor.id,
    v_vendor.location,
    ST_SetSRID(ST_MakePoint((v_drop ->> 'lng')::double precision,
                            (v_drop ->> 'lat')::double precision), 4326)::geography,
    nullif(v_prep ->> 'village_id', '')::uuid,
    v_drop ->> 'line1', v_drop ->> 'line2', v_drop ->> 'label',
    (v_prep ->> 'distance_meters')::int,
    (v_prep ->> 'subtotal_kobo')::bigint,
    (v_prep ->> 'delivery_fee_kobo')::bigint,
    (v_prep ->> 'service_fee_kobo')::bigint,
    (v_prep ->> 'tip_kobo')::bigint,
    (v_prep ->> 'total_kobo')::bigint,
    (v_prep ->> 'runner_fee_kobo')::bigint,
    'NGN', v_method,
    left(nullif(trim(coalesce(_payload ->> 'notes_for_vendor', '')), ''), 500),
    left(nullif(trim(coalesce(_payload ->> 'notes_for_runner', '')), ''), 500),
    v_idem, now()
  )
  returning * into v_order;

  -- 4. the items, from the database's prices ----------------------------------
  insert into public.order_items (
    order_id, source_type, source_id, name, qty, unit, unit_price_kobo, subtotal_kobo, notes)
  select
    v_order.id,
    l ->> 'source_type',
    nullif(l ->> 'source_id', '')::uuid,
    l ->> 'name',
    (l ->> 'qty')::int,
    nullif(l ->> 'unit', ''),
    (l ->> 'unit_price_kobo')::bigint,
    (l ->> 'line_total_kobo')::bigint,
    nullif(l ->> 'note', '')
  from jsonb_array_elements(coalesce(v_cart -> 'lines', '[]'::jsonb)) l;

  -- 5. a custom errand's own detail row ---------------------------------------
  -- Written here rather than behind a fourth seam, so Adanna replaces exactly
  -- one function (order__price) and nobody but Ifeoma edits place_order.
  if v_type = 'custom_errand' then
    if nullif(trim(coalesce(_payload #>> '{errand,description}', '')), '') is null then
      raise exception 'errand_description_required' using errcode = 'P0001',
        hint = 'A custom errand is the description. custom_errand_details.description is NOT NULL.';
    end if;
    if coalesce(_payload #>> '{errand,budget_kobo}', '') !~ '^[1-9][0-9]*$' then
      raise exception 'errand_budget_required' using errcode = 'P0001',
        detail = coalesce(_payload #>> '{errand,budget_kobo}', 'null'),
        hint   = 'errand.budget_kobo is the customer''s spending cap, a whole number of kobo above zero. It is the one *_kobo besides tip_kobo a client may send, because nothing on the server knows what a stranger''s yam costs.';
    end if;

    insert into public.custom_errand_details (order_id, description, photo_urls, voice_note_url, budget_kobo)
    values (
      v_order.id,
      trim(_payload #>> '{errand,description}'),
      coalesce((select array_agg(value #>> '{}')
                  from jsonb_array_elements(coalesce(_payload #> '{errand,photo_urls}', '[]'::jsonb))), '{}'),
      nullif(trim(coalesce(_payload #>> '{errand,voice_note_url}', '')), ''),
      (_payload #>> '{errand,budget_kobo}')::bigint);
  end if;

  -- 6. the timeline the rest of the platform reads ----------------------------
  -- 'created' is the order_event_type the seed, the QA script and every other
  -- writer use for this moment. There is no 'placed' value in the enum; the
  -- audit action is order.placed.
  insert into public.order_events (order_id, type, actor_id, payload)
  values (v_order.id, 'created', v_uid, jsonb_build_object(
    'source',            'place_order',
    'type',              v_type::text,
    'vendor_id',         v_vendor.id,
    'items',             (v_cart ->> 'lines_count')::int,
    'units',             (v_cart ->> 'units')::bigint,
    'subtotal_kobo',     v_order.subtotal_kobo,
    'delivery_fee_kobo', v_order.delivery_fee_kobo,
    'service_fee_kobo',  v_order.service_fee_kobo,
    'tip_kobo',          v_order.tip_kobo,
    'total_kobo',        v_order.total_kobo,
    'distance_meters',   v_order.distance_meters,
    'payment_method',    v_method::text,
    'idempotency_key',   v_idem));

  -- 7. the invariant, inside the transaction, before any money moves ----------
  perform public.order__price_check(v_order.id);

  perform public.order__audit('order.placed', 'order', v_order.id, jsonb_build_object(
    'ref',             v_order.ref,
    'type',            v_type::text,
    'vendor_id',       v_vendor.id,
    'total_kobo',      v_order.total_kobo,
    'payment_method',  v_method::text,
    'idempotency_key', v_idem));

  -- 8. the money --------------------------------------------------------------
  v_pay   := coalesce(public.order__take_payment(v_order.id, v_method, v_order.total_kobo, v_idem), '{}'::jsonb);
  v_state := coalesce(nullif(v_pay ->> 'state', ''), 'pending');

  if v_state not in ('settled', 'redirect', 'pending', 'failed') then
    raise exception 'bad_payment_state' using errcode = 'P0001',
      detail = v_state,
      hint   = 'order__take_payment must return one of settled, redirect, pending, failed.';
  end if;

  if v_state = 'failed' then
    -- Contract §2: one transaction, and if payment initiation fails no order row
    -- survives. Raising is what discards it.
    raise exception 'payment_failed' using errcode = 'P0001',
      detail = coalesce(v_pay ->> 'reason', v_pay ->> 'message', 'order__take_payment returned failed'),
      hint   = 'No order was created. The customer has not been charged.';
  end if;

  if v_state = 'settled' then
    -- The money is real, so and only so the vendor may see it.
    update public.orders set status = 'vendor_pending' where id = v_order.id;
    select * into v_order from public.orders where id = v_order.id;

    perform public.order__audit('order.payment_settled', 'order', v_order.id, jsonb_build_object(
      'ref', v_order.ref, 'method', v_method::text, 'amount_kobo', v_order.total_kobo,
      'reference', v_pay ->> 'reference', 'intent_id', v_pay ->> 'intent_id'));

    if v_vendor.owner_id is not null then
      perform public.vendor__notify(
        v_vendor.owner_id, 'order_placed',
        'New order ' || v_order.ref,
        coalesce((v_cart ->> 'units')::text, '0') || ' item(s) to ' ||
          coalesce(v_order.dropoff_label, v_order.dropoff_address_line1, 'a customer'),
        v_order.id,
        jsonb_build_object('order_ref', v_order.ref, 'total_kobo', v_order.total_kobo),
        true);
    end if;
  else
    perform public.order__audit('order.payment_initiated', 'order', v_order.id, jsonb_build_object(
      'ref', v_order.ref, 'method', v_method::text, 'amount_kobo', v_order.total_kobo,
      'state', v_state, 'reference', v_pay ->> 'reference', 'intent_id', v_pay ->> 'intent_id'));
  end if;

  return public.order__response(v_order.id, jsonb_build_object(
    'state',             v_state,
    'method',            v_method::text,
    'authorization_url', v_pay -> 'authorization_url',
    'reference',         v_pay -> 'reference',
    'intent_id',         v_pay -> 'intent_id'), false);
end;
$fn$;

comment on function public.place_order(jsonb) is
  'Contract §2. The front door: takes a cart and returns a placed order. The customer is resolved from the JWT and never from the payload; every price is read from the database and the payload is refused outright if it carries any *_kobo but tip_kobo; idempotency_key is required and a repeat returns the existing order having written nothing; a settled payment moves the order to vendor_pending in this same transaction and anything else leaves it created, invisible to the vendor. One transaction throughout — if pricing, the price check or payment initiation fails, no order row survives.';

-- ----------------------------------------------------------------------------
-- 12. customer_price_cart — the same price, before the customer commits to it
-- ----------------------------------------------------------------------------
-- Not in the contract, and added because without it the checkout page has no
-- way to show a total except to add the prices up in TypeScript — which is the
-- client-side pricing this whole slice exists to end, and would put a number in
-- front of the customer that nothing guarantees place_order will agree with.
--
-- It runs the identical path (order__prepare) and writes nothing, so "the order
-- that reaches the vendor is the order the customer saw" holds by construction
-- rather than by two implementations happening to agree.
--
-- CHINAZA, NNEKA, EKENE: call this for the checkout summary. Same payload as
-- place_order minus idempotency_key and payment_method.

create or replace function public.customer_price_cart(_payload jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_uid  uuid := auth.uid();
  v_prep jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  v_prep := public.order__prepare(v_uid, _payload - 'payment_method' - 'idempotency_key');

  return jsonb_build_object(
    'currency',          'NGN',
    'vendor_id',         v_prep -> 'vendor_id',
    'lines',             v_prep #> '{cart,lines}',
    'lines_count',       v_prep #> '{cart,lines_count}',
    'units',             v_prep #> '{cart,units}',
    'subtotal_kobo',     v_prep -> 'subtotal_kobo',
    'delivery_fee_kobo', v_prep -> 'delivery_fee_kobo',
    'service_fee_kobo',  v_prep -> 'service_fee_kobo',
    'tip_kobo',          v_prep -> 'tip_kobo',
    'total_kobo',        v_prep -> 'total_kobo',
    'distance_meters',   v_prep -> 'distance_meters',
    'min_order_kobo',    v_prep #> '{priced,min_order_kobo}',
    'breakdown',         v_prep #> '{priced,breakdown}');
end;
$fn$;

comment on function public.customer_price_cart(jsonb) is
  'The checkout summary: the exact numbers place_order is about to charge, from the exact same code path, writing nothing. Takes the place_order payload without idempotency_key or payment_method. Raises the same validation errors, so a cart that cannot be placed cannot be shown a total either.';

-- ----------------------------------------------------------------------------
-- 13. Grants (contract §5)
-- ----------------------------------------------------------------------------
-- order__* is internal — the double underscore means not for clients. They run
-- as place_order's definer, so no client needs execute on any of them, and
-- granting one away would turn a considered boundary into a disclosure.

revoke all on function public.order__audit(text, text, uuid, jsonb)                     from public, anon, authenticated;
revoke all on function public.order__scan_client_prices(jsonb, text)                    from public, anon, authenticated;
revoke all on function public.order__resolve_dropoff(uuid, jsonb)                       from public, anon, authenticated;
revoke all on function public.order__validate_cart(uuid, jsonb)                         from public, anon, authenticated;
revoke all on function public.order__price(jsonb, jsonb)                                from public, anon, authenticated;
revoke all on function public.order__take_payment(uuid, public.payment_method, bigint, text) from public, anon, authenticated;
revoke all on function public.order__price_check(uuid)                                  from public, anon, authenticated;
revoke all on function public.order__payment_view(uuid)                                 from public, anon, authenticated;
revoke all on function public.order__response(uuid, jsonb, boolean)                     from public, anon, authenticated;
revoke all on function public.order__prepare(uuid, jsonb)                               from public, anon, authenticated;

grant execute on function public.order__audit(text, text, uuid, jsonb)                     to service_role;
grant execute on function public.order__scan_client_prices(jsonb, text)                    to service_role;
grant execute on function public.order__resolve_dropoff(uuid, jsonb)                       to service_role;
grant execute on function public.order__validate_cart(uuid, jsonb)                         to service_role;
grant execute on function public.order__price(jsonb, jsonb)                                to service_role;
grant execute on function public.order__take_payment(uuid, public.payment_method, bigint, text) to service_role;
grant execute on function public.order__price_check(uuid)                                  to service_role;
grant execute on function public.order__payment_view(uuid)                                 to service_role;
grant execute on function public.order__response(uuid, jsonb, boolean)                     to service_role;
grant execute on function public.order__prepare(uuid, jsonb)                               to service_role;

-- The two doors a signed-in customer knocks on, and the admin audit wrapper.
revoke all on function public.place_order(jsonb)              from public, anon;
revoke all on function public.customer_price_cart(jsonb)      from public, anon;
revoke all on function public.admin_order_price_check(uuid)   from public, anon;

grant execute on function public.place_order(jsonb)            to authenticated, service_role;
grant execute on function public.customer_price_cart(jsonb)    to authenticated, service_role;
grant execute on function public.admin_order_price_check(uuid) to authenticated, service_role;

-- RLS on `orders` is unchanged and deliberately still has no insert policy:
-- place_order is the only writer, and it is security definer.
