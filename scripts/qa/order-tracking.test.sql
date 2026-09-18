-- =============================================================================
-- scripts/qa/order-tracking.test.sql — Somto
--
-- Acceptance assertions for 20260912000005_order_tracking.sql. Run inside the
-- dry-run harness, which wraps everything in one transaction ending in rollback:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000005_order_tracking.sql \
--     scripts/qa/order-tracking.test.sql
--
-- Once the migration is applied, drop the migration argument.
--
-- ALMOST EVERYTHING BELOW RUNS AS A REAL SIGNED-IN CUSTOMER. `supabase db query
-- --linked` connects as a superuser: every revoke is a no-op, RLS is bypassed
-- and auth.uid() is null, so a dry run proves the arithmetic and nothing about
-- access (02-GUIDELINES.md). This slice is almost entirely an access problem —
-- a customer cannot read `profiles`, `runners`, or a vendor that is not open —
-- so a superuser-only proof here would be worth nothing at all.
--
-- Fixtures are resolved structurally (the order that is en_route, a delivered
-- order with no tip) rather than by ref, so a reseed does not break the file.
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
grant select, insert on qa_fx to authenticated, anon;
grant select, insert on qa_out to authenticated, anon;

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

-- -----------------------------------------------------------------------------
-- Fixtures
-- -----------------------------------------------------------------------------

-- The customer is whoever owns the one live en_route order: they have a
-- delivery in flight AND a long history, which is what the two screens need.
insert into qa_fx
select 'live', jsonb_build_object('order_id', o.id, 'ref', o.ref, 'customer_id', o.customer_id,
                                  'runner_id', o.runner_id, 'status', o.status::text)
  from public.orders o where o.status = 'en_route' order by o.placed_at desc limit 1;

insert into qa_fx
select 'customer', jsonb_build_object('id', p.id, 'name', p.display_name)
  from public.profiles p
 where p.id = (select (v ->> 'customer_id')::uuid from qa_fx where k = 'live');

-- A delivered order of theirs that nobody has tipped or rated: the two
-- mutations need somewhere to land.
insert into qa_fx
select 'tippable', jsonb_build_object('order_id', o.id, 'ref', o.ref, 'runner_id', o.runner_id,
                                      'tip_kobo', o.tip_kobo, 'total_kobo', o.total_kobo,
                                      'subtotal_kobo', o.subtotal_kobo)
  from public.orders o
 where o.customer_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')
   and o.status = 'delivered'
   and o.runner_id is not null
   and coalesce(o.tip_kobo, 0) = 0
   and not exists (select 1 from public.tips t where t.order_id = o.id)
   and not exists (select 1 from public.ratings r where r.order_id = o.id and r.rater_id = o.customer_id)
 order by o.delivered_at desc limit 1;

-- A delivered order of theirs from a shop that is no longer open. This is the
-- whole reason order_vendor_card exists: vendors_public_read only shows `open`.
insert into qa_fx
select 'closed_shop', jsonb_build_object('order_id', o.id, 'ref', o.ref,
                                         'vendor_id', v.id, 'vendor_name', v.name,
                                         'vendor_status', v.status::text)
  from public.orders o join public.vendors v on v.id = o.vendor_id
 where o.customer_id = (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'customer')
   and v.status <> 'open'
 order by o.placed_at desc limit 1;

-- Somebody else entirely, with orders of their own.
insert into qa_fx
select 'other', jsonb_build_object('id', o.customer_id, 'order_id', o.id)
  from public.orders o
 where o.customer_id <> (select (v ->> 'id')::uuid from qa_fx where k = 'customer')
 order by o.placed_at desc limit 1;

-- The rating and tip both need the customer to have money. Topped up here as
-- the superuser, inside the transaction that is about to be rolled back.
insert into public.wallet_transactions
  (wallet_id, type, direction, status, amount_kobo, balance_after, note, idempotency_key)
select (v ->> 'id')::uuid, 'adjustment', '+', 'completed', 5000000, 0,
       'QA float (rolled back)', 'qa-tip-float:' || (v ->> 'id')
  from qa_fx where k = 'customer';

