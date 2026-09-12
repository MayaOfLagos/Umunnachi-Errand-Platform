-- Custom errand — pricing and placement (checkout build, Adanna)
-- ============================================================================
-- An errand is the thing this platform is named after: no vendor, no menu, a
-- rider buys what you asked for and brings it. Until now the platform could not
-- price one. `quote_order_pricing` raises `vendor_required` — deliberately,
-- because the frozen signature takes a vendor and there is no pickup point
-- without one, and Nkiru refused to guess a price rather than invent one
-- (docs/money-build/07-REQUESTS.md). Seam 2 therefore raised
-- `custom_errand_pricing_not_implemented` and named me.
--
-- This migration ships two things and nothing else:
--
--   1. `quote_errand_pricing(dropoff, budget, village, at)` — the second
--      function Nkiru's open request asks for, under the name she chose. It
--      shares every `pricing__*` helper with `quote_order_pricing`, so an
--      operator who changes the night multiplier changes it for errands too.
--
--   2. The BODY of `order__price` (contract §2.1, seam 2), replaced with one
--      that prices both kinds. The vendor branch is Ifeoma's, carried across
--      from **`20260912000008`** — the newest text, not the `000001` this file
--      was started against — unchanged. `place_order` is NOT touched: it
--      already writes the `custom_errand_details` row from
--      `_payload -> 'errand'`.
--
--   …and one small door, `customer_errand_options()`, so the form can ask what
--      it will be judged against before the customer types anything.
--
-- ============================================================================
-- THE MONEY DECISION, AND WHY IT IS THIS ONE
-- ============================================================================
-- `orders.subtotal_kobo` is ZERO on an errand. The customer is charged the
-- delivery fee, the flat errand service fee and any tip — and nothing else.
-- `custom_errand_details.budget_kobo` is recorded as what it actually is: a
-- spending cap the rider must not exceed, not a price the customer has paid.
--
-- This is not a shortcut, it is the only honest option available, and the
-- reason is `settle__components` (20260911000001):
--
--     v_goods := case when v_o.vendor_id is null
--                     then coalesce(v_o.subtotal_kobo, 0) else 0 end;
--
-- For an order with no vendor, whatever sits in `subtotal_kobo` is declared
-- accounted-for by `order_settlement_check` **whether or not a single kobo of
-- it ever reaches anybody**. Seven delivered errands already sit in exactly
-- that state: ₦48,500 of shopping budget charged to customers, ₦46,756 spent
-- out of riders' own pockets and never reimbursed, ₦1,744 of change never
-- returned — and all seven pass the check, because `goods_budget` names the
-- money rather than letting them pretend to balance. Writing
-- `subtotal_kobo = budget_kobo` on every new errand would add to that pile
-- behind a green tick. That is the bug, rebuilt, at the rate customers place
-- orders.
--
-- The consequence, which is the point: `goods_budget_kobo` is **zero** on every
-- errand this flow places, and the settlement identity closes the same way it
-- does for a vendor order —
--
--     total = runner_net + tip + platform_take
--           = (fee - commission) + tip + (service_fee + commission + margin)
--           = delivery_fee + service_fee + tip
--
-- A correct reimbursement flow — charging the true spend once it is known,
-- crediting the rider, returning the change — is a slice of its own and a
-- product decision the platform owner has pending. It is written up in
-- `06-FINDINGS.md`. Deliberately NOT invented here: an errand flow that takes a
-- customer's money and cannot pay the rider back is worse than no errand flow,
-- and there are already seven orders proving it.
--
-- Reasoning in full, including why "hold it" and "settle on delivery" are not
-- buildable today: `docs/checkout-build/07-LOG.md`.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Settings
-- ----------------------------------------------------------------------------
-- `errand.budget_kobo` is the one client-supplied `*_kobo` besides `tip_kobo`
-- that the payload scanner allows (Ifeoma, 05-REQUESTS.md), and it lands in a
-- NOT NULL money column with no server-side source. A client-supplied number in
-- a money column needs bounds, so here they are, as settings an operator can
-- move rather than constants nobody can find.
--
-- Both public: the form shows the bounds before the customer trips them, which
-- it can only do if it can read them.
--
-- `features.custom_errands` and `pricing.custom_errand_service_fee_kobo` have
-- existed since 20260905000010 and are reused, not duplicated.

