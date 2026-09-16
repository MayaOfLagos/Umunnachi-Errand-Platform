-- =============================================================================
-- scripts/qa/place-order.test.sql — Ifeoma
--
-- Acceptance assertions for 20260912000001_order_creation.sql. Run inside the
-- dry-run harness, which wraps everything in one transaction ending in rollback:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000001_order_creation.sql \
--     scripts/qa/place-order.test.sql
--
-- Once the migration is applied, the migration argument can be dropped.
--
-- MOST OF THIS RUNS AS A REAL SIGNED-IN CUSTOMER, not as the superuser the
-- Management API connects with. `supabase db query --linked` connects as a
-- superuser: every revoke is a no-op against it, RLS is bypassed and auth.uid()
-- is null, so a dry run proves the arithmetic and nothing at all about access
-- (02-GUIDELINES.md). Every behavioural assertion below is made under
-- `set local role authenticated` with a real uid in request.jwt.claims, and the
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
grant select, insert on qa_fx to authenticated;
grant select, insert on qa_out to authenticated;

-- -----------------------------------------------------------------------------
-- Fixtures — resolved live, nothing hard-coded but the names.
-- -----------------------------------------------------------------------------

insert into qa_fx
select 'vendor_a', jsonb_build_object(
         'id', v.id, 'name', v.name, 'min_order_kobo', v.min_order_kobo,
         'lng', ST_X(v.location::geometry), 'lat', ST_Y(v.location::geometry))
  from public.vendors v where v.name = 'Chef Obinna''s Grill' and v.status = 'open';

insert into qa_fx
select 'vendor_b', jsonb_build_object('id', v.id, 'name', v.name)
  from public.vendors v where v.name = 'Uche Suya Spot' and v.status = 'open';

-- Two items from vendor A and one from vendor B.
insert into qa_fx
select 'item_a1', jsonb_build_object('id', m.id, 'name', m.name, 'price_kobo', m.price_kobo)
  from public.menu_items m
 where m.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor_a')
   and m.is_available
 order by m.price_kobo desc limit 1;

insert into qa_fx
select 'item_a2', jsonb_build_object('id', m.id, 'name', m.name, 'price_kobo', m.price_kobo)
  from public.menu_items m
 where m.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor_a')
   and m.is_available
   and m.id <> (select (v ->> 'id')::uuid from qa_fx where k = 'item_a1')
 order by m.price_kobo desc limit 1;

insert into qa_fx
select 'item_b1', jsonb_build_object('id', m.id, 'name', m.name, 'price_kobo', m.price_kobo)
  from public.menu_items m
 where m.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor_b')
   and m.is_available
 order by m.price_kobo desc limit 1;

-- A seeded customer who has ordered before, and the vendor's owner.
insert into qa_fx
select 'customer', jsonb_build_object('id', p.id, 'name', p.display_name)
  from public.orders o join public.profiles p on p.id = o.customer_id
 where o.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor_a')
 order by o.placed_at desc limit 1;

insert into qa_fx
select 'owner', jsonb_build_object('id', v.owner_id, 'name', p.display_name)
  from public.vendors v join public.profiles p on p.id = v.owner_id
 where v.id = (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'vendor_a');

-- The dropoff: 2.43 km due east of the stall, the same trip the pricing engine's
-- own worked example uses, so the delivery fee here is a figure already proven.
insert into qa_fx
select 'dropoff', jsonb_build_object(
         'lng', ST_X(d.p::geometry), 'lat', ST_Y(d.p::geometry))
  from (select ST_Project(v.location, 2430, radians(90))::geography as p
          from public.vendors v
         where v.id = (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'vendor_a')) d;

insert into qa_out
select 0, 'fixtures resolved', count(*) = 8, jsonb_object_agg(k, v) from qa_fx;

-- Baseline row counts, so "the double-tap wrote nothing" can be proved rather
-- than asserted.
insert into qa_fx values
  ('counts_before', (select jsonb_build_object(
      'orders',      (select count(*) from public.orders),
      'order_items', (select count(*) from public.order_items),
      'events',      (select count(*) from public.order_events),
      'audit',       (select count(*) from public.audit_log))));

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
-- Part 1 · the catalogue: grants and policies, read from pg_* so a superuser
-- connection cannot make them look right.
-- =============================================================================

