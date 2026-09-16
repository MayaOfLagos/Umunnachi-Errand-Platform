-- =============================================================================
-- scripts/qa/custom-errand.test.sql — Adanna
--
-- Acceptance assertions for 20260912000006_custom_errand.sql. Run inside the
-- dry-run harness, which wraps everything in one transaction ending in rollback:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000006_custom_errand.sql \
--     scripts/qa/custom-errand.test.sql
--
-- Once the migration is applied, the migration argument can be dropped.
--
-- MOST OF THIS RUNS AS A REAL SIGNED-IN USER, not as the superuser the
-- Management API connects with. `supabase db query --linked` connects as a
-- superuser: every revoke is a no-op against it, RLS is bypassed and auth.uid()
-- is null, so a dry run proves arithmetic and nothing at all about access
-- (02-GUIDELINES.md). Every behavioural assertion below is made under
-- `set local role authenticated` with a real uid in request.jwt.claims — as the
-- customer for placement, and as the rider for the settlement run — and the
-- grant assertions read the catalogue instead of the caller so they are correct
-- even from a superuser connection.
--
-- Do not add `begin` or `rollback` here. A stray `commit` writes to the shared
-- project for real.
-- =============================================================================

-- Fix-second build P7: this file writes, so it refuses to run anywhere but
-- `scripts/qa/migration-dry-run.mjs`, which sets `qa.dry_run` inside the
-- transaction it rolls back. Run directly, this raises before anything else
-- and the implicit transaction writes nothing.
do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table qa_fx  (k text primary key, v jsonb) on commit drop;
create temp table qa_out (n int, label text, pass boolean, data jsonb) on commit drop;
grant select, insert, update on qa_fx  to authenticated;
grant select, insert on qa_out to authenticated;

-- -----------------------------------------------------------------------------
-- Fixtures — resolved live, nothing hard-coded but the names.
-- -----------------------------------------------------------------------------

-- A customer who has ordered before, so the row is a plausible one.
insert into qa_fx
select 'customer', jsonb_build_object('id', p.id, 'name', p.display_name)
  from public.orders o join public.profiles p on p.id = o.customer_id
 where o.type = 'vendor_order'
 order by o.placed_at desc limit 1;

-- A rider who has delivered before: has a wallet, a runners row and a status row.
insert into qa_fx
select 'runner', jsonb_build_object('id', r.user_id, 'name', p.display_name)
  from public.runners r
  join public.profiles p on p.id = r.user_id
  join public.wallets w on w.user_id = r.user_id
 where exists (select 1 from public.runner_status s where s.user_id = r.user_id)
   and exists (select 1 from public.orders o where o.runner_id = r.user_id and o.status = 'delivered')
 order by r.user_id limit 1;

-- A vendor, for the regression half: the errand branch must not have touched it.
insert into qa_fx
select 'vendor', jsonb_build_object(
         'id', v.id, 'name', v.name,
         'lng', ST_X(v.location::geometry), 'lat', ST_Y(v.location::geometry))
  from public.vendors v
 where v.status = 'open' and v.location is not null
   and exists (select 1 from public.menu_items m where m.vendor_id = v.id and m.is_available)
 order by v.name limit 1;

insert into qa_fx
select 'item', jsonb_build_object('id', m.id, 'name', m.name, 'price_kobo', m.price_kobo)
  from public.menu_items m
 where m.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor')
   and m.is_available
 order by m.price_kobo desc limit 1;

-- A dropoff 1.8 km due east of one market. Which market the QUOTE measures from
-- is not this file's to decide -- it resolves the nearest one itself -- so the
-- expected distance is resolved the same way, from the catalogue, rather than
-- assumed to be the market the dropoff was projected from. (It is not: these
-- four markets are close enough together that projecting away from one lands
-- nearer another, which is exactly the case worth having in a fixture.)
insert into qa_fx
select 'market', jsonb_build_object('id', m.id, 'name', m.name,
         'lng', ST_X(m.location::geometry), 'lat', ST_Y(m.location::geometry))
  from public.markets m order by m.name limit 1;

insert into qa_fx
select 'dropoff', jsonb_build_object('lng', ST_X(d.p::geometry), 'lat', ST_Y(d.p::geometry))
  from (select ST_Project(m.location, 1800, radians(90))::geography as p
          from public.markets m
         where m.id = (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'market')) d;

insert into qa_fx
select 'pickup', jsonb_build_object(
         'id', m.id, 'name', m.name,
         'distance_meters', round(ST_Distance(m.location, d.p))::int)
  from public.markets m,
  lateral (select ST_SetSRID(ST_MakePoint((x.v ->> 'lng')::double precision,
                                          (x.v ->> 'lat')::double precision), 4326)::geography as p
             from qa_fx x where x.k = 'dropoff') d
 order by ST_Distance(m.location, d.p) asc
 limit 1;

