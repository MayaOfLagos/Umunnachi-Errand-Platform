-- Owner-answers build, G5 / G6 / G7 — owner answers F20, F21, F23 (decision D6).
--
-- Three pricing answers, each a setting whose default is exactly what the
-- platform does today. Nothing here changes a single quote, a single basket
-- rule or a single rider's commission until an admin moves one of them, and
-- that is measured rather than promised:
-- `scripts/qa/oa-g67-quote-fingerprint.sql` re-quotes every priced order on the
-- platform at a fixed instant and hashes the money.
--
-- G5 — F20. No commission on a boost Errand pays. `orders.runner_fee_kobo` is
--      separate from the customer's delivery fee (ADR-005) so that free
--      delivery, rain pay and market-day uplift become possible without another
--      migration on a live money table. The moment Errand pays a rider MORE
--      than the customer paid for delivery, the difference is Errand's own
--      money going out -- and taking a commission on it is Errand charging
--      itself a fee for its own generosity, then booking the fee as revenue.
--      `pricing.commission_on_boost` ships false: commission is charged on the
--      delivery fee, and the boost passes to the rider whole. It changes
--      nothing today because `pricing.runner_fee_pct_of_delivery` is 100 and no
--      order on the platform has a runner fee above its delivery fee.
--
-- G6 — F21. The stricter of the stall's floor and the category floor wins.
--      That is what `quote_order_pricing` already did; what it did NOT do was
--      say so anywhere an admin could change it, and `order__validate_cart`
--      checked only the stall's own floor, so the two disagreed whenever a
--      category floor was higher. `pricing.min_order_rule` names the rule,
--      ships as `stricter`, and both checks now read it from one place. Every
--      floor on the platform is 0 today, so nothing changes either way.
--
-- G7 — F23. The straight-line distance stands. The owner was asked whether the
--      fee should account for roads being longer than the crow flies and
--      answered that it should not. `pricing.road_distance_factor` ships at
--      1.0, which is that answer written down where it can be revisited
--      without a migration. `distance_meters` on the quote stays the distance
--      PostGIS actually measured -- the measurement is not the place to put a
--      business decision -- and the fee is charged on
--      `breakdown.charged_distance_meters`, which is the measurement times the
--      factor. At 1.0 they are the same integer.

-- PostGIS lives in the `extensions` schema, and `db push` does not put it on
-- the path: `quote_order_pricing`'s signature names a geography, so without
-- this the regprocedure cast below cannot resolve the function at all.
set local search_path = public, extensions;