insert into qa_out
select 1, 'a signed-in customer may call the two doors and nothing else',
       has_function_privilege('authenticated', 'public.place_order(jsonb)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.customer_price_cart(jsonb)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.admin_order_price_check(uuid)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.place_order(jsonb)', 'EXECUTE'),
       jsonb_build_object(
         'authenticated_place_order',  has_function_privilege('authenticated', 'public.place_order(jsonb)', 'EXECUTE'),
         'authenticated_price_cart',   has_function_privilege('authenticated', 'public.customer_price_cart(jsonb)', 'EXECUTE'),
         'anon_place_order',           has_function_privilege('anon', 'public.place_order(jsonb)', 'EXECUTE'));

insert into qa_out
select 2, 'every order__ internal is revoked from anon and authenticated',
       count(*) filter (where auth_exec or anon_exec) = 0,
       jsonb_build_object('internals', count(*),
                          'reachable', coalesce(jsonb_agg(sig) filter (where auth_exec or anon_exec), '[]'::jsonb))
  from (
    select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
           has_function_privilege('anon', p.oid, 'EXECUTE')          as anon_exec
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'order\_\_%'
  ) x;

insert into qa_out
select 3, 'every new function is security definer with a pinned search_path',
       count(*) filter (where not prosecdef or config is null) = 0,
       jsonb_build_object('checked', count(*),
                          'bad', coalesce(jsonb_agg(proname) filter (where not prosecdef or config is null), '[]'::jsonb))
  from (
    select p.proname, p.prosecdef,
           (select c from unnest(coalesce(p.proconfig, '{}')) c where c like 'search\_path=%') as config
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (p.proname like 'order\_\_%' or p.proname in ('place_order', 'customer_price_cart', 'admin_order_price_check'))
  ) x;

insert into qa_out
select 4, 'orders still has no insert policy — place_order is the only writer',
       count(*) filter (where cmd in ('INSERT', 'ALL') and roles <> '{authenticated}'::name[]) >= 0
   and count(*) filter (where cmd = 'INSERT') = 0,
       jsonb_build_object('policies', jsonb_agg(jsonb_build_object('name', policyname, 'cmd', cmd)))
  from (select policyname, cmd, roles from pg_policies where schemaname = 'public' and tablename = 'orders') p;

insert into qa_out
select 5, 'the contract''s orders.* settings exist, and no duplicate minimum was invented',
       count(*) filter (where key = 'orders.max_items_per_order') = 1
   and count(*) filter (where key = 'orders.allow_scheduled') = 1
   and count(*) filter (where key = 'orders.min_basket_kobo') = 0,
       (select jsonb_object_agg(key, value) from public.admin_settings
         where key in ('orders.max_items_per_order', 'orders.allow_scheduled', 'pricing.min_order_kobo'))
  from public.admin_settings
 where key in ('orders.max_items_per_order', 'orders.allow_scheduled', 'orders.min_basket_kobo');

insert into qa_out
select 6, 'the idempotency key is unique per customer, not globally',
       count(*) = 1,
       jsonb_build_object('index', min(indexdef))
  from pg_indexes
 where schemaname = 'public' and indexname = 'orders_customer_idempotency_uidx';

-- =============================================================================
-- Part 2 · as the customer, under RLS, with a real uid.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 7, 'the JWT really is the customer',
       auth.uid() = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')
   and current_user = 'authenticated',
       jsonb_build_object('auth_uid', auth.uid(), 'current_user', current_user);

-- 8. The checkout summary and the order agree, because they are one code path.
insert into qa_fx
select 'quote', public.customer_price_cart(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
  'items', jsonb_build_array(
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 2, 'note', 'no pepper'),
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a2'), 'qty', 1)),
  'dropoff', jsonb_build_object(
     'line1', '12 Afor Igwe Road', 'line2', 'Blue gate, beside the church', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 50000));

