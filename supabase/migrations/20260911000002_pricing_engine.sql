-- Pricing engine
-- ============================================================================
-- Nkiru's slice of the money build. See docs/money-build/04-TASKS/nkiru.md.
--
-- Before this file, seven `pricing.*` settings existed and no server function
-- read one of them: the customer's price was assembled in client JavaScript,
-- `pricing.night_multiplier` and `pricing.rain_multiplier` were levers attached
-- to nothing, and `orders.delivery_fee_kobo` was simultaneously what the
-- customer paid and what the runner earned.
--
-- `quote_order_pricing` is the one place a price is computed. It returns every
-- line the customer pays AND what the runner earns, as separate numbers.
-- `pricing.runner_fee_pct_of_delivery` ships at 100, so the two are equal and
-- behaviour is unchanged (ADR-005) -- but promotions, rain pay and commission
-- all become possible without another migration on a live money table.
--
-- Arithmetic rules (docs/money-build/03-GUIDELINES.md):
--   * integer kobo everywhere; `numeric` only for percentages and multipliers
--   * round ONCE at the end of each money line -- the four multipliers are
--     multiplied together and applied to one unrounded product
--   * distance comes from PostGIS against the vendor's stored location, never
--     from a number the client supplied
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Settings
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('pricing.runner_fee_pct_of_delivery', '100'::jsonb,
   'What share of the customer''s delivery fee the runner is paid. 100 means the runner is paid exactly what the customer was charged, which is the behaviour before the money build. Lower it to fund a promotion; the customer''s price does not move. Clamped to 0-100.',
   false)
on conflict (key) do nothing;

-- Rain has no feed in this platform. It is a switch an operator throws when it
-- is raining, and `pricing.rain_multiplier` only applies while it is on.
-- Seeded from the value of the flag it supersedes so a live toggle is not lost.
insert into public.admin_settings (key, value, description, is_public)
select
  'pricing.rain_active',
  coalesce((select s.value from public.admin_settings s
             where s.key = 'features.rain_multiplier_active'
               and jsonb_typeof(s.value) = 'boolean'), 'false'::jsonb),
  'Manual weather switch. While this is on, pricing.rain_multiplier is applied to every delivery fee. There is no weather feed -- an operator turns it on when it rains and off when it stops.',
  true
on conflict (key) do nothing;

-- Market-day uplift, one multiplier per Igbo market day. The four keys are
-- generated from public.market_day() over four consecutive dates rather than
-- written as literals, so this file cannot disagree with that function (and
-- carries no non-ASCII day names of its own).
insert into public.admin_settings (key, value, description, is_public)
select
  'pricing.market_day_multipliers',
  (select jsonb_object_agg(public.market_day(d::date), 1.0)
     from generate_series(current_date, current_date + 3, interval '1 day') d),
  'Delivery-fee multiplier per Igbo market day. 1.0 on every day means no effect, which is how it ships. Market day is the busiest trading day in a village and the hardest to find a rider on.',
  true
on conflict (key) do nothing;

-- `features.rain_multiplier_active` predates this engine and described itself as
-- the manual weather trigger. It never drove anything, and from here the engine
-- reads `pricing.rain_active` only. Say so where an operator will read it
-- rather than leaving a switch on the page that quietly does nothing.
update public.admin_settings
   set description = 'Superseded by pricing.rain_active (Pricing tab). This flag no longer affects pricing.'
 where key = 'features.rain_multiplier_active';

update public.admin_settings
   set description = 'Uplift applied to the delivery fee while pricing.rain_active is on.'
 where key = 'pricing.rain_multiplier';

-- ----------------------------------------------------------------------------
-- 2. Setting readers
-- ----------------------------------------------------------------------------
-- Typed, total, and safe against a setting of the wrong jsonb type: a key that
-- has been edited into a string or an object falls back to the default instead
-- of raising halfway through pricing an order.

create or replace function public.pricing__setting_num(_key text, _default numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (s.value #>> '{}')::numeric
       from public.admin_settings s
      where s.key = _key and jsonb_typeof(s.value) = 'number'),
    _default);
$$;

