-- Owner-answers build, G2 / G3 / G4 — owner answer F55, decision D5.
--
-- The two plan features that are sold and read by nothing become real.
--
-- Vendor Pro has carried `priority_dispatch` since the billing build and Runner
-- Pro has carried `surge_access`. `billing__features_not_in_use` named both,
-- the admin plan editor refused to tick them onto another plan, and the /plans
-- page carried an alert saying two features on sale do nothing. The owner chose
-- to build them rather than untick them.
--
-- ADR-004 IS THE GUARD AND IT DOES NOT BEND: money buys rate and speed,
-- performance buys reach. Neither feature touches a ranking.
--
--   * G2, the stall. A Pro stall's ready order reaches riders SOONER. It does
--     not reach more riders, it is never ranked above anyone, and nothing in
--     `customer_vendors` or the catalogue is touched: a Pro stall that is
--     further away still loses to a nearer one in a customer's list.
--
--     The mechanism is a head start measured in seconds, and the head start is
--     only ever charged against another order when a Pro stall is ACTUALLY
--     waiting for a rider at that moment. A flat delay on every non-Pro order
--     would slow eleven stalls to speed up one even when nothing is competing;
--     that is a cost to the customer, not a feature. `dispatch.priority_head_-
--     start_seconds` ships at 0, so until an admin sets it every order is
--     dispatched exactly as it is today.
--
--   * G3, the rider. A rider with `surge_access` gets FIRST SIGHT of a surge or
--     market-day trip — the same trip, at the same fee, offered to them first
--     for a few seconds. Never a second offer: the rider who declines during
--     the head start is in `declined` like anybody else. Never a bigger fee:
--     nothing here touches pricing. And never a ranking: inside the window the
--     ranking among the riders who can see it is the ordinary one, distance
--     band then grade then queue age. `dispatch.surge_head_start_seconds` ships
--     at 0, so nothing changes until an admin sets it.
--
--     The gate can never empty a dispatch attempt. If not one eligible
--     candidate holds `surge_access`, the candidate list is returned exactly as
--     it is today. Without that, a head start of 30 seconds in a village with no
--     Runner Pro rider would return zero candidates three times in a row,
--     exhaust `dispatch.max_attempts` in milliseconds and fail the order.
--
-- WHY `vendor__feature_on` AND `runner__feature_on`, not `vendor_has_feature`
-- and `runner_has_feature`. The contract names the public pair. They resolve
-- the CALLER: `vendor__resolve` raises `forbidden` when `auth.uid()` is null,
-- and dispatch runs with no caller at all — from cron, from the Edge Function's
-- service role. The id-taking twins answer the same question about a named
-- stall or rider from any context, they are what `dispatch__plan_boost` already
-- uses, and `scripts/qa/ac-p1-plans.test.sql` asserts they agree with the
-- entitlement maps for every stall, every rider and every key.

-- ----------------------------------------------------------------------------
-- 0. The anchored editor, as every migration since the admin-control build
-- ----------------------------------------------------------------------------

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
-- 1. The two settings. Both ship at 0: nothing changes for anyone.
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('dispatch.priority_head_start_seconds', '0'::jsonb,
   'Priority dispatch, in seconds. How long an order from a stall WITHOUT priority dispatch waits before its first rider offer, and only while a stall that has it is actually waiting for a rider. A stall with priority dispatch never waits. It buys speed, never position: nothing here changes where a stall appears in a customer''s list. Zero, which is how it ships, means every order is dispatched the moment it is ready.',
   false, false),
  ('dispatch.surge_head_start_seconds', '0'::jsonb,
   'Surge access, in seconds. How long a rider WITHOUT surge access waits before a surge or market-day trip can be offered to them. The trip, the fee and the ranking are identical for everyone; the only thing bought is seeing it first. If no rider with surge access is in range the trip goes to everybody immediately, so this can never leave an order with nobody to offer it to. Zero, which is how it ships, means every rider sees every trip at the same moment.',
   false, false)
on conflict (key) do nothing;