-- ARM THE SURGE FUSE, for assertion 36.
--
-- `pricing.surge_zones` ships `{}`, so every village's multiplier is 1.0 and a
-- naive "all villages price the same" probe would pass whether the client-chosen
-- village hole (`20260912000008`) is open or shut — it would test nothing and
-- report green, which is worse than not testing it. So the fuse Ifeoma described
-- is lit: the village this dropoff is actually in gets a 2.0 multiplier. Inside
-- the transaction, rolled back with everything else, and done here because
-- `address__village` is internal and the probe itself runs as a customer.
--
-- With this set, a seam that trusted `dropoff.village_id` would let a customer
-- claim a neighbouring village and pay half, and assertion 36 would see two
-- distinct fees instead of one.
insert into qa_fx
select 'surged_village', jsonb_build_object('id', v.id, 'name', v.name)
  from public.villages v
 where v.id = public.address__village(
         ST_SetSRID(ST_MakePoint((select (x.v ->> 'lng')::double precision from qa_fx x where x.k = 'dropoff'),
                                 (select (x.v ->> 'lat')::double precision from qa_fx x where x.k = 'dropoff')), 4326)::geography);

update public.admin_settings
   set value = jsonb_build_object((select v ->> 'name' from qa_fx where k = 'surged_village'), 2.0)
 where key = 'pricing.surge_zones';

insert into qa_out
select 0, 'fixtures resolved, surge fuse lit on the dropoff''s own village',
       (select count(*) from qa_fx) = 8
   and (select (s.value ->> (f.v ->> 'name'))::numeric
          from public.admin_settings s, qa_fx f
         where s.key = 'pricing.surge_zones' and f.k = 'surged_village') = 2.0,
       (select jsonb_object_agg(k, v) from qa_fx);

insert into qa_fx values
  ('counts_before', (select jsonb_build_object(
      'orders',       (select count(*) from public.orders),
      'order_items',  (select count(*) from public.order_items),
      'errands',      (select count(*) from public.custom_errand_details),
      'events',       (select count(*) from public.order_events))));

-- -----------------------------------------------------------------------------
-- An error-expecting helper. SECURITY INVOKER on purpose: it runs as whichever
-- role called it, so it cannot launder away the access it is meant to test.
-- -----------------------------------------------------------------------------

create or replace function public.qa__expect(_n int, _label text, _code text, _sql text)
returns void
language plpgsql
as $qa$
declare
  v_msg text;
begin
  begin
    execute _sql;
    insert into qa_out values (_n, _label, false,
      jsonb_build_object('expected', _code, 'got', 'NO ERROR'));
  exception when others then
    get stacked diagnostics v_msg = message_text;
    insert into qa_out values (_n, _label, v_msg = any(string_to_array(_code, '|')),
      jsonb_build_object('expected', _code, 'got', v_msg, 'sqlstate', sqlstate));
  end;
end;
$qa$;

-- =============================================================================
-- Part 1 · the catalogue: grants and settings, read from pg_* so a superuser
-- connection cannot make them look right.
-- =============================================================================

insert into qa_out
select 1, 'quote_errand_pricing is granted exactly like quote_order_pricing',
       has_function_privilege('authenticated', 'public.quote_errand_pricing(geography, bigint, uuid, timestamptz)', 'EXECUTE')
   and has_function_privilege('service_role',  'public.quote_errand_pricing(geography, bigint, uuid, timestamptz)', 'EXECUTE')
   and not has_function_privilege('anon',      'public.quote_errand_pricing(geography, bigint, uuid, timestamptz)', 'EXECUTE'),
       jsonb_build_object(
         'authenticated', has_function_privilege('authenticated', 'public.quote_errand_pricing(geography, bigint, uuid, timestamptz)', 'EXECUTE'),
         'anon',          has_function_privilege('anon', 'public.quote_errand_pricing(geography, bigint, uuid, timestamptz)', 'EXECUTE'),
         'reference_quote_order_pricing_authenticated',
                          has_function_privilege('authenticated', 'public.quote_order_pricing(uuid, geography, bigint, uuid, timestamptz)', 'EXECUTE'));

insert into qa_out
select 2, 'customer_errand_options is a customer door; anon is not',
       has_function_privilege('authenticated', 'public.customer_errand_options()', 'EXECUTE')
   and not has_function_privilege('anon', 'public.customer_errand_options()', 'EXECUTE'),
       jsonb_build_object(
         'authenticated', has_function_privilege('authenticated', 'public.customer_errand_options()', 'EXECUTE'),
         'anon',          has_function_privilege('anon', 'public.customer_errand_options()', 'EXECUTE'));