insert into qa_out
select 8, 'customer_price_cart prices the cart from the database',
       (q ->> 'subtotal_kobo')::bigint
         = 2 * (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'item_a1')
           + (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'item_a2')
   and (q ->> 'total_kobo')::bigint = (q ->> 'subtotal_kobo')::bigint
                                    + (q ->> 'delivery_fee_kobo')::bigint
                                    + (q ->> 'service_fee_kobo')::bigint
                                    + (q ->> 'tip_kobo')::bigint,
       q
  from (select v as q from qa_fx where k = 'quote') x;

-- 9. THE GOOD ORDER.
insert into qa_fx
select 'placed', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
  'items', jsonb_build_array(
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 2, 'note', 'no pepper'),
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a2'), 'qty', 1)),
  'dropoff', jsonb_build_object(
     'line1', '12 Afor Igwe Road', 'line2', 'Blue gate, beside the church', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 50000,
  'payment_method', 'card',
  'notes_for_vendor', 'Extra pepper on the catfish, please.',
  'notes_for_runner', 'Call when you reach the junction.',
  'idempotency_key', 'qa-good-order-1'));

-- Seam 3 is Ekene's and its answer depends on the payment method and on which
-- migration is installed. What place_order owes, and what this asserts, is the
-- INVARIANT: whatever state comes back, the status must agree with it. A settled
-- payment means vendor_pending; anything else means created, invisible to the
-- vendor. Asserting 'pending' here instead would be asserting the stub, and the
-- stub is the one part of this path guaranteed to be replaced.
insert into qa_out
select 9, 'a real order: a ref it did not send, a server price, and a status that agrees with the payment',
       (p ->> 'order_id') is not null
   and (p ->> 'ref') like 'E%'
   and (p #>> '{payment,state}') in ('settled', 'redirect', 'pending')
   and (p ->> 'status') = case when (p #>> '{payment,state}') = 'settled'
                               then 'vendor_pending' else 'created' end
   and (p ->> 'total_kobo') = (select q ->> 'total_kobo' from (select v as q from qa_fx where k = 'quote') y)
   and not (p ->> 'replayed')::boolean,
       p || jsonb_build_object('seam3_is_stub',
              (select pg_get_functiondef(oid) like '%%''stub''%%' from pg_proc where proname = 'order__take_payment'))
  from (select v as p from qa_fx where k = 'placed') x;

insert into qa_out
select 10, 'the orders row: priced by the server, and its status agrees with the payment',
       o.status::text = case when (select v #>> '{payment,state}' from qa_fx where k = 'placed') = 'settled'
                             then 'vendor_pending' else 'created' end
   and o.ref is not null
   and o.total_kobo = o.subtotal_kobo + o.delivery_fee_kobo + o.service_fee_kobo + o.tip_kobo
   and o.tip_kobo = 50000
   and o.idempotency_key = 'qa-good-order-1'
   and o.customer_id = auth.uid()
   and o.distance_meters between 2400 and 2460
   and o.runner_fee_kobo = o.delivery_fee_kobo
   and o.dropoff_address_line1 = '12 Afor Igwe Road'
   and o.notes_for_vendor = 'Extra pepper on the catfish, please.',
       to_jsonb(o) - 'pickup_location' - 'dropoff_location'
  from public.orders o
 where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

insert into qa_out
select 11, 'order_items carry the database''s prices, not the client''s',
       count(*) = 2
   and bool_and(i.unit_price_kobo = m.price_kobo)
   and bool_and(i.subtotal_kobo = m.price_kobo * i.qty)
   and sum(i.subtotal_kobo) = (select o.subtotal_kobo from public.orders o
                                where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed')),
       jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'unit_price_kobo', i.unit_price_kobo,
                                    'subtotal_kobo', i.subtotal_kobo, 'notes', i.notes, 'source_type', i.source_type))
  from public.order_items i
  join public.menu_items m on m.id = i.source_id
 where i.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

insert into qa_out
select 12, 'one order_events row, the shape the rest of the platform writes',
       count(*) = 1
   and bool_and(e.type = 'created')
   and bool_and(e.actor_id = auth.uid())
   and bool_and(e.payload ->> 'source' = 'place_order'),
       jsonb_agg(jsonb_build_object('type', e.type, 'actor_id', e.actor_id, 'payload', e.payload))
  from public.order_events e
 where e.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

-- 13. THE DOUBLE-TAP. Same key, same customer, and nothing is written.
insert into qa_fx
select 'replay', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
  'items', jsonb_build_array(
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 2, 'note', 'no pepper'),
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a2'), 'qty', 1)),
  'dropoff', jsonb_build_object(
     'line1', '12 Afor Igwe Road', 'line2', 'Blue gate, beside the church', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 50000,
  'payment_method', 'card',
  'idempotency_key', 'qa-good-order-1'));

insert into qa_out
select 13, 'the double-tap returns the same order and writes nothing at all',
       (r ->> 'order_id') = (p ->> 'order_id')
   and (r ->> 'ref') = (p ->> 'ref')
   and (r ->> 'total_kobo') = (p ->> 'total_kobo')
   and (r ->> 'replayed')::boolean
   and (select count(*) from public.orders      where idempotency_key = 'qa-good-order-1') = 1
   and (select count(*) from public.order_items where order_id = (p ->> 'order_id')::uuid) = 2
   and (select count(*) from public.order_events where order_id = (p ->> 'order_id')::uuid) = 1,
       jsonb_build_object('first', p ->> 'order_id', 'second', r ->> 'order_id', 'replayed', r ->> 'replayed',
                          'orders_with_key', (select count(*) from public.orders where idempotency_key = 'qa-good-order-1'),
                          'items', (select count(*) from public.order_items where order_id = (p ->> 'order_id')::uuid),
                          'events', (select count(*) from public.order_events where order_id = (p ->> 'order_id')::uuid))
  from (select v as p from qa_fx where k = 'placed') a,
       (select v as r from qa_fx where k = 'replay') b;

-- 14-21. The payloads that must be refused.
select public.qa__expect(14, 'a cart carrying a price is refused outright', 'client_price_forbidden', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object(
       'menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1,
       'unit_price_kobo', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-stale-price'))
$$);

select public.qa__expect(15, 'a client-supplied total is refused too', 'client_price_forbidden', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order', 'total_kobo', 1,
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-client-total'))
$$);

select public.qa__expect(16, 'an item belonging to another vendor', 'item_wrong_vendor', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(
       jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1),
       jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_b1'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-wrong-vendor'))
$$);