create or replace function pg_temp.oa_edit_fn(_fn regprocedure, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src text;
  v_out text;
  i     int;
  n     int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_functiondef(_fn), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'oa_edit_fn %: anchor % occurs % times, expected once: %', _fn, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'oa_edit_fn %: no change', _fn; end if;
  execute v_out;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. The three settings
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('pricing.commission_on_boost', 'false'::jsonb,
   'Whether Errand takes its runner commission on the part of a rider''s fee that Errand itself is paying. A rider''s fee can be raised above the delivery fee the customer paid -- free delivery, rain pay, a market-day uplift -- and that difference is Errand''s money. Off, which is how it ships, means commission is charged on the delivery fee only and the boost reaches the rider whole. On means commission is charged on the whole fee, including the part Errand added.',
   false, false),
  ('pricing.min_order_rule', '"stricter"'::jsonb,
   'Which minimum basket a stall must meet. "stricter" -- how it ships -- takes the higher of the stall''s own minimum and the platform minimum for its category, so a stall cannot undercut a category floor. "vendor" lets each stall set its own and ignores the category floor entirely. Every floor on the platform is currently zero, so the two rules give the same answer until one is set.',
   true, false),
  ('pricing.road_distance_factor', '1.0'::jsonb,
   'What the distance used for pricing is multiplied by. The fee is measured as the crow flies from the stall to the drop-off; a road is always longer. 1.0 -- how it ships, and the owner''s answer -- charges the straight line exactly. 1.3 would charge a two-kilometre straight line as 2.6 km. The distance shown on a quote is always the one actually measured; only what is charged moves.',
   true, false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. G6 — one place that answers "what must this basket reach?"
-- ----------------------------------------------------------------------------

create or replace function public.pricing__min_order(_vendor_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_vendor  public.vendors%rowtype;
  v_rule    text;
  v_cat_raw text;
  v_cat     bigint;
  v_vend    bigint;
  v_min     bigint;
  v_src     text;
begin
  select * into v_vendor from public.vendors where id = _vendor_id;
  if not found then
    return jsonb_build_object('min_order_kobo', 0, 'source', 'vendor', 'rule', 'stricter',
                              'vendor_kobo', 0, 'category_kobo', null);
  end if;

  -- Anything that is not one of the two rules is the shipped rule. A typo in a
  -- free-text field must not quietly drop a platform floor (admin-control U1).
  v_rule := coalesce(nullif(public.billing__setting_text('pricing.min_order_rule', 'stricter'), ''), 'stricter');
  if v_rule not in ('stricter', 'vendor') then v_rule := 'stricter'; end if;

  v_cat_raw := public.pricing__setting_obj('pricing.min_order_kobo') ->> v_vendor.category::text;
  if v_cat_raw ~ '^[0-9]+$' then v_cat := v_cat_raw::bigint; end if;
  v_vend := greatest(coalesce(v_vendor.min_order_kobo, 0), 0);

  if v_rule = 'vendor' then
    v_min := v_vend;
    v_src := 'vendor';
  else
    v_min := greatest(v_vend, coalesce(v_cat, 0));
    -- Kept letter for letter from quote_order_pricing, so `min_order_source`
    -- reads the same on every quote it has ever returned.
    v_src := case
      when coalesce(v_cat, -1) = coalesce(v_vendor.min_order_kobo, -1) then 'both'
      when v_min = coalesce(v_cat, -1) then 'category'
      else 'vendor'
    end;
  end if;

  return jsonb_build_object(
    'min_order_kobo', v_min,
    'source',         v_src,
    'rule',           v_rule,
    'vendor_kobo',    v_vend,
    'category_kobo',  v_cat);
end;
$fn$;

comment on function public.pricing__min_order(uuid) is
  'G6 (owner answer F21). What a basket at this stall must reach, and why: the stricter of the stall''s own floor and its category floor, or the stall''s alone when pricing.min_order_rule is "vendor". The one place both the quote and the cart check read, so they can never disagree. Every floor ships at zero.';

revoke all on function public.pricing__min_order(uuid) from public, anon;
grant execute on function public.pricing__min_order(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. G6 + G7 inside quote_order_pricing
-- ----------------------------------------------------------------------------

select pg_temp.oa_edit_fn(
  'public.quote_order_pricing(uuid, extensions.geography, bigint, uuid, timestamptz)'::regprocedure,
  array[
$a1$  v_cat_min_raw   text;$a1$,
$a2$  -- distance: PostGIS, the vendor's stored point to the dropoff. Never a
  -- number the client handed us.
  v_distance_m := round(ST_Distance(v_vendor.location, _dropoff))::int;$a2$,
$a3$  v_distance_kobo := round(v_distance_m / 1000.0 * v_per_km)::bigint;$a3$,
$a4$  -- minimum basket: the stricter of the vendor's own floor and the platform's
  -- floor for that category, so a vendor cannot undercut a platform minimum.
  v_cat_min_raw := public.pricing__setting_obj('pricing.min_order_kobo') ->> v_vendor.category::text;
  if v_cat_min_raw ~ '^[0-9]+$' then
    v_cat_min := v_cat_min_raw::bigint;
  end if;

  v_min_order := greatest(coalesce(v_vendor.min_order_kobo, 0), coalesce(v_cat_min, 0));
  v_min_order_src := case
    when coalesce(v_cat_min, -1) = coalesce(v_vendor.min_order_kobo, -1) then 'both'
    when v_min_order = coalesce(v_cat_min, -1) then 'category'
    else 'vendor'
  end;$a4$,
$a5$      'distance_kobo',         v_distance_kobo,
      'per_km_kobo',           v_per_km,$a5$,
$a6$      'min_order_source',      v_min_order_src,$a6$
  ],
  array[
$b1$  v_cat_min_raw   text;
  v_road_factor   numeric;
  v_charged_m     int;
  v_min_row       jsonb;$b1$,
$b2$  -- distance: PostGIS, the vendor's stored point to the dropoff. Never a
  -- number the client handed us.
  v_distance_m := round(ST_Distance(v_vendor.location, _dropoff))::int;

  -- G7 (owner answer F23). The straight line is what was measured and what the
  -- quote reports; the factor decides what is charged for it. The owner's
  -- answer is 1.0 -- charge the straight line -- so the two are the same
  -- integer on every quote until an admin changes it. Clamped at 1.0 from
  -- below: a factor under one would charge less than the shortest possible
  -- route, which is not a pricing policy, it is a mistake.
  v_road_factor := greatest(public.pricing__setting_num('pricing.road_distance_factor', 1.0), 1.0);
  v_charged_m   := round(v_distance_m * v_road_factor)::int;$b2$,
$b3$  v_distance_kobo := round(v_charged_m / 1000.0 * v_per_km)::bigint;$b3$,
$b4$  -- minimum basket (G6, owner answer F21): pricing__min_order is the one place
  -- that decides, so the cart check and the quote can never disagree about what
  -- a basket must reach. It ships as `stricter` -- the higher of the stall's own
  -- floor and its category floor -- which is what this function always did.
  v_min_row       := public.pricing__min_order(v_vendor.id);
  v_min_order     := (v_min_row ->> 'min_order_kobo')::bigint;
  v_min_order_src := v_min_row ->> 'source';
  v_cat_min       := nullif(v_min_row ->> 'category_kobo', '')::bigint;$b4$,
$b5$      'distance_kobo',         v_distance_kobo,
      'per_km_kobo',           v_per_km,
      'road_distance_factor',      v_road_factor,
      'charged_distance_meters',   v_charged_m,$b5$,
$b6$      'min_order_source',      v_min_order_src,
      'min_order_rule',        v_min_row ->> 'rule',
      'min_order_vendor_kobo', (v_min_row ->> 'vendor_kobo')::bigint,$b6$
  ]);

comment on function public.quote_order_pricing(uuid, geography, bigint, uuid, timestamptz) is
  'The one server-side price. Given a vendor (the pickup), a dropoff point and a basket, returns every line the customer pays and, separately, what the runner earns. Distance is measured with PostGIS against the vendor''s stored location -- a client-supplied distance is never trusted -- and charged as that distance times pricing.road_distance_factor, which ships at 1.0 so the charged distance is the measured one (owner answer F23). Fee = (base + round(charged_km * per_km)) * night * surge * rain * market_day, rounded once, then clamped to [pricing.min_delivery_fee_kobo, pricing.max_delivery_fee_kobo] with breakdown.clamped_to naming the bound. runner_fee_kobo = round(delivery_fee_kobo * pricing.runner_fee_pct_of_delivery / 100), which ships at 100 so the two are equal (ADR-005). The basket minimum comes from pricing__min_order, which the cart check reads too (owner answer F21). Codes: dropoff_required, vendor_required, vendor_not_found, vendor_has_no_location.';

-- ----------------------------------------------------------------------------
-- 4. G6 — the cart check reads the same rule
-- ----------------------------------------------------------------------------

select pg_temp.oa_edit_fn(
  'public.order__validate_cart(uuid, jsonb)'::regprocedure,
  array[
$c1$  if v_sub < coalesce(v_vendor.min_order_kobo, 0) then
    raise exception 'below_minimum_basket' using errcode = 'P0001',
      detail = format('subtotal %s, %s''s minimum %s', v_sub, v_vendor.name, v_vendor.min_order_kobo),
      hint   = 'Add a little more to the basket.';
  end if;$c1$
  ],
  array[
$d1$  -- G6 (owner answer F21). This used to check the stall's own floor and
  -- nothing else, while the quote a few milliseconds later checked the stricter
  -- of the stall's and the category's. The two agreed only because every floor
  -- is zero; the moment a category floor was set, a basket would have passed
  -- here and been refused there with a different number in the message.
  declare
    v_min_row jsonb := public.pricing__min_order(v_vendor.id);
    v_min     bigint := (v_min_row ->> 'min_order_kobo')::bigint;
  begin
    if v_sub < v_min then
      raise exception 'below_minimum_basket' using errcode = 'P0001',
        detail = format('subtotal %s, %s''s minimum %s (%s)', v_sub, v_vendor.name, v_min, v_min_row ->> 'source'),
        hint   = 'Add a little more to the basket.';
    end if;
  end;$d1$
  ]);

-- ----------------------------------------------------------------------------
-- 5. G5 — no commission on a boost Errand pays
-- ----------------------------------------------------------------------------

create or replace function public.settle__runner_commission(
  _order_id        uuid,
  _runner_id       uuid,
  _runner_fee_kobo bigint
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v          jsonb;
  v_fee      bigint := greatest(coalesce(_runner_fee_kobo, 0), 0);
  v_delivery bigint;
  v_base     bigint;
begin
  select coalesce(o.delivery_fee_kobo, 0) into v_delivery
    from public.orders o where o.id = _order_id;

  -- G5 (owner answer F20). What the commission is charged on. Off -- how it
  -- ships -- the base is the delivery fee the customer actually paid, so the
  -- part Errand added on top of it reaches the rider whole. If the order cannot
  -- be read at all the base is the fee, which is what this function did before
  -- the setting existed: a missing row is never a reason to change what
  -- somebody is paid.
  v_base := case
    when public.pricing__setting_bool('pricing.commission_on_boost', false) then v_fee
    when v_delivery is null then v_fee
    else least(v_fee, greatest(v_delivery, 0))
  end;

  v := public.runner__commission_on(_runner_id, v_base);

  return jsonb_build_object(
    'commission_kobo', coalesce((v ->> 'commission_kobo')::bigint, 0),
    'rate_pct',        coalesce((v ->> 'rate_pct')::numeric, 0),
    'cap_kobo',        nullif(v ->> 'cap_kobo', '')::bigint,
    'source',          coalesce(v ->> 'source', 'none'),
    'plan_code',       v ->> 'plan_code',
    -- What the percentage was applied to, and what it was not applied to. Both
    -- are new, both are additive, and the rider's earnings screens can say
    -- "the extra Errand added is yours" with a number behind it.
    'fee_kobo',             v_fee,
    'commission_base_kobo', v_base,
    'boost_kobo',           greatest(0, v_fee - v_base));
end;
$fn$;

comment on function public.settle__runner_commission(uuid, uuid, bigint) is
  'Seam 2. What Errand keeps from one trip. The rate and cap come from runner__commission_on (plan, override or the platform percentage); the BASE comes from pricing.commission_on_boost (owner answer F20): off, which is how it ships, charges commission on the customer''s delivery fee only, so anything Errand adds on top of it -- rain pay, a market-day uplift, free delivery -- reaches the rider whole. On charges the whole fee. Identical today for every order on the platform, because no order has a runner fee above its delivery fee. Returns commission_kobo, rate_pct, cap_kobo, source, plan_code, fee_kobo, commission_base_kobo and boost_kobo.';

revoke all on function public.settle__runner_commission(uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function public.settle__runner_commission(uuid, uuid, bigint) to service_role;