create or replace function public.pricing__setting_bool(_key text, _default boolean)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (s.value #>> '{}')::boolean
       from public.admin_settings s
      where s.key = _key and jsonb_typeof(s.value) = 'boolean'),
    _default);
$$;

create or replace function public.pricing__setting_obj(_key text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.value
       from public.admin_settings s
      where s.key = _key and jsonb_typeof(s.value) = 'object'),
    '{}'::jsonb);
$$;

-- "HH:MM" from a settings key, or the fallback. Validated by shape so a typo
-- cannot raise inside the quote.
create or replace function public.pricing__setting_time(_key text, _default time)
returns time
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (s.value #>> '{}')::time
       from public.admin_settings s
      where s.key = _key
        and jsonb_typeof(s.value) = 'string'
        and (s.value #>> '{}') ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$'),
    _default);
$$;

-- A multiplier is never null and never negative. Zero is allowed (it is a
-- free-delivery lever); the minimum-fee clamp is what keeps a silly value from
-- reaching the runner.
create or replace function public.pricing__clean_multiplier(_value numeric)
returns numeric
language sql
immutable
security definer
set search_path = public
as $$
  select greatest(coalesce(_value, 1.0), 0);
$$;

-- ----------------------------------------------------------------------------
-- 3. The four multipliers
-- ----------------------------------------------------------------------------

-- Night. The window is the existing `hours.night_surge_*` pair, read in
-- `hours.timezone` (Africa/Lagos), and it wraps midnight: 22:00 to 05:59.
create or replace function public.pricing__night_multiplier(_at timestamptz default now())
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz    text := coalesce(nullif(public.billing__setting_text('hours.timezone', 'Africa/Lagos'), ''), 'Africa/Lagos');
  v_start time := public.pricing__setting_time('hours.night_surge_start', time '22:00');
  v_end   time := public.pricing__setting_time('hours.night_surge_end',   time '06:00');
  v_local time;
  v_night boolean;
begin
  begin
    v_local := (coalesce(_at, now()) at time zone v_tz)::time;
  exception when others then
    v_local := (coalesce(_at, now()) at time zone 'Africa/Lagos')::time;
  end;

  v_night := case
    when v_start = v_end then false                                    -- an empty window
    when v_start <  v_end then v_local >= v_start and v_local < v_end
    else                       v_local >= v_start or  v_local < v_end  -- wraps midnight
  end;

  return case when v_night
    then public.pricing__clean_multiplier(public.pricing__setting_num('pricing.night_multiplier', 1.0))
    else 1.0 end;
end;
$$;

-- Surge, per delivery village, from `pricing.surge_zones`. The setting is
-- documented as village name -> multiplier ({"Ozzuh": 1.5}); a village id key is
-- accepted too, and names match case-insensitively, because an operator typing
-- a village name into a JSON editor should not be defeated by a capital letter.
create or replace function public.pricing__surge_multiplier(_village_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_zones jsonb := public.pricing__setting_obj('pricing.surge_zones');
  v_name  text;
  v_raw   text;
begin
  if _village_id is null or v_zones = '{}'::jsonb then
    return 1.0;
  end if;

  select v.name into v_name from public.villages v where v.id = _village_id;

  select z.value into v_raw
    from jsonb_each_text(v_zones) z
   where z.key = _village_id::text
      or (v_name is not null and lower(z.key) = lower(v_name))
   order by (z.key = _village_id::text) desc
   limit 1;

  if v_raw is null or v_raw !~ '^[0-9]+(\.[0-9]+)?$' then
    return 1.0;
  end if;

  return public.pricing__clean_multiplier(v_raw::numeric);
end;
$$;

-- Rain. Manual switch, because there is no weather feed in this platform. If a
-- feed is ever added, this function is the only thing that has to change.
create or replace function public.pricing__rain_multiplier()
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.pricing__setting_bool('pricing.rain_active', false)
      then public.pricing__clean_multiplier(public.pricing__setting_num('pricing.rain_multiplier', 1.0))
    else 1.0
  end;
$$;

-- Market day, from the same public.market_day() every other surface uses.
create or replace function public.pricing__market_day_multiplier(_at timestamptz default now())
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz  text := coalesce(nullif(public.billing__setting_text('hours.timezone', 'Africa/Lagos'), ''), 'Africa/Lagos');
  v_day text;
  v_raw text;
begin
  begin
    v_day := public.market_day((coalesce(_at, now()) at time zone v_tz)::date);
  exception when others then
    v_day := public.market_day((coalesce(_at, now()) at time zone 'Africa/Lagos')::date);
  end;

  if v_day is null then
    return 1.0;
  end if;

  select z.value into v_raw
    from jsonb_each_text(public.pricing__setting_obj('pricing.market_day_multipliers')) z
   where lower(z.key) = lower(v_day)
   limit 1;

  if v_raw is null or v_raw !~ '^[0-9]+(\.[0-9]+)?$' then
    return 1.0;
  end if;

  return public.pricing__clean_multiplier(v_raw::numeric);
end;
$$;

-- The market day for an instant. Separate from the multiplier so the quote can
-- name the day even when the multiplier is 1.0.
create or replace function public.pricing__market_day_at(_at timestamptz default now())
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz text := coalesce(nullif(public.billing__setting_text('hours.timezone', 'Africa/Lagos'), ''), 'Africa/Lagos');
begin
  return public.market_day((coalesce(_at, now()) at time zone v_tz)::date);
exception when others then
  return public.market_day((coalesce(_at, now()) at time zone 'Africa/Lagos')::date);
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. The runner's share of the delivery fee
-- ----------------------------------------------------------------------------
-- The policy behind `orders.runner_fee_kobo` (Obiora's column, ADR-005). One
-- rounding, and the percentage is clamped to 0-100: a runner fee above the
-- customer's delivery fee is a platform subsidy, and until settlement records
-- that subsidy as a negative `runner_incentive` row the order would fail
-- `order_settlement_check`. See docs/money-build/08-FINDINGS.md.

create or replace function public.pricing__runner_fee_kobo(_delivery_fee_kobo bigint)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select round(
    greatest(coalesce(_delivery_fee_kobo, 0), 0)
    * least(greatest(public.pricing__setting_num('pricing.runner_fee_pct_of_delivery', 100), 0), 100)
    / 100.0
  )::bigint;
$$;

-- ----------------------------------------------------------------------------
-- 5. quote_order_pricing -- the one place a price is computed
-- ----------------------------------------------------------------------------

create or replace function public.quote_order_pricing(
  _vendor_id     uuid,
  _dropoff       geography(point, 4326),
  _subtotal_kobo bigint,
  _village_id    uuid default null,
  _at            timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_vendor        public.vendors%rowtype;
  v_at            timestamptz := coalesce(_at, now());
  v_subtotal      bigint := greatest(coalesce(_subtotal_kobo, 0), 0);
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
  v_raw_fee       numeric;   -- stays numeric until after the clamp, so a wild
                             -- multiplier cannot overflow bigint mid-quote
  v_min_fee       bigint;
  v_max_fee       bigint;
  v_fee           bigint;
  v_clamped       text;
  v_service_pct   numeric;
  v_service_cap   bigint;
  v_service       bigint;
  v_runner_pct    numeric;
  v_runner_fee    bigint;
  v_cat_min_raw   text;
  v_cat_min       bigint;
  v_min_order     bigint;
  v_min_order_src text;
begin
  if _dropoff is null then
    raise exception 'dropoff_required' using errcode = 'P0001',
      detail = 'quote_order_pricing measures the distance itself; it needs the delivery point.';
  end if;

  if _vendor_id is null then
    raise exception 'vendor_required' using errcode = 'P0001',
      detail = 'There is no pickup point without a vendor. Custom errands are not priced by this function yet.';
  end if;

  select * into v_vendor from public.vendors where id = _vendor_id;
  if v_vendor.id is null then
    raise exception 'vendor_not_found' using errcode = 'P0001', detail = _vendor_id::text;
  end if;
  if v_vendor.location is null then
    raise exception 'vendor_has_no_location' using errcode = 'P0001', detail = v_vendor.name;
  end if;

  -- distance: PostGIS, the vendor's stored point to the dropoff. Never a
  -- number the client handed us.
  v_distance_m := round(ST_Distance(v_vendor.location, _dropoff))::int;

  -- which village is being delivered to, for surge
  if _village_id is not null then
    select v.id, v.name into v_village_id, v_village_name
      from public.villages v where v.id = _village_id;
    if v_village_id is not null then
      v_village_src := 'given';
    end if;
  end if;

  if v_village_id is null then
    select v.id, v.name into v_village_id, v_village_name
      from public.villages v
     where v.active and v.boundary is not null and ST_Covers(v.boundary, _dropoff)
     limit 1;
    if v_village_id is not null then
      v_village_src := 'boundary';
    end if;
  end if;

  if v_village_id is null then
    select v.id, v.name into v_village_id, v_village_name
      from public.villages v
     where v.active and ST_DWithin(v.location, _dropoff, 10000)
     order by ST_Distance(v.location, _dropoff) asc
     limit 1;
    if v_village_id is not null then
      v_village_src := 'nearest';
    end if;
  end if;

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
  v_max_fee := greatest(v_max_fee, v_min_fee);   -- a max below the min would price nothing

  if v_raw_fee < v_min_fee then
    v_fee := v_min_fee; v_clamped := 'min';
  elsif v_raw_fee > v_max_fee then
    v_fee := v_max_fee; v_clamped := 'max';
  else
    v_fee := v_raw_fee::bigint; v_clamped := null;
  end if;

  -- 6. service fee ----------------------------------------------------------
  v_service_pct := greatest(public.pricing__setting_num('pricing.service_fee_pct', 2.5), 0);
  v_service_cap := greatest(round(public.pricing__setting_num('pricing.service_fee_max_kobo', 30000))::bigint, 0);
  v_service     := least(round(v_subtotal * v_service_pct / 100.0), v_service_cap)::bigint;

  -- 7. the runner's fee -----------------------------------------------------
  v_runner_pct := least(greatest(public.pricing__setting_num('pricing.runner_fee_pct_of_delivery', 100), 0), 100);
  v_runner_fee := public.pricing__runner_fee_kobo(v_fee);

  -- minimum basket: the stricter of the vendor's own floor and the platform's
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
  end;

  return jsonb_build_object(
    'vendor_id',         v_vendor.id,
    'currency',          'NGN',
    'quoted_at',         v_at,
    'distance_meters',   v_distance_m,
    'subtotal_kobo',     v_subtotal,
    'delivery_fee_kobo', v_fee,
    'runner_fee_kobo',   v_runner_fee,
    'service_fee_kobo',  v_service,
    'total_kobo',        v_subtotal + v_fee + v_service,
    'min_order_kobo',    v_min_order,
    'meets_minimum',     v_subtotal >= v_min_order,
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
      'service_fee_pct',       v_service_pct,
      'service_fee_cap_kobo',  v_service_cap,
      'runner_fee_pct',        v_runner_pct,
      'village_id',            v_village_id,
      'village_name',          v_village_name,
      'village_source',        v_village_src,
      'min_order_source',      v_min_order_src,
      'timezone',              coalesce(nullif(public.billing__setting_text('hours.timezone', 'Africa/Lagos'), ''), 'Africa/Lagos')
    )
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Comments
-- ----------------------------------------------------------------------------

comment on function public.quote_order_pricing(uuid, geography, bigint, uuid, timestamptz) is
  'The one server-side price. Given a vendor (the pickup), a dropoff point and a basket, returns every line the customer pays and, separately, what the runner earns. Distance is measured with PostGIS against the vendor''s stored location -- a client-supplied distance is never trusted. Fee = (base + round(km * per_km)) * night * surge * rain * market_day, rounded once, then clamped to [pricing.min_delivery_fee_kobo, pricing.max_delivery_fee_kobo] with breakdown.clamped_to naming the bound. runner_fee_kobo = round(delivery_fee_kobo * pricing.runner_fee_pct_of_delivery / 100), which ships at 100 so the two are equal (ADR-005). Codes: dropoff_required, vendor_required, vendor_not_found, vendor_has_no_location.';

comment on function public.pricing__runner_fee_kobo(bigint) is
  'The policy behind orders.runner_fee_kobo: the runner''s share of a customer delivery fee, rounded once. The percentage is clamped to 0-100.';

comment on function public.pricing__night_multiplier(timestamptz) is
  'pricing.night_multiplier when the local time (hours.timezone) falls inside the hours.night_surge_start/end window, which wraps midnight; 1.0 otherwise.';

comment on function public.pricing__surge_multiplier(uuid) is
  'Per-village multiplier from pricing.surge_zones, keyed by village name (case-insensitive) or village id; 1.0 when the village is not listed.';

comment on function public.pricing__rain_multiplier() is
  'pricing.rain_multiplier while pricing.rain_active is on, 1.0 otherwise. There is no weather feed in this platform; rain is a switch an operator throws.';

comment on function public.pricing__market_day_multiplier(timestamptz) is
  'Per-market-day multiplier from pricing.market_day_multipliers, using public.market_day(); 1.0 when the day is not listed. Ships at 1.0 on every day.';

comment on function public.pricing__market_day_at(timestamptz) is
  'The Igbo market day for an instant, in hours.timezone. Used by quote_order_pricing so the breakdown can name the day even at a multiplier of 1.0.';

comment on function public.pricing__setting_num(text, numeric) is
  'A numeric admin_settings value, or the default when the key is missing or has been edited into another jsonb type.';

comment on function public.pricing__setting_bool(text, boolean) is
  'A boolean admin_settings value, or the default when the key is missing or has been edited into another jsonb type.';

comment on function public.pricing__setting_obj(text) is
  'An object admin_settings value, or {} when the key is missing or has been edited into another jsonb type.';

comment on function public.pricing__setting_time(text, time) is
  'An "HH:MM" admin_settings value, or the default when the key is missing, not a string, or not a valid 24-hour time.';

comment on function public.pricing__clean_multiplier(numeric) is
  'A multiplier that is never null and never negative.';

-- ----------------------------------------------------------------------------
-- 7. Grants
-- ----------------------------------------------------------------------------
-- pricing__* are internal (contract section 7): the quote runs them as its
-- definer, so no client needs execute on them.

revoke all on function public.pricing__setting_num(text, numeric)         from public, anon, authenticated;
revoke all on function public.pricing__setting_bool(text, boolean)        from public, anon, authenticated;
revoke all on function public.pricing__setting_obj(text)                  from public, anon, authenticated;
revoke all on function public.pricing__setting_time(text, time)           from public, anon, authenticated;
revoke all on function public.pricing__clean_multiplier(numeric)          from public, anon, authenticated;
revoke all on function public.pricing__night_multiplier(timestamptz)      from public, anon, authenticated;
revoke all on function public.pricing__surge_multiplier(uuid)             from public, anon, authenticated;
revoke all on function public.pricing__rain_multiplier()                  from public, anon, authenticated;
revoke all on function public.pricing__market_day_multiplier(timestamptz) from public, anon, authenticated;
revoke all on function public.pricing__market_day_at(timestamptz)         from public, anon, authenticated;
revoke all on function public.pricing__runner_fee_kobo(bigint)            from public, anon, authenticated;

grant execute on function public.pricing__setting_num(text, numeric)         to service_role;
grant execute on function public.pricing__setting_bool(text, boolean)        to service_role;
grant execute on function public.pricing__setting_obj(text)                  to service_role;
grant execute on function public.pricing__setting_time(text, time)           to service_role;
grant execute on function public.pricing__clean_multiplier(numeric)          to service_role;
grant execute on function public.pricing__night_multiplier(timestamptz)      to service_role;
grant execute on function public.pricing__surge_multiplier(uuid)             to service_role;
grant execute on function public.pricing__rain_multiplier()                  to service_role;
grant execute on function public.pricing__market_day_multiplier(timestamptz) to service_role;
grant execute on function public.pricing__market_day_at(timestamptz)         to service_role;
grant execute on function public.pricing__runner_fee_kobo(bigint)            to service_role;

-- The quote itself is for signed-in customers (and the apps' service role).
revoke all on function public.quote_order_pricing(uuid, geography, bigint, uuid, timestamptz) from public, anon;
grant execute on function public.quote_order_pricing(uuid, geography, bigint, uuid, timestamptz) to authenticated, service_role;
