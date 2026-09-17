-- =============================================================================
-- scripts/qa/order-cart-inventory.test.sql — Ifeoma
--
-- Acceptance assertions for 20260912000007_order_cart_inventory.sql: a cart line
-- may name an inventory item (contract §5b). Run inside the dry-run harness,
-- which wraps everything in one transaction ending in rollback:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000007_order_cart_inventory.sql \
--     scripts/qa/order-cart-inventory.test.sql
--
-- Once the migration is applied, drop the migration argument.
--
-- `scripts/qa/place-order.test.sql` is the regression suite for everything this
-- file does not change, and must still pass with 20260912000007 on top.
--
-- As with that file, every behavioural assertion runs under
-- `set local role authenticated` with a real uid. A dry run proves arithmetic,
-- not access.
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

-- -----------------------------------------------------------------------------
-- Fixtures. The five vendors that 20260912000001 could not reach.
-- -----------------------------------------------------------------------------

insert into qa_out
select 0, 'five open vendors stock inventory and have no menu row at all',
       count(*) filter (where menu = 0 and inv > 0) = 5
   and count(*) filter (where menu > 0) = 4,
       jsonb_agg(jsonb_build_object('name', name, 'category', category, 'menu', menu, 'inventory', inv)
                 order by menu, name)
  from (
    select v.name, v.category::text as category,
           (select count(*) from public.menu_items m      where m.vendor_id = v.id) as menu,
           (select count(*) from public.inventory_items i where i.vendor_id = v.id) as inv
      from public.vendors v where v.status = 'open'
  ) x;

insert into qa_fx
select 'grocer', jsonb_build_object('id', v.id, 'name', v.name, 'min_order_kobo', v.min_order_kobo,
                                    'owner_id', v.owner_id, 'category', v.category)
  from public.vendors v where v.name = 'Eke Market Fresh' and v.status = 'open';

-- The cheapest item that clears the grocery floor on its own, and the scarcest.
insert into qa_fx
select 'inv_big', jsonb_build_object('id', i.id, 'name', i.name, 'price_kobo', i.price_kobo,
                                     'unit', i.unit::text, 'stock', i.stock_qty)
  from public.inventory_items i
 where i.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer')
   and i.is_available and i.price_kobo >= 200000
 order by i.stock_qty desc, i.price_kobo asc limit 1;

insert into qa_fx
select 'inv_scarce', jsonb_build_object('id', i.id, 'name', i.name, 'price_kobo', i.price_kobo,
                                        'unit', i.unit::text, 'stock', i.stock_qty)
  from public.inventory_items i
 where i.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer')
   and i.is_available
 order by i.stock_qty asc limit 1;

insert into qa_fx
select 'inv_cheap', jsonb_build_object('id', i.id, 'name', i.name, 'price_kobo', i.price_kobo,
                                       'unit', i.unit::text, 'stock', i.stock_qty)
  from public.inventory_items i
 where i.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer')
   and i.is_available
 order by i.price_kobo asc limit 1;

-- A sold-out item, which the seed already has at another grocer.
insert into qa_fx
select 'sold_out', jsonb_build_object('id', i.id, 'name', i.name, 'vendor_id', i.vendor_id,
                                      'stock', i.stock_qty, 'available', i.is_available)
  from public.inventory_items i
 where i.stock_qty = 0
 order by i.name limit 1;

insert into qa_fx
select 'sold_out_vendor', jsonb_build_object('id', v.id, 'name', v.name)
  from public.vendors v
 where v.id = (select (x.v ->> 'vendor_id')::uuid from qa_fx x where x.k = 'sold_out');

-- A menu item belonging to a food vendor, for the cross-catalogue cases.
insert into qa_fx
select 'menu_elsewhere', jsonb_build_object('id', m.id, 'name', m.name, 'vendor_id', m.vendor_id)
  from public.menu_items m
  join public.vendors v on v.id = m.vendor_id
 where v.name = 'Chef Obinna''s Grill' and m.is_available
 order by m.price_kobo desc limit 1;