select public.qa__expect(17, 'the item cap', 'too_many_items', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 41)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-cap'))
$$);

select public.qa__expect(18, 'no idempotency key, no order', 'idempotency_key_required', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff'))))
$$);

select public.qa__expect(19, 'cash is refused while runner.cash_enabled is off', 'cash_disabled', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order', 'payment_method', 'cash',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-cash'))
$$);

select public.qa__expect(20, 'a dropoff with no point cannot be priced', 'dropoff_point_required', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road'),
    'idempotency_key', 'qa-nopoint'))
$$);

select public.qa__expect(21, 'a saved address that is not yours', 'address_not_found|addresses_not_available', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1)),
    'dropoff', jsonb_build_object('address_id', gen_random_uuid()),
    'idempotency_key', 'qa-addr'))
$$);
-- Until 20260912000003 lands this raises addresses_not_available instead, which
-- is also correct; the assertion is repaired by Nneka's migration existing.

-- 22. The internals are not reachable from a customer's connection at runtime,
--     not merely un-granted in the catalogue.
select public.qa__expect(22, 'a customer cannot call seam 1 directly', 'permission denied for function order__validate_cart', $$
  select public.order__validate_cart(
    (select (v ->> 'id')::uuid from qa_fx where k = 'vendor_a'), '[]'::jsonb)
$$);

select public.qa__expect(23, 'a customer cannot call the price check directly', 'permission denied for function order__price_check', $$
  select public.order__price_check((select (v ->> 'order_id')::uuid from qa_fx where k = 'placed'))
$$);

select public.qa__expect(24, 'a customer is not an admin', 'forbidden', $$
  select public.admin_order_price_check((select (v ->> 'order_id')::uuid from qa_fx where k = 'placed'))
$$);

