-- A cart line may name an inventory item
-- ============================================================================
-- Ifeoma. Contract §5b, correction 2, made after the contract was frozen.
--
-- `20260912000001` shipped a menu-only cart, because the contract's payload
-- carried only `menu_item_id`. That left FIVE of the nine open vendors with no
-- way to be ordered from at all:
--
--   Eke Market Fresh · Mama Chika's Store · Oyeagu Provisions  (groceries)
--   Chidera Pharmacy                                           (pharmacy)
--   Ikenna Gas & Household                                     (other)
--
-- Eight inventory items each, zero menu rows between them. Only the four food
-- vendors were reachable.
--
-- The original designer planned for this and nobody read it: `order_items`
-- has checked `source_type in ('menu_item', 'inventory_item', 'custom')` since
-- the first schema, and the seeded database already holds **429 inventory_item
-- order lines against 375 menu_item ones** — more of the platform's order
-- history is groceries than is food. Only the front door disagreed.
--
-- From here a cart line carries EITHER `menu_item_id` OR `inventory_item_id`,
-- never both and never neither, and one order may mix the two when a vendor
-- stocks both.
--
-- This is a new file because `20260912000001` is applied and a migration that
-- has been pushed cannot be edited. Three function bodies are replaced; no
-- signature moves, no table changes, nothing is dropped.
--
-- ----------------------------------------------------------------------------
-- ON STOCK, AND WHY THIS DOES NOT DECREMENT IT
-- ----------------------------------------------------------------------------
-- Seam 1 now REFUSES a line that asks for more than `stock_qty`, cumulatively
-- across repeated lines for the same item, with `insufficient_stock` naming the
-- item and what is left. That closes the ordinary case: a customer asking for
-- twenty of something with three on the shelf is told so at checkout.
--
-- It does NOT decrement `inventory_items.stock_qty`, and that is a decision
-- rather than an omission:
--
--   1. There is nowhere to give the stock back. An order sits at `created`
--      until its money is real, and nothing in this platform expires a
--      `created` order — there is no job, no cron, no timeout that cancels one.
--      A customer who abandons a Paystack redirect would hold that stock
--      permanently. Neither does any cancellation path restore it:
--      `vendor_order_decision`, the admin cancel and the customer cancel all
--      end an order without touching inventory, and `inventory_event_type`'s
--      `return` value is written by nothing.
--
--   2. A decrement with no release is worse than no decrement. The trigger
--      `inventory_items_availability` flips `is_available` to false the moment
--      stock reaches zero, so a few abandoned checkouts would remove a
--      well-stocked item from the catalogue for every other customer until the
--      vendor noticed and restocked by hand. That is a phantom stock-out, and
--      it is a bigger problem than the one it would solve.
--
--   3. Every correct place to record the sale belongs to somebody else. The
--      goods leave the shelf when the vendor accepts and packs
--      (`vendor_order_decision`, 20260908000001) or when the rider delivers
--      (`runner_confirm_delivery`, 20260911000001). Both are outside this build,
--      and `00-BRIEF.md` says this build does not change settlement or vendor
--      behaviour.
--
--   4. Nothing in this platform has ever decremented stock for an order. All
--      429 existing inventory order lines were written without one, and
--      `inventory_events` holds zero rows of type `sale`. Making `place_order`
--      the single exception would leave the catalogue disagreeing with itself
--      depending on which path wrote the order.
--
-- What a complete answer looks like, for whoever builds it: decrement inside
-- `vendor_order_decision` on accept, writing `inventory_events` (`sale`,
-- `related_order`) in the same transaction; restore on every terminal
-- cancellation with a matching `return` event; and expire `created` orders on a
-- timer so an abandoned checkout cannot hold anything. That is a designed piece
-- of work with four owners, not a line in this file. Recorded in 06-FINDINGS.md.
--
-- The race between two customers buying the last unit at the same instant is
-- therefore still open, and is answered the way the platform already answers it:
-- the vendor has five minutes to accept, sees their own shelf, and declining
-- refunds the customer in full.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. SEAM 1 — order__validate_cart, now reading both catalogues
-- ----------------------------------------------------------------------------
-- Unchanged in every other respect: every figure still comes from the database,
-- the client still only says which item and how many, and the same error codes
-- mean the same things. New code: insufficient_stock.
--
-- Each returned line carries BOTH `subtotal_kobo` (the `order_items` column
-- name, and the contract's since §5b) and `line_total_kobo` (what
-- 20260912000001 emitted). They always hold the same number. The alias is kept
-- so a page or a seam already written against the old key does not break
-- mid-build; it should be removed once the build closes. -- 06-FINDINGS.md