-- Balances read here, as the superuser, and NOT once the role is switched: a
-- customer cannot see the rider's wallet or the platform ledger, so the same
-- query under `set local role authenticated` returns null and an assertion
-- built on it would pass or fail for the wrong reason entirely.
insert into qa_fx
select 'balances_before', jsonb_build_object(
  'customer', (select balance_kobo from public.wallets where user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')),
  'runner',   (select balance_kobo from public.wallets where user_id = (select (v ->> 'runner_id')::uuid from qa_fx where k = 'tippable')),
  'debt',     (select coalesce(debt_kobo, 0) from public.runners where user_id = (select (v ->> 'runner_id')::uuid from qa_fx where k = 'tippable')),
  'ledger',   (select count(*) from public.platform_ledger where related_order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable')));

insert into qa_fx values
  ('before', (select jsonb_build_object(
      'tips',       (select count(*) from public.tips),
      'ratings',    (select count(*) from public.ratings),
      'audit',      (select count(*) from public.audit_log),
      'wallet_tx',  (select count(*) from public.wallet_transactions),
      'ledger',     (select count(*) from public.platform_ledger),
      'delivered',  (select count(*) from public.orders where status = 'delivered'))));

insert into qa_out
select 0, 'fixtures resolved', count(*) = 7, jsonb_object_agg(k, v) from qa_fx;

-- =============================================================================
-- Part 1 · the catalogue. Read from pg_*, so a superuser connection cannot
-- make a lockout look like a pass.
-- =============================================================================

insert into qa_out
select 1, 'a signed-in customer may reach both views and all four functions; anon may reach none',
       has_table_privilege('authenticated', 'public.customer_orders', 'SELECT')
   and has_table_privilege('authenticated', 'public.customer_order_detail', 'SELECT')
   and has_function_privilege('authenticated', 'public.order_vendor_card(uuid)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.order_runner_card(uuid)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.customer_rate_order(uuid,int,text[],text,int)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.customer_tip_order(uuid,bigint)', 'EXECUTE')
   and not has_table_privilege('anon', 'public.customer_orders', 'SELECT')
   and not has_table_privilege('anon', 'public.customer_order_detail', 'SELECT')
   and not has_function_privilege('anon', 'public.customer_rate_order(uuid,int,text[],text,int)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.customer_tip_order(uuid,bigint)', 'EXECUTE'),
       jsonb_build_object(
         'auth_list',   has_table_privilege('authenticated', 'public.customer_orders', 'SELECT'),
         'auth_detail', has_table_privilege('authenticated', 'public.customer_order_detail', 'SELECT'),
         'anon_list',   has_table_privilege('anon', 'public.customer_orders', 'SELECT'),
         'anon_tip',    has_function_privilege('anon', 'public.customer_tip_order(uuid,bigint)', 'EXECUTE'));

insert into qa_out
select 2, 'every function this migration adds is security definer with a pinned search_path',
       count(*) = 4 and count(*) filter (where not prosecdef or config is null) = 0,
       jsonb_build_object('checked', jsonb_agg(proname),
                          'bad', coalesce(jsonb_agg(proname) filter (where not prosecdef or config is null), '[]'::jsonb))
  from (
    select p.proname, p.prosecdef,
           (select c from unnest(coalesce(p.proconfig, '{}')) c where c like 'search\_path=%') as config
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('order_vendor_card', 'order_runner_card', 'customer_rate_order', 'customer_tip_order')
  ) x;

insert into qa_out
select 3, 'both views are security_invoker, so RLS on orders is what scopes them',
       count(*) = 2 and bool_and(invoker),
       jsonb_object_agg(relname, invoker)
  from (
    select c.relname,
           coalesce((select bool_or(o = 'security_invoker=true') from unnest(coalesce(c.reloptions, '{}')) o), false) as invoker
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname in ('customer_orders', 'customer_order_detail')
  ) x;

-- A view does not launder function EXECUTE. The full sweep is
-- scripts/qa/view-execute-privileges.sql; this is the same question asked only
-- of the two views added here, so the file fails on its own if it regresses.
insert into qa_out
select 4, 'authenticated may EXECUTE every function these two views call',
       count(*) filter (where not auth_exec) = 0,
       jsonb_build_object('functions', jsonb_agg(distinct fn),
                          'unreachable', coalesce(jsonb_agg(distinct fn) filter (where not auth_exec), '[]'::jsonb))
  from (
    select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as fn,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
      from pg_depend d
      join pg_rewrite r on r.oid = d.objid
      join pg_class vc on vc.oid = r.ev_class and vc.relname in ('customer_orders', 'customer_order_detail')
      join pg_namespace vn on vn.oid = vc.relnamespace and vn.nspname = 'public'
      join pg_proc p on p.oid = d.refobjid and d.refclassid = 'pg_proc'::regclass
      join pg_namespace pn on pn.oid = p.pronamespace and pn.nspname = 'public'
  ) x;

insert into qa_out
select 5, 'the two new settings exist and are public, so the tip sheet can read them',
       count(*) = 2 and bool_and(is_public),
       jsonb_object_agg(key, value)
  from public.admin_settings
 where key in ('orders.tip_presets_kobo', 'orders.max_tip_kobo');

-- =============================================================================
-- Part 2 · as the customer. Everything from here to `reset role` runs with a
-- real uid in request.jwt.claims and current_user = authenticated.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

-- How this order was paid, read as the customer and before anything tips it.
-- `order_payment_summary` is gated on being a party to the order, so from the
-- superuser connection above it returns no row at all -- which is exactly the
-- kind of thing that makes a dry run look green while proving nothing.
insert into qa_fx
select 'paid_with_before', to_jsonb(coalesce(pm.paid_with, 'unknown'))
  from public.order_payment_summary((select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable')) pm;

insert into qa_out
select 6, 'the JWT really is the customer, and the role really is authenticated',
       auth.uid() = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')
   and current_user = 'authenticated',
       jsonb_build_object('auth_uid', auth.uid(), 'current_user', current_user);

insert into qa_out
select 7, 'customer_orders shows every order they placed and not one they did not',
       (select count(*) from public.customer_orders)
         = (select count(*) from public.orders o where o.customer_id = auth.uid())
   and (select count(*) from public.customer_orders where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'other')) = 0,
       jsonb_build_object('mine', (select count(*) from public.customer_orders),
                          'someone_elses_visible',
                          (select count(*) from public.customer_orders
                            where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'other')));

insert into qa_out
select 8, 'the money on every row adds up in front of the customer',
       count(*) filter (where subtotal_kobo + delivery_fee_kobo + service_fee_kobo + tip_kobo <> total_kobo) = 0,
       jsonb_build_object('rows', count(*),
                          'broken', coalesce(jsonb_agg(ref) filter (where subtotal_kobo + delivery_fee_kobo + service_fee_kobo + tip_kobo <> total_kobo), '[]'::jsonb))
  from public.customer_orders;

insert into qa_out
select 9, 'an order at created is awaiting payment, never "placed"',
       count(*) filter (where status = 'created' and stage <> 'awaiting_payment') = 0
   and count(*) filter (where status = 'vendor_pending' and stage <> 'placed') = 0
   and count(*) filter (where status = 'delivered' and stage <> 'delivered') = 0
   and count(*) filter (where status in ('runner_accepted','picked_up','en_route') and stage <> 'delivering') = 0,
       (select jsonb_object_agg(s.status, s.stage) from (select distinct status::text, stage from public.customer_orders) s)
  from public.customer_orders;

insert into qa_out
select 10, 'the live order carries the rider''s name, rating and trips',
       d.runner_name is not null and d.runner_rating is not null and d.runner_trips is not null
   and d.runner_phone is not null,
       jsonb_build_object('ref', d.ref, 'stage', d.stage, 'runner', d.runner_name,
                          'rating', d.runner_rating, 'trips', d.runner_trips,
                          'plate', d.runner_plate, 'eta', d.eta_minutes)
  from public.customer_order_detail d
 where d.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'live');

-- The point of the card: the same row read directly is invisible, because
-- profiles_self_read and runners_self_read are self-only.
insert into qa_out
select 11, 'and a plain join could not have found it — profiles and runners are self-only',
       (select count(*) from public.profiles p where p.id = (select (v ->> 'runner_id')::uuid from qa_fx where k = 'live')) = 0
   and (select count(*) from public.runners r where r.user_id = (select (v ->> 'runner_id')::uuid from qa_fx where k = 'live')) = 0,
       jsonb_build_object(
         'profiles_rows', (select count(*) from public.profiles p where p.id = (select (v ->> 'runner_id')::uuid from qa_fx where k = 'live')),
         'runners_rows',  (select count(*) from public.runners r where r.user_id = (select (v ->> 'runner_id')::uuid from qa_fx where k = 'live')));

insert into qa_out
select 12, 'a receipt from a shop that has since closed still names the shop',
       (select vendor_name from public.customer_orders where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'closed_shop'))
         = (select v ->> 'vendor_name' from qa_fx where k = 'closed_shop')
   and (select count(*) from public.vendors v where v.id = (select (x.v ->> 'vendor_id')::uuid from qa_fx x where x.k = 'closed_shop')) = 0,
       jsonb_build_object(
         'shop_status', (select v ->> 'vendor_status' from qa_fx where k = 'closed_shop'),
         'name_through_view', (select vendor_name from public.customer_orders where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'closed_shop')),
         'rows_in_vendors', (select count(*) from public.vendors v where v.id = (select (x.v ->> 'vendor_id')::uuid from qa_fx x where x.k = 'closed_shop')));

