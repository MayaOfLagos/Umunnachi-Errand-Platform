-- ADR-004 assertions — "money buys rate and speed, performance buys reach"
-- ============================================================================
-- Run through `node scripts/qa/dispatch-adr004.mjs`, which is what parses the
-- result and fails the build.
--
-- Everything here happens inside ONE transaction that ends in `rollback`. The
-- fixtures are real rows in real tables — runners moved to exact distances from
-- a real pickup point, real grades, a real plan-boost function — because an
-- assertion about dispatch that does not go through `find_dispatch_candidates`
-- is an assertion about nothing. None of it survives the script.
--
-- If assertion 1 ever fails, ADR-004 has been broken and the product decision
-- behind the whole money build has gone with it: a rider who pays would be
-- beating a rider who is better, delivery times would slide, and riders would
-- be right to call it pay-to-play.
-- ============================================================================

begin;

set local search_path = public, extensions;

create temp table ng_result (ord int, name text, pass boolean, detail text);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

-- Every runner, numbered, so a scenario can talk about "slot 3".
create temp table ng_runner as
  select (row_number() over (order by r.user_id))::int as slot, r.user_id
  from public.runners r;

-- A brand new order, so no earlier offer excludes anybody from it.
create temp table ng_order (id uuid, pickup geography);
with src as (
  select o.customer_id, o.vendor_id, o.pickup_location, o.dropoff_location, o.delivery_village_id
  from public.orders o
  where o.pickup_location is not null
  order by o.placed_at desc
  limit 1
),
ins as (
  insert into public.orders (
    type, status, customer_id, vendor_id, pickup_location, dropoff_location,
    delivery_village_id, dropoff_address_line1,
    subtotal_kobo, delivery_fee_kobo, service_fee_kobo, total_kobo)
  select 'vendor_order', 'ready_for_pickup', src.customer_id, src.vendor_id, src.pickup_location,
         src.dropoff_location, src.delivery_village_id, 'QA ADR-004 probe',
         0, 0, 0, 0
  from src
  returning id, pickup_location
)
insert into ng_order select id, pickup_location from ins;

-- Nobody is mid-delivery for the duration of the test.
update public.orders set runner_id = null
 where status in ('runner_accepted', 'picked_up', 'en_route');

-- The real seam, kept so assertion 16 can put it back (admin-control P1):
-- without this, 16 compared a live plan's boost with whatever the last scenario
-- had stubbed, and tested nothing.
create temp table ng_real_seam as
  select pg_get_functiondef('public.dispatch__plan_boost(uuid)'::regprocedure) as def;

-- The plan-boost seam, standing in for Amaka's implementation. A table rather
-- than a temp table because the function is `security definer` with
-- `search_path = public` and cannot see pg_temp.
create table public.ng_qa_boost (runner_id uuid primary key, boost int not null);

create or replace function public.dispatch__plan_boost(_runner_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select b.boost from public.ng_qa_boost b where b.runner_id = _runner_id), 0);
$$;

-- The scenario table. One row per rider taking part; everybody else is offline.
create table public.ng_qa_plan (
  slot        int primary key,
  dist_m      int  not null,
  azimuth     int  not null,
  grade       text not null,
  boost       int  not null default 0,
  online_mins int  not null default 60,
  first_online_days int not null default 400,
  trips       int  not null default 500,
  -- minutes ago this rider finished their last job (null = not since they came on)
  last_job_mins int,
  -- minutes from now that a live offer they are already holding expires
  -- (null = they are holding none)
  holding_mins  int
);

