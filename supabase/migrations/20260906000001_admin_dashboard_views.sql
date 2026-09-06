-- Admin dashboard: chart + table views, and an RLS fix for the existing ones
-- ============================================================================
-- All admin_* views run with security_invoker so the caller's RLS applies.
-- Without it a view executes as its owner (postgres) and bypasses RLS —
-- meaning any authenticated user could read platform-wide KPIs. Admins are
-- unaffected (orders_admin_all etc. grant them everything); everyone else is
-- correctly scoped to their own rows.
-- ============================================================================

set local search_path = public, extensions;

-- Fix the three views from 20260905000011 -----------------------------------
alter view public.admin_dashboard_kpis      set (security_invoker = true);
alter view public.admin_top_runners_today   set (security_invoker = true);
alter view public.admin_village_heatmap     set (security_invoker = true);

-- Orders by hour, today (Africa/Lagos), zero-filled 0..23 ---------------------
-- Excludes cancelled/failed so the bars show real demand. revenue_kobo counts
-- delivered only.
create or replace view public.admin_orders_by_hour_today
with (security_invoker = true) as
  select
    h.hour::int                                                          as hour,
    count(o.id)::int                                                     as orders,
    coalesce(sum(o.total_kobo) filter (where o.status = 'delivered'), 0)::bigint as revenue_kobo
  from generate_series(0, 23) as h(hour)
  left join public.orders o
    on extract(hour from (o.placed_at at time zone 'Africa/Lagos'))::int = h.hour
   and (o.placed_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
   and o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'failed_no_runner')
  group by h.hour
  order by h.hour;

grant select on public.admin_orders_by_hour_today to authenticated;

-- Revenue + orders per day, last 7 days incl. today, zero-filled, oldest first -
-- Delivered orders only, bucketed by delivered_at in Africa/Lagos.
create or replace view public.admin_revenue_last_7_days
with (security_invoker = true) as
  select
    d.day::date                              as day,
    coalesce(sum(o.total_kobo), 0)::bigint   as revenue_kobo,
    count(o.id)::int                         as orders
  from generate_series(
         ((now() at time zone 'Africa/Lagos')::date - 6)::timestamp,
         ((now() at time zone 'Africa/Lagos')::date)::timestamp,
         interval '1 day'
       ) as d(day)
  left join public.orders o
    on (o.delivered_at at time zone 'Africa/Lagos')::date = d.day::date
   and o.status = 'delivered'
  group by d.day
  order by d.day;

grant select on public.admin_revenue_last_7_days to authenticated;

-- Recent wallet transactions, flattened for the dashboard table --------------
create or replace view public.admin_recent_transactions
with (security_invoker = true) as
  select
    t.id,
    t.type,
    t.status,
    t.direction,
    t.amount_kobo,
    t.created_at,
    p.display_name  as user_name,
    p.phone         as user_phone,
    o.ref           as order_ref,
    o.id            as order_id
  from public.wallet_transactions t
  join public.profiles p on p.id = t.wallet_id
  left join public.orders o on o.id = t.related_order_id
  order by t.created_at desc
  limit 50;

grant select on public.admin_recent_transactions to authenticated;

-- Recent order events (activity feed), flattened --------------------------------
create or replace view public.admin_recent_activity
with (security_invoker = true) as
  select
    e.id,
    e.type,
    e.created_at,
    e.payload,
    o.id            as order_id,
    o.ref           as order_ref,
    o.status        as order_status,
    o.total_kobo    as order_total_kobo,
    p.display_name  as actor_name
  from public.order_events e
  join public.orders o on o.id = e.order_id
  left join public.profiles p on p.id = e.actor_id
  order by e.created_at desc
  limit 50;

grant select on public.admin_recent_activity to authenticated;