insert into qa_out
select 3, 'replacing seam 2 did not leak order__price to a client',
       not has_function_privilege('authenticated', 'public.order__price(jsonb, jsonb)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.order__price(jsonb, jsonb)', 'EXECUTE')
   and has_function_privilege('service_role', 'public.order__price(jsonb, jsonb)', 'EXECUTE'),
       jsonb_build_object(
         'authenticated', has_function_privilege('authenticated', 'public.order__price(jsonb, jsonb)', 'EXECUTE'),
         'anon',          has_function_privilege('anon', 'public.order__price(jsonb, jsonb)', 'EXECUTE'),
         'service_role',  has_function_privilege('service_role', 'public.order__price(jsonb, jsonb)', 'EXECUTE'));

insert into qa_out
select 4, 'every function this migration writes is security definer with a pinned search_path',
       count(*) = 3 and count(*) filter (where not prosecdef or config is null) = 0,
       jsonb_build_object('checked', jsonb_agg(proname),
                          'bad', coalesce(jsonb_agg(proname) filter (where not prosecdef or config is null), '[]'::jsonb))
  from (
    select p.proname, p.prosecdef,
           (select c from unnest(coalesce(p.proconfig, '{}')) c where c like 'search\_path=%') as config
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('quote_errand_pricing', 'customer_errand_options', 'order__price')
  ) x;

insert into qa_out
select 5, 'the budget bounds are settings an operator can move, and they are public',
       count(*) = 2 and bool_and(is_public) and bool_and(jsonb_typeof(value) = 'number'),
       jsonb_object_agg(key, jsonb_build_object('value', value, 'is_public', is_public))
  from public.admin_settings
 where key in ('errands.min_budget_kobo', 'errands.max_budget_kobo');

insert into qa_out
select 6, 'no new settings key duplicates one that already existed',
       count(*) filter (where key = 'pricing.custom_errand_service_fee_kobo') = 1
   and count(*) filter (where key = 'features.custom_errands') = 1
   and count(*) filter (where key like 'errands.%service_fee%') = 0,
       jsonb_object_agg(key, value)
  from public.admin_settings
 where key in ('pricing.custom_errand_service_fee_kobo', 'features.custom_errands')
    or key like 'errands.%';

insert into qa_out
select 7, 'no view was added or changed, so there is no EXECUTE to launder',
       count(*) = 0,
       jsonb_build_object('views_mentioning_errand_pricing', coalesce(jsonb_agg(viewname), '[]'::jsonb))
  from pg_views
 where schemaname = 'public'
   and (definition ilike '%quote_errand_pricing%' or definition ilike '%customer_errand_options%');

-- =============================================================================
-- Part 2 · the price, as a real signed-in customer under RLS.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 8, 'the JWT really is the customer, and the role really is authenticated',
       auth.uid() = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')
   and current_user = 'authenticated',
       jsonb_build_object('auth_uid', auth.uid(), 'current_user', current_user);

insert into qa_fx select 'options', public.customer_errand_options();