insert into public.admin_settings (key, value, description, is_public) values
  ('errands.min_budget_kobo', '10000'::jsonb,
   'The smallest shopping budget a custom errand may authorise, in kobo. Ships at ₦100. This is the ceiling on what the rider may spend on the customer''s behalf, not a price the customer pays — the platform charges only the delivery and service fees on an errand.', true),
  ('errands.max_budget_kobo', '5000000'::jsonb,
   'The largest shopping budget a custom errand may authorise, in kobo. Ships at ₦50,000. errand.budget_kobo is the only *_kobo besides tip_kobo that place_order accepts from a client and nothing on the server can derive it, so it is bounded here — and the number is really "how much of their own money may a rider be asked to front", because Errand does not reimburse them today.', true)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. quote_errand_pricing — the second function Nkiru asked for
-- ----------------------------------------------------------------------------
-- Answers `[Nkiru -> supervisor] quote_order_pricing deliberately does not price
-- custom errands` (docs/money-build/07-REQUESTS.md), under the name that request
-- proposes.
--
-- THE PICKUP AN ERRAND DOES NOT HAVE is resolved server-side and never from the
-- client: the nearest active market to the dropoff, then the dropoff's village
-- centre, then the dropoff itself (distance zero, so the fee is the base fee).
-- A market is the right proxy because a Zipu m errand is overwhelmingly "buy
-- this from the market and bring it", and because it is a point the platform
-- already stores and a client cannot influence. Nkiru's signature suggestion
-- took a `_pickup`; I left it out on purpose, because a client-supplied pickup
-- is a client-supplied distance and `quote_order_pricing`'s own comment exists
-- to forbid exactly that.
--
-- EVERYTHING AFTER THE DISTANCE IS NKIRU'S, through her own helpers: the night,
-- surge, rain and market-day multipliers, the min/max clamp settings, and
-- `pricing__runner_fee_kobo` for the rider's share. One duplication, stated out
-- loud: the base + per-km + clamp arithmetic is restated here because
-- `quote_order_pricing` keeps it inline and exports no
-- `pricing__delivery_fee_kobo(distance, village, at)`. Eight lines, and a drift
-- risk — extracting them into a shared helper is written up in 06-FINDINGS.md.
-- It is her function and not mine to refactor.
--
-- The service fee is the FLAT `pricing.custom_errand_service_fee_kobo`, not the
-- percentage `quote_order_pricing` charges. A percentage of a subtotal is
-- meaningless when the subtotal is zero, and that setting has said "Flat ₦500 on
-- Zipu m" since the first schema.
--
-- `subtotal_kobo` is 0 and `total_kobo` EXCLUDES the tip, matching seam 2's
-- contract: `place_order` adds the tip and cross-checks the rest.