create or replace function public.order__validate_cart(_vendor_id uuid, _items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_vendor   public.vendors%rowtype;
  v_el       jsonb;
  v_id       uuid;
  v_qty      int;
  v_note     text;
  v_item     public.menu_items%rowtype;
  v_inv      public.inventory_items%rowtype;
  v_kind     text;
  v_raw      text;
  v_lines    jsonb := '[]'::jsonb;
  v_sub      bigint := 0;
  v_units    bigint := 0;
  v_count    int := 0;
  v_max      int := greatest(round(public.pricing__setting_num('orders.max_items_per_order', 40))::int, 1);
  v_pos      int := 0;
  v_want     jsonb := '{}'::jsonb;   -- inventory item id -> units asked for so far
  v_cum      int;
  v_name     text;
  v_unit     text;
  v_price    bigint;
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
      hint = 'payload.items must be a non-empty array of { menu_item_id | inventory_item_id, qty }.';
  end if;

  for v_el in select value from jsonb_array_elements(_items) loop
    v_pos := v_pos + 1;

    if jsonb_typeof(v_el) <> 'object' then
      raise exception 'bad_cart_line' using errcode = 'P0001',
        detail = format('items[%s] is not an object', v_pos);
    end if;

    -- which catalogue -------------------------------------------------------
    -- Exactly one. Naming both is not a preference the server gets to resolve;
    -- it is a client that does not know what it is buying.
    v_kind := case
      when nullif(trim(coalesce(v_el ->> 'menu_item_id', '')), '') is not null
       and nullif(trim(coalesce(v_el ->> 'inventory_item_id', '')), '') is not null then 'both'
      when nullif(trim(coalesce(v_el ->> 'menu_item_id', '')), '') is not null      then 'menu_item'
      when nullif(trim(coalesce(v_el ->> 'inventory_item_id', '')), '') is not null then 'inventory_item'
      else 'neither'
    end;

    if v_kind = 'both' then
      raise exception 'bad_cart_line' using errcode = 'P0001',
        detail = format('items[%s] names both menu_item_id and inventory_item_id', v_pos),
        hint   = 'A line is one item. Send one id or the other, never both.';
    end if;
    if v_kind = 'neither' then
      raise exception 'bad_cart_line' using errcode = 'P0001',
        detail = format('items[%s] names neither menu_item_id nor inventory_item_id', v_pos);
    end if;

    v_raw := coalesce(v_el ->> 'menu_item_id', v_el ->> 'inventory_item_id');
    begin
      v_id := v_raw::uuid;
    exception when others then
      v_id := null;
    end;
    if v_id is null then
      raise exception 'bad_cart_line' using errcode = 'P0001',
        detail = format('items[%s].%s_id is not a uuid: %s', v_pos, v_kind, coalesce(v_raw, 'null'));
    end if;

    -- how many --------------------------------------------------------------
    -- A whole number, and "2.9" must not quietly become 2.
    if coalesce(v_el ->> 'qty', '') !~ '^[0-9]+$' then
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

    -- the item, from whichever catalogue it came ----------------------------
    if v_kind = 'menu_item' then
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

      v_name  := v_item.name;
      v_unit  := null;              -- a plate of food has no unit of measure
      v_price := v_item.price_kobo;

    else
      select * into v_inv from public.inventory_items where id = v_id;
      if v_inv.id is null then
        raise exception 'item_not_found' using errcode = 'P0001', detail = v_id::text;
      end if;
      if v_inv.vendor_id <> _vendor_id then
        raise exception 'item_wrong_vendor' using errcode = 'P0001',
          detail = format('%s (%s) belongs to vendor %s, not %s', v_inv.name, v_inv.id, v_inv.vendor_id, _vendor_id),
          hint   = 'One order, one vendor. A cart spanning two stalls is two orders.';
      end if;
      if not v_inv.is_available then
        raise exception 'item_not_available' using errcode = 'P0001',
          detail = v_inv.name,
          hint   = format('%s is sold out.', v_inv.name);
      end if;

      -- Stock, counted across the whole cart: two lines of three for the same
      -- item is six, and a shelf holding five must refuse it.
      v_cum  := coalesce((v_want ->> v_id::text)::int, 0) + v_qty;
      v_want := jsonb_set(v_want, array[v_id::text], to_jsonb(v_cum));
      if v_inv.stock_qty < v_cum then
        raise exception 'insufficient_stock' using errcode = 'P0001',
          detail = format('%s: asked for %s, %s left', v_inv.name, v_cum, v_inv.stock_qty),
          hint   = format('%s has only %s %s left today.', v_inv.name, v_inv.stock_qty, v_inv.unit);
      end if;

      v_name  := v_inv.name;
      v_unit  := v_inv.unit::text;
      v_price := v_inv.price_kobo;
    end if;

    v_units := v_units + v_qty;
    v_count := v_count + 1;
    v_sub   := v_sub + (v_price * v_qty);

    -- A snapshot, not a pointer. `order_items`' own comment says never join
    -- back to the catalogue for historical accuracy, so the name, the unit and
    -- the price travel with the line.
    v_lines := v_lines || jsonb_build_object(
      'source_type',       v_kind,
      'source_id',         v_id,
      'menu_item_id',      case when v_kind = 'menu_item'      then v_id end,
      'inventory_item_id', case when v_kind = 'inventory_item' then v_id end,
      'name',              v_name,
      'unit',              v_unit,
      'qty',               v_qty,
      'unit_price_kobo',   v_price,
      'subtotal_kobo',     v_price * v_qty,
      'line_total_kobo',   v_price * v_qty,   -- deprecated alias, see the header
      'note',              v_note);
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
  'Seam 1 (contract §2.1, Ifeoma). Validates a cart against the database and returns { vendor_id, lines, lines_count, units, subtotal_kobo } with every price read from menu_items or inventory_items. A line names EITHER menu_item_id OR inventory_item_id (contract §5b); one order may mix both when a vendor stocks both. Inventory stock is checked cumulatively across the cart and never decremented — see the migration header for why. Codes: vendor_required, vendor_not_found, vendor_not_open, empty_cart, bad_cart_line, bad_quantity, item_not_found, item_wrong_vendor, item_not_available, insufficient_stock, too_many_items, below_minimum_basket.';

-- ----------------------------------------------------------------------------
-- 2. SEAM 2 — order__price, reading the line total under its column name
-- ----------------------------------------------------------------------------
-- The only change: the fallback sum prefers `subtotal_kobo` and falls back to
-- `line_total_kobo`, so a seam-1 result of either vintage prices identically.
-- Everything else is 20260912000001 unchanged, including the rule that
-- `total_kobo` EXCLUDES the tip.
--
-- ADANNA: the three things your replacement relies on are unchanged.
-- `_payload -> 'dropoff'` still carries resolved numeric lng/lat, `_lines` is
-- still seam 1's whole result object, and place_order still cross-checks your
-- total against subtotal + delivery + service before it writes a row.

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
  v_village := nullif(_payload #>> '{dropoff,village_id}', '')::uuid;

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
                                               'quoted_at', v_quote -> 'quoted_at'));
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 3. place_order — writing the line under the column's real name
-- ----------------------------------------------------------------------------
-- ONLY IFEOMA EDITS THIS FUNCTION. Two lines differ from 20260912000001: the
-- order_items insert reads `subtotal_kobo` (falling back to the deprecated
-- `line_total_kobo`), and the `created` event records how many lines came from
-- each catalogue. `source_type`, `source_id` and `unit` were already written
-- from the line rather than assumed, so an inventory line needed nothing there.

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
  'Contract §2. The front door: takes a cart and returns a placed order. A cart line names either menu_item_id or inventory_item_id (contract §5b) and one order may mix both. The customer is resolved from the JWT and never from the payload; every price is read from the database and the payload is refused outright if it carries any *_kobo but tip_kobo; idempotency_key is required and a repeat returns the existing order having written nothing; a settled payment moves the order to vendor_pending in this same transaction and anything else leaves it created, invisible to the vendor. One transaction throughout — if pricing, the price check or payment initiation fails, no order row survives. Inventory stock is validated and never decremented; see 20260912000007''s header.';

-- ----------------------------------------------------------------------------
-- 4. Grants
-- ----------------------------------------------------------------------------
-- `create or replace function` keeps the existing ACL, so these are a
-- re-assertion rather than a change. They are here so this file is correct on
-- its own, and so a future `drop function` + recreate cannot silently widen
-- anything.

revoke all on function public.order__validate_cart(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.order__price(jsonb, jsonb)        from public, anon, authenticated;
grant execute on function public.order__validate_cart(uuid, jsonb) to service_role;
grant execute on function public.order__price(jsonb, jsonb)        to service_role;

revoke all on function public.place_order(jsonb) from public, anon;
grant execute on function public.place_order(jsonb) to authenticated, service_role;

-- `customer_price_cart` needs no change: it returns seam 1's lines untouched,
-- so an inventory line reaches the checkout summary with its name, unit,
-- unit price and line total already in it.