insert into qa_fx
select 'customer', jsonb_build_object('id', p.id, 'name', p.display_name)
  from public.orders o join public.profiles p on p.id = o.customer_id
 order by o.placed_at desc limit 1;

insert into qa_fx
select 'drop', jsonb_build_object('lng', ST_X(d.p::geometry), 'lat', ST_Y(d.p::geometry))
  from (select ST_Project(v.location, 1600, radians(45))::geography as p
          from public.vendors v
         where v.id = (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'grocer')) d;

insert into qa_fx values
  ('stock_before', (select jsonb_object_agg(i.id::text, i.stock_qty)
                      from public.inventory_items i
                     where i.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer'))),
  ('inv_events_before', (select jsonb_build_object('rows', count(*)) from public.inventory_events));

insert into qa_out
select 1, 'fixtures resolved', count(*) = 11, jsonb_object_agg(k, v) from qa_fx;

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
-- As the customer, under RLS, with a real uid.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

-- 2. THE POINT OF THIS MIGRATION: a grocery order, which could not be placed
--    at all until now.
insert into qa_fx
select 'grocery', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
  'items', jsonb_build_array(
     jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'), 'qty', 1, 'note', 'ripe ones please'),
     jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_cheap'), 'qty', 3)),
  'dropoff', jsonb_build_object('line1', '4 Eke Market Lane', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
  'tip_kobo', 0,
  'payment_method', 'card',
  'idempotency_key', 'qa-grocery-1'));

insert into qa_out
select 2, 'a grocery order can be placed',
       (g ->> 'ref') like 'E%'
   and (g ->> 'status') = 'created'
   and (g ->> 'subtotal_kobo')::bigint
       = (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'inv_big')
       + 3 * (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'inv_cheap')
   and (g ->> 'total_kobo')::bigint = (g ->> 'subtotal_kobo')::bigint
                                    + (g ->> 'delivery_fee_kobo')::bigint
                                    + (g ->> 'service_fee_kobo')::bigint,
       g
  from (select v as g from qa_fx where k = 'grocery') x;

insert into qa_out
select 3, 'order_items are inventory snapshots: source_type, unit and price from inventory_items',
       count(*) = 2
   and bool_and(i.source_type = 'inventory_item')
   and bool_and(i.unit = inv.unit::text)
   and bool_and(i.unit is not null)
   and bool_and(i.name = inv.name)
   and bool_and(i.unit_price_kobo = inv.price_kobo)
   and bool_and(i.subtotal_kobo = inv.price_kobo * i.qty),
       jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'unit', i.unit,
                                    'unit_price_kobo', i.unit_price_kobo,
                                    'subtotal_kobo', i.subtotal_kobo,
                                    'source_type', i.source_type, 'notes', i.notes))
  from public.order_items i
  join public.inventory_items inv on inv.id = i.source_id
 where i.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'grocery');

insert into qa_out
select 4, 'the created event counts each catalogue separately',
       (e.payload ->> 'inventory_lines')::int = 2
   and (e.payload ->> 'menu_lines')::int = 0
   and (e.payload ->> 'units')::int = 4,
       e.payload
  from public.order_events e
 where e.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'grocery');

-- The stock decision is asserted at the end of the file, as the superuser:
-- `inventory_events` is owner- and admin-read only, so counting it as the
-- customer returns zero and would make any such assertion pass by accident.