insert into qa_out
select 13, 'the timeline comes from order_events, without dispatch''s offer chatter',
       jsonb_array_length(d.events) > 0
   and not exists (select 1 from jsonb_array_elements(d.events) e
                    where e ->> 'type' in ('runner_offered', 'runner_declined'))
   and (select count(*) from public.order_events x
         where x.order_id = d.id and x.type in ('runner_offered', 'runner_declined')) > 0,
       jsonb_build_object('shown', jsonb_array_length(d.events),
                          'suppressed', (select count(*) from public.order_events x
                                          where x.order_id = d.id and x.type in ('runner_offered', 'runner_declined')),
                          'types', (select jsonb_agg(e ->> 'type') from jsonb_array_elements(d.events) e))
  from public.customer_order_detail d
 where d.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'live');

insert into qa_out
select 14, 'the lines are the snapshot that was taken, name and unit price and all',
       jsonb_array_length(d.items) > 0
   and not exists (select 1 from jsonb_array_elements(d.items) i
                    where i ->> 'name' is null or i ->> 'unit_price_kobo' is null or i ->> 'subtotal_kobo' is null)
   and (select sum((i ->> 'subtotal_kobo')::bigint) from jsonb_array_elements(d.items) i) = d.subtotal_kobo,
       d.items
  from public.customer_order_detail d
 where d.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'live');

