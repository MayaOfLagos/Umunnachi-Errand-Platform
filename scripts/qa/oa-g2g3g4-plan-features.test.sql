-- G2 / G3 / G4 — the two sold plan features get readers. Owner answer F55 (D5).
--
--   node scripts/qa/migration-dry-run.mjs \
--     scripts/qa/ac-adr004-prelude.sql \
--     supabase/migrations/20260919000031_the_two_sold_features_get_readers.sql \
--     scripts/qa/dispatch-adr004.sql \
--     scripts/qa/oa-g2g3g4-plan-features.test.sql
--
-- It runs AFTER dispatch-adr004.sql on purpose: that file builds the only
-- honest dispatch fixture there is -- real riders at exact distances from a
-- real pickup point, ranked by the real find_dispatch_candidates -- and leaves
-- `ng_qa_plan`, `ng_qa_setup()` and `ng_qa_rank()` behind. Rebuilding a second
-- one here would be a worse copy of it, and an assertion about dispatch that
-- does not go through that function is an assertion about nothing.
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

create temp table g2_out (ord int, name text, pass boolean, detail text);

-- ---------------------------------------------------------------------------
-- 1. The settings ship at 0, and are admin-only
-- ---------------------------------------------------------------------------

insert into g2_out
select 1, 'both head starts ship at 0 and are not public',
       count(*) = 2
       and bool_and(s.value = '0'::jsonb)
       and bool_and(not s.is_public),
       string_agg(s.key || '=' || s.value::text || ' public=' || s.is_public::text, ', ' order by s.key)
from public.admin_settings s
where s.key in ('dispatch.priority_head_start_seconds', 'dispatch.surge_head_start_seconds');

insert into g2_out values (2, 'the readers agree with the rows',
  public.dispatch__priority_head_start_seconds() = 0 and public.dispatch__surge_head_start_seconds() = 0,
  public.dispatch__priority_head_start_seconds()::text || ' / ' || public.dispatch__surge_head_start_seconds()::text);

-- ---------------------------------------------------------------------------
-- 2. G4 — the features have readers, so nothing is "on sale doing nothing"
-- ---------------------------------------------------------------------------

insert into g2_out values (3, 'billing__features_not_in_use is empty for both audiences',
  public.billing__features_not_in_use('vendor') = '{}'::text[]
  and public.billing__features_not_in_use('runner') = '{}'::text[]
  and public.billing__features_not_in_use('all') = '{}'::text[],
  'vendor=' || public.billing__features_not_in_use('vendor')::text
    || ' runner=' || public.billing__features_not_in_use('runner')::text);

insert into g2_out
select 4, 'the plans that carry them: vendor pro and runner_pro',
       (select bool_and(x) from (values
          ((select 'priority_dispatch' = any (features) from public.subscription_plans where code = 'pro')),
          ((select 'surge_access' = any (features) from public.subscription_plans where code = 'runner_pro'))
        ) v(x)),
       (select string_agg(code || ':' || audience::text, ', ' order by sort_order)
          from public.subscription_plans
         where 'priority_dispatch' = any (features) or 'surge_access' = any (features));

-- The /plans alert, computed exactly as apps/admin-web/.../plans/page.tsx does:
-- features with in_use = false that at least one plan sells. Read as a real
-- admin, because admin_billing_features refuses anybody else.
do $$
declare
  v_admin uuid;
  v_unread int;
  v_detail text;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role::text = 'admin' limit 1;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  select count(*), coalesce(string_agg(key, ', '), '(none)') into v_unread, v_detail
  from (
    select e ->> 'key' as key
    from jsonb_array_elements(public.admin_billing_features('vendor')) e
    where (e ->> 'in_use')::boolean is false and jsonb_array_length(e -> 'plans') > 0
    union all
    select e ->> 'key'
    from jsonb_array_elements(public.admin_billing_features('runner')) e
    where (e ->> 'in_use')::boolean is false and jsonb_array_length(e -> 'plans') > 0
  ) x;

  insert into g2_out values (5, 'the /plans "features on sale do nothing yet" alert has nothing to draw',
                             v_unread = 0, v_detail);

  -- And the plan editor will now let an admin tick them.
  begin
    perform public.admin_set_vendor_feature(
      (select id from public.vendors order by created_at limit 1), 'priority_dispatch', true, 'qa g4');
    v_detail := 'accepted';
  exception when others then
    v_detail := sqlerrm;
  end;
  insert into g2_out values (6, 'an admin can now grant a stall priority_dispatch',
                             v_detail = 'accepted', v_detail);

  perform set_config('request.jwt.claims', '', true);