-- Apply the scenario to the world.
create or replace function public.ng_qa_setup()
returns void
language plpgsql
set search_path = public, extensions
as $$
begin
  -- Everyone out of the pool first, so a leftover from the previous scenario
  -- can never quietly join this one.
  update public.runner_status set status = 'offline', online_since = null;
  delete from public.runner_locations
   where user_id in (select user_id from public.runners);

  update public.runners r
     set grade                = p.grade::public.runner_grade,
         grade_override       = null,
         grade_override_until = null,
         grade_override_note  = null,
         first_online_at      = now() - make_interval(days => p.first_online_days),
         trips_count          = p.trips
    from public.ng_qa_plan p
    join (select slot, user_id from public.ng_qa_runner) n on n.slot = p.slot
   where r.user_id = n.user_id;

  insert into public.runner_locations (user_id, location, recorded_at)
  select n.user_id,
         ST_Project(o.pickup, p.dist_m, radians(p.azimuth))::geography,
         now()
    from public.ng_qa_plan p
    join public.ng_qa_runner n on n.slot = p.slot
   cross join public.ng_qa_order o;

  insert into public.runner_status (user_id, status, last_seen_at, online_since)
  select n.user_id, 'online', now(), now() - make_interval(mins => p.online_mins)
    from public.ng_qa_plan p
    join public.ng_qa_runner n on n.slot = p.slot
  on conflict (user_id) do update
     set status = 'online', last_seen_at = now(), online_since = excluded.online_since;

  delete from public.ng_qa_boost;
  insert into public.ng_qa_boost (runner_id, boost)
  select n.user_id, p.boost
    from public.ng_qa_plan p
    join public.ng_qa_runner n on n.slot = p.slot
   where p.boost <> 0;

  -- Queue age counts from the LATER of going online and finishing the last job,
  -- so every scenario has to start from a rider with no job inside their shift.
  -- The seeded riders have real delivery history; detaching them from anything
  -- recent is what stops a real delivery from three hours ago deciding a test
  -- about who has been waiting longest.
  update public.orders o
     set runner_id = null
   where o.runner_id in (select user_id from public.ng_qa_runner)
     and o.placed_at > now() - interval '3 days';

  -- ...and then give back exactly the job the scenario asked for.
  insert into public.orders (
    type, status, customer_id, runner_id, dropoff_location, dropoff_address_line1,
    placed_at, accepted_at, delivered_at)
  select 'custom_errand', 'delivered', o.customer_id, n.user_id, o.dropoff, 'QA last job',
         now() - make_interval(mins => p.last_job_mins + 40),
         now() - make_interval(mins => p.last_job_mins + 30),
         now() - make_interval(mins => p.last_job_mins)
    from public.ng_qa_plan p
    join public.ng_qa_runner n on n.slot = p.slot
   cross join (select customer_id, dropoff_location as dropoff from public.orders
                where customer_id is not null and dropoff_location is not null limit 1) o
   where p.last_job_mins is not null;

  -- Offers this rider is already holding, on somebody else's order.
  update public.runner_offers set status = 'expired', responded_at = now()
   where status = 'pending' and runner_id in (select user_id from public.ng_qa_runner);

  insert into public.runner_offers (order_id, runner_id, status, offered_at, expires_at, radius_km)
  select o.id, n.user_id, 'pending', now() - interval '3 seconds',
         now() + make_interval(mins => p.holding_mins), 3
    from public.ng_qa_plan p
    join public.ng_qa_runner n on n.slot = p.slot
   cross join lateral (
     -- any order that is not the one under test, so `declined`/`holding` are
     -- two different exclusions and the test cannot pass by accident
     select x.id from public.orders x
     where x.id <> (select id from public.ng_qa_order)
       and not exists (select 1 from public.runner_offers f
                        where f.order_id = x.id and f.runner_id = n.user_id)
     limit 1
   ) o
   where p.holding_mins is not null;
end;
$$;

-- The setup function is security invoker and cannot see pg_temp either, so the
-- two lookup tables it needs are real tables for the length of the transaction.
create table public.ng_qa_runner as select * from ng_runner;
create table public.ng_qa_order  as select * from ng_order;

-- A candidate list for the current scenario, in rank order.
-- `with ordinality` rather than `row_number()`: it is the position the function
-- actually returned the row in, which is the thing being asserted.
create or replace function public.ng_qa_rank()
returns table (pos int, slot int, grade text, dispatch_rank int, distance_meters int)
language sql
set search_path = public, extensions
as $$
  select c.ord::int, n.slot, c.grade::text, c.dispatch_rank, c.distance_meters
  from public.ng_qa_order o
  cross join lateral public.find_dispatch_candidates(o.id, 8000, 600, array[]::uuid[], 50)
    with ordinality as c(user_id, distance_meters, rating_avg, trips_count, grade, dispatch_rank, ord)
  join public.ng_qa_runner n on n.user_id = c.user_id;
$$;

-- ---------------------------------------------------------------------------
-- 1. THE assertion. A platinum rider on the free plan against a bronze rider on
--    Runner Pro, both 300 m from the pickup. The platinum rider goes first.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost) values
  (1, 300,  0, 'platinum', 0),   -- earned it, pays nothing
  (2, 300, 90, 'bronze',   2);   -- pays ₦5,000 a month