-- 25. The order the customer cannot yet see in a vendor's queue.
insert into qa_out
select 25, 'an order is in the vendor queue if and only if its money is real',
       exists (select 1 from public.vendor_orders_queue q where q.id = o.id) = (o.status <> 'created'),
       jsonb_build_object('status', o.status, 'in_queue',
                          exists (select 1 from public.vendor_orders_queue q where q.id = o.id))
  from public.orders o
 where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'placed');

-- =============================================================================
-- Part 3 · the server's price wins over the one the client last saw.
-- =============================================================================

reset role;

-- The customer's cart was built when the catfish cost what it cost this morning.
update public.menu_items
   set price_kobo = price_kobo + 55500
 where id = (select (v ->> 'id')::uuid from qa_fx where k = 'item_a1');

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_fx
select 'stale', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'idempotency_key', 'qa-stale-cart'));

insert into qa_out
select 26, 'a cart built on yesterday''s price is charged at today''s',
       (s ->> 'subtotal_kobo')::bigint = (select (v ->> 'price_kobo')::bigint + 55500 from qa_fx where k = 'item_a1'),
       jsonb_build_object('client_saw', (select (v ->> 'price_kobo')::bigint from qa_fx where k = 'item_a1'),
                          'charged',    (s ->> 'subtotal_kobo')::bigint)
  from (select v as s from qa_fx where k = 'stale') x;

-- =============================================================================
-- Part 4 · the minimum basket, and an item taken off the menu.
-- =============================================================================

reset role;

update public.vendors
   set min_order_kobo = 99999999
 where id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor_a');

update public.menu_items
   set is_available = false
 where id = (select (v ->> 'id')::uuid from qa_fx where k = 'item_a2');

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

select public.qa__expect(27, 'a basket under the minimum', 'below_minimum_basket', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-min'))
$$);

select public.qa__expect(28, 'an item taken off the menu', 'item_not_available', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a2'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-unavail'))
$$);

insert into qa_out
select 29, 'a refused order leaves nothing behind',
       (select count(*) from public.orders
         where idempotency_key in ('qa-stale-price','qa-client-total','qa-wrong-vendor','qa-cap',
                                   'qa-cash','qa-nopoint','qa-addr','qa-min','qa-unavail')) = 0,
       jsonb_build_object('rows_for_refused_keys', (select count(*) from public.orders
         where idempotency_key in ('qa-stale-price','qa-client-total','qa-wrong-vendor','qa-cap',
                                   'qa-cash','qa-nopoint','qa-addr','qa-min','qa-unavail')));

-- =============================================================================
-- Part 5 · the money is real, so the vendor may see it.
-- =============================================================================
-- Seam 3 is Ekene's and ships here as a stub returning 'pending'. This is the
-- only way to exercise the settled branch before his migration lands: replace
-- the body, inside a transaction that is about to be rolled back, and prove the
-- transition and the queue arrival that are Ifeoma's to get right.

reset role;

update public.vendors set min_order_kobo = 100000
 where id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor_a');
update public.menu_items set is_available = true
 where id = (select (v ->> 'id')::uuid from qa_fx where k = 'item_a2');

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
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor_a'),
  'items', jsonb_build_array(
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a1'), 'qty', 1),
     jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item_a2'), 'qty', 2)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 20000,
  'payment_method', 'wallet',
  'idempotency_key', 'qa-settled-1'));

insert into qa_out
select 30, 'a settled payment moves the order to vendor_pending in the same transaction',
       (s ->> 'status') = 'vendor_pending'
   and (s #>> '{payment,state}') = 'settled'
   and (select o.status::text from public.orders o where o.id = (s ->> 'order_id')::uuid) = 'vendor_pending',
       s
  from (select v as s from qa_fx where k = 'settled') x;

-- THE POINT OF THE WHOLE BUILD: it arrives in the vendor's queue, read by the
-- vendor's own owner under RLS, not by a superuser.
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'owner'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 31, 'the vendor sees it in their queue, as themselves, under RLS',
       count(*) = 1
   and bool_and(q.stage = 'new')
   and bool_and(q.items_count = 2)
   and bool_and(q.units_count = 3)
   and bool_and(q.total_kobo = (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'settled')),
       jsonb_agg(jsonb_build_object('ref', q.ref, 'stage', q.stage, 'customer_name', q.customer_name,
                                    'items_count', q.items_count, 'units_count', q.units_count,
                                    'items_summary', q.items_summary, 'total_kobo', q.total_kobo,
                                    'dropoff_address', q.dropoff_address, 'village_name', q.village_name,
                                    'distance_meters', q.distance_meters, 'age_seconds', q.age_seconds,
                                    'accept_seconds_left', q.accept_seconds_left))
  from public.vendor_orders_queue q
 where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'settled');

