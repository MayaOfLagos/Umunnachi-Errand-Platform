-- =============================================================================
-- scripts/qa/order-village-from-point.test.sql — Ifeoma
--
-- Acceptance assertions for 20260912000008: the delivery village is derived
-- from the point and never taken from the client. Found by Nneka.
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000008_order_village_from_point.sql \
--     scripts/qa/order-village-from-point.test.sql
--
-- THE ATTACK THIS CLOSES. `pricing.surge_zones` is keyed by village and
-- `quote_order_pricing` applies it, so a customer ordering into a surged
-- village could name a cheaper one in `dropoff.village_id` and pay the lower
-- delivery fee. The rider still rides to the real address; only the price moves.
-- It is harmless today only because `pricing.surge_zones` ships empty — a fuse,
-- not a mitigation.
--
-- This file turns the surge ON inside the transaction, which is the only way to
-- test it, and rolls back. Case 4 is the exploit: the same cart, the same point,
-- a lying village_id, and a price that must not move.
--
-- Do not add `begin` or `rollback` here.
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
grant select, insert on qa_fx to authenticated;
grant select, insert on qa_out to authenticated;

create or replace function public.qa__expect(_n int, _label text, _code text, _sql text)
returns void language plpgsql as $qa$
declare v_msg text;
begin
  begin
    execute _sql;
    insert into qa_out values (_n, _label, false, jsonb_build_object('expected', _code, 'got', 'NO ERROR'));
  exception when others then
    get stacked diagnostics v_msg = message_text;
    insert into qa_out values (_n, _label, v_msg = any(string_to_array(_code, '|')),
      jsonb_build_object('expected', _code, 'got', v_msg));
  end;
end;
$qa$;

-- -----------------------------------------------------------------------------
-- Fixtures
-- -----------------------------------------------------------------------------

insert into qa_fx
select 'vendor', jsonb_build_object('id', v.id, 'name', v.name, 'min_order_kobo', v.min_order_kobo)
  from public.vendors v where v.name = 'Chef Obinna''s Grill' and v.status = 'open';

insert into qa_fx
select 'item', jsonb_build_object('id', m.id, 'name', m.name, 'price_kobo', m.price_kobo)
  from public.menu_items m
 where m.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor') and m.is_available
 order by m.price_kobo desc limit 1;

-- The delivery point, and the village it is REALLY in, per the server.
insert into qa_fx
select 'drop', jsonb_build_object('lng', ST_X(d.p::geometry), 'lat', ST_Y(d.p::geometry))
  from (select ST_Project(v.location, 2430, radians(90))::geography as p
          from public.vendors v
         where v.id = (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'vendor')) d;

insert into qa_fx
select 'real_village', jsonb_build_object('id', vi.id, 'name', vi.name)
  from public.villages vi
 where vi.id = public.address__village(
   ST_SetSRID(ST_MakePoint((select (v ->> 'lng')::double precision from qa_fx where k = 'drop'),
                           (select (v ->> 'lat')::double precision from qa_fx where k = 'drop')), 4326)::geography);

-- Any other active village. This is what a client would name to dodge a surge.
insert into qa_fx
select 'claimed_village', jsonb_build_object('id', vi.id, 'name', vi.name)
  from public.villages vi
 where vi.active
   and vi.id <> (select (v ->> 'id')::uuid from qa_fx where k = 'real_village')
 order by vi.name limit 1;

insert into qa_fx
select 'customer', jsonb_build_object('id', p.id, 'name', p.display_name)
  from public.orders o join public.profiles p on p.id = o.customer_id
 order by o.placed_at desc limit 1;

insert into qa_out
select 0, 'fixtures: a point, the village it is really in, and a different one to lie about',
       count(*) = 6
   and (select v ->> 'id' from qa_fx where k = 'real_village')
       <> (select v ->> 'id' from qa_fx where k = 'claimed_village'),
       jsonb_object_agg(k, v) from qa_fx;

-- -----------------------------------------------------------------------------
-- Arm the surge on the REAL village only. Rolled back with everything else.
-- -----------------------------------------------------------------------------

update public.admin_settings
   set value = (select jsonb_build_object((v ->> 'id'), 2.0) from qa_fx where k = 'real_village')
 where key = 'pricing.surge_zones';