select public.ng_qa_setup();

insert into ng_result
select 1,
       'Platinum on the free plan outranks bronze on Runner Pro, same band',
       (select slot from public.ng_qa_rank() where pos = 1) = 1,
       (select string_agg(format('%s:%s rank %s', slot, grade, dispatch_rank), ' | ' order by pos)
          from public.ng_qa_rank());

-- 1b. The clamp. Even a plan boost of 99 — which the plan editor, the seam
--     and the call site all forbid, but which someone will one day try — cannot
--     lift a bronze rider past a platinum one, or past a silver one. The ceiling
--     is derived from dispatch.grade_points (admin-control P1): one less than
--     the smallest gap between two grades.

delete from public.ng_qa_boost;
insert into public.ng_qa_boost values
  ((select user_id from public.ng_qa_runner where slot = 2), 99);

insert into ng_result
select 2,
       'A plan boost of 99 is clamped and still cannot cross a grade',
       (select slot from public.ng_qa_rank() where pos = 1) = 1
       and (select dispatch_rank from public.ng_qa_rank() where slot = 2)
           - (select dispatch_rank from public.ng_qa_rank() where slot = 1)
           = public.dispatch__grade_points('platinum') - public.dispatch__grade_points('bronze')
             - public.dispatch__max_boost(),
       (select string_agg(format('%s:%s rank %s', slot, grade, dispatch_rank), ' | ' order by pos)
          from public.ng_qa_rank());

-- ---------------------------------------------------------------------------
-- 3. Band dominates everything. A gold rider 2 km away loses to a bronze rider
--    300 m away, and it is not close.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost) values
  (1, 2000,  0, 'gold',   2),
  (2,  300, 90, 'bronze', 0);

select public.ng_qa_setup();

insert into ng_result
select 3,
       'A bronze rider 300 m away beats a gold rider 2 km away',
       (select slot from public.ng_qa_rank() where pos = 1) = 2,
       (select string_agg(format('%s:%s %sm rank %s', slot, grade, distance_meters, dispatch_rank), ' | ' order by pos)
          from public.ng_qa_rank());

-- ---------------------------------------------------------------------------
-- 4. The Item7Go answer. Eight riders at one pickup point, same band, same
--    grade, nobody paying: the one who has been online longest is offered it.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, online_mins) values
  (1, 120,   0, 'silver', 0,  35),
  (2, 180,  45, 'silver', 0, 410),   -- on shift since before dawn
  (3, 140,  90, 'silver', 0,  90),
  (4, 200, 135, 'silver', 0, 240),
  (5, 160, 180, 'silver', 0,  12),
  (6, 110, 225, 'silver', 0, 150),
  (7, 190, 270, 'silver', 0,  60),
  (8, 130, 315, 'silver', 0, 300);

select public.ng_qa_setup();

insert into ng_result
select 4,
       'Eight riders, one band, one grade, no plans: the longest wait wins',
       (select array_agg(slot order by pos) from public.ng_qa_rank())
         = array[2, 8, 4, 6, 3, 7, 1, 5],
       (select string_agg(slot::text, ' > ' order by pos) from public.ng_qa_rank());

-- ---------------------------------------------------------------------------
-- 5. New-rider grace. Online for the first time yesterday, two trips done.
--    Bronze on the numbers, silver in dispatch — pre-mortem 5.3.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, online_mins, first_online_days, trips) values
  (1, 300,  0, 'bronze', 0, 60,   1,   2),   -- started yesterday
  (2, 300, 90, 'bronze', 0, 60, 400, 500);   -- bronze the hard way

select public.ng_qa_setup();

insert into ng_result
select 5,
       'A rider who first went online yesterday with 2 trips ranks silver, not bronze',
       (select grade from public.ng_qa_rank() where slot = 1) = 'silver'
       and (select grade from public.ng_qa_rank() where slot = 2) = 'bronze'
       and public.runner_effective_grade((select user_id from public.ng_qa_runner where slot = 1)) = 'silver',
       (select string_agg(format('%s:%s', slot, grade), ' | ' order by slot) from public.ng_qa_rank());

-- 6. ...and grace is a floor, not a ceiling: it never pulls a better rider down.

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, first_online_days, trips) values
  (1, 300, 0, 'platinum', 0, 1, 2);

