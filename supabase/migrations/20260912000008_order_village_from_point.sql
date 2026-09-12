-- The delivery village is derived from the point, never taken from the client
-- ============================================================================
-- Ifeoma, closing a hole Nneka found in `20260912000001`.
--
-- THE BUG
--
-- `place_order` took `dropoff.village_id` from the payload and handed it to
-- `quote_order_pricing`, which applies `pricing.surge_zones` **by village**.
-- So a customer ordering into a surged village could name a cheaper one and pay
-- the lower delivery fee. The rider still rides to the real address; only the
-- price moves.
--
-- It is harmless today for exactly one reason: `pricing.surge_zones` ships as
-- `{}`. That is not a mitigation, it is a fuse. The first operator who surges a
-- village during a downpour — using a feature that already exists, with no code
-- change anywhere — arms it.
--
-- THIS IS THE SAME RULE AS "THE CLIENT NEVER SENDS A PRICE"
--
-- `20260912000001` refuses any `*_kobo` in the payload, walking it recursively
-- so no future field can quietly become a price. It then took a client-supplied
-- village and fed it straight into the multiplier. A client that can choose an
-- *input* to the price has chosen the price, and guarding the output while
-- leaving the input open is the more embarrassing half of the same mistake.
--
-- THE FIX
--
-- The village is derived from the delivery point, in two places, on purpose:
--
--   * `order__resolve_dropoff` derives it — from the saved address's stored
--     village when `address_id` is given (Nneka derives that from the point on
--     every write, `customer_addresses.village_id`), and from
--     `address__village(point)` otherwise.
--
--   * `order__price` derives it AGAIN from the point it is pricing, ignoring
--     any `village_id` in the payload it is handed. That is deliberate
--     duplication. Seam 2 is the one function in this path somebody else
--     replaces — ADANNA, for custom errands — and a seam that trusts its
--     caller's payload would let the hole back in through the side door.
--
-- `public.address__village(geography)` is Nneka's (`20260912000003`, a lower
-- number, so it may be depended on). Using hers rather than writing a second
-- resolver means an address and its order can never disagree about where it is.
--
-- The client's claim is not rejected — the apps may keep sending it — it is
-- ignored, and recorded next to the derived answer on the `created` event and
-- the `order.placed` audit row as `village_claimed` / `village_overridden`, so
-- somebody probing this leaves a trail instead of a silent discount.
--
-- Nothing else changes. `order__validate_cart` is untouched; `place_order`
-- differs from its `20260912000007` text by six added lines, all of them the
-- forensic record.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Where the order is going, and which village that actually is
-- ----------------------------------------------------------------------------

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
  v_claimed uuid;
  v_point   geography(point, 4326);
begin
  if _dropoff is null or jsonb_typeof(_dropoff) <> 'object' then
    raise exception 'dropoff_required' using errcode = 'P0001',
      detail = 'payload.dropoff is missing',
      hint   = 'Send either { "address_id": uuid } or { "line1", "lng", "lat" }.';
  end if;

  -- Whatever the client says the village is, kept only so the mismatch can be
  -- recorded. It is never an input to a price.
  begin
    v_claimed := nullif(trim(coalesce(_dropoff ->> 'village_id', '')), '')::uuid;
  exception when others then
    v_claimed := null;
  end;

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

    -- `a.village_id` is derived from `a.location` on every write, never taken
    -- from a client (20260912000003). Reading it here is reading a server-side
    -- answer, not a client's.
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

    return v_row
      || jsonb_build_object('village_source', 'saved_address',
                            'village_claimed', v_claimed);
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

  -- Validated by Nneka's `address__point`, not by a range check of my own.
  -- A range check accepts the two cases that actually happen: 0,0 from a dropped
  -- form field, and lng/lat the wrong way round, which for Umunnachi (6.90,
  -- 6.18) is a real point about 100 km away -- a plausible-looking coordinate
  -- that produces a large delivery fee for a place no runner can reach. It also
  -- closes an inconsistency: until now you could not SAVE such an address but
  -- you could ORDER to one.
  -- Raises invalid_point or point_outside_service_area.
  v_point := public.address__point(v_lng::double precision, v_lat::double precision);

  return jsonb_build_object(
    'lng',             v_lng,
    'lat',             v_lat,
    'line1',           v_line1,
    'line2',           nullif(trim(coalesce(_dropoff ->> 'line2', '')), ''),
    'label',           nullif(trim(coalesce(_dropoff ->> 'label', '')), ''),
    'village_id',      public.address__village(v_point),   -- derived, not claimed
    'village_source',  'derived_from_point',
    'village_claimed', v_claimed,
    'address_id',      null);