insert into qa_out
select 1, 'the surge is armed on the real village and not on the claimed one',
       (value -> (select v ->> 'id' from qa_fx where k = 'real_village')) is not null
   and (value -> (select v ->> 'id' from qa_fx where k = 'claimed_village')) is null,
       value
  from public.admin_settings where key = 'pricing.surge_zones';

-- What the old, trusting code would have produced: the quote asked directly for
-- the claimed village. If this is NOT cheaper, the test proves nothing, so it is
-- asserted rather than assumed.
insert into qa_fx
select 'quote_real', public.quote_order_pricing(
  (select (v ->> 'id')::uuid from qa_fx where k = 'vendor'),
  ST_SetSRID(ST_MakePoint((select (v ->> 'lng')::double precision from qa_fx where k = 'drop'),
                          (select (v ->> 'lat')::double precision from qa_fx where k = 'drop')), 4326)::geography,
  650000,
  (select (v ->> 'id')::uuid from qa_fx where k = 'real_village'),
  now());

insert into qa_fx
select 'quote_claimed', public.quote_order_pricing(
  (select (v ->> 'id')::uuid from qa_fx where k = 'vendor'),
  ST_SetSRID(ST_MakePoint((select (v ->> 'lng')::double precision from qa_fx where k = 'drop'),
                          (select (v ->> 'lat')::double precision from qa_fx where k = 'drop')), 4326)::geography,
  650000,
  (select (v ->> 'id')::uuid from qa_fx where k = 'claimed_village'),
  now());

insert into qa_out
select 2, 'the hole was real: naming the other village really is cheaper at the quote',
       (b ->> 'delivery_fee_kobo')::bigint < (a ->> 'delivery_fee_kobo')::bigint,
       jsonb_build_object(
         'real_village_fee_kobo',    (a ->> 'delivery_fee_kobo')::bigint,
         'claimed_village_fee_kobo', (b ->> 'delivery_fee_kobo')::bigint,
         'discount_kobo',            (a ->> 'delivery_fee_kobo')::bigint - (b ->> 'delivery_fee_kobo')::bigint,
         'real_surge',    a #> '{breakdown,surge_multiplier}',
         'claimed_surge', b #> '{breakdown,surge_multiplier}')
  from (select v as a from qa_fx where k = 'quote_real') x,
       (select v as b from qa_fx where k = 'quote_claimed') y;

-- =============================================================================
-- As the customer, under RLS.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

-- 3. Honest quote: no village named at all.
insert into qa_fx
select 'honest', public.customer_price_cart(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop'))));

insert into qa_out
select 3, 'an honest cart is surged, because the point really is in the surged village',
       (h #>> '{breakdown,surge_multiplier}')::numeric = 2.0
   and (h ->> 'delivery_fee_kobo')::bigint = (select (v ->> 'delivery_fee_kobo')::bigint from qa_fx where k = 'quote_real'),
       jsonb_build_object('delivery_fee_kobo', h -> 'delivery_fee_kobo',
                          'surge', h #> '{breakdown,surge_multiplier}',
                          'village_name', h #> '{breakdown,village_name}',
                          'village_from', h #> '{breakdown,village_from}')
  from (select v as h from qa_fx where k = 'honest') x;

-- 4. THE EXPLOIT. Same cart, same point, a village_id naming the cheap village.
insert into qa_fx
select 'lying', public.customer_price_cart(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop'),
     'village_id', (select v ->> 'id' from qa_fx where k = 'claimed_village'))));

insert into qa_out
select 4, 'THE EXPLOIT: naming a cheaper village does not move the price by one kobo',
       (l ->> 'delivery_fee_kobo') = (h ->> 'delivery_fee_kobo')
   and (l ->> 'total_kobo') = (h ->> 'total_kobo')
   and (l #>> '{breakdown,surge_multiplier}')::numeric = 2.0
   and (l #>> '{breakdown,village_id}') = (select v ->> 'id' from qa_fx where k = 'real_village'),
       jsonb_build_object(
         'honest_fee_kobo',  h -> 'delivery_fee_kobo',
         'lying_fee_kobo',   l -> 'delivery_fee_kobo',
         'would_have_saved', (select (v ->> 'delivery_fee_kobo')::bigint from qa_fx where k = 'quote_real')
                             - (select (v ->> 'delivery_fee_kobo')::bigint from qa_fx where k = 'quote_claimed'),
         'village_priced',   l #> '{breakdown,village_name}',
         'village_claimed',  (select v -> 'name' from qa_fx where k = 'claimed_village'))
  from (select v as h from qa_fx where k = 'honest') x,
       (select v as l from qa_fx where k = 'lying') y;

-- 5. The same lie through place_order, which is what actually charges money.
insert into qa_fx
select 'order', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop'),
     'village_id', (select v ->> 'id' from qa_fx where k = 'claimed_village')),
  'payment_method', 'card',
  'idempotency_key', 'qa-village-lie'));

insert into qa_out
select 5, 'the order is charged the surged fee and filed under the real village',
       o.delivery_fee_kobo = (select (v ->> 'delivery_fee_kobo')::bigint from qa_fx where k = 'quote_real')
   and o.delivery_village_id = (select (v ->> 'id')::uuid from qa_fx where k = 'real_village')
   and o.delivery_village_id <> (select (v ->> 'id')::uuid from qa_fx where k = 'claimed_village')
   and o.total_kobo = o.subtotal_kobo + o.delivery_fee_kobo + o.service_fee_kobo + o.tip_kobo,
       jsonb_build_object('ref', o.ref, 'delivery_fee_kobo', o.delivery_fee_kobo,
                          'total_kobo', o.total_kobo,
                          'delivery_village_id', o.delivery_village_id,
                          'claimed', (select v ->> 'id' from qa_fx where k = 'claimed_village'))
  from public.orders o
 where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'order');