select public.ng_qa_setup();

insert into ng_result
select 6,
       'The new-rider floor never lowers a grade a rider has already earned',
       (select grade from public.ng_qa_rank() where slot = 1) = 'platinum',
       (select grade from public.ng_qa_rank() where slot = 1);

-- ---------------------------------------------------------------------------
-- 7. An admin override is the final word, over the floor as well as the score.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, first_online_days, trips) values
  (1, 300,  0, 'bronze', 0, 1, 2),
  (2, 300, 90, 'bronze', 0, 1, 2);

select public.ng_qa_setup();

update public.runners
   set grade_override = 'bronze', grade_override_until = now() + interval '7 days',
       grade_override_note = 'QA: complaint under investigation'
 where user_id = (select user_id from public.ng_qa_runner where slot = 1);

insert into ng_result
select 7,
       'An unexpired admin override beats the new-rider floor',
       (select grade from public.ng_qa_rank() where slot = 1) = 'bronze'
       and (select grade from public.ng_qa_rank() where slot = 2) = 'silver',
       (select string_agg(format('%s:%s', slot, grade), ' | ' order by slot) from public.ng_qa_rank());

-- 8. An override that has expired stops applying.

update public.runners
   set grade_override_until = now() - interval '1 day'
 where user_id = (select user_id from public.ng_qa_runner where slot = 1);

insert into ng_result
select 8,
       'An expired override falls back to the earned grade',
       (select grade from public.ng_qa_rank() where slot = 1) = 'silver',
       (select grade from public.ng_qa_rank() where slot = 1);

-- ---------------------------------------------------------------------------
-- 9. The inline grade in find_dispatch_candidates and runner_effective_grade()
--    are two expressions of one rule. They must never disagree.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, first_online_days, trips)
select s.slot, 200 + s.slot * 40, s.slot * 37,
       (array['bronze', 'silver', 'gold', 'platinum'])[1 + (s.slot % 4)],
       s.slot % 3,
       case when s.slot % 3 = 0 then 2 else 400 end,
       case when s.slot % 4 = 0 then 3 else 500 end
from (select slot from public.ng_qa_runner) s;

select public.ng_qa_setup();

insert into ng_result
select 9,
       'find_dispatch_candidates and runner_effective_grade() agree on every candidate',
       not exists (
         select 1 from public.ng_qa_rank() k
         join public.ng_qa_runner n on n.slot = k.slot
         where k.grade <> public.runner_effective_grade(n.user_id)::text),
       (select count(*)::text || ' candidates checked' from public.ng_qa_rank());

-- ---------------------------------------------------------------------------
-- 10. The property behind the scenarios: for EVERY combination of grade and
--     boost, a nearer band always wins. This is the arithmetic ADR-004 rests
--     on, checked exhaustively rather than by example.
-- ---------------------------------------------------------------------------

insert into ng_result
select 10,
       'No grade and no boost can move a rider out of their distance band',
       not exists (
         select 1
         from generate_series(0, 4) band,
              unnest(enum_range(null::public.runner_grade)) near_grade,
              unnest(enum_range(null::public.runner_grade)) far_grade,
              generate_series(0, public.dispatch__max_boost()) near_boost,
              generate_series(0, public.dispatch__max_boost()) far_boost
         where (band + 1) * 1000 - public.dispatch__grade_points(far_grade) - far_boost
               <= band * 1000 - public.dispatch__grade_points(near_grade) - near_boost),
       'bands 0-5 (500 m / 1.5 / 3 / 5 / 8 km) x 4 grades x boosts 0-' || public.dispatch__max_boost() || ', both sides';

-- 11. ...and inside a band, a plan can only ever break a tie between equals.

insert into ng_result
select 11,
       'Inside a band, a paid plan never outranks a better grade',
       not exists (
         select 1
         from unnest(enum_range(null::public.runner_grade)) better,
              unnest(enum_range(null::public.runner_grade)) worse,
              generate_series(0, public.dispatch__max_boost()) boost
         where better > worse
           and public.dispatch__grade_points(worse) + boost
               >= public.dispatch__grade_points(better)),
       'every grade pair x boosts 0-' || public.dispatch__max_boost();

-- ---------------------------------------------------------------------------
-- 12. A decline with a reason inside five seconds is not counted against
--     acceptance rate. A timeout is. Design §5.4.
-- ---------------------------------------------------------------------------

