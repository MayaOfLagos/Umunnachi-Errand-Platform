-- Dispatch helpers
-- ============================================================================
-- SQL helpers called by the dispatch-order Edge Function. Keeping the heavy
-- geo query in SQL means it uses the GiST index on runner_locations without
-- shuffling millions of points through the network.
-- ============================================================================

set local search_path = public, extensions;

create or replace function public.find_dispatch_candidates(
  _order_id                   uuid,
  _radius_meters              int,
  _location_freshness_seconds int,
  _exclude_runners            uuid[],
  _limit                      int
)
returns table (
  user_id         uuid,
  distance_meters int,
  rating_avg      numeric,
  trips_count     int
)
language sql stable
set search_path = public, extensions
as $$
  with order_pickup as (
    select pickup_location from public.orders where id = _order_id
  ),
  latest_location as (
    -- Latest fresh location per runner
    select distinct on (loc.user_id)
      loc.user_id,
      loc.location,
      loc.recorded_at
    from public.runner_locations loc
    where loc.recorded_at > now() - make_interval(secs => _location_freshness_seconds)
    order by loc.user_id, loc.recorded_at desc
  ),
  active as (
    -- Runners already on a job
    select distinct runner_id
    from public.orders
    where runner_id is not null
      and status in ('runner_accepted', 'picked_up', 'en_route')
  ),
  declined as (
    -- Runners who've already turned down this order
    select runner_id
    from public.runner_offers
    where order_id = _order_id and status in ('declined', 'expired')
  )
  select
    r.user_id,
    ST_Distance(ll.location, op.pickup_location)::int as distance_meters,
    r.rating_avg,
    r.trips_count
  from public.runners r
  join public.runner_status rs on rs.user_id = r.user_id
  join latest_location ll on ll.user_id = r.user_id
  cross join order_pickup op
  where rs.status = 'online'
    and ST_DWithin(ll.location, op.pickup_location, _radius_meters)
    and r.user_id != all (coalesce(_exclude_runners, array[]::uuid[]))
    and r.user_id not in (select runner_id from active)
    and r.user_id not in (select runner_id from declined)
  order by distance_meters asc, r.rating_avg desc, r.trips_count desc
  limit _limit;
$$;

comment on function public.find_dispatch_candidates is
  'Returns nearby online runners eligible for an order dispatch offer.';

-- Advance order to runner_accepted (idempotent + writes event)
create or replace function public.advance_order_to_runner_accepted(
  _order_id  uuid,
  _runner_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.orders
     set status = 'runner_accepted',
         runner_id = _runner_id,
         accepted_at = now()
   where id = _order_id
     and status in ('ready_for_pickup', 'runner_offered');

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'runner_accepted', _runner_id,
          jsonb_build_object('runner_id', _runner_id));

  update public.runner_status
     set status = 'on_delivery', last_seen_at = now()
   where user_id = _runner_id;
end;
$$;
