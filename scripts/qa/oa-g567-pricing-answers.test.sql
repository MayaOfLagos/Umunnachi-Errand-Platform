-- G5 / G6 / G7 — the three pricing answers. Owner answers F20, F21, F23 (D6).
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260919000032_three_pricing_answers.sql \
--     scripts/qa/oa-g567-pricing-answers.test.sql
--
-- The "nothing changed" half of these items is measured by
-- scripts/qa/oa-g67-quote-fingerprint.sql, which hashes the money on every
-- priced order before and after. This file is the other half: that each setting
-- does what its description says once an admin moves it.
--
-- Writes. All of it inside the harness transaction, which ends in rollback.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

set local search_path = public, extensions;

create temp table g5_out (ord int, name text, pass boolean, detail text);

-- ---------------------------------------------------------------------------
-- 1. The settings, as shipped
-- ---------------------------------------------------------------------------

insert into g5_out
select 1, 'the three settings ship at today''s behaviour',
       count(*) = 3
       and bool_and(case s.key
             when 'pricing.commission_on_boost'  then s.value = 'false'::jsonb and not s.is_public
             when 'pricing.min_order_rule'       then s.value = '"stricter"'::jsonb and s.is_public
             when 'pricing.road_distance_factor' then s.value = '1.0'::jsonb and s.is_public
           end),
       string_agg(s.key || '=' || s.value::text || ' public=' || s.is_public::text, ', ' order by s.key)
from public.admin_settings s
where s.key in ('pricing.commission_on_boost', 'pricing.min_order_rule', 'pricing.road_distance_factor');

-- ---------------------------------------------------------------------------
-- 2. G5 — no commission on a boost Errand pays
-- ---------------------------------------------------------------------------

-- Every delivered order on the platform, both ways round. `runner__commission_on`
-- is untouched by this build, so what it returns on the raw fee IS what
-- settle__runner_commission returned before the setting existed.
insert into g5_out
select 2, 'every delivered order keeps exactly the commission it had',
       count(*) filter (where after_kobo is distinct from before_kobo) = 0,
       count(*)::text || ' delivered orders, '
         || count(*) filter (where after_kobo is distinct from before_kobo)::text || ' moved'
from (
  select (public.settle__runner_commission(o.id, o.runner_id, public.settle__resolve_runner_fee(o.id)) ->> 'commission_kobo')::bigint as after_kobo,
         (public.runner__commission_on(o.runner_id, public.settle__resolve_runner_fee(o.id)) ->> 'commission_kobo')::bigint as before_kobo
  from public.orders o
  where o.status = 'delivered' and o.runner_id is not null
) x;

insert into g5_out
select 3, 'no order on the platform is paying a rider more than the delivery fee',
       count(*) = 0,
       count(*)::text || ' orders with runner_fee above delivery_fee'
from public.orders o
where coalesce(o.runner_fee_kobo, 0) > coalesce(o.delivery_fee_kobo, 0);

-- Now one that is. A rider paid ₦1,000 on a ₦600 delivery: ₦400 of it is
-- Errand's money.
create table public.g5_fix (tag text primary key, order_id uuid, runner_id uuid);

do $$
declare
  v_src public.orders%rowtype;
  v_id  uuid;
begin
  select * into v_src from public.orders o
   where o.status = 'delivered' and o.runner_id is not null and o.vendor_id is not null
   order by o.delivered_at desc limit 1;

  insert into public.orders (type, status, customer_id, vendor_id, runner_id,
                             pickup_location, dropoff_location, delivery_village_id,
                             dropoff_address_line1, subtotal_kobo, delivery_fee_kobo,
                             service_fee_kobo, tip_kobo, total_kobo, runner_fee_kobo)
  values ('vendor_order', 'ready_for_pickup', v_src.customer_id, v_src.vendor_id, null,
          v_src.pickup_location, v_src.dropoff_location, v_src.delivery_village_id,
          'QA G5 boost', 0, 60000, 0, 0, 60000, 100000)
  returning id into v_id;

  insert into public.g5_fix values ('boost', v_id, v_src.runner_id);
end $$;