-- 6. And the attempt is on the record, rather than silently discounted away.
insert into qa_out
select 6, 'the lie is recorded on the created event, not just ignored',
       (e.payload ->> 'village_id') = (select v ->> 'id' from qa_fx where k = 'real_village')
   and (e.payload ->> 'village_claimed') = (select v ->> 'id' from qa_fx where k = 'claimed_village')
   and (e.payload ->> 'village_overridden')::boolean,
       jsonb_build_object('village_id', e.payload -> 'village_id',
                          'village_claimed', e.payload -> 'village_claimed',
                          'village_overridden', e.payload -> 'village_overridden')
  from public.order_events e
 where e.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'order');

-- 7. An honest order carries no override flag, so the signal means something.
insert into qa_fx
select 'honest_order', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
  'payment_method', 'card',
  'idempotency_key', 'qa-village-honest'));

insert into qa_out
select 7, 'an honest order is not flagged, and pays exactly the same fee',
       not (e.payload ->> 'village_overridden')::boolean
   and (e.payload ->> 'village_claimed') is null
   and (select o.delivery_fee_kobo from public.orders o where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'honest_order'))
       = (select o.delivery_fee_kobo from public.orders o where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'order')),
       e.payload
  from public.order_events e
 where e.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'honest_order');

-- 8. The lie cannot help in the other direction either: claiming a SURGED
--    village from an unsurged point must not raise anyone's price, or the field
--    becomes a way to grief.
reset role;
update public.admin_settings
   set value = (select jsonb_build_object((v ->> 'id'), 3.0) from qa_fx where k = 'claimed_village')
 where key = 'pricing.surge_zones';

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 8, 'and claiming a surged village from an unsurged point does not raise the price either',
       (q #>> '{breakdown,surge_multiplier}')::numeric = 1.0,
       jsonb_build_object('surge', q #> '{breakdown,surge_multiplier}',
                          'delivery_fee_kobo', q -> 'delivery_fee_kobo',
                          'village_priced', q #> '{breakdown,village_name}')
  from (select public.customer_price_cart(jsonb_build_object(
          'type', 'vendor_order',
          'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
          'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
          'dropoff', jsonb_build_object('line1', 'x',
             'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
             'lat', (select v ->> 'lat' from qa_fx where k = 'drop'),
             'village_id', (select v ->> 'id' from qa_fx where k = 'claimed_village')))) as q) x;

-- 9. The saved-address path. Nneka derives the village on write, so an address
--    cannot carry a lie either — but prove place_order reads the stored answer
--    rather than the payload.
reset role;
update public.admin_settings
   set value = (select jsonb_build_object((v ->> 'id'), 2.0) from qa_fx where k = 'real_village')
 where key = 'pricing.surge_zones';

insert into public.customer_addresses (customer_id, label, line1, location, village_id)
select (v ->> 'id')::uuid, 'QA pin', '12 Afor Igwe Road',
       ST_SetSRID(ST_MakePoint((select (x.v ->> 'lng')::double precision from qa_fx x where x.k = 'drop'),
                               (select (x.v ->> 'lat')::double precision from qa_fx x where x.k = 'drop')), 4326)::geography,
       (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'real_village')
  from qa_fx where k = 'customer';

insert into qa_fx
select 'addr', jsonb_build_object('id', a.id, 'village_id', a.village_id)
  from public.customer_addresses a
 where a.label = 'QA pin'
 order by a.created_at desc limit 1;

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 9, 'a saved address prices on its own stored village, not on a claim beside it',
       (q #>> '{breakdown,surge_multiplier}')::numeric = 2.0
   and (q #>> '{breakdown,village_id}') = (select v ->> 'id' from qa_fx where k = 'real_village'),
       jsonb_build_object('surge', q #> '{breakdown,surge_multiplier}',
                          'village_priced', q #> '{breakdown,village_id}',
                          'claimed_beside_it', (select v ->> 'id' from qa_fx where k = 'claimed_village'))
  from (select public.customer_price_cart(jsonb_build_object(
          'type', 'vendor_order',
          'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
          'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
          'dropoff', jsonb_build_object(
             'address_id', (select v ->> 'id' from qa_fx where k = 'addr'),
             'village_id', (select v ->> 'id' from qa_fx where k = 'claimed_village')))) as q) x;

-- 10. Nothing about the rest of the path moved.
reset role;
select set_config('request.jwt.claims', '', true);

insert into qa_out
select 10, 'order__price_check still balances both orders placed here',
       bool_and((public.order__price_check(id) ->> 'balanced')::boolean),
       jsonb_agg(public.order__price_check(id))
  from (select (v ->> 'order_id')::uuid as id from qa_fx where k in ('order', 'honest_order')) x;

insert into qa_out
select 11, 'the internals stay internal',
       not has_function_privilege('authenticated', 'public.order__resolve_dropoff(uuid, jsonb)', 'EXECUTE')
   and not has_function_privilege('authenticated', 'public.order__price(jsonb, jsonb)', 'EXECUTE')
   and not has_function_privilege('authenticated', 'public.order__prepare(uuid, jsonb)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.place_order(jsonb)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.customer_price_cart(jsonb)', 'EXECUTE'),
       jsonb_build_object(
         'resolve_dropoff', has_function_privilege('authenticated', 'public.order__resolve_dropoff(uuid, jsonb)', 'EXECUTE'),
         'price',           has_function_privilege('authenticated', 'public.order__price(jsonb, jsonb)', 'EXECUTE'),
         'prepare',         has_function_privilege('authenticated', 'public.order__prepare(uuid, jsonb)', 'EXECUTE'),
         'place_order',     has_function_privilege('authenticated', 'public.place_order(jsonb)', 'EXECUTE'));

-- 12-14. An ad-hoc dropoff is now validated exactly as a saved address is.
set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

-- lng and lat the wrong way round. For Umunnachi (6.90, 6.18) this is a real,
-- in-range coordinate about 100 km away — the case a bounds check waves through.
select public.qa__expect(12, 'swapped lng/lat is refused, not priced', 'point_outside_service_area', $$
  select public.customer_price_cart(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lat' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lng' from qa_fx where k = 'drop'))))
$$);

select public.qa__expect(13, 'null island from a dropped form field is refused', 'invalid_point', $$
  select public.customer_price_cart(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x', 'lng', 0, 'lat', 0)))
$$);

select public.qa__expect(14, 'an order to a point nobody delivers to is refused', 'point_outside_service_area', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'Lagos', 'lng', 3.3792, 'lat', 6.5244),
    'idempotency_key', 'qa-far-away'))
$$);

reset role;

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