create or replace function public.quote_errand_pricing(
  _dropoff     geography(point, 4326),
  _budget_kobo bigint      default 0,
  _village_id  uuid        default null,
  _at          timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_at            timestamptz := coalesce(_at, now());
  v_budget        bigint := greatest(coalesce(_budget_kobo, 0), 0);
  v_pickup        geography(point, 4326);
  v_pickup_name   text;
  v_pickup_src    text;
  v_pickup_id     uuid;
  v_distance_m    int;
  v_village_id    uuid;
  v_village_name  text;
  v_village_src   text;
  v_base          bigint;
  v_per_km        numeric;
  v_distance_kobo bigint;
  v_pre_kobo      bigint;
  v_night         numeric;
  v_surge         numeric;
  v_rain          numeric;
  v_market        numeric;
  v_market_day    text;
  v_raw_fee       numeric;   -- numeric until after the clamp, so a wild
                             -- multiplier cannot overflow bigint mid-quote
  v_min_fee       bigint;
  v_max_fee       bigint;
  v_fee           bigint;
  v_clamped       text;
  v_service       bigint;
  v_runner_pct    numeric;
  v_runner_fee    bigint;
begin
  if _dropoff is null then
    raise exception 'dropoff_required' using errcode = 'P0001',
      detail = 'quote_errand_pricing measures the distance itself; it needs the delivery point.';
  end if;

  -- WHICH VILLAGE IS BEING DELIVERED TO, for surge — and it is DERIVED FROM THE
  -- POINT, not taken from `_village_id`.
  --
  -- `quote_order_pricing` takes a village and trusts it, which is the shape
  -- `20260912000008` had to go and fix at the seam after Nneka found a client
  -- could name a cheaper village and halve its own delivery fee. This function
  -- is granted to `authenticated` exactly as that one is, so it is reachable by
  -- a client directly. Seam 2 already derives the village before calling here,
  -- so today the argument is always honest — but "the only caller happens to be
  -- careful" is not a property, it is a coincidence waiting for a second caller.
  --
  -- So `address__village` (Nneka's, `20260912000003`) decides, and `_village_id`
  -- is a fallback used only when the point resolves to nothing at all. That is
  -- strictly less trusting than the argument allows, it keeps the signature
  -- Nkiru's request named, and it deletes the boundary-then-nearest walk I had
  -- restated here — the service radius is now `address__service_radius_m()`
  -- rather than a hardcoded 10km, which is one fewer number to keep in step.
  v_village_id := public.address__village(_dropoff);
  if v_village_id is not null then
    v_village_src := 'point';
  elsif _village_id is not null then
    select v.id into v_village_id from public.villages v where v.id = _village_id;
    if v_village_id is not null then
      v_village_src := 'fallback_given';
    end if;
  end if;

  select v.name into v_village_name from public.villages v where v.id = v_village_id;

  -- the pickup an errand does not have: nearest market, then the village
  -- centre, then the dropoff itself.
  select m.id, m.name, m.location into v_pickup_id, v_pickup_name, v_pickup
    from public.markets m
   order by ST_Distance(m.location, _dropoff) asc
   limit 1;
  if v_pickup is not null then
    v_pickup_src := 'nearest_market';
  end if;

  if v_pickup is null and v_village_id is not null then
    select v.location, v.name into v_pickup, v_pickup_name
      from public.villages v where v.id = v_village_id;
    if v_pickup is not null then
      v_pickup_src := 'village_centre';
    end if;
  end if;

  if v_pickup is null then
    v_pickup      := _dropoff;
    v_pickup_name := null;
    v_pickup_src  := 'dropoff';
  end if;

  v_distance_m := round(ST_Distance(v_pickup, _dropoff))::int;

  -- 1. base + distance -------------------------------------------------------
  v_base          := round(public.pricing__setting_num('pricing.base_delivery_fee_kobo', 60000))::bigint;
  v_per_km        := public.pricing__setting_num('pricing.per_km_kobo', 15000);
  v_distance_kobo := round(v_distance_m / 1000.0 * v_per_km)::bigint;
  v_pre_kobo      := v_base + v_distance_kobo;

  -- 2-4. the multipliers, combined and applied in ONE rounding ---------------
  v_night      := public.pricing__night_multiplier(v_at);
  v_surge      := public.pricing__surge_multiplier(v_village_id);
  v_rain       := public.pricing__rain_multiplier();
  v_market     := public.pricing__market_day_multiplier(v_at);
  v_market_day := public.pricing__market_day_at(v_at);

  v_raw_fee := round(v_pre_kobo * v_night * v_surge * v_rain * v_market);

  -- 5. clamp ----------------------------------------------------------------
  v_min_fee := greatest(round(public.pricing__setting_num('pricing.min_delivery_fee_kobo', 60000))::bigint, 0);
  v_max_fee := round(public.pricing__setting_num('pricing.max_delivery_fee_kobo', 350000))::bigint;
  v_max_fee := greatest(v_max_fee, v_min_fee);

  if v_raw_fee < v_min_fee then
    v_fee := v_min_fee; v_clamped := 'min';
  elsif v_raw_fee > v_max_fee then
    v_fee := v_max_fee; v_clamped := 'max';
  else
    v_fee := v_raw_fee::bigint; v_clamped := null;
  end if;

  -- 6. service fee — flat, because there is no subtotal to take a share of ---
  v_service := greatest(round(public.pricing__setting_num('pricing.custom_errand_service_fee_kobo', 50000))::bigint, 0);

  -- 7. the runner's fee -----------------------------------------------------
  v_runner_pct := least(greatest(public.pricing__setting_num('pricing.runner_fee_pct_of_delivery', 100), 0), 100);
  v_runner_fee := public.pricing__runner_fee_kobo(v_fee);

  return jsonb_build_object(
    'vendor_id',         null,
    'currency',          'NGN',
    'quoted_at',         v_at,
    'distance_meters',   v_distance_m,
    'subtotal_kobo',     0,            -- the budget is NOT charged. See the header.
    'budget_kobo',       v_budget,
    'delivery_fee_kobo', v_fee,
    'runner_fee_kobo',   v_runner_fee,
    'service_fee_kobo',  v_service,
    'total_kobo',        v_fee + v_service,   -- excludes the tip
    'min_order_kobo',    0,
    'meets_minimum',     true,
    'breakdown', jsonb_build_object(
      'base_kobo',             v_base,
      'distance_kobo',         v_distance_kobo,
      'per_km_kobo',           v_per_km,
      'night_multiplier',      v_night,
      'rain_multiplier',       v_rain,
      'surge_multiplier',      v_surge,
      'market_day_multiplier', v_market,
      'market_day',            v_market_day,
      'fee_before_clamp_kobo', v_raw_fee,
      'clamped_to',            v_clamped,
      'min_fee_kobo',          v_min_fee,
      'max_fee_kobo',          v_max_fee,
      'service_fee_flat_kobo', v_service,
      'runner_fee_pct',        v_runner_pct,
      'pickup_source',         v_pickup_src,
      'pickup_name',           v_pickup_name,
      'pickup_market_id',      v_pickup_id,
      'village_id',            v_village_id,
      'village_name',          v_village_name,
      'village_source',        v_village_src,
      'budget_charged',        false,
      'budget_note',           'The shopping budget is a spending cap the rider must not exceed. It is not charged through the platform and is not part of total_kobo.',
      'timezone',              coalesce(nullif(public.billing__setting_text('hours.timezone', 'Africa/Lagos'), ''), 'Africa/Lagos')
    )
  );
end;
$fn$;

comment on function public.quote_errand_pricing(geography, bigint, uuid, timestamptz) is
  'The price of a custom errand, which quote_order_pricing deliberately refuses (vendor_required — no vendor means no pickup point). The pickup is resolved server-side as the nearest market to the dropoff, then the village centre, then the dropoff itself; a client never supplies it, because a client-supplied pickup is a client-supplied distance. The surge village is DERIVED from the dropoff through address__village, and _village_id is only a fallback for a point that resolves to nothing — the same rule 20260912000008 applied to vendor orders, applied here at the source rather than only at the seam. Fee = (base + round(km * per_km)) * night * surge * rain * market_day, rounded once then clamped — the same formula and the same pricing__* helpers as quote_order_pricing. The service fee is the flat pricing.custom_errand_service_fee_kobo. subtotal_kobo is 0 and total_kobo EXCLUDES the tip: the shopping budget is a spending cap, not a charge. Codes: dropoff_required.';

-- ----------------------------------------------------------------------------
-- 3. SEAM 2 — order__price, now pricing both kinds (contract §2.1)
-- ----------------------------------------------------------------------------
-- Replaces the BODY only. The signature, the return shape and the vendor branch
-- are Ifeoma's, carried across **from `20260912000008`** — not from `000001`,
-- which is what this file was started against — and otherwise unchanged.
-- Rebasing on the newest text matters twice over: `000007` changed how a line's
-- total is read (an inventory line carries `subtotal_kobo`, a menu line
-- `line_total_kobo`), and `000008` closed a surge hole. Replacing seam 2 from a
-- stale copy would silently revert both, with every test still green.
--
-- THE SURGE HOLE, AND WHY BOTH BRANCHES DERIVE THE VILLAGE THEMSELVES
--
-- `pricing.surge_zones` is keyed by village, so a client that can name the
-- village has named a multiplier on its own delivery fee. Nneka found it,
-- Ifeoma measured it at 2,507.70 naira honest against 1,253.85 claimed — half
-- off for one JSON field — and `000008` fixed it in two places on purpose, the
-- second being right here, because **seam 2 is the function somebody else
-- replaces**. That somebody is me. So:
--
--   BOTH branches call `public.address__village(v_point)` and NEITHER reads
--   `_payload -> 'dropoff' -> 'village_id'`.
--
-- The errand branch needs saying separately because an errand's fee is measured
-- from a market rather than from a vendor, which makes it look like a different
-- calculation. It is not: it takes the same per-village surge multiplier from
-- the same setting, so a client-chosen village is a client-chosen errand price
-- exactly as it is a client-chosen delivery price. `quote_errand_pricing` takes
-- a `_village_id` argument and this is its only caller; what it is handed is
-- derived, never relayed. The claim is not rejected — it is ignored, and
-- recorded in the breakdown as `village_claimed` so a probe leaves a trail.
--
-- The three things place_order relies on, unchanged in both branches:
--   * total_kobo EXCLUDES the tip. place_order adds it and cross-checks that
--     the total equals subtotal + delivery + service before it writes a row.
--   * `_payload -> 'dropoff'` always carries resolved numeric lng/lat.
--   * `_lines` is seam 1's whole result object (an array is accepted too).
--
-- Errand validation lives HERE rather than only in place_order, because
-- customer_price_cart runs the same path: a budget that cannot be placed cannot
-- be shown a price either, and the customer finds out while typing rather than
-- at the Pay button. That is the property Ifeoma built below_minimum_basket for
-- and it is worth keeping.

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
  v_budget    bigint;
  v_min_bud   bigint;
  v_max_bud   bigint;
begin
  if v_type not in ('vendor_order', 'custom_errand') then
    raise exception 'unknown_order_type' using errcode = 'P0001',
      detail = v_type,
      hint   = 'Seam 2 prices vendor_order and custom_errand. A diaspora order is not placed through this RPC.';
  end if;

  v_point := ST_SetSRID(ST_MakePoint((_payload #>> '{dropoff,lng}')::double precision,
                                     (_payload #>> '{dropoff,lat}')::double precision), 4326)::geography;

  -- Derived from the point, for BOTH kinds of order, and deliberately NOT read
  -- from the payload — see the note above this function. `address__village` is
  -- Nneka's (`20260912000003`), the same resolver a saved address is written
  -- with, so an address and an order delivered to it can never disagree about
  -- which village they are in.
  v_village := public.address__village(v_point);

  -- ==========================================================================
  -- CUSTOM ERRAND — Adanna, 20260912000006
  -- ==========================================================================
  if v_type = 'custom_errand' then
    if not public.pricing__setting_bool('features.custom_errands', true) then
      raise exception 'custom_errands_disabled' using errcode = 'P0001',
        detail = 'features.custom_errands is false',
        hint   = 'Zipu m is switched off. The errand entry point should not be offering it.';
    end if;

    -- place_order checks the budget is a whole number above zero and raises
    -- errand_budget_required. It has no opinion on how large, and it cannot:
    -- this is the one *_kobo a client may name that the server cannot derive.
    if coalesce(_payload #>> '{errand,budget_kobo}', '') !~ '^[1-9][0-9]*$' then
      raise exception 'errand_budget_required' using errcode = 'P0001',
        detail = coalesce(_payload #>> '{errand,budget_kobo}', 'null'),
        hint   = 'errand.budget_kobo is the customer''s spending cap, a whole number of kobo above zero.';
    end if;

    v_budget  := (_payload #>> '{errand,budget_kobo}')::bigint;
    v_min_bud := greatest(round(public.pricing__setting_num('errands.min_budget_kobo', 10000))::bigint, 1);
    v_max_bud := greatest(round(public.pricing__setting_num('errands.max_budget_kobo', 5000000))::bigint, v_min_bud);

    if v_budget < v_min_bud then
      raise exception 'errand_budget_too_small' using errcode = 'P0001',
        detail = format('budget %s, minimum %s', v_budget, v_min_bud),
        hint   = 'errands.min_budget_kobo. A rider is being sent across the village; it should be worth the trip.';
    end if;

    if v_budget > v_max_bud then
      raise exception 'errand_budget_too_large' using errcode = 'P0001',
        detail = format('budget %s, maximum %s', v_budget, v_max_bud),
        hint   = 'errands.max_budget_kobo. Check the units — budget_kobo is kobo, not naira.';
    end if;

    -- A cart on an errand is a contradiction, not a harmless extra: seam 1 is
    -- skipped for this type so the lines would never be validated, never be
    -- priced, and never reach order_items — the customer would have typed a
    -- list into a hole. Refuse it where it is visible.
    if jsonb_typeof(_payload -> 'items') = 'array'
       and jsonb_array_length(_payload -> 'items') > 0 then
      raise exception 'errand_has_no_items' using errcode = 'P0001',
        detail = jsonb_array_length(_payload -> 'items')::text,
        hint   = 'A custom errand is described, not itemised. Put it in errand.description.';
    end if;

    v_quote := public.quote_errand_pricing(v_point, v_budget, v_village, now());

    return jsonb_build_object(
      'subtotal_kobo',     (v_quote ->> 'subtotal_kobo')::bigint,     -- 0, deliberately
      'delivery_fee_kobo', (v_quote ->> 'delivery_fee_kobo')::bigint,
      'runner_fee_kobo',   (v_quote ->> 'runner_fee_kobo')::bigint,
      'service_fee_kobo',  (v_quote ->> 'service_fee_kobo')::bigint,
      'total_kobo',        (v_quote ->> 'total_kobo')::bigint,        -- excludes the tip
      'distance_meters',   (v_quote ->> 'distance_meters')::int,
      'village_id',        nullif(v_quote #>> '{breakdown,village_id}', '')::uuid,
      'min_order_kobo',    0,
      'budget_kobo',       v_budget,
      'breakdown',         coalesce(v_quote -> 'breakdown', '{}'::jsonb)
                           || jsonb_build_object('priced_by', 'quote_errand_pricing',
                                                 'quoted_at', v_quote -> 'quoted_at',
                                                 'village_from', 'address__village(point)',
                                                 'village_claimed', nullif(_payload #>> '{dropoff,village_id}', ''),
                                                 'budget_kobo', v_budget,
                                                 'min_budget_kobo', v_min_bud,
                                                 'max_budget_kobo', v_max_bud));
  end if;

  -- ==========================================================================
  -- VENDOR ORDER — Ifeoma's, carried across from 20260912000008 unchanged
  -- ==========================================================================
  begin
    v_vendor_id := (_payload ->> 'vendor_id')::uuid;
  exception when others then
    v_vendor_id := null;
  end;

  v_lines := case when jsonb_typeof(_lines) = 'array' then _lines else coalesce(_lines -> 'lines', '[]'::jsonb) end;

  if jsonb_typeof(_lines) = 'object' and (_lines ? 'subtotal_kobo') then
    v_sub := (_lines ->> 'subtotal_kobo')::bigint;
  else
    -- Both spellings, from `20260912000007`: an inventory line carries
    -- `subtotal_kobo` and a menu line `line_total_kobo`.
    select coalesce(sum(coalesce((l ->> 'subtotal_kobo')::bigint,
                                 (l ->> 'line_total_kobo')::bigint)), 0)
      into v_sub
      from jsonb_array_elements(v_lines) l;
  end if;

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
  'Seam 2 (contract §2.1). Vendor orders delegate to quote_order_pricing (Ifeoma, 20260912000001, carried across unchanged); custom errands delegate to quote_errand_pricing (Adanna, 20260912000006) and return subtotal_kobo = 0 — the shopping budget is a spending cap the rider must not exceed, not a price the customer pays, and charging it would write a goods_budget that settlement credits to nobody. total_kobo EXCLUDES the tip in both branches. Codes: unknown_order_type, below_minimum_basket, custom_errands_disabled, errand_budget_required, errand_budget_too_small, errand_budget_too_large, errand_has_no_items, plus the two quote functions'' own.';

-- ----------------------------------------------------------------------------
-- 4. customer_errand_options — what the form needs before it can ask
-- ----------------------------------------------------------------------------
-- The errand page has to know four things before the customer types anything:
-- whether Zipu m is switched on at all, the budget bounds it will be judged
-- against, the flat service fee, and where in Umunnachi it can deliver to. The
-- first three are public settings the page could read from `admin_settings`
-- directly — but that is three keys, a jsonb cast per key and a spelling the
-- page would own a copy of. One call returns them already typed, read through
-- the same helpers `order__price` uses, so the form and the price cannot
-- disagree.
--
-- THE VILLAGES ARE NNEKA'S, not a second copy. `customer_villages()` landed in
-- `20260912000003` and returns exactly the shape a form needs — id, name, and
-- `lng`/`lat` as plain numbers rather than the geography column, which
-- PostgREST hands back as WKB hex. I wrote that list out longhand here before
-- merging `main` and then deleted it: two functions answering "where can this
-- be delivered to" is two answers that drift. This calls hers.
--
-- The village centre matters to an errand specifically because it is the
-- fallback delivery point when a customer will not grant location permission,
-- and an errand with no point cannot be priced at all — the fee is measured
-- from a market to the dropoff.
--
-- NNEKA: this is deliberately the smallest thing the errand form needs and not
-- an address API. `customer_addresses` has landed, and an errand should take an
-- `address_id` like every other order — `order__resolve_dropoff` already
-- accepts one and needs no change from me. See `05-REQUESTS.md`.
--
-- Customer-callable per contract §5 (`customer_*`), resolves nothing about the
-- caller because it discloses nothing about them, and writes nothing — so no
-- audit row.

create or replace function public.customer_errand_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'enabled',            public.pricing__setting_bool('features.custom_errands', true),
    'min_budget_kobo',    greatest(round(public.pricing__setting_num('errands.min_budget_kobo', 10000))::bigint, 1),
    'max_budget_kobo',    greatest(round(public.pricing__setting_num('errands.max_budget_kobo', 5000000))::bigint, 1),
    'service_fee_kobo',   greatest(round(public.pricing__setting_num('pricing.custom_errand_service_fee_kobo', 50000))::bigint, 0),
    'max_description',    500,
    'budget_charged',     false,
    'villages',           coalesce(public.customer_villages(), '[]'::jsonb));
end;
$fn$;

comment on function public.customer_errand_options() is
  'What the Zipu m form needs before the customer types: whether custom errands are enabled, the budget bounds errand.budget_kobo will be judged against, the flat service fee, and the active villages (delegated to Nneka''s customer_villages from 20260912000003, not a second copy) whose centre points are the fallback dropoff when a customer declines location permission. Every figure is a public admin_settings value read through the same helpers order__price uses, so the form and the price agree by construction. budget_charged is false and says so out loud: the budget is a cap the rider may spend, not a charge.';

-- ----------------------------------------------------------------------------
-- 5. Grants (contract §5)
-- ----------------------------------------------------------------------------
-- `quote_errand_pricing` matches `quote_order_pricing`: signed-in customers and
-- the service role, never anon. `order__price` is internal and stays internal —
-- `create or replace` preserves an existing ACL, but the revoke is restated
-- rather than assumed, because "it probably kept the grants" is how a
-- considered boundary turns into a disclosure.
--
-- No view is added or changed by this migration, so there is no
-- EXECUTE-laundering surface here (02-GUIDELINES.md). Verified anyway with
-- scripts/qa/view-execute-privileges.sql.

revoke all on function public.quote_errand_pricing(geography, bigint, uuid, timestamptz) from public, anon;
grant execute on function public.quote_errand_pricing(geography, bigint, uuid, timestamptz) to authenticated, service_role;

revoke all on function public.customer_errand_options() from public, anon;
grant execute on function public.customer_errand_options() to authenticated, service_role;

revoke all on function public.order__price(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.order__price(jsonb, jsonb) to service_role;