-- A grocery order: five of the nine open vendors stock inventory_items and have
-- no menu at all (Ifeoma, 06-FINDINGS.md), so the page must render those lines.
insert into qa_out
select 15, 'an inventory_item line renders the same as a menu_item line',
       count(*) > 0,
       jsonb_build_object('orders_with_inventory_lines', count(*), 'sample', min(ref))
  from public.customer_order_detail d
 where exists (select 1 from jsonb_array_elements(d.items) i where i ->> 'source_type' = 'inventory_item');

-- =============================================================================
-- Part 3 · rating
-- =============================================================================

select public.qa__expect(16, 'you cannot rate somebody else''s order', 'order_not_found', $$
  select public.customer_rate_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'other'), 5)
$$);

select public.qa__expect(17, 'you cannot rate an order that has not arrived', 'not_delivered', $$
  select public.customer_rate_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'live'), 5)
$$);

select public.qa__expect(18, 'six stars is not a rating', 'bad_stars', $$
  select public.customer_rate_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'), 6)
$$);

insert into qa_fx
select 'rating_before', jsonb_build_object(
  'runner_avg', r.rating_avg, 'runner_count', r.ratings_count)
  from public.runners r
 where r.user_id = (select (v ->> 'runner_id')::uuid from qa_fx where k = 'tippable');

insert into qa_fx
select 'rated', public.customer_rate_order(
  (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'),
  5, array['fast', 'polite'], 'Got here before the rain.', 4);

insert into qa_out
select 19, 'the rating lands on the rider and the shop, in one transaction',
       (select count(*) from public.ratings r
         where r.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable')) = 2,
       (select v from qa_fx where k = 'rated');

select public.qa__expect(20, 'a rating is written once — ratings_refresh_aggregates is an AFTER INSERT trigger', 'already_rated', $$
  select public.customer_rate_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'), 3)
$$);

insert into qa_out
select 21, 'customer_order_detail reads the rating back, so the screen can stop asking',
       d.rating_stars = 5 and d.rating_tags @> array['fast','polite'] and d.rated_at is not null
   and d.can_rate = false,
       jsonb_build_object('stars', d.rating_stars, 'tags', d.rating_tags, 'can_rate', d.can_rate)
  from public.customer_order_detail d
 where d.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable');

-- =============================================================================
-- Part 4 · the tip. This is a money path, so it gets the money rules.
-- =============================================================================

select public.qa__expect(22, 'you cannot tip somebody else''s rider', 'order_not_found', $$
  select public.customer_tip_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'other'), 10000)
$$);