end $$;

delete from public.vendor_feature_overrides where note = 'qa g4';

-- ---------------------------------------------------------------------------
-- 3. G2 — the stall's head start
-- ---------------------------------------------------------------------------

create table public.g2_fix (tag text primary key, order_id uuid, vendor_id uuid);

do $$
declare
  v_pro   uuid;
  v_free  uuid;
  v_src   public.orders%rowtype;
  v_id    uuid;
begin
  select o.* into v_src from public.orders o
   where o.pickup_location is not null and o.vendor_id is not null
   order by o.placed_at desc limit 1;

  select id into v_pro  from public.vendors order by created_at limit 1;
  select id into v_free from public.vendors where id <> v_pro order by created_at limit 1;

  -- Deterministic entitlements: the override branch of vendor__feature_on is
  -- read before KYC and before billing, so these two answers cannot drift with
  -- whatever the seeded stalls happen to have bought.
  insert into public.vendor_feature_overrides (vendor_id, feature, enabled, note)
  values (v_pro, 'priority_dispatch', true, 'qa g2'),
         (v_free, 'priority_dispatch', false, 'qa g2')
  on conflict (vendor_id, feature) do update set enabled = excluded.enabled, note = excluded.note;

  insert into public.orders (type, status, customer_id, vendor_id, pickup_location, dropoff_location,
                             delivery_village_id, dropoff_address_line1,
                             subtotal_kobo, delivery_fee_kobo, service_fee_kobo, total_kobo, ready_at)
  values ('vendor_order', 'ready_for_pickup', v_src.customer_id, v_pro, v_src.pickup_location,
          v_src.dropoff_location, v_src.delivery_village_id, 'QA G2 pro', 0, 0, 0, 0, now())
  returning id into v_id;
  insert into public.g2_fix values ('pro', v_id, v_pro);

  insert into public.orders (type, status, customer_id, vendor_id, pickup_location, dropoff_location,
                             delivery_village_id, dropoff_address_line1,
                             subtotal_kobo, delivery_fee_kobo, service_fee_kobo, total_kobo, ready_at)
  values ('vendor_order', 'ready_for_pickup', v_src.customer_id, v_free, v_src.pickup_location,
          v_src.dropoff_location, v_src.delivery_village_id, 'QA G2 free', 0, 0, 0, 0, now())
  returning id into v_id;
  insert into public.g2_fix values ('free', v_id, v_free);
end $$;