insert into g5_out
select 4, 'at the shipped setting, commission is charged on the ₦600 and not on the ₦400 Errand added',
       (r ->> 'commission_base_kobo')::bigint = 60000
   and (r ->> 'boost_kobo')::bigint = 40000
   and (r ->> 'fee_kobo')::bigint = 100000
   and (r ->> 'commission_kobo')::bigint
       = (public.runner__commission_on((select runner_id from public.g5_fix where tag = 'boost'), 60000) ->> 'commission_kobo')::bigint,
       r::text
from (select public.settle__runner_commission(
               (select order_id from public.g5_fix where tag = 'boost'),
               (select runner_id from public.g5_fix where tag = 'boost'),
               100000) as r) x;

update public.admin_settings set value = 'true'::jsonb where key = 'pricing.commission_on_boost';

insert into g5_out
select 5, 'turned on, commission is charged on the whole ₦1,000',
       (r ->> 'commission_base_kobo')::bigint = 100000
   and (r ->> 'boost_kobo')::bigint = 0
   and (r ->> 'commission_kobo')::bigint
       = (public.runner__commission_on((select runner_id from public.g5_fix where tag = 'boost'), 100000) ->> 'commission_kobo')::bigint,
       r::text
from (select public.settle__runner_commission(
               (select order_id from public.g5_fix where tag = 'boost'),
               (select runner_id from public.g5_fix where tag = 'boost'),
               100000) as r) x;

update public.admin_settings set value = 'false'::jsonb where key = 'pricing.commission_on_boost';

-- ---------------------------------------------------------------------------
-- 3. G6 — the stricter of the two, and the cart check that now agrees
-- ---------------------------------------------------------------------------

create table public.g6_fix (vendor_id uuid primary key, category text, cart jsonb);

do $$
declare
  v_id   uuid;
  v_cat  text;
  v_item uuid;
begin
  -- An open stall with a real menu item, so order__validate_cart gets as far as
  -- the minimum rather than refusing on vendor_not_open or an empty cart.
  select v.id, v.category::text, mi.id into v_id, v_cat, v_item
    from public.vendors v
    join public.menu_items mi on mi.vendor_id = v.id and mi.is_available
   where v.status = 'open'
   order by v.created_at, mi.created_at
   limit 1;

  insert into public.g6_fix
  values (v_id, v_cat, jsonb_build_array(jsonb_build_object('menu_item_id', v_item, 'qty', 1)));

  update public.vendors set min_order_kobo = 50000 where id = v_id;   -- the stall asks ₦500
end $$;

-- The platform asks ₦1,200 for that category.
update public.admin_settings
   set value = value || jsonb_build_object((select category from public.g6_fix), 120000)
 where key = 'pricing.min_order_kobo';

insert into g5_out
select 6, 'stricter: the higher of the stall''s ₦500 and the category''s ₦1,200 wins',
       (m ->> 'min_order_kobo')::bigint = 120000
   and m ->> 'source' = 'category'
   and m ->> 'rule' = 'stricter',
       m::text
from (select public.pricing__min_order((select vendor_id from public.g6_fix)) as m) x;

-- The cart check used to read the stall's floor alone. With a category floor
-- set above it, the two must now refuse the same basket with the same number.
do $$
declare
  v_fix   record;
  v_cart  jsonb;
  v_quote jsonb;
  v_err   text;
  v_det   text;
begin
  select * into v_fix from public.g6_fix;
  update public.admin_settings
     set value = value || jsonb_build_object(v_fix.category, 99000000)
   where key = 'pricing.min_order_kobo';

  begin
    v_cart := public.order__validate_cart(v_fix.vendor_id, v_fix.cart);
    v_err  := 'no refusal';
  exception when others then
    get stacked diagnostics v_det = pg_exception_detail;
    v_err := sqlerrm || ' / ' || coalesce(v_det, '');
  end;

  v_quote := public.quote_order_pricing(
    v_fix.vendor_id,
    (select o.dropoff_location from public.orders o where o.dropoff_location is not null limit 1),
    100000, null, '2026-09-19T09:00:00Z'::timestamptz);

  insert into g5_out values (7,
    'the quote and the cart check refuse the same basket with the same number',
    (v_quote ->> 'min_order_kobo')::bigint = 99000000
      and not (v_quote ->> 'meets_minimum')::boolean
      and v_err like '%below_minimum_basket%'
      and v_err like '%99000000%',
    'quote says ' || (v_quote ->> 'min_order_kobo') || '; cart says ' || v_err);

  update public.admin_settings
     set value = value || jsonb_build_object(v_fix.category, 120000)
   where key = 'pricing.min_order_kobo';