create or replace function public.dispatch__priority_head_start_seconds()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, coalesce(
    (select case when jsonb_typeof(s.value) = 'number' then floor((s.value #>> '{}')::numeric)::int end
       from public.admin_settings s where s.key = 'dispatch.priority_head_start_seconds'), 0));
$$;

create or replace function public.dispatch__surge_head_start_seconds()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, coalesce(
    (select case when jsonb_typeof(s.value) = 'number' then floor((s.value #>> '{}')::numeric)::int end
       from public.admin_settings s where s.key = 'dispatch.surge_head_start_seconds'), 0));
$$;

comment on function public.dispatch__priority_head_start_seconds() is
  'dispatch.priority_head_start_seconds, clamped at zero. Anything that is not a number -- an empty string, a missing row -- reads as zero, which is off.';
comment on function public.dispatch__surge_head_start_seconds() is
  'dispatch.surge_head_start_seconds, clamped at zero. Anything that is not a number reads as zero, which is off.';

revoke all on function public.dispatch__priority_head_start_seconds() from public, anon;
revoke all on function public.dispatch__surge_head_start_seconds() from public, anon;
grant execute on function public.dispatch__priority_head_start_seconds() to authenticated, service_role;
grant execute on function public.dispatch__surge_head_start_seconds() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. G3 — is this a surge or market-day trip, and is the head start still open?
-- ----------------------------------------------------------------------------

create or replace function public.dispatch__is_surge_trip(_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  -- The two uplifts Errand actually sells as surge: the village multiplier and
  -- the Igbo market day. Both are 1.0 across the board today, so no order on
  -- this platform is a surge trip until an admin sets one -- which is worth
  -- knowing before anybody expects surge access to do something.
  select coalesce((
    select public.pricing__surge_multiplier(o.delivery_village_id) > 1
        or public.pricing__market_day_multiplier(coalesce(o.ready_at, o.placed_at, o.created_at)) > 1
    from public.orders o where o.id = _order_id), false);
$$;

create or replace function public.dispatch__surge_gate_open(_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  -- True only while all three hold: an admin has set a head start, the trip
  -- carries a surge or market-day uplift, and we are still inside the window
  -- measured from the moment the order became ready.
  select coalesce((
    select public.dispatch__surge_head_start_seconds() > 0
       and public.dispatch__is_surge_trip(o.id)
       and now() < coalesce(o.ready_at, o.placed_at, o.created_at)
                   + make_interval(secs => public.dispatch__surge_head_start_seconds())
    from public.orders o where o.id = _order_id), false);
$$;

comment on function public.dispatch__is_surge_trip(uuid) is
  'True when an order carries a surge (pricing.surge_zones) or market-day (pricing.market_day_multipliers) uplift. Both ship at 1.0, so this is false for every order on the platform until an admin sets one.';
comment on function public.dispatch__surge_gate_open(uuid) is
  'G3 (owner answer F55). True while riders without surge_access are still held back from this trip: a head start is set, the trip is a surge or market-day trip, and the window from ready_at has not passed. Read once per call inside find_dispatch_candidates.';

revoke all on function public.dispatch__is_surge_trip(uuid) from public, anon;
revoke all on function public.dispatch__surge_gate_open(uuid) from public, anon;
grant execute on function public.dispatch__is_surge_trip(uuid) to authenticated, service_role;
grant execute on function public.dispatch__surge_gate_open(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. G3 — the reader, inside find_dispatch_candidates
-- ----------------------------------------------------------------------------

-- The order of the edits matters: `from candidates c` is rewritten to point at
-- the new CTE BEFORE the CTE that contains its own `from candidates c` is
-- inserted, so every anchor still occurs exactly once when it is applied.
select pg_temp.oa_edit_fn(
  'public.find_dispatch_candidates(uuid, integer, integer, uuid[], integer)'::regprocedure,
  array[
$a1$    from candidates c
  )$a1$,
$a2$  ranked as (
    select
      c.*,$a2$,
$a3$  order_pickup as (
    select pickup_location from public.orders where id = _order_id
  ),$a3$,
$a4$      s.grade_points
    from public.runners r$a4$,
$a5$    cross join settings s
    where rs.status = 'online'$a5$
  ],
  array[
$b1$    from gated c
  )$b1$,
$b2$  gated as (
    -- G3 (owner answer F55, ADR-004). Runner Pro's surge access: first SIGHT of
    -- a surge or market-day trip, for a few seconds, and nothing else. The
    -- ranking below is untouched -- a platinum rider on the free plan still
    -- outranks a bronze rider on Runner Pro the moment the window closes, and
    -- inside it the riders who can see the trip are ranked against each other
    -- exactly as they always were.
    --
    -- The third branch is what stops this being dangerous: if not one eligible
    -- candidate holds surge access the list passes through untouched. Without
    -- it, a head start in a village with no Runner Pro rider would return zero
    -- candidates on every attempt, exhaust dispatch.max_attempts in
    -- milliseconds and fail an order nobody was ever offered.
    select c.*
    from candidates c
    cross join surge_gate sg
    where not sg.active
       or c.has_surge
       or not exists (select 1 from candidates c2 where c2.has_surge)
  ),
  ranked as (
    select
      c.*,$b2$,
$b3$  order_pickup as (
    select pickup_location from public.orders where id = _order_id
  ),
  surge_gate as materialized (
    -- Read once for the whole query, like `settings` above, never per candidate.
    select public.dispatch__surge_gate_open(_order_id) as active
  ),$b3$,
$b4$      s.grade_points,
      -- CASE, not AND: only CASE guarantees the entitlement is not resolved for
      -- every candidate on every ordinary trip, which is all of them today.
      case when sg.active
           then coalesce(public.runner__feature_on(r.user_id, 'surge_access'), false)
           else false end as has_surge
    from public.runners r$b4$,
$b5$    cross join settings s
    cross join surge_gate sg
    where rs.status = 'online'$b5$
  ]);

comment on function public.find_dispatch_candidates(uuid, integer, integer, uuid[], integer) is
  'Dispatch ranking: distance band, then grade, then the plan tie-break, then queue age (ADR-004). Since the owner-answers build it also honours the surge head start: while dispatch__surge_gate_open is true for the order, only riders with surge_access are candidates -- unless no eligible candidate has it, in which case the list is unchanged. The head start ships at 0 seconds, and no order is a surge trip until an admin sets a surge zone or a market-day multiplier, so the gate is closed for every order on the platform today. It changes who SEES a trip first and never the order they are ranked in.';

-- ----------------------------------------------------------------------------
-- 4. G2 — the stall's head start
-- ----------------------------------------------------------------------------

create or replace function public.dispatch__order_head_start_seconds(_order_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_secs    int := public.dispatch__priority_head_start_seconds();
  v_o       public.orders%rowtype;
  v_window  int;
  v_start   timestamptz;
  v_waited  int;
begin
  if v_secs <= 0 then return 0; end if;

  select * into v_o from public.orders o where o.id = _order_id;
  if not found then return 0; end if;

  -- The stall that pays goes first, so it waits for nobody.
  if v_o.vendor_id is not null
     and coalesce(public.vendor__feature_on(v_o.vendor_id, 'priority_dispatch'), false) then
    return 0;
  end if;

  -- And nobody waits unless a stall with priority dispatch is competing for a
  -- rider right now. `orders.ready_pickup_timeout_minutes` bounds "right now"
  -- -- it is already the platform's answer to how long an order may sit ready
  -- before somebody should be looking at it, so a stuck order from a Pro stall
  -- cannot hold the whole village back for ever.
  v_window := greatest(1, coalesce(
    (select case when jsonb_typeof(s.value) = 'number' then floor((s.value #>> '{}')::numeric)::int end
       from public.admin_settings s where s.key = 'orders.ready_pickup_timeout_minutes'), 10));

  if not exists (
    select 1
    from public.orders x
    where x.id <> v_o.id
      and x.vendor_id is not null
      and x.runner_id is null
      and x.status in ('ready_for_pickup', 'runner_offered')
      and coalesce(x.ready_at, x.placed_at) > now() - make_interval(mins => v_window)
      and coalesce(public.vendor__feature_on(x.vendor_id, 'priority_dispatch'), false)
  ) then
    return 0;
  end if;

  -- A head start longer than one rider's accept window is not a head start, it
  -- is a queue: the Edge Function would sit on the order while a rider with the
  -- feature is still being asked about somebody else's. Clamped to
  -- dispatch.offer_ttl_seconds, which is the platform's own answer to how long
  -- an order may wait on one rider.
  v_secs := least(v_secs, greatest(1, coalesce(
    (select case when jsonb_typeof(s.value) = 'number' then floor((s.value #>> '{}')::numeric)::int end
       from public.admin_settings s where s.key = 'dispatch.offer_ttl_seconds'), 20)));

  v_start  := coalesce(v_o.ready_at, v_o.placed_at, v_o.created_at);
  v_waited := floor(extract(epoch from (now() - v_start)))::int;
  return greatest(0, least(v_secs, v_secs - coalesce(v_waited, 0)));
end;
$fn$;

comment on function public.dispatch__order_head_start_seconds(uuid) is
  'G2 (owner answer F55, ADR-004). How many seconds this order must still wait before its first rider offer, so a stall with priority_dispatch reaches riders first. Zero for a stall that has the feature, zero when dispatch.priority_head_start_seconds is 0 (how it ships), and zero unless a stall that has the feature is itself waiting for a rider inside orders.ready_pickup_timeout_minutes. Clamped to dispatch.offer_ttl_seconds and reduced by the time the order has already waited. Never affects which riders are offered the order, their ranking, any fee, or where the stall appears in a customer''s list. The dispatch-order Edge Function waits this long before its first attempt.';

revoke all on function public.dispatch__order_head_start_seconds(uuid) from public, anon, authenticated;
grant execute on function public.dispatch__order_head_start_seconds(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 5. What a stall and a rider can read about what they bought
-- ----------------------------------------------------------------------------

create or replace function public.vendor_dispatch_priority(_vendor_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_id uuid := public.vendor__resolve(_vendor_id);
begin
  return jsonb_build_object(
    'vendor_id',           v_id,
    'has_priority',        coalesce(public.vendor__feature_on(v_id, 'priority_dispatch'), false),
    'head_start_seconds',  public.dispatch__priority_head_start_seconds(),
    'reason',              public.vendor__feature_reason(v_id, 'priority_dispatch')
  );
end;
$fn$;

comment on function public.vendor_dispatch_priority(uuid) is
  'What this stall has bought in dispatch, for the stall''s own plan and billing screens: whether priority dispatch is on, and the head start in seconds an admin has set. Self or admin (vendor__resolve). It is a head start in reaching riders and nothing else -- never a place in a customer''s list.';

revoke all on function public.vendor_dispatch_priority(uuid) from public, anon;
grant execute on function public.vendor_dispatch_priority(uuid) to authenticated, service_role;

create or replace function public.runner_surge_access(_runner_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_id uuid := public.runner__whose(_runner_id);
begin
  return jsonb_build_object(
    'runner_id',          v_id,
    'has_surge_access',   coalesce(public.runner__feature_on(v_id, 'surge_access'), false),
    'head_start_seconds', public.dispatch__surge_head_start_seconds(),
    -- Honest, and the thing a rider would otherwise find out by waiting: no trip
    -- on this platform carries a surge or market-day uplift today.
    'surge_configured',   exists (
      select 1 from jsonb_each_text(public.pricing__setting_obj('pricing.surge_zones')) z
       where z.value ~ '^[0-9]+(\.[0-9]+)?$' and z.value::numeric > 1)
      or exists (
      select 1 from jsonb_each_text(public.pricing__setting_obj('pricing.market_day_multipliers')) z
       where z.value ~ '^[0-9]+(\.[0-9]+)?$' and z.value::numeric > 1),
    'reason',             public.runner__feature_reason(v_id, 'surge_access')
  );
end;
$fn$;

comment on function public.runner_surge_access(uuid) is
  'What this rider has bought in surge, for the rider''s own plan screen: whether surge access is on, the head start in seconds an admin has set, and whether any surge or market-day uplift is configured at all. Self, admin or service role (runner__whose). First sight of a surge trip -- never a second offer and never a bigger fee.';

revoke all on function public.runner_surge_access(uuid) from public, anon;
grant execute on function public.runner_surge_access(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. G4 — both features now have readers, so the list of unread ones is empty
-- ----------------------------------------------------------------------------

create or replace function public.billing__features_not_in_use(_audience text default 'vendor')
returns text[]
language sql
immutable
set search_path = public
as $$
  -- A code fact, not a business setting: which plan features no function, view
  -- or app reads. Take a key out of this list in the same migration that gives
  -- it a reader.
  --
  -- It is empty as of the owner-answers build. `priority_dispatch` on the
  -- vendor side is read by dispatch__order_head_start_seconds and
  -- vendor_dispatch_priority; `surge_access` is read by
  -- find_dispatch_candidates (through the surge gate) and runner_surge_access.
  -- The alert on the admin /plans page goes away because the features acquired
  -- readers, which is the only reason it ever should.
  select '{}'::text[];
$$;

comment on function public.billing__features_not_in_use(text) is
  'Plan features nothing in the platform reads, by audience. Empty since the owner-answers build: priority_dispatch and surge_access both gained readers (G2, G3). Drives admin_billing_features.in_use, which is what stops a plan selling a feature that does nothing and what the /plans alert is drawn from. Add a key here only when its readers are removed.';
