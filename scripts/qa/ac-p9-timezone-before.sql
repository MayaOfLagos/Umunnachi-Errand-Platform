-- Admin-control P9 and P10: what the timezone-shaped figures are before.
--
--   node scripts/qa/migration-dry-run.mjs \
--     scripts/qa/ac-p9-timezone-before.sql \
--     supabase/migrations/20260918000035_one_timezone_and_earnings_that_count_a_cancel.sql \
--     scripts/qa/ac-p9-timezone.test.sql
--
-- Read-only: temp tables only.

create temp table p9_before_earn (runner_id uuid primary key, res jsonb) on commit drop;
insert into p9_before_earn select r.user_id, public.runner_earnings_summary(r.user_id) from public.runners r;

create temp table p9_before_market (d date primary key, name text) on commit drop;
insert into p9_before_market
select d::date, public.market_day(d::date)
from generate_series(current_date - 10, current_date + 10, interval '1 day') d;

create temp table p9_before_views (k text primary key, v jsonb) on commit drop;
insert into p9_before_views
select 'admin_money_kpis', (select to_jsonb(x) from public.admin_money_kpis x)
union all select 'admin_platform_earnings_daily',
  (select jsonb_agg(to_jsonb(x) order by x.day desc) from (select * from public.admin_platform_earnings_daily limit 10) x)
union all select 'admin_revenue_last_7_days', (select jsonb_agg(to_jsonb(x)) from public.admin_revenue_last_7_days x)
union all select 'runner_wallet_summary', (select jsonb_agg(to_jsonb(x) order by x.runner_id) from public.runner_wallet_summary x)
union all select 'vendor_wallet_summary', (select jsonb_agg(to_jsonb(x) order by x.vendor_id) from public.vendor_wallet_summary x)
union all select 'vendor_dashboard_today', (select jsonb_agg(to_jsonb(x) order by x.vendor_id) from public.vendor_dashboard_today x)
union all select 'runner_today', (select jsonb_agg(to_jsonb(x) order by x.runner_id) from public.runner_today x)
union all select 'admin_orders_by_hour_today', (select jsonb_agg(to_jsonb(x)) from public.admin_orders_by_hour_today x)
union all select 'admin_runner_fleet', (select jsonb_agg(to_jsonb(x) order by x.user_id) from public.admin_runner_fleet x)
union all select 'admin_runner_directory', (select jsonb_agg(to_jsonb(x) order by x.user_id) from public.admin_runner_directory x)
union all select 'vendor_revenue_last_7_days', (select jsonb_agg(to_jsonb(x)) from public.vendor_revenue_last_7_days x)
union all select 'runner_trips', (select jsonb_agg(to_jsonb(x) order by x.order_id) from (select * from public.runner_trips limit 50) x);