create table public.ng_qa_score (label text, acceptance_num int, acceptance_den int, excluded int);

do $$
declare
  v_runner uuid := (select user_id from public.ng_qa_runner where slot = 1);
  v_cust   uuid := (select customer_id from public.orders where customer_id is not null limit 1);
  v_o1     uuid;
  v_o2     uuid;
  v_o3     uuid;
  v_drop   geography := (select dropoff_location from public.orders where dropoff_location is not null limit 1);
  v_b      jsonb;
begin
  -- A clean slate for this rider inside the window.
  delete from public.runner_offers where runner_id = v_runner;

  for i in 1..3 loop
    insert into public.orders (type, status, customer_id, dropoff_location, dropoff_address_line1)
    values ('custom_errand', 'ready_for_pickup', v_cust, v_drop, 'QA decline probe ' || i)
    returning id into v_o1;
    if i = 1 then v_o3 := v_o1; elsif i = 2 then v_o2 := v_o1; end if;
  end loop;

  -- one accepted, one declined fast with a reason, one timed out
  insert into public.runner_offers (order_id, runner_id, status, offered_at, responded_at,
                                    expires_at, radius_km, decline_reason, responded_within_ms)
  values
    (v_o3, v_runner, 'accepted', now() - interval '2 hours', now() - interval '2 hours',
     now() - interval '2 hours' + interval '15 seconds', 3, null, 4000),
    (v_o2, v_runner, 'declined', now() - interval '1 hour', now() - interval '1 hour',
     now() - interval '1 hour' + interval '15 seconds', 3, 'unsafe_area', 3000),
    (v_o1, v_runner, 'expired', now() - interval '30 minutes', null,
     now() - interval '30 minutes' + interval '15 seconds', 3, null, null);

  v_b := public.runner_score_recompute(v_runner);
  insert into public.ng_qa_score
  values ('fast decline with a reason',
          (v_b -> 'components' -> 'acceptance' ->> 'numerator')::int,
          (v_b -> 'components' -> 'acceptance' ->> 'denominator')::int,
          (v_b -> 'components' -> 'acceptance' ->> 'excluded_fast_declines')::int);

  -- the same decline, but slow: now it counts
  update public.runner_offers set responded_within_ms = 12000
   where runner_id = v_runner and status = 'declined';

  v_b := public.runner_score_recompute(v_runner);
  insert into public.ng_qa_score
  values ('slow decline with a reason',
          (v_b -> 'components' -> 'acceptance' ->> 'numerator')::int,
          (v_b -> 'components' -> 'acceptance' ->> 'denominator')::int,
          (v_b -> 'components' -> 'acceptance' ->> 'excluded_fast_declines')::int);

  -- and a fast decline with no reason given: also counts
  update public.runner_offers set responded_within_ms = 3000, decline_reason = null
   where runner_id = v_runner and status = 'declined';

  v_b := public.runner_score_recompute(v_runner);
  insert into public.ng_qa_score
  values ('fast decline, no reason',
          (v_b -> 'components' -> 'acceptance' ->> 'numerator')::int,
          (v_b -> 'components' -> 'acceptance' ->> 'denominator')::int,
          (v_b -> 'components' -> 'acceptance' ->> 'excluded_fast_declines')::int);
end $$;

insert into ng_result
select 12,
       'A decline in 3 seconds with a reason leaves the acceptance denominator',
       (select acceptance_den = 2 and excluded = 1
          from public.ng_qa_score where label = 'fast decline with a reason'),
       (select string_agg(format('%s: %s/%s (%s excluded)', label, acceptance_num, acceptance_den, excluded), ' | ')
          from public.ng_qa_score);

insert into ng_result
select 13,
       'The same decline after 12 seconds does count, and so does a silent timeout',
       (select acceptance_den = 3 and excluded = 0
          from public.ng_qa_score where label = 'slow decline with a reason')
       and (select acceptance_den = 3 and excluded = 0
              from public.ng_qa_score where label = 'fast decline, no reason'),
       (select string_agg(format('%s: %s/%s', label, acceptance_num, acceptance_den), ' | ')
          from public.ng_qa_score);