end;
$fn$;

comment on function public.order__resolve_dropoff(uuid, jsonb) is
  'Turns a place_order dropoff block into { lng, lat, line1, line2, label, village_id, village_source, village_claimed, address_id }. The village is DERIVED — from the saved address row (itself derived from its point) or from address__village(point) — and a client-supplied dropoff.village_id is recorded as village_claimed and otherwise ignored, because pricing.surge_zones is keyed by village and a client-chosen village is a client-chosen price. Codes: dropoff_required, bad_address_id, addresses_not_available, address_not_found, dropoff_line1_required, dropoff_point_required, plus invalid_point and point_outside_service_area from address__point.';

-- ----------------------------------------------------------------------------
-- 2. SEAM 2 — order__price, deriving the village itself
-- ----------------------------------------------------------------------------
-- The only change from 20260912000007: the surge village comes from
-- `address__village` on the point being priced, never from the payload.
--
-- ADANNA: this is why your replacement must not read `dropoff.village_id`
-- either. Everything else you rely on is unchanged — resolved numeric lng/lat
-- in `_payload -> 'dropoff'`, `_lines` as seam 1's whole result object, and
-- place_order cross-checking your total against subtotal + delivery + service.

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
    select coalesce(sum(coalesce((l ->> 'subtotal_kobo')::bigint,
                                 (l ->> 'line_total_kobo')::bigint)), 0)
      into v_sub
      from jsonb_array_elements(v_lines) l;
  end if;

  v_point := ST_SetSRID(ST_MakePoint((_payload #>> '{dropoff,lng}')::double precision,
                                     (_payload #>> '{dropoff,lat}')::double precision), 4326)::geography;

  -- Derived here as well as in order__resolve_dropoff, and deliberately so:
  -- this is the seam somebody else replaces, and it must not be possible to
  -- reopen the hole by handing it a raw client payload.
  v_village := public.address__village(v_point);

  v_quote := public.quote_order_pricing(v_vendor_id, v_point, v_sub, v_village, now());

  -- The platform's category floor is the stricter of the two minimums and only
  -- the quote knows it. Seam 1 has already applied the vendor's own. It bites
  -- hardest on groceries, whose floor is 200,000 kobo against food's 100,000.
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
                                               'quoted_at', v_quote -> 'quoted_at',
                                               'village_from', 'address__village(point)'));
end;
$fn$;

comment on function public.order__price(jsonb, jsonb) is
  'Seam 2 (contract §2.1). Vendor orders delegate to quote_order_pricing; total_kobo EXCLUDES the tip, which place_order adds. The surge village is derived from the dropoff point with address__village and is never read from the payload — pricing.surge_zones is keyed by village, so a client-chosen village is a client-chosen price. Adanna replaces the body for custom errands in 20260912000006 and must keep that property. Codes: custom_errand_pricing_not_implemented, below_minimum_basket, plus quote_order_pricing''s own.';

-- ----------------------------------------------------------------------------
-- 3. order__prepare — carrying the claim through for the record
-- ----------------------------------------------------------------------------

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
      hint   = 'The cart is priced on the server. Send { menu_item_id | inventory_item_id, qty }; the only money a client may name is tip_kobo.';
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
  if v_method = 'cash' and not public.debt__cash_enabled() then
    raise exception 'cash_disabled' using errcode = 'P0001',
      detail = 'runner.cash_enabled is false',
      hint   = 'Cash on delivery is switched off. Checkout should not be offering it.';
  end if;

  -- 6. where it is going, and which village that actually is ------------------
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
  -- Seam 2 gets the resolved dropoff and the normalised type. It derives the
  -- surge village from the point itself rather than trusting what is in here.
  v_priced := public.order__price(
    _payload || jsonb_build_object('type', v_type, 'dropoff', v_drop),
    v_cart);

  v_sub := (v_priced ->> 'subtotal_kobo')::bigint;
  v_del := (v_priced ->> 'delivery_fee_kobo')::bigint;
  v_svc := (v_priced ->> 'service_fee_kobo')::bigint;

  if (v_priced ->> 'total_kobo')::bigint <> v_sub + v_del + v_svc then
    raise exception 'price_mismatch' using errcode = 'P0001',
      detail = format('order__price returned total_kobo %s but subtotal %s + delivery %s + service %s = %s',
                      v_priced ->> 'total_kobo', v_sub, v_del, v_svc, v_sub + v_del + v_svc),
      hint = 'Seam 2 returns the total EXCLUDING the tip; place_order adds it.';
  end if;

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
    -- Both sides of this coalesce are server-derived. The client's claim rides
    -- along separately, for the record only.
    'village_id',        coalesce(nullif(v_priced ->> 'village_id', ''), v_drop ->> 'village_id'),
    'village_source',    v_drop ->> 'village_source',
    'village_claimed',   v_drop ->> 'village_claimed',
    'total_kobo',        v_total);
end;
$fn$;

comment on function public.order__prepare(uuid, jsonb) is
  'Everything place_order does before it writes a row: refuse client prices, validate the payload, resolve the dropoff and derive its village, run seam 1 and seam 2, cross-check seam 2''s total and add the tip. Writes nothing, so customer_price_cart can call it to show the customer exactly what they are about to be charged. The delivery village is always server-derived; a client-supplied one is returned as village_claimed and never priced.';

-- ----------------------------------------------------------------------------
-- 4. place_order — six added lines, all of them the forensic record
-- ----------------------------------------------------------------------------
-- ONLY IFEOMA EDITS THIS FUNCTION. Identical to its 20260912000007 text except
-- that the `created` event and the `order.placed` audit row now carry the
-- derived village, the village the client claimed, and whether the two differed.
-- Nothing about pricing or the status transition moves.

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
  -- A snapshot: name, unit and unit price travel with the line, whichever
  -- catalogue it came from, because order_items must still read correctly after
  -- the menu has been reprinted and the shelf restocked.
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
    coalesce((l ->> 'subtotal_kobo')::bigint, (l ->> 'line_total_kobo')::bigint),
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
    'village_id',        nullif(v_prep ->> 'village_id', '')::uuid,
    'village_claimed',   nullif(v_prep ->> 'village_claimed', '')::uuid,
    'village_overridden', (v_prep ->> 'village_claimed') is not null
                          and (v_prep ->> 'village_claimed') is distinct from (v_prep ->> 'village_id'),
    'menu_lines',        (select count(*) from jsonb_array_elements(coalesce(v_cart -> 'lines', '[]'::jsonb)) l
                           where l ->> 'source_type' = 'menu_item'),
    'inventory_lines',   (select count(*) from jsonb_array_elements(coalesce(v_cart -> 'lines', '[]'::jsonb)) l
                           where l ->> 'source_type' = 'inventory_item'),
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
    'village_id',      v_order.delivery_village_id,
    'village_claimed', nullif(v_prep ->> 'village_claimed', '')::uuid,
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

-- ----------------------------------------------------------------------------
-- 5. Grants
-- ----------------------------------------------------------------------------
-- `create or replace function` keeps the existing ACL; re-asserted so this file
-- is correct on its own.

revoke all on function public.order__resolve_dropoff(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.order__price(jsonb, jsonb)          from public, anon, authenticated;
revoke all on function public.order__prepare(uuid, jsonb)         from public, anon, authenticated;
grant execute on function public.order__resolve_dropoff(uuid, jsonb) to service_role;
grant execute on function public.order__price(jsonb, jsonb)          to service_role;
grant execute on function public.order__prepare(uuid, jsonb)         to service_role;

revoke all on function public.place_order(jsonb) from public, anon;
grant execute on function public.place_order(jsonb) to authenticated, service_role;