end $$;

update public.admin_settings set value = '"vendor"'::jsonb where key = 'pricing.min_order_rule';

insert into g5_out
select 8, 'vendor: the category floor is ignored and the stall''s ₦500 stands',
       (m ->> 'min_order_kobo')::bigint = 50000
   and m ->> 'source' = 'vendor'
   and m ->> 'rule' = 'vendor',
       m::text
from (select public.pricing__min_order((select vendor_id from public.g6_fix)) as m) x;

update public.admin_settings set value = '"nonsense"'::jsonb where key = 'pricing.min_order_rule';

insert into g5_out
select 9, 'a typo in the rule falls back to stricter, never to no floor at all',
       (m ->> 'min_order_kobo')::bigint = 120000 and m ->> 'rule' = 'stricter',
       m::text
from (select public.pricing__min_order((select vendor_id from public.g6_fix)) as m) x;

update public.admin_settings set value = '"stricter"'::jsonb where key = 'pricing.min_order_rule';

-- ---------------------------------------------------------------------------
-- 4. G7 — the road-distance factor
-- ---------------------------------------------------------------------------

create temp table g7_base as
  select public.quote_order_pricing(
           o.vendor_id, o.dropoff_location, coalesce(o.subtotal_kobo, 0), o.delivery_village_id,
           '2026-09-19T09:00:00Z'::timestamptz) as q, o.id
  from public.orders o
  where o.vendor_id is not null and o.dropoff_location is not null
    and (select 1) = 1
  order by o.id limit 1;

insert into g5_out
select 10, 'at 1.0 the charged distance is the measured distance, to the metre',
       (q ->> 'distance_meters')::int = (q #>> '{breakdown,charged_distance_meters}')::int
   and (q #>> '{breakdown,road_distance_factor}')::numeric = 1.0,
       'measured ' || (q ->> 'distance_meters') || ' m, charged '
         || (q #>> '{breakdown,charged_distance_meters}') || ' m'
from g7_base;

update public.admin_settings set value = '1.3'::jsonb where key = 'pricing.road_distance_factor';

insert into g5_out
select 11, 'at 1.3 the measurement is unchanged and only what is charged for it moves',
       (n.q ->> 'distance_meters')::int = (b.q ->> 'distance_meters')::int
   and (n.q #>> '{breakdown,charged_distance_meters}')::int
       = round((b.q ->> 'distance_meters')::numeric * 1.3)::int
   and (n.q #>> '{breakdown,distance_kobo}')::bigint >= (b.q #>> '{breakdown,distance_kobo}')::bigint,
       'measured ' || (n.q ->> 'distance_meters') || ' m, charged '
         || (n.q #>> '{breakdown,charged_distance_meters}') || ' m, distance cost '
         || (b.q #>> '{breakdown,distance_kobo}') || ' -> ' || (n.q #>> '{breakdown,distance_kobo}')
from g7_base b,
lateral (select public.quote_order_pricing(
           o.vendor_id, o.dropoff_location, coalesce(o.subtotal_kobo, 0), o.delivery_village_id,
           '2026-09-19T09:00:00Z'::timestamptz) as q
         from public.orders o where o.id = b.id) n;

update public.admin_settings set value = '0.4'::jsonb where key = 'pricing.road_distance_factor';

insert into g5_out
select 12, 'a factor below 1.0 is refused by the reader, not honoured',
       (n.q #>> '{breakdown,road_distance_factor}')::numeric = 1.0
   and (n.q ->> 'delivery_fee_kobo')::bigint = (b.q ->> 'delivery_fee_kobo')::bigint,
       'factor clamped to ' || (n.q #>> '{breakdown,road_distance_factor}')
from g7_base b,
lateral (select public.quote_order_pricing(
           o.vendor_id, o.dropoff_location, coalesce(o.subtotal_kobo, 0), o.delivery_village_id,
           '2026-09-19T09:00:00Z'::timestamptz) as q
         from public.orders o where o.id = b.id) n;

update public.admin_settings set value = '1.0'::jsonb where key = 'pricing.road_distance_factor';

select ord, name, pass, detail from g5_out order by ord;