-- ---------------------------------------------------------------------------
-- 14. Privileges, probed as the roles that actually call this.
--
--     Everything above runs as the migration role, which is a superuser and
--     therefore proves nothing about grants. `find_dispatch_candidates` is
--     SECURITY INVOKER, so the caller needs EXECUTE on it AND on every helper
--     it calls — an invoker function does not launder EXECUTE any more than a
--     view does. That is two separate ways to ship a dispatch function that
--     works in testing and returns "permission denied" in production.
-- ---------------------------------------------------------------------------

create table public.ng_qa_priv (label text, ok boolean, detail text);

do $$
declare
  v_n int;
begin
  begin
    set local role service_role;
    select count(*) into v_n
    from public.find_dispatch_candidates((select id from public.ng_qa_order), 8000, 600, array[]::uuid[], 50);
    reset role;
    insert into public.ng_qa_priv values ('service_role', true, v_n || ' candidates returned');
  exception when others then
    reset role;
    insert into public.ng_qa_priv values ('service_role', false, sqlerrm);
  end;

  begin
    set local role authenticated;
    perform public.find_dispatch_candidates((select id from public.ng_qa_order), 8000, 600, array[]::uuid[], 50);
    reset role;
    insert into public.ng_qa_priv values ('authenticated', false, 'it was allowed, and should not have been');
  exception when insufficient_privilege then
    reset role;
    insert into public.ng_qa_priv values ('authenticated', true, 'permission denied, as it should be');
  when others then
    reset role;
    insert into public.ng_qa_priv values ('authenticated', true, sqlerrm);
  end;
end $$;

insert into ng_result
select 14,
       'The dispatch-order Edge Function (service_role) can still call dispatch',
       (select ok from public.ng_qa_priv where label = 'service_role'),
       (select detail from public.ng_qa_priv where label = 'service_role');

insert into ng_result
select 15,
       'A signed-in user cannot ask where every rider is standing',
       (select ok from public.ng_qa_priv where label = 'authenticated'),
       (select detail from public.ng_qa_priv where label = 'authenticated');

-- ---------------------------------------------------------------------------
-- 16. Seam 6 is still Amaka's, not the stub.
--
--     `dispatch__plan_boost` is the only seam whose implementation lives at a
--     LOWER migration number than its stub (Amaka is 000004, this slice is
--     000006), so a plain `create or replace` in 000006 would overwrite her
--     work with `select 0` on any replay from scratch. The stub is guarded, but
--     the guard is exactly the kind of thing a later edit removes without
--     understanding, and the symptom — paying riders quietly stopped getting
--     the tie-break — would surface months later. So: if a runner holds a plan
--     with a boost, the seam had better return it.
--
--     Vacuously true and reported as such until Amaka's migration lands.
--
--     The stub installed at the top is swapped for the real seam for this one
--     assertion, or it would be asking the stub; 17 onwards get the stub back.
-- ---------------------------------------------------------------------------

create temp table ng_stub_seam as
  select pg_get_functiondef('public.dispatch__plan_boost(uuid)'::regprocedure) as def;
do $$ begin execute (select def from ng_real_seam); end $$;

do $$
declare
  v_runner uuid;
  v_want   int;
  v_got    int;
begin
  if to_regclass('public.runner_subscriptions') is null
     or to_regclass('public.subscription_plans') is null then
    insert into public.ng_qa_priv values ('seam6', true, 'no runner plans yet — nothing to check');
    return;
  end if;

  execute $q$
    select s.runner_id, p.dispatch_boost
    from public.runner_subscriptions s
    join public.subscription_plans p on p.id = s.plan_id
    where s.status in ('active', 'trialing')
      and s.current_period_end > now()
      and coalesce(p.dispatch_boost, 0) > 0
    order by p.dispatch_boost desc
    limit 1
  $q$ into v_runner, v_want;

  if v_runner is null then
    insert into public.ng_qa_priv values ('seam6', true, 'no rider on a boosted plan — nothing to check');
    return;
  end if;

  v_got := public.dispatch__plan_boost(v_runner);
  insert into public.ng_qa_priv
  values ('seam6', v_got = v_want,
          format('plan boost %s, seam returned %s', v_want, v_got));
end $$;

insert into ng_result
select 16,
       'dispatch__plan_boost is Amaka''s implementation, not the stub',
       (select ok from public.ng_qa_priv where label = 'seam6'),
       (select detail from public.ng_qa_priv where label = 'seam6');

do $$ begin execute (select def from ng_stub_seam); end $$;