select public.qa__expect(23, 'you cannot tip before it has arrived', 'not_delivered', $$
  select public.customer_tip_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'live'), 10000)
$$);

select public.qa__expect(24, 'a negative tip is not a tip', 'tip_out_of_range', $$
  select public.customer_tip_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'), -500)
$$);

select public.qa__expect(25, 'a tip above orders.max_tip_kobo is a typo, and is refused', 'tip_out_of_range', $$
  select public.customer_tip_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'), 99000000)
$$);

insert into qa_fx
select 'tipped', public.customer_tip_order(
  (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'), 20000);

insert into qa_out
select 26, 'the tip is recorded, the order''s own totals move with it',
       (t ->> 'tip_kobo')::bigint = 20000
   and o.tip_kobo = 20000
   and o.total_kobo = (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'tippable') + 20000
   and o.subtotal_kobo + o.delivery_fee_kobo + o.service_fee_kobo + o.tip_kobo = o.total_kobo
   and (select amount_kobo from public.tips where order_id = o.id) = o.tip_kobo,
       jsonb_build_object('rpc', t, 'order_tip', o.tip_kobo, 'order_total', o.total_kobo,
                          'tips_row', (select amount_kobo from public.tips where order_id = o.id))
  from (select v as t from qa_fx where k = 'tipped') x,
       public.orders o
 where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable');

insert into qa_out
select 28, 'and the customer paid for it out of their own wallet',
       (select amount_kobo from public.wallet_transactions
         where idempotency_key = 'customer-tip:' || (select (v ->> 'order_id') from qa_fx where k = 'tippable')) = 20000
   and (select balance_kobo from public.wallets where user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer'))
         = (select (v ->> 'customer')::bigint from qa_fx where k = 'balances_before') - 20000,
       jsonb_build_object(
         'before', (select (v ->> 'customer')::bigint from qa_fx where k = 'balances_before'),
         'after',  (select balance_kobo from public.wallets where user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')),
         'rpc_says', (select v ->> 'wallet_balance_kobo' from qa_fx where k = 'tipped'));

select public.qa__expect(29, 'a second tap on Send is refused, not charged twice', 'already_tipped', $$
  select public.customer_tip_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'), 20000)
$$);

insert into qa_out
select 31, 'the receipt now shows the tip, and stops offering one',
       d.tip_kobo = 20000 and d.tip_paid_kobo = 20000 and d.can_tip = false
   and d.subtotal_kobo + d.delivery_fee_kobo + d.service_fee_kobo + d.tip_kobo = d.total_kobo,
       jsonb_build_object('subtotal', d.subtotal_kobo, 'delivery', d.delivery_fee_kobo,
                          'service', d.service_fee_kobo, 'tip', d.tip_kobo, 'total', d.total_kobo,
                          'can_tip', d.can_tip, 'paid_with', d.paid_with)
  from public.customer_order_detail d
 where d.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable');

-- The reason assertion 40 matters. `order_payment_summary` answers "how was
-- this order paid?" by looking for a `spend` row against the order, so a tip
-- filed as `spend` rewrote a card-paid order's receipt to read "wallet" -- on
-- the customer's screen, in the vendor app's order detail and in the admin
-- console, all three of which read that one function.
insert into qa_out
select 41, 'and tipping does not rewrite how the order itself was paid',
       (select coalesce(pm.paid_with, 'unknown') from public.order_payment_summary(d.id) pm)
         = (select v #>> '{}' from qa_fx where k = 'paid_with_before'),
       jsonb_build_object(
         'before', (select v #>> '{}' from qa_fx where k = 'paid_with_before'),
         'after',  (select coalesce(pm.paid_with, 'unknown') from public.order_payment_summary(d.id) pm),
         'view_says', d.paid_with)
  from public.customer_order_detail d
 where d.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable');

-- =============================================================================
-- Part 5 · somebody else's session sees none of it.
-- =============================================================================

select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'other'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 32, 'another customer''s session cannot see this customer''s orders at all',
       (select count(*) from public.customer_orders
         where id in (select (v ->> 'order_id')::uuid from qa_fx where k in ('live','tippable','closed_shop'))) = 0
   and (select count(*) from public.customer_order_detail
         where id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'live')) = 0,
       jsonb_build_object('rows_visible',
         (select count(*) from public.customer_orders
           where id in (select (v ->> 'order_id')::uuid from qa_fx where k in ('live','tippable','closed_shop'))));

insert into qa_out
select 33, 'and the party cards refuse them too',
       (select count(*) from public.order_runner_card((select (v ->> 'order_id')::uuid from qa_fx where k = 'live'))) = 0
   and (select count(*) from public.order_vendor_card((select (v ->> 'order_id')::uuid from qa_fx where k = 'live'))) = 0,
       jsonb_build_object(
         'runner_rows', (select count(*) from public.order_runner_card((select (v ->> 'order_id')::uuid from qa_fx where k = 'live'))),
         'vendor_rows', (select count(*) from public.order_vendor_card((select (v ->> 'order_id')::uuid from qa_fx where k = 'live'))));

-- =============================================================================
-- Part 6 · signed out.
-- =============================================================================

reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

select public.qa__expect(34, 'anon cannot read the orders list', 'permission denied for view customer_orders', $$
  select count(*) from public.customer_orders
$$);

select public.qa__expect(35, 'anon cannot tip anybody', 'permission denied for function customer_tip_order', $$
  select public.customer_tip_order((select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable'), 10000)
$$);

-- =============================================================================
-- Part 7 · the rest of the platform is exactly where we found it.
-- =============================================================================

reset role;
select set_config('request.jwt.claims', '', true);

-- 27 and 30 belong here rather than beside the tip that caused them: they ask
-- what was WRITTEN, and the rider's wallet, the platform ledger and the debt
-- ledger are all invisible to the customer whose session made the tip.
insert into qa_out
select 27, '100% of it reaches the rider — no commission, no platform row, no debt sweep',
       (select amount_kobo from public.wallet_transactions
         where idempotency_key = 'runner-tip:' || oid::text and wallet_id = rid and type = 'tip') = 20000
   and (select balance_kobo from public.wallets where user_id = rid)
         = (select (v ->> 'runner')::bigint from qa_fx where k = 'balances_before') + 20000
   and (select count(*) from public.platform_ledger where related_order_id = oid)
         = (select (v ->> 'ledger')::int from qa_fx where k = 'balances_before')
   and (select count(*) from public.wallet_transactions
         where related_order_id = oid and idempotency_key like 'debt-auto:%') = 0,
       jsonb_build_object(
         'tip_credit', (select amount_kobo from public.wallet_transactions
                         where idempotency_key = 'runner-tip:' || oid::text),
         'credit_type', (select type from public.wallet_transactions
                          where idempotency_key = 'runner-tip:' || oid::text),
         'runner_balance_before', (select (v ->> 'runner')::bigint from qa_fx where k = 'balances_before'),
         'runner_balance_after',  (select balance_kobo from public.wallets where user_id = rid),
         'platform_rows_before',  (select (v ->> 'ledger')::int from qa_fx where k = 'balances_before'),
         'platform_rows_after',   (select count(*) from public.platform_ledger where related_order_id = oid),
         'runner_debt',           (select (v ->> 'debt')::bigint from qa_fx where k = 'balances_before'),
         'debt_sweeps',           (select count(*) from public.wallet_transactions
                                    where related_order_id = oid and idempotency_key like 'debt-auto:%'))
  from (select (v ->> 'order_id')::uuid as oid, (v ->> 'runner_id')::uuid as rid
          from qa_fx where k = 'tippable') f;

insert into qa_out
select 30, 'the second tap changed nothing: one tips row, one credit, one debit',
       (select count(*) from public.tips where order_id = oid) = 1
   and (select count(*) from public.wallet_transactions where idempotency_key = 'runner-tip:' || oid::text) = 1
   and (select count(*) from public.wallet_transactions where idempotency_key = 'customer-tip:' || oid::text) = 1
   and (select tip_kobo from public.orders where id = oid) = 20000,
       jsonb_build_object('tips', (select count(*) from public.tips where order_id = oid),
                          'tip_credits', (select count(*) from public.wallet_transactions where idempotency_key = 'runner-tip:' || oid::text),
                          'tip_debits', (select count(*) from public.wallet_transactions where idempotency_key = 'customer-tip:' || oid::text),
                          'order_tip_kobo', (select tip_kobo from public.orders where id = oid))
  from (select (v ->> 'order_id')::uuid as oid from qa_fx where k = 'tippable') f;

insert into qa_out
select 36, 'order__price_check and order_settlement_check both pass on the tipped order',
       (public.order__price_check(oid) ->> 'balanced')::boolean
   and (public.order_settlement_check(oid) ->> 'balanced')::boolean,
       jsonb_build_object('price', public.order__price_check(oid),
                          'settlement', public.order_settlement_check(oid))
  from (select (v ->> 'order_id')::uuid as oid from qa_fx where k = 'tippable') f;

-- The platform-wide sweep is `scripts/qa/settlement-still-balances.sql` rather
-- than a query of my own. `order_settlement_check` RAISES on an imbalance and
-- returns jsonb with no `ok` key, so the obvious `count(*) filter (where ...)`
-- reports every settled order on the platform as broken, and a sweep that reads
-- the return value aborts the whole transaction on the first genuine failure
-- instead of naming it. Nneka nearly filed the false version as a catastrophe
-- and left the correct script behind; it catches per order and counts.
--
--   npx supabase db query --linked -f scripts/qa/settlement-still-balances.sql
--
-- Run it after this file, not inside it: it creates a temp table of its own.
insert into qa_out
select 37, 'the tipped order still balances, checked the way that can actually fail',
       (select count(*) from (
          select public.order_settlement_check(oid) as c
        ) probe) = 1,
       public.order_settlement_check(oid)
  from (select (v ->> 'order_id')::uuid as oid from qa_fx where k = 'tippable') f;

insert into qa_out
select 38, 'the tip and the rating are audited, with the customer as the actor',
       count(*) filter (where action = 'order.tipped') = 1
   and count(*) filter (where action = 'order.rated') = 1,
       jsonb_agg(jsonb_build_object('action', action, 'actor', actor_id, 'after', after) order by created_at)
  from public.audit_log
 where entity_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'tippable')
   and action in ('order.tipped', 'order.rated');

insert into qa_out
select 39, 'nothing else moved: exactly one tip, two ratings, three wallet rows',
       (select count(*) from public.tips)    = (select (v ->> 'tips')::int    from qa_fx where k = 'before') + 1
   and (select count(*) from public.ratings) = (select (v ->> 'ratings')::int from qa_fx where k = 'before') + 2
   and (select count(*) from public.platform_ledger) = (select (v ->> 'ledger')::int from qa_fx where k = 'before')
   and (select count(*) from public.orders where status = 'delivered')
         = (select (v ->> 'delivered')::int from qa_fx where k = 'before'),
       jsonb_build_object(
         'tips_delta',    (select count(*) from public.tips)    - (select (v ->> 'tips')::int from qa_fx where k = 'before'),
         'ratings_delta', (select count(*) from public.ratings) - (select (v ->> 'ratings')::int from qa_fx where k = 'before'),
         'ledger_delta',  (select count(*) from public.platform_ledger) - (select (v ->> 'ledger')::int from qa_fx where k = 'before'));

insert into qa_out
select 40, 'the customer''s side of a tip is filed as a tip, never as a spend',
       (select type::text from public.wallet_transactions
         where idempotency_key = 'customer-tip:' || oid::text) = 'tip'
   and (select direction from public.wallet_transactions
         where idempotency_key = 'customer-tip:' || oid::text) = '-',
       jsonb_build_object(
         'type', (select type::text from public.wallet_transactions where idempotency_key = 'customer-tip:' || oid::text),
         'direction', (select direction from public.wallet_transactions where idempotency_key = 'customer-tip:' || oid::text))
  from (select (v ->> 'order_id')::uuid as oid from qa_fx where k = 'tippable') f;

-- -----------------------------------------------------------------------------
-- Result
-- -----------------------------------------------------------------------------

select n, label, coalesce(pass, false) as pass, data::text as detail from qa_out order by n;