insert into qa_out
select 9, 'customer_errand_options tells the form what it will be judged against',
       (o ->> 'enabled')::boolean
   and (o ->> 'min_budget_kobo')::bigint > 0
   and (o ->> 'max_budget_kobo')::bigint > (o ->> 'min_budget_kobo')::bigint
   and (o ->> 'service_fee_kobo')::bigint = (select (value #>> '{}')::bigint from public.admin_settings
                                              where key = 'pricing.custom_errand_service_fee_kobo')
   and (o ->> 'budget_charged')::boolean      -- true since 20260916000022 (the budget is charged)
   and o -> 'villages' = public.customer_villages()   -- Nneka's list, not a second copy
   and jsonb_array_length(o -> 'villages') = (select count(*) from public.villages where active)
   and (o #>> '{villages,0,lng}')::numeric between -180 and 180
   and (o #>> '{villages,0,lat}')::numeric between -90 and 90,
       o
  from (select v as o from qa_fx where k = 'options') x;

-- The quote, through the same path place_order will take.
insert into qa_fx
select 'quote', public.customer_price_cart(jsonb_build_object(
  'type', 'custom_errand',
  'errand', jsonb_build_object(
     'description', 'Two loaves of Agege bread from the bakery beside the market, and a tin of Peak milk.',
     'budget_kobo', 450000),
  'dropoff', jsonb_build_object(
     'line1', '12 Market Road', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 20000));

insert into qa_out
select 10, 'an errand is priced: subtotal 0, distance measured from a market, tip added by place_order',
       (q ->> 'subtotal_kobo')::bigint = 0
   and (q ->> 'delivery_fee_kobo')::bigint > 0
   and (q ->> 'service_fee_kobo')::bigint = (select (value #>> '{}')::bigint from public.admin_settings
                                              where key = 'pricing.custom_errand_service_fee_kobo')
   and (q ->> 'tip_kobo')::bigint = 20000
   and (q ->> 'total_kobo')::bigint = (q ->> 'delivery_fee_kobo')::bigint
                                    + (q ->> 'service_fee_kobo')::bigint
                                    + 20000
   and (q ->> 'distance_meters')::int = (select (v ->> 'distance_meters')::int from qa_fx where k = 'pickup')
   and (q #>> '{breakdown,priced_by}') = 'quote_errand_pricing'
   and (q #>> '{breakdown,pickup_source}') = 'nearest_market'
   and (q #>> '{breakdown,pickup_market_id}') = (select v ->> 'id' from qa_fx where k = 'pickup')
   and (q #>> '{breakdown,budget_charged}')::boolean,   -- true since 20260916000022
       q
  from (select v as q from qa_fx where k = 'quote') x;

insert into qa_out
select 11, 'the errand fee is Nkiru''s formula, not a second one',
       (q #>> '{breakdown,base_kobo}')::bigint
         = (select round((value #>> '{}')::numeric)::bigint from public.admin_settings where key = 'pricing.base_delivery_fee_kobo')
   and (q #>> '{breakdown,distance_kobo}')::bigint
         = round((q ->> 'distance_meters')::numeric / 1000.0
                 * (select (value #>> '{}')::numeric from public.admin_settings where key = 'pricing.per_km_kobo'))::bigint
   and (q ->> 'delivery_fee_kobo')::bigint = round(
         ((q #>> '{breakdown,base_kobo}')::numeric + (q #>> '{breakdown,distance_kobo}')::numeric)
         * (q #>> '{breakdown,night_multiplier}')::numeric
         * (q #>> '{breakdown,surge_multiplier}')::numeric
         * (q #>> '{breakdown,rain_multiplier}')::numeric
         * (q #>> '{breakdown,market_day_multiplier}')::numeric)::bigint,
       q -> 'breakdown'
  from (select v as q from qa_fx where k = 'quote') x;

-- The budget bounds, refused on the SUMMARY and not only at the Pay button.
select public.qa__expect(12, 'a budget under the floor is refused while the customer is still typing',
  'errand_budget_too_small', $$
  select public.customer_price_cart(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'x', 'budget_kobo', 1),
    'dropoff', jsonb_build_object('line1', 'a',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff'))))
$$);

select public.qa__expect(13, 'a budget over the ceiling is refused — kobo is not naira',
  'errand_budget_too_large', $$
  select public.customer_price_cart(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'x', 'budget_kobo', 999999999999),
    'dropoff', jsonb_build_object('line1', 'a',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff'))))
$$);

select public.qa__expect(14, 'an errand with no budget at all is refused', 'errand_budget_required', $$
  select public.customer_price_cart(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'x'),
    'dropoff', jsonb_build_object('line1', 'a',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff'))))
$$);

select public.qa__expect(15, 'an errand carrying a cart is refused, because seam 1 would never see it',
  'errand_has_no_items', $$
  select public.customer_price_cart(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'x', 'budget_kobo', 450000),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'a',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff'))))
$$);

select public.qa__expect(16, 'the budget is still the only *_kobo a client may name besides the tip',
  'client_price_forbidden', $$
  select public.customer_price_cart(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'x', 'budget_kobo', 450000),
    'service_fee_kobo', 0,
    'dropoff', jsonb_build_object('line1', 'a',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff'))))
$$);

select public.qa__expect(17, 'seam 2 is internal: a signed-in customer cannot call it directly',
  'permission denied for function order__price', $$
  select public.order__price('{"type":"custom_errand"}'::jsonb, '{}'::jsonb)
$$);

-- THE SURGE HOLE, on the errand path. `pricing.surge_zones` is keyed by village
-- and an errand's fee takes the same multiplier a vendor order's does, so a
-- client that could name the village could name a discount. `000008` closed
-- that for vendor orders inside the very function I replace; this asserts I did
-- not reopen it sideways.
--
-- The surge multiplier was armed in the fixtures, before the role switch --
-- `pricing.surge_zones` ships `{}` and a probe against an unarmed setting would
-- pass whether the hole is open or shut. See the note there.
insert into qa_out
select 36, 'with a village surged 2x, naming a different one changes nothing',
       count(distinct fee) = 1
   and count(distinct village) = 1
   and count(*) >= 3
   -- and the fuse really was lit: a 1.0 here would mean this proved nothing.
   and min(surge)::numeric = 2.0,
       jsonb_build_object(
         'villages_claimed',  count(*),
         'distinct_fees',     count(distinct fee),
         'fee_kobo',          min(fee),
         'village_derived',   min(village),
         'village_from',      min(src),
         'surge_applied',     min(surge),
         'surge_zones_armed', (select value from public.admin_settings where key = 'pricing.surge_zones'))
  from (
    select (q ->> 'delivery_fee_kobo')::bigint      as fee,
           q #>> '{breakdown,village_id}'           as village,
           q #>> '{breakdown,village_from}'         as src,
           q #>> '{breakdown,surge_multiplier}'     as surge
      from public.villages v,
      lateral (select public.customer_price_cart(jsonb_build_object(
        'type', 'custom_errand',
        'errand', jsonb_build_object('description', 'surge probe', 'budget_kobo', 450000),
        'dropoff', jsonb_build_object(
           'line1', '12 Market Road',
           'village_id', v.id,          -- the claim, which must be ignored
           'lng', (select x.v ->> 'lng' from qa_fx x where x.k = 'dropoff'),
           'lat', (select x.v ->> 'lat' from qa_fx x where x.k = 'dropoff')))) as q) c
     where v.active
  ) probes;

-- =============================================================================
-- Part 3 · placing one, still as the customer.
-- =============================================================================

insert into qa_fx
select 'placed', public.place_order(jsonb_build_object(
  'type', 'custom_errand',
  'errand', jsonb_build_object(
     'description', 'Two loaves of Agege bread from the bakery beside the market, and a tin of Peak milk.',
     'budget_kobo', 450000),
  'dropoff', jsonb_build_object(
     'line1', '12 Market Road', 'line2', 'Blue gate', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 20000,
  'payment_method', 'wallet',
  'notes_for_runner', 'Call when you reach the junction.',
  'idempotency_key', 'qa-errand-1'));

-- The status is derived from what seam 3 answered rather than asserted flat.
-- When this file was first written seam 3 was Ifeoma's stub, every order landed
-- at `created`, and asserting that directly is exactly the assertion that broke
-- the moment Ekene's wallet payment went live and started settling in the same
-- transaction. The rule from the contract is what is under test: `settled`
-- moves the order to vendor_pending, anything else leaves it created.
insert into qa_out
select 18, 'the errand is placed, and the price is the one the summary showed',
       (p ->> 'order_id') is not null
   and (p ->> 'ref') like 'E%'
   and (p ->> 'status') = case when (p #>> '{payment,state}') = 'settled'
                               then 'vendor_pending' else 'created' end
   and (p ->> 'subtotal_kobo')::bigint = 0
   and (p ->> 'total_kobo') = (select q ->> 'total_kobo' from (select v as q from qa_fx where k = 'quote') y)
   and not (p ->> 'replayed')::boolean,
       p
  from (select v as p from qa_fx where k = 'placed') x;

insert into qa_out
select 19, 'the orders row: no vendor, no pickup, subtotal 0, and the customer is the JWT''s',
       o.type = 'custom_errand'
   and o.vendor_id is null
   and o.subtotal_kobo = 0
   and o.customer_id = auth.uid()
   and o.total_kobo = o.subtotal_kobo + o.delivery_fee_kobo + o.service_fee_kobo + o.tip_kobo
   and o.runner_fee_kobo = o.delivery_fee_kobo
   and o.tip_kobo = 20000
   and o.dropoff_address_line1 = '12 Market Road'
   and o.distance_meters = (select (v ->> 'distance_meters')::int from qa_fx where k = 'pickup'),
       to_jsonb(o) - 'pickup_location' - 'dropoff_location'
  from public.orders o
 where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

insert into qa_out
select 20, 'custom_errand_details is written, and the budget is recorded as a cap, not a charge',
       count(*) = 1
   and bool_and(ce.budget_kobo = 450000)
   and bool_and(ce.description like 'Two loaves of Agege bread%')
   and bool_and(ce.reimbursement_kobo is null)
   and bool_and(ce.photo_urls = '{}')
   and bool_and((select o.subtotal_kobo from public.orders o where o.id = ce.order_id) = 0),
       jsonb_agg(to_jsonb(ce))
  from public.custom_errand_details ce
 where ce.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

-- `order__price_check` ran inside place_order before the row was returned at
-- all, so the order existing is already the proof that it balanced; what is
-- asserted here is the shape that makes it balance — no lines, subtotal zero,
-- and the components adding to the total. It is run again by name under `reset
-- role` at 31a, where the caller is allowed to.
insert into qa_out
select 21, 'an errand writes no order_items, and zero lines against a zero subtotal is not a mismatch',
       (select count(*) from public.order_items i
         where i.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed')) = 0
   and o.subtotal_kobo = 0
   and o.subtotal_kobo + o.delivery_fee_kobo + o.service_fee_kobo + o.tip_kobo = o.total_kobo,
       jsonb_build_object(
         'items', (select count(*) from public.order_items i where i.order_id = o.id),
         'subtotal_kobo', o.subtotal_kobo, 'delivery_fee_kobo', o.delivery_fee_kobo,
         'service_fee_kobo', o.service_fee_kobo, 'tip_kobo', o.tip_kobo, 'total_kobo', o.total_kobo)
  from public.orders o
 where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

insert into qa_out
select 22, 'a double-tapped Place returns the same order and writes nothing new',
       (r ->> 'order_id') = (select p ->> 'order_id' from (select v as p from qa_fx where k = 'placed') y)
   and (r ->> 'replayed')::boolean
   and (select count(*) from public.orders o where o.idempotency_key = 'qa-errand-1' and o.customer_id = auth.uid()) = 1
   and (select count(*) from public.custom_errand_details ce
         where ce.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed')) = 1,
       r
  from (select public.place_order(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object(
       'description', 'Two loaves of Agege bread from the bakery beside the market, and a tin of Peak milk.',
       'budget_kobo', 450000),
    'dropoff', jsonb_build_object(
       'line1', '12 Market Road', 'line2', 'Blue gate', 'label', 'Home',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'tip_kobo', 20000,
    'payment_method', 'wallet',
    'idempotency_key', 'qa-errand-1')) as r) x;

select public.qa__expect(23, 'an errand with no description is still refused by place_order',
  'errand_description_required', $$
  select public.place_order(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('budget_kobo', 450000),
    'dropoff', jsonb_build_object('line1', 'a',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-errand-nodesc'))
$$);

-- =============================================================================
-- Part 4 · the regression that matters: the vendor path is Ifeoma's, untouched.
-- =============================================================================

insert into qa_fx
select 'vendor_quote', public.customer_price_cart(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 3)),
  'dropoff', jsonb_build_object(
     'line1', '12 Market Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 0));

insert into qa_out
select 24, 'a vendor order still prices exactly as quote_order_pricing prices it',
       (q ->> 'subtotal_kobo')::bigint = 3 * (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'item')
   and (q ->> 'delivery_fee_kobo') = (d ->> 'delivery_fee_kobo')
   and (q ->> 'service_fee_kobo')  = (d ->> 'service_fee_kobo')
   and (q ->> 'total_kobo')::bigint = (d ->> 'total_kobo')::bigint
   and (q ->> 'distance_meters')   = (d ->> 'distance_meters')
   and (q #>> '{breakdown,priced_by}') = 'quote_order_pricing',
       jsonb_build_object('through_seam_2', q, 'direct_from_engine', d)
  from (select v as q from qa_fx where k = 'vendor_quote') x,
  lateral (select public.quote_order_pricing(
             (select (v ->> 'id')::uuid from qa_fx where k = 'vendor'),
             ST_SetSRID(ST_MakePoint((select (v ->> 'lng')::double precision from qa_fx where k = 'dropoff'),
                                     (select (v ->> 'lat')::double precision from qa_fx where k = 'dropoff')), 4326)::geography,
             3 * (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'item'),
             null, now()) as d) e;

insert into qa_fx
select 'vendor_placed', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 3)),
  'dropoff', jsonb_build_object(
     'line1', '12 Market Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 0,
  'payment_method', 'wallet',
  'idempotency_key', 'qa-errand-regression-1'));

insert into qa_out
select 25, 'and a vendor order still places, still balances, still carries its items',
       (select count(*) from public.order_items i
         where i.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'vendor_placed')) = 1
   and o.subtotal_kobo = (select sum(i.subtotal_kobo) from public.order_items i where i.order_id = o.id)
   and o.total_kobo = o.subtotal_kobo + o.delivery_fee_kobo + o.service_fee_kobo + o.tip_kobo,
       to_jsonb(o) - 'pickup_location' - 'dropoff_location'
  from public.orders o
 where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'vendor_placed');

-- =============================================================================
-- Part 5 · the whole point: an errand that is delivered has NO unattributed
-- money in it. Run through the real settlement RPC, as the real rider.
-- =============================================================================

reset role;

-- Fixture, not a claim: hand the order to a rider and put it in flight. The
-- dispatch path is not this slice's and is proven elsewhere.
update public.orders
   set runner_id    = (select (v ->> 'id')::uuid from qa_fx where k = 'runner'),
       status       = 'picked_up',
       accepted_at  = now(),
       picked_up_at = now()
 where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

insert into qa_fx
select 'wallet_before', jsonb_build_object('balance_kobo', w.balance_kobo)
  from public.wallets w
 where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'runner');

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'runner'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 26, 'the JWT is now the rider',
       auth.uid() = (select (v ->> 'id')::uuid from qa_fx where k = 'runner')
   and current_user = 'authenticated',
       jsonb_build_object('auth_uid', auth.uid(), 'current_user', current_user);

insert into qa_fx
select 'delivered', public.runner_confirm_delivery(
  (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed'),
  null,
  (select (v ->> 'id') from qa_fx where k = 'runner') || '/qa-errand-proof.jpg');

-- The rider delivered it; the components are an audit surface Obiora keeps
-- behind an admin gate (`admin__settlement_components`), so read them back as
-- the migration context rather than granting a rider something he should not
-- have. What is under test here is the arithmetic, not who may look at it.
reset role;
select set_config('request.jwt.claims', null, true);

insert into qa_fx
select 'components', public.settle__components((select (v ->> 'order_id')::uuid from qa_fx where k = 'placed'));

insert into qa_out
select 27, 'goods_budget is ZERO on this errand — there is no money named and unpaid',
       (c ->> 'goods_budget_kobo')::bigint = 0
   and (c ->> 'subtotal_kobo')::bigint = 0
   and (c ->> 'balanced')::boolean
   and (c ->> 'drift_kobo')::bigint = 0,
       c
  from (select v as c from qa_fx where k = 'components') x;

insert into qa_out
select 28, 'every kobo the customer paid landed somewhere real',
       (c ->> 'total_kobo')::bigint
         = (c ->> 'runner_net_kobo')::bigint
         + (c ->> 'tip_kobo')::bigint
         + (c ->> 'platform_take_kobo')::bigint
         + (c ->> 'vendor_net_kobo')::bigint
         + (c ->> 'debt_recorded_kobo')::bigint
         + (c ->> 'goods_budget_kobo')::bigint
   and (c ->> 'vendor_net_kobo')::bigint = 0
   and (c ->> 'tip_kobo')::bigint = 20000
   and (c ->> 'runner_net_kobo')::bigint > 0,
       c
  from (select v as c from qa_fx where k = 'components') x;

insert into qa_out
select 29, 'order_settlement_check passes on the errand that was just delivered',
       (s ->> 'balanced')::boolean and coalesce(s ->> 'skipped', 'false') = 'false',
       s
  from (select public.order_settlement_check(
          (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed')) as s) x;

insert into qa_out
select 30, 'the rider''s wallet actually moved, by the net fee plus the whole tip',
       w.balance_kobo - (select (v ->> 'balance_kobo')::bigint from qa_fx where k = 'wallet_before')
         = (select (v ->> 'runner_net_kobo')::bigint + (v ->> 'tip_kobo')::bigint from qa_fx where k = 'components'),
       jsonb_build_object(
         'before', (select v ->> 'balance_kobo' from qa_fx where k = 'wallet_before'),
         'after',  w.balance_kobo,
         'expected_delta', (select (v ->> 'runner_net_kobo')::bigint + (v ->> 'tip_kobo')::bigint from qa_fx where k = 'components'))
  from public.wallets w
 where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'runner');

-- `quote_errand_pricing` is granted to `authenticated` exactly as
-- `quote_order_pricing` is, so it is reachable by a client directly and not only
-- through the seam. Assertion 36 proved the seam ignores a claimed village;
-- this proves the quote function does too, called straight with a lying
-- `_village_id` while the real one is surged 2x. Defence at the source as well
-- as at the seam, because "the only caller happens to be careful" is a
-- coincidence, not a property.
insert into qa_out
select 37, 'quote_errand_pricing derives its own surge village even when handed a lie',
       count(distinct fee) = 1
   and count(distinct village) = 1
   and min(src) = 'point'
   and min(surge)::numeric = 2.0,
       jsonb_build_object(
         'villages_passed', count(*),
         'distinct_fees',   count(distinct fee),
         'fee_kobo',        min(fee),
         'village_used',    min(village),
         'village_source',  min(src),
         'surge_applied',   min(surge))
  from (
    select (q ->> 'delivery_fee_kobo')::bigint         as fee,
           q #>> '{breakdown,village_id}'              as village,
           q #>> '{breakdown,village_source}'          as src,
           q #>> '{breakdown,surge_multiplier}'        as surge
      from public.villages v,
      lateral (select public.quote_errand_pricing(
        ST_SetSRID(ST_MakePoint((select (x.v ->> 'lng')::double precision from qa_fx x where x.k = 'dropoff'),
                                (select (x.v ->> 'lat')::double precision from qa_fx x where x.k = 'dropoff')), 4326)::geography,
        450000, v.id, now()) as q) c
     where v.active
  ) probes;

-- =============================================================================
-- Part 6 · and nothing else moved.
-- =============================================================================

reset role;
select set_config('request.jwt.claims', null, true);

insert into qa_out
select 34, 'order__price_check balances on the errand, called by name',
       (c ->> 'balanced')::boolean
   and (c ->> 'type') = 'custom_errand'
   and (c ->> 'lines')::int = 0
   and (c ->> 'items_sum_kobo')::bigint = 0
   and (c ->> 'subtotal_kobo')::bigint = 0
   and (c ->> 'subtotal_kobo')::bigint + (c ->> 'delivery_fee_kobo')::bigint
     + (c ->> 'service_fee_kobo')::bigint + (c ->> 'tip_kobo')::bigint = (c ->> 'total_kobo')::bigint,
       c
  from (select public.order__price_check(
          (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed')) as c) x;

insert into qa_out
select 35, 'and on the vendor order placed through the same replaced seam',
       (c ->> 'balanced')::boolean and (c ->> 'type') = 'vendor_order' and (c ->> 'lines')::int = 1,
       c
  from (select public.order__price_check(
          (select (v ->> 'order_id')::uuid from qa_fx where k = 'vendor_placed')) as c) x;

insert into qa_out
select 31, 'order_settlement_check still passes on EVERY delivered order',
       count(*) filter (where not ok) = 0,
       jsonb_build_object('delivered', count(*), 'failed', count(*) filter (where not ok),
                          'failures', coalesce(jsonb_agg(ref) filter (where not ok), '[]'::jsonb))
  from (
    select o.ref,
           (select coalesce((public.order_settlement_check(o.id) ->> 'balanced')::boolean, true)) as ok
      from public.orders o where o.status = 'delivered'
  ) x;

insert into qa_out
select 32, 'the seven historical errands are untouched — this slice does not fix them and does not hide them',
       count(*) >= 6
   and bool_and(o.subtotal_kobo = ce.budget_kobo)
   and sum(ce.budget_kobo - coalesce(ce.reimbursement_kobo, 0)) > 0,
       jsonb_build_object(
         'orders', count(*),
         'budget_charged_kobo', sum(ce.budget_kobo),
         'spent_by_riders_kobo', sum(coalesce(ce.reimbursement_kobo, 0)),
         'change_never_returned_kobo', sum(ce.budget_kobo - coalesce(ce.reimbursement_kobo, 0)),
         'refs', jsonb_agg(o.ref order by o.ref))
  from public.orders o
  join public.custom_errand_details ce on ce.order_id = o.id
 where o.status = 'delivered'
   and o.id <> (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

insert into qa_out
select 33, 'this file wrote exactly the two orders it meant to',
       (select count(*) from public.orders) = (select (v ->> 'orders')::bigint from qa_fx where k = 'counts_before') + 2
   and (select count(*) from public.custom_errand_details) = (select (v ->> 'errands')::bigint from qa_fx where k = 'counts_before') + 1
   and (select count(*) from public.order_items) = (select (v ->> 'order_items')::bigint from qa_fx where k = 'counts_before') + 1,
       jsonb_build_object(
         'before', (select v from qa_fx where k = 'counts_before'),
         'after',  jsonb_build_object('orders', (select count(*) from public.orders),
                                      'order_items', (select count(*) from public.order_items),
                                      'errands', (select count(*) from public.custom_errand_details),
                                      'events', (select count(*) from public.order_events)));

-- =============================================================================
-- The result.
-- =============================================================================

select jsonb_pretty(jsonb_build_object(
  'total',    count(*),
  'passed',   count(*) filter (where pass),
  'failed',   count(*) filter (where not pass),
  'failures', coalesce(jsonb_agg(jsonb_build_object('n', n, 'label', label, 'data', data)
                                 order by n) filter (where not pass), '[]'::jsonb),
  'results',  jsonb_agg(jsonb_build_object('n', n, 'label', label,
                                           'result', case when pass then 'PASS' else 'FAIL' end,
                                           'data', data) order by n)))
  from qa_out;