-- ---------------------------------------------------------------------------
-- 17. Queue age counts from when you were last busy, not from when you logged
--     on. Contract §5 correction 1 — the rule every motor park runs on, and the
--     one that would have made the fairest-looking layer the most resented if
--     it had shipped backwards.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, online_mins, last_job_mins) values
  (1, 300,  0, 'silver', 0, 400, 2),      -- on shift since dawn, dropped a job two minutes ago
  (2, 300, 90, 'silver', 0,  40, null);   -- came on forty minutes ago and has waited all of it

select public.ng_qa_setup();

insert into ng_result
select 17,
       'A rider two minutes off a delivery loses the tie to one who has waited forty',
       (select slot from public.ng_qa_rank() where pos = 1) = 2,
       (select string_agg(format('%s:%s', slot, grade), ' > ' order by pos) from public.ng_qa_rank());

-- 18. ...and the rider who has been on shift longest still wins when neither of
--     them has had a job, which is the half of the rule the correction keeps.

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, online_mins, last_job_mins) values
  (1, 300,  0, 'silver', 0, 400, null),
  (2, 300, 90, 'silver', 0,  40, null);

select public.ng_qa_setup();

insert into ng_result
select 18,
       'With nobody freshly off a job, the longest shift still wins the tie',
       (select slot from public.ng_qa_rank() where pos = 1) = 1,
       (select string_agg(slot::text, ' > ' order by pos) from public.ng_qa_rank());

-- ---------------------------------------------------------------------------
-- 19. The bands reach 8 km. Contract §5 correction 2: they stopped at 3 km, so
--     on the third dispatch attempt — the one where delivery time is already
--     bad — 3.1 km and 7.9 km ranked as equidistant and grade decided it.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost) values
  (1, 7900,  0, 'gold',   2),   -- better rider, paying, and four kilometres further out
  (2, 3100, 90, 'bronze', 0);

select public.ng_qa_setup();

insert into ng_result
select 19,
       'A bronze rider at 3.1 km beats a gold rider on a plan at 7.9 km',
       (select slot from public.ng_qa_rank() where pos = 1) = 2
       and (select dispatch_rank from public.ng_qa_rank() where slot = 1)
           - (select dispatch_rank from public.ng_qa_rank() where slot = 2) = 978,
       (select string_agg(format('%s:%s %sm rank %s', slot, grade, distance_meters, dispatch_rank), ' | ' order by pos)
          from public.ng_qa_rank());

-- ---------------------------------------------------------------------------
-- 20. A rider already holding a live offer is not a candidate. Contract §5
--     correction 3: two orders leaving one pickup point inside a 15-second TTL
--     is routine at lunchtime, and the same rider can only accept one.
-- ---------------------------------------------------------------------------

truncate public.ng_qa_plan;
insert into public.ng_qa_plan (slot, dist_m, azimuth, grade, boost, holding_mins) values
  (1, 200,  0, 'platinum', 2, 5),      -- closest, best, paying — and already deciding
  (2, 400, 90, 'bronze',   0, null);

select public.ng_qa_setup();

insert into ng_result
select 20,
       'A rider already holding an unexpired offer is not offered a second job',
       not exists (select 1 from public.ng_qa_rank() where slot = 1)
       and exists (select 1 from public.ng_qa_rank() where slot = 2),
       coalesce((select string_agg(slot::text, ', ' order by pos) from public.ng_qa_rank()), 'nobody')
         || ' offered (slot 1 is holding one, slot 2 is not)';

-- 21. ...and the exclusion lifts the moment that offer expires, or dispatch
--     would strand a rider who was simply never answered.

update public.runner_offers
   set expires_at = now() - interval '1 second'
 where status = 'pending'
   and runner_id = (select user_id from public.ng_qa_runner where slot = 1);

insert into ng_result
select 21,
       'The exclusion lifts as soon as the offer they were holding expires',
       exists (select 1 from public.ng_qa_rank() where slot = 1)
       and (select slot from public.ng_qa_rank() where pos = 1) = 1,
       coalesce((select string_agg(slot::text, ', ' order by pos) from public.ng_qa_rank()), 'nobody') || ' offered';

-- ---------------------------------------------------------------------------
-- Result
-- ---------------------------------------------------------------------------

select ord, name, pass, detail from ng_result order by ord;

rollback;