insert into g2_out
select 7, 'at the shipped 0, no order waits for anything',
       coalesce(max(case when tag = 'pro'  then public.dispatch__order_head_start_seconds(order_id) end), -1) = 0
   and coalesce(max(case when tag = 'free' then public.dispatch__order_head_start_seconds(order_id) end), -1) = 0,
       'pro=' || (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'pro')::text
         || ' free=' || (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free')::text
from public.g2_fix;

update public.admin_settings set value = '20'::jsonb where key = 'dispatch.priority_head_start_seconds';

insert into g2_out
select 8, 'with a head start set, the Pro stall waits for nobody and the other one waits',
       (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'pro') = 0
   and (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free') between 1 and 20,
       'pro=' || (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'pro')::text
         || ' free=' || (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free')::text;

-- Nothing is competing any more. Every other order waiting for a rider is
-- parked, not just the one this test created: the seeded data has real orders
-- at ready_for_pickup from stalls on the Pro plan, and they are competing
-- exactly as the rule says they should -- which is what assertion 8 was
-- measuring as well as its own fixture.
create temp table g2_parked as
  select id, status from public.orders
   where status in ('ready_for_pickup', 'runner_offered')
     and runner_id is null
     and id <> (select order_id from public.g2_fix where tag = 'free');
update public.orders set status = 'preparing' where id in (select id from g2_parked);

insert into g2_out
select 9, 'with no Pro stall waiting, nobody is held back at all',
       (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free') = 0,
       'free=' || (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free')::text
         || ' (' || (select count(*)::text from g2_parked) || ' other waiting orders parked)';

update public.orders o set status = p.status from g2_parked p where o.id = p.id;

insert into g2_out
select 91, 'and it comes straight back when a Pro stall is waiting again',
       (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free') between 1 and 20,
       'free=' || (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free')::text;

-- An order that has already waited longer than the head start owes nothing more.
update public.orders set ready_at = now() - interval '5 minutes'
 where id = (select order_id from public.g2_fix where tag = 'free');

insert into g2_out
select 10, 'the head start is time already waited, not a fresh delay every time it is asked',
       (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free') = 0,
       'ready 5 minutes ago, owes '
         || (select public.dispatch__order_head_start_seconds(order_id) from public.g2_fix where tag = 'free')::text
         || 's';

update public.orders set ready_at = now()
 where id = (select order_id from public.g2_fix where tag = 'free');

-- ADR-004: the head start is speed, never reach. Nothing it does can be seen
-- from the customer's side of the platform.
insert into g2_out
select 11, 'dispatch__order_head_start_seconds cannot reach the catalogue',
       d not like '%customer_vendors%'
   and d not like '%vendors_ranked%'
   and d not like '%delivery_fee%'
   and d not like '%runner_fee%'
   and d not like '%wallet%',
       'no catalogue, ranking or money reference in the body'
from (select pg_get_functiondef('public.dispatch__order_head_start_seconds(uuid)'::regprocedure) as d) x;

update public.admin_settings set value = '0'::jsonb where key = 'dispatch.priority_head_start_seconds';

-- ---------------------------------------------------------------------------
-- 4. G3 — the rider's head start, through the real find_dispatch_candidates
-- ---------------------------------------------------------------------------

-- Two riders 300 m from the same pickup: the better one on no plan, the worse
-- one on Runner Pro. The ADR-004 shape, deliberately.
truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost) values
  (1, 300,  0, 'platinum', 0),
  (2, 300, 90, 'bronze',   0);
select public.ng_qa_setup();

create temp table g3_base as select pos, slot, dispatch_rank from public.ng_qa_rank();

insert into g2_out
select 12, 'baseline: both riders are candidates and the platinum one is first',
       (select count(*) from g3_base) = 2 and (select slot from g3_base where pos = 1) = 1,
       (select string_agg(slot::text || ':' || dispatch_rank::text, ' | ' order by pos) from g3_base);

insert into g2_out values (13, 'no order on the platform is a surge trip today',
  not public.dispatch__is_surge_trip((select id from public.ng_qa_order)),
  'surge_zones and market_day_multipliers are all 1.0 as seeded');

-- Turn the market day into a real uplift, without typing an Igbo day name:
-- every key the row already has, set to 1.5.
update public.admin_settings
   set value = (select jsonb_object_agg(k, 1.5) from jsonb_object_keys(value) k)
 where key = 'pricing.market_day_multipliers';

insert into g2_out values (14, 'with a market-day uplift set, the trip is a surge trip',
  public.dispatch__is_surge_trip((select id from public.ng_qa_order)),
  (select value::text from public.admin_settings where key = 'pricing.market_day_multipliers'));

insert into g2_out values (15, 'a surge trip with the head start still at 0 changes nothing',
  not public.dispatch__surge_gate_open((select id from public.ng_qa_order))
  and (select count(*) from public.ng_qa_rank()) = 2,
  'gate closed, ' || (select count(*)::text from public.ng_qa_rank()) || ' candidates');

update public.admin_settings set value = '120'::jsonb where key = 'dispatch.surge_head_start_seconds';

insert into g2_out values (16, 'the gate opens, but with nobody holding surge access the list is untouched',
  public.dispatch__surge_gate_open((select id from public.ng_qa_order))
  and (select count(*) from public.ng_qa_rank()) = 2
  and (select slot from public.ng_qa_rank() where pos = 1) = 1,
  'gate open, ' || (select string_agg(slot::text, ', ' order by pos) from public.ng_qa_rank()) || ' offered');

-- The bronze rider buys Runner Pro.
insert into public.runner_feature_overrides (runner_id, feature, enabled, note)
select n.user_id, 'surge_access', true, 'qa g3' from public.ng_qa_runner n where n.slot = 2
on conflict (runner_id, feature) do update set enabled = excluded.enabled, note = excluded.note;

insert into g2_out values (17, 'inside the window, only the rider with surge access sees the trip',
  (select count(*) from public.ng_qa_rank()) = 1
  and (select slot from public.ng_qa_rank() where pos = 1) = 2,
  (select coalesce(string_agg(slot::text, ', ' order by pos), 'nobody') from public.ng_qa_rank()) || ' offered');

-- Money bought sight, not rank: the same rider's rank value is identical with
-- and without the entitlement.
insert into g2_out
select 18, 'surge access does not change anyone''s rank value',
       (select dispatch_rank from public.ng_qa_rank() where slot = 2)
         = (select dispatch_rank from g3_base where slot = 2),
       'bronze rank ' || (select dispatch_rank::text from public.ng_qa_rank() where slot = 2)
         || ' before and after';

-- And it never buys a second offer: a rider who turned this trip down is gone,
-- surge access or not.
insert into public.runner_offers (order_id, runner_id, status, expires_at, attempt_number, radius_km, responded_at)
select o.id, n.user_id, 'declined', now() + interval '1 minute', 1, 3, now()
  from public.ng_qa_order o, public.ng_qa_runner n where n.slot = 2;

insert into g2_out values (19, 'surge access is never a second offer on a trip already declined',
  not exists (select 1 from public.ng_qa_rank() where slot = 2),
  (select coalesce(string_agg(slot::text, ', ' order by pos), 'nobody') from public.ng_qa_rank()) || ' offered');

delete from public.runner_offers
 where order_id = (select id from public.ng_qa_order)
   and runner_id = (select user_id from public.ng_qa_runner where slot = 2);

-- The window closes. The better rider is back and ranks first: ADR-004 holds
-- the moment the head start is over, which is the whole point of it being
-- measured in seconds.
update public.orders set placed_at = now() - interval '10 minutes', ready_at = now() - interval '10 minutes'
 where id = (select id from public.ng_qa_order);

insert into g2_out values (20, 'when the window closes the platinum rider on no plan is back, and first',
  not public.dispatch__surge_gate_open((select id from public.ng_qa_order))
  and (select count(*) from public.ng_qa_rank()) = 2
  and (select slot from public.ng_qa_rank() where pos = 1) = 1,
  (select string_agg(slot::text, ', ' order by pos) from public.ng_qa_rank()) || ' offered');

-- ---------------------------------------------------------------------------
-- 5. What the two apps can read, and what dispatch will not tell a rider
-- ---------------------------------------------------------------------------

do $$
declare
  v_admin uuid;
  v_r     jsonb;
  v_v     jsonb;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role::text = 'admin' limit 1;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  v_r := public.runner_surge_access((select user_id from public.ng_qa_runner where slot = 2));
  v_v := public.vendor_dispatch_priority((select vendor_id from public.g2_fix where tag = 'pro'));

  insert into g2_out values (21, 'a rider can read what surge access bought them',
    (v_r ->> 'has_surge_access')::boolean
    and (v_r ->> 'head_start_seconds')::int = 120
    and (v_r ->> 'surge_configured')::boolean,
    v_r::text);

  insert into g2_out values (22, 'a stall can read what priority dispatch bought them',
    (v_v ->> 'has_priority')::boolean
    and (v_v ->> 'head_start_seconds')::int = 0,
    v_v::text);

  perform set_config('request.jwt.claims', '', true);
end $$;

-- ADR-004, the sentence the owner has to be able to say out loud: a Pro stall
-- that is further away still loses to a nearer one in a customer's list. The
-- catalogue is proved twice -- the view cannot see the entitlement at all, and
-- toggling it on a real stall does not move a single byte of what a customer
-- reads.
insert into g2_out
select 24, 'customer_vendors cannot see priority dispatch',
       d not like '%priority_dispatch%'
   and d not like '%feature_on%'
   and d not like '%has_feature%'
   and d not like '%entitlement%'
   and d not like '%head_start%',
       'the installed view, ' || length(d)::text || ' chars'
from (select pg_get_viewdef('public.customer_vendors'::regclass, true) as d) x;

do $$
declare
  v_cust  uuid;
  v_far   uuid;
  v_before text;
  v_after  text;
begin
  -- A real customer with a village, so distance_meters is not null and the
  -- ordering is the real one.
  select p.id into v_cust from public.profiles p
   join public.villages vi on vi.id = p.village_id
   join public.orders o on o.customer_id = p.id
   limit 1;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_cust, 'role', 'authenticated')::text, true);

  select id into v_far from public.customer_vendors
   where distance_meters is not null
   order by distance_meters desc limit 1;

  select string_agg(id::text || ':' || coalesce(distance_meters::text, '-') || ':' || is_featured::text, ' ' order by distance_meters, id)
    into v_before from public.customer_vendors;

  perform set_config('request.jwt.claims', '', true);
  insert into public.vendor_feature_overrides (vendor_id, feature, enabled, note)
  values (v_far, 'priority_dispatch', true, 'qa adr004')
  on conflict (vendor_id, feature) do update set enabled = true, note = 'qa adr004';
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_cust, 'role', 'authenticated')::text, true);

  select string_agg(id::text || ':' || coalesce(distance_meters::text, '-') || ':' || is_featured::text, ' ' order by distance_meters, id)
    into v_after from public.customer_vendors;

  perform set_config('request.jwt.claims', '', true);

  insert into g2_out values (25,
    'giving the furthest stall priority dispatch does not move a single row of the customer list',
    v_before is not distinct from v_after,
    'furthest stall ' || coalesce(v_far::text, '(none)') || ', list identical: '
      || (v_before is not distinct from v_after)::text);
end $$;

delete from public.vendor_feature_overrides where note = 'qa adr004';

insert into g2_out
select 23, 'find_dispatch_candidates reads surge_access and nothing about money',
       d like '%surge_gate%'
   and d like '%surge_access%'
   and d not like '%delivery_fee%'
   and d not like '%runner_fee%'
   and d not like '%commission%',
       'the installed body, ' || length(d)::text || ' chars'
from (select pg_get_functiondef('public.find_dispatch_candidates(uuid, integer, integer, uuid[], integer)'::regprocedure) as d) x;

-- Put the world back inside the transaction that is about to roll it back
-- anyway: a later assertion in a longer run should not inherit a surging market.
update public.admin_settings set value = '0'::jsonb where key = 'dispatch.surge_head_start_seconds';

select ord, name, pass, detail from g2_out order by ord;