-- 6. The checkout summary carries an inventory line whole.
insert into qa_fx
select 'quote', public.customer_price_cart(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
  'items', jsonb_build_array(
     jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'), 'qty', 2)),
  'dropoff', jsonb_build_object('line1', '4 Eke Market Lane',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop'))));

insert into qa_out
select 6, 'customer_price_cart renders an inventory line with its unit and both total keys',
       jsonb_array_length(q -> 'lines') = 1
   and (q #>> '{lines,0,source_type}') = 'inventory_item'
   and (q #>> '{lines,0,unit}') is not null
   and (q #>> '{lines,0,name}') = (select v ->> 'name' from qa_fx where k = 'inv_big')
   and (q #>> '{lines,0,subtotal_kobo}') = (q #>> '{lines,0,line_total_kobo}')
   and (q ->> 'subtotal_kobo')::bigint = 2 * (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'inv_big'),
       q
  from (select v as q from qa_fx where k = 'quote') x;

-- 7-12. What the new branch must refuse.
select public.qa__expect(7, 'more than is on the shelf', 'insufficient_stock', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(jsonb_build_object(
       'inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_scarce'),
       'qty', (select (v ->> 'stock')::int + 1 from qa_fx where k = 'inv_scarce'))),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-stock'))
$$);

select public.qa__expect(8, 'two lines of the same item that add up past the shelf', 'insufficient_stock', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(
      jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_scarce'),
                         'qty', (select (v ->> 'stock')::int from qa_fx where k = 'inv_scarce')),
      jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_scarce'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-cum'))
$$);

select public.qa__expect(9, 'a sold-out item', 'item_not_available', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'sold_out_vendor'),
    'items', jsonb_build_array(jsonb_build_object(
       'inventory_item_id', (select v ->> 'id' from qa_fx where k = 'sold_out'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-soldout'))
$$);

select public.qa__expect(10, 'a line naming both catalogues', 'bad_cart_line', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(jsonb_build_object(
       'inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'),
       'menu_item_id', (select v ->> 'id' from qa_fx where k = 'menu_elsewhere'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-both'))
$$);

select public.qa__expect(11, 'a line naming neither', 'bad_cart_line', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(jsonb_build_object('qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-neither'))
$$);

select public.qa__expect(12, 'a menu uuid sent as an inventory id is not found', 'item_not_found', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(jsonb_build_object(
       'inventory_item_id', (select v ->> 'id' from qa_fx where k = 'menu_elsewhere'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-crossed'))
$$);

select public.qa__expect(13, 'an inventory item belonging to another vendor', 'item_wrong_vendor', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(
      jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'), 'qty', 1),
      jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'sold_out'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-wrongvendor'))
$$);

select public.qa__expect(14, 'a client price on an inventory line is still refused', 'client_price_forbidden', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(jsonb_build_object(
       'inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'), 'qty', 1,
       'unit_price_kobo', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-price'))
$$);

-- A found line followed by a missing one. `select ... into` a row variable is
-- documented to null every field when no row matches, but this is the loop where
-- a stale record from the previous iteration would be invisible and wrong -- it
-- would price a line as whatever the customer happened to order before it.
select public.qa__expect(24, 'a good line followed by a missing one still raises', 'item_not_found', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(
      jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'), 'qty', 1),
      jsonb_build_object('inventory_item_id', gen_random_uuid(), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-inv-stale'))
$$);

select public.qa__expect(25, 'and a menu line followed by a missing menu line', 'item_not_found', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'vendor_id' from qa_fx where k = 'menu_elsewhere'),
    'items', jsonb_build_array(
      jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'menu_elsewhere'), 'qty', 1),
      jsonb_build_object('menu_item_id', gen_random_uuid(), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-menu-stale'))
$$);

insert into qa_out
select 15, 'every refused inventory payload left nothing behind',
       (select count(*) from public.orders
         where idempotency_key in ('qa-inv-stock','qa-inv-cum','qa-inv-soldout','qa-inv-both',
                                   'qa-inv-neither','qa-inv-crossed','qa-inv-wrongvendor','qa-inv-price',
                                   'qa-inv-stale','qa-menu-stale')) = 0,
       jsonb_build_object('rows_for_refused_keys', (select count(*) from public.orders
         where idempotency_key in ('qa-inv-stock','qa-inv-cum','qa-inv-soldout','qa-inv-both',
                                   'qa-inv-neither','qa-inv-crossed','qa-inv-wrongvendor','qa-inv-price',
                                   'qa-inv-stale','qa-menu-stale')));

-- =============================================================================
-- A vendor that stocks both, and the grocery category floor.
-- =============================================================================

reset role;

-- No seeded vendor carries both catalogues, so make one. Rolled back with the
-- rest of this transaction.
insert into public.menu_items (vendor_id, name, section, price_kobo, is_available)
values ((select (v ->> 'id')::uuid from qa_fx where k = 'grocer'),
        'Hot akara, fried at the stall', 'other', 90000, true);

insert into qa_fx
select 'mixed_menu', jsonb_build_object('id', m.id, 'name', m.name, 'price_kobo', m.price_kobo)
  from public.menu_items m
 where m.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer');

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_fx
select 'mixed', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
  'items', jsonb_build_array(
     jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'), 'qty', 1),
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'mixed_menu'), 'qty', 2)),
  'dropoff', jsonb_build_object('line1', '4 Eke Market Lane',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
  'idempotency_key', 'qa-mixed-1'));

insert into qa_out
select 16, 'one order may mix a menu line and an inventory line',
       count(*) = 2
   and count(*) filter (where i.source_type = 'menu_item') = 1
   and count(*) filter (where i.source_type = 'inventory_item') = 1
   and count(*) filter (where i.source_type = 'inventory_item' and i.unit is not null) = 1
   and count(*) filter (where i.source_type = 'menu_item' and i.unit is null) = 1
   and sum(i.subtotal_kobo) = (select o.subtotal_kobo from public.orders o
                                where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'mixed')),
       jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'unit', i.unit,
                                    'source_type', i.source_type, 'subtotal_kobo', i.subtotal_kobo))
  from public.order_items i
 where i.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'mixed');

reset role;

-- The vendor's own floor out of the way, the platform's category floor for
-- groceries (200,000 kobo, twice food's) must still refuse a small basket.
update public.vendors set min_order_kobo = 0
 where id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer');

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

select public.qa__expect(17, 'the grocery category floor bites even when the vendor has none', 'below_minimum_basket', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
    'items', jsonb_build_array(jsonb_build_object(
       'inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_cheap'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
    'idempotency_key', 'qa-grocery-floor'))
$$);

-- =============================================================================
-- The money is real, so the grocer may see it.
-- =============================================================================

reset role;

update public.vendors set min_order_kobo = 200000
 where id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer');

create or replace function public.order__take_payment(
  _order_id uuid, _method public.payment_method, _amount_kobo bigint, _idem text)
returns jsonb language plpgsql security definer set search_path = public as $tmp$
begin
  return jsonb_build_object('state', 'settled', 'reference', 'QA_' || _idem,
                            'authorization_url', null, 'intent_id', null);
end;
$tmp$;

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_fx
select 'settled', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'grocer'),
  'items', jsonb_build_array(
     jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_big'), 'qty', 2),
     jsonb_build_object('inventory_item_id', (select v ->> 'id' from qa_fx where k = 'inv_cheap'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '4 Eke Market Lane', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'drop'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'drop')),
  'tip_kobo', 15000,
  'payment_method', 'wallet',
  'idempotency_key', 'qa-grocery-settled'));

insert into qa_out
select 18, 'a paid grocery order moves to vendor_pending in the same transaction',
       (s ->> 'status') = 'vendor_pending' and (s #>> '{payment,state}') = 'settled',
       s
  from (select v as s from qa_fx where k = 'settled') x;

select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'owner_id' from qa_fx where k = 'grocer'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 19, 'the grocer sees it in their queue, as themselves, under RLS',
       count(*) = 1 and bool_and(q.stage = 'new') and bool_and(q.units_count = 3),
       jsonb_agg(jsonb_build_object('ref', q.ref, 'stage', q.stage, 'customer_name', q.customer_name,
                                    'items_summary', q.items_summary, 'items_count', q.items_count,
                                    'units_count', q.units_count, 'total_kobo', q.total_kobo,
                                    'village_name', q.village_name, 'distance_meters', q.distance_meters))
  from public.vendor_orders_queue q
 where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'settled');

-- =============================================================================
-- Invariants and regressions.
-- =============================================================================

reset role;
select set_config('request.jwt.claims', '', true);

-- The stock decision, asserted rather than assumed, so it is visible in the
-- record and a future change to it fails a test rather than passing quietly.
insert into qa_out
select 5, 'stock is validated and deliberately NOT decremented',
       (select jsonb_object_agg(i.id::text, i.stock_qty)
          from public.inventory_items i
         where i.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer'))
       = (select v from qa_fx where k = 'stock_before')
   and (select count(*) from public.inventory_events) = (select (v ->> 'rows')::bigint from qa_fx where k = 'inv_events_before'),
       jsonb_build_object(
         'why', 'no release path exists: nothing expires a created order and no cancellation restores stock. See the header of 20260912000007.',
         'orders_placed_against_this_stock', 3,
         'stock_before', (select v from qa_fx where k = 'stock_before'),
         'stock_after', (select jsonb_object_agg(i.id::text, i.stock_qty)
                           from public.inventory_items i
                          where i.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'grocer')),
         'inventory_events_written', (select count(*) from public.inventory_events)
                                     - (select (v ->> 'rows')::bigint from qa_fx where k = 'inv_events_before'));

insert into qa_out
select 20, 'order__price_check balances every order this file placed',
       bool_and((public.order__price_check(id) ->> 'balanced')::boolean),
       jsonb_agg(public.order__price_check(id))
  from (select (v ->> 'order_id')::uuid as id from qa_fx where k in ('grocery', 'mixed', 'settled')) x;

-- order_settlement_check RAISES on an imbalance and returns no `ok` key, so it
-- must be called and caught, not selected from. Same pattern as
-- scripts/qa/settlement-still-balances.sql (Nneka).
do $settle$
declare
  r         record;
  v_checked int := 0;
  v_failed  int := 0;
  v_first   text;
begin
  for r in select o.id, o.ref from public.orders o where o.status = 'delivered' loop
    begin
      perform public.order_settlement_check(r.id);
      v_checked := v_checked + 1;
    exception when others then
      v_failed := v_failed + 1;
      if v_first is null then v_first := format('%s: %s', r.ref, sqlerrm); end if;
    end;
  end loop;
  insert into qa_out values (21, 'order_settlement_check still passes on every delivered order',
    v_failed = 0,
    jsonb_build_object('checked', v_checked, 'failed', v_failed,
                       'first_failure', coalesce(v_first, '(none)')));
end
$settle$;

insert into qa_out
select 22, 'the three replaced functions kept their grants',
       has_function_privilege('authenticated', 'public.place_order(jsonb)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.place_order(jsonb)', 'EXECUTE')
   and not has_function_privilege('authenticated', 'public.order__validate_cart(uuid, jsonb)', 'EXECUTE')
   and not has_function_privilege('authenticated', 'public.order__price(jsonb, jsonb)', 'EXECUTE'),
       jsonb_build_object(
         'place_order_authenticated', has_function_privilege('authenticated', 'public.place_order(jsonb)', 'EXECUTE'),
         'place_order_anon',          has_function_privilege('anon', 'public.place_order(jsonb)', 'EXECUTE'),
         'validate_cart_authenticated', has_function_privilege('authenticated', 'public.order__validate_cart(uuid, jsonb)', 'EXECUTE'),
         'price_authenticated',         has_function_privilege('authenticated', 'public.order__price(jsonb, jsonb)', 'EXECUTE'));

insert into qa_out
select 23, 'food orders are untouched by this migration',
       (select count(*) from public.order_items i
         where i.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'mixed')
           and i.source_type = 'menu_item' and i.unit is null) = 1,
       jsonb_build_object('note', 'the full food regression is scripts/qa/place-order.test.sql, run separately');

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