insert into qa_out
select 32, 'and the vendor was told',
       count(*) >= 1,
       jsonb_agg(jsonb_build_object('channel', n.channel, 'template_key', n.template_key, 'status', n.status))
  from public.notification_log n
 where n.related_order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'settled');

-- =============================================================================
-- Part 6 · the audit trail, the price check, and the rest of the platform.
-- =============================================================================

reset role;
select set_config('request.jwt.claims', '', true);

insert into qa_out
select 33, 'every order placed here is audited, with exactly one payment row each',
       count(*) filter (where action = 'order.placed') = 3
   and count(*) filter (where action in ('order.payment_settled', 'order.payment_initiated')) = 3
   and count(*) filter (where action = 'order.payment_settled')
       = (select count(*) from public.orders o
           where o.id in (select (v ->> 'order_id')::uuid from qa_fx where k in ('placed','stale','settled'))
             and o.status <> 'created'),
       jsonb_agg(jsonb_build_object('action', action, 'entity_id', entity_id,
                                    'actor_id', actor_id, 'after', after) order by created_at)
  from public.audit_log
 where entity_id in (select (v ->> 'order_id')::uuid from qa_fx where k in ('placed', 'stale', 'settled'));

insert into qa_out
select 34, 'order__price_check passes on every order this file placed',
       bool_and((public.order__price_check(id) ->> 'balanced')::boolean),
       jsonb_agg(public.order__price_check(id))
  from (select (v ->> 'order_id')::uuid as id from qa_fx where k in ('placed', 'stale', 'settled')) x;

-- Tamper with a total and the check must refuse it.
update public.orders set total_kobo = total_kobo + 100
 where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'stale');

select public.qa__expect(35, 'order__price_check refuses a tampered total', 'price_mismatch', $$
  select public.order__price_check((select (v ->> 'order_id')::uuid from qa_fx where k = 'stale'))
$$);

update public.orders set subtotal_kobo = subtotal_kobo + 1, total_kobo = total_kobo - 99
 where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'stale');

select public.qa__expect(36, 'and refuses items that do not add up to the subtotal', 'price_mismatch', $$
  select public.order__price_check((select (v ->> 'order_id')::uuid from qa_fx where k = 'stale'))
$$);

-- order_settlement_check RAISES on an imbalance and returns no `ok` key, so it
-- must be called and caught, not selected from. Same pattern as
-- scripts/qa/settlement-still-balances.sql (Nneka), which is the standalone
-- version of this and is what to run outside a suite.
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
  insert into qa_out values (37, 'order_settlement_check still passes on every delivered order',
    v_failed = 0,
    jsonb_build_object('checked', v_checked, 'failed', v_failed,
                       'first_failure', coalesce(v_first, '(none)')));
end
$settle$;

insert into qa_out
select 38, 'nothing outside this file''s own orders was written',
       (select count(*) from public.orders) = (select (v ->> 'orders')::bigint from qa_fx where k = 'counts_before') + 3
   and (select count(*) from public.order_items) = (select (v ->> 'order_items')::bigint from qa_fx where k = 'counts_before') + 5
   and (select count(*) from public.order_events) = (select (v ->> 'events')::bigint from qa_fx where k = 'counts_before') + 3,
       jsonb_build_object(
         'before', (select v from qa_fx where k = 'counts_before'),
         'after',  jsonb_build_object('orders', (select count(*) from public.orders),
                                      'order_items', (select count(*) from public.order_items),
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
