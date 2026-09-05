-- Recommendation engine (SQL ranker) + admin dashboard views
-- ============================================================================
-- See ADR-11 for the choice. Score is tuneable via admin_settings.recs.weights
-- so ops can rebalance without a deploy.
-- ============================================================================

set local search_path = public, extensions;

-- Vendors ranked for a given user ------------------------------------------
--
-- score = rating × (1 / (1 + distance_km)) × (1 + past_orders × w.past_orders)
--       × (open_now ? 1.0 : w.closed_penalty)
--
-- Returns rows sorted by score DESC.

create or replace function public.vendors_ranked_for_user(_user_id uuid)
returns table (
  vendor_id         uuid,
  score             numeric,
  distance_meters   int,
  past_orders       int,
  is_open           boolean
)
language sql stable
set search_path = public, extensions
as $$
  with weights as (
    select
      coalesce((value->>'rating')::numeric, 1.0)      as w_rating,
      coalesce((value->>'distance')::numeric, 1.0)    as w_distance,
      coalesce((value->>'past_orders')::numeric, 0.1) as w_past,
      coalesce((value->>'open_now')::numeric, 3.3)    as w_open
    from public.admin_settings where key = 'recs.weights'
  ),
  user_loc as (
    select v.location
    from public.profiles p
    join public.villages v on v.id = p.village_id
    where p.id = _user_id
  )
  select
    v.id,
    (
      (power(v.rating_avg, w.w_rating))
      * (1.0 / (1.0 + (ST_Distance(v.location, ul.location) / 1000.0) * w.w_distance))
      * (1.0 + coalesce(o.n, 0) * w.w_past)
      * (case when v.status = 'open' then w.w_open else 1.0 end)
    )::numeric(10,4) as score,
    ST_Distance(v.location, ul.location)::int as distance_meters,
    coalesce(o.n, 0) as past_orders,
    (v.status = 'open') as is_open
  from public.vendors v
  cross join weights w
  cross join user_loc ul
  left join lateral (
    select count(*)::int as n
    from public.orders ord
    where ord.customer_id = _user_id
      and ord.vendor_id = v.id
      and ord.status = 'delivered'
  ) o on true
  where v.status in ('open', 'closed')   -- exclude suspended / pending_review
  order by score desc;
$$;

comment on function public.vendors_ranked_for_user is
  'Personalised vendor ranking. Weights come from admin_settings.recs.weights.';

-- Related vendors (co-occurrence — populated by nightly job post-MVP) -------

create table public.related_vendors (
  vendor_id     uuid not null references public.vendors(id) on delete cascade,
  related_id    uuid not null references public.vendors(id) on delete cascade,
  co_orders     int not null default 0,
  jaccard_score numeric(6,4) not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (vendor_id, related_id)
);

create index related_vendors_score_idx on public.related_vendors (vendor_id, jaccard_score desc);

-- Admin dashboard KPI view --------------------------------------------------

create or replace view public.admin_dashboard_kpis as
  select
    -- Revenue today
    (select coalesce(sum(total_kobo), 0) from public.orders
     where placed_at::date = current_date and status = 'delivered') as revenue_today_kobo,
    -- Revenue yesterday (for WoW compare)
    (select coalesce(sum(total_kobo), 0) from public.orders
     where placed_at::date = current_date - 1 and status = 'delivered') as revenue_yesterday_kobo,
    -- Active orders
    (select count(*) from public.orders
     where status in ('vendor_pending', 'vendor_accepted', 'preparing',
                      'ready_for_pickup', 'runner_offered', 'runner_accepted',
                      'picked_up', 'en_route')) as active_orders,
    -- Delivered today
    (select count(*) from public.orders
     where delivered_at::date = current_date) as delivered_today,
    -- Runners online now
    (select count(*) from public.runner_status where status = 'online') as runners_online,
    -- Runners on delivery
    (select count(*) from public.runner_status where status = 'on_delivery') as runners_delivering,
    -- Avg delivery time today (minutes)
    (select coalesce(round(avg(extract(epoch from (delivered_at - placed_at))/60.0))::int, 0)
     from public.orders
     where delivered_at::date = current_date and status = 'delivered') as avg_delivery_minutes,
    -- Vendors open now
    (select count(*) from public.vendors where status = 'open') as vendors_open,
    -- New customers today
    (select count(*) from public.profiles where created_at::date = current_date) as new_customers_today
;

grant select on public.admin_dashboard_kpis to authenticated;

-- Ranked runners (leaderboard) ---------------------------------------------

create or replace view public.admin_top_runners_today as
  select
    r.user_id,
    p.display_name,
    p.phone,
    r.rating_avg,
    r.trips_count,
    count(o.id) filter (where o.delivered_at::date = current_date) as trips_today,
    coalesce(sum(o.delivery_fee_kobo) filter (where o.delivered_at::date = current_date), 0) as earnings_today_kobo
  from public.runners r
  join public.profiles p on p.id = r.user_id
  left join public.orders o on o.runner_id = r.user_id and o.status = 'delivered'
  group by r.user_id, p.display_name, p.phone, r.rating_avg, r.trips_count
  order by trips_today desc, r.rating_avg desc
  limit 10;

grant select on public.admin_top_runners_today to authenticated;

-- Village heatmap (orders per village today) --------------------------------

create or replace view public.admin_village_heatmap as
  select
    v.id as village_id,
    v.name,
    count(o.id) as orders_today,
    coalesce(sum(o.total_kobo), 0) as revenue_today_kobo
  from public.villages v
  left join public.orders o on o.delivery_village_id = v.id
    and o.placed_at::date = current_date
    and o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'failed_no_runner')
  group by v.id, v.name
  order by orders_today desc;

grant select on public.admin_village_heatmap to authenticated;
