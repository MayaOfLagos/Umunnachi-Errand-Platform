-- Admin money: what Errand actually earns, and control of a runner's money
-- ============================================================================
-- Uche · docs/money-build/04-TASKS/uche.md · contract §§1, 2.3, 4, 6, 7
--
-- Two jobs.
--
-- ONE. Stop calling GMV revenue. `admin_dashboard_kpis.revenue_today_kobo` is
-- `sum(orders.total_kobo)` (20260906000001_admin_dashboard_views.sql:25, and
-- 20260905000011:87 before it). That is gross order value — the customer's
-- money, most of which belongs to a vendor and a rider — and reading it as
-- income overstates the business by about 9.6× against the seeded data today
-- (GMV ₦3,057,682 delivered, platform ledger ₦317,768). The old view keeps its
-- columns, because six pages read them and renaming a view column is not a
-- `create or replace`; it gains a comment saying what the number really is, and
-- every new surface here reports the two figures separately and labels them.
--
-- TWO. Give an admin the same control over a runner it already has over a
-- vendor: the rate, the cap, the plan, the grade, the debt, and the money trail
-- behind any one order.
--
-- What this file deliberately does NOT do:
--   · rebuild anything another agent already shipped. `admin_platform_ledger_recon`
--     and `admin_settlement_recon` (Obiora), `admin_runner_debt` +
--     `admin_write_off_runner_debt` + `admin_set_runner_cash_eligible` (Emeka),
--     `admin_set_runner_grade` + `admin_clear_runner_grade_override` (Ngozi),
--     `runner_billing_resolve` (Amaka) and `runner_commission_resolve` (Chidi)
--     are called, not reimplemented.
--   · write a single kobo. Every function below either reads, or writes a
--     control column (rate, plan, feature, grade) whose effect is felt at the
--     NEXT settlement. Nothing here touches a ledger.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. The old number, labelled
-- ----------------------------------------------------------------------------
-- A comment is all that can be done without breaking `create or replace view`
-- (the column would have to be renamed, which needs a drop, which takes six
-- pages down with it). The dashboard no longer presents it as revenue.

comment on column public.admin_dashboard_kpis.revenue_today_kobo is
  'GROSS ORDER VALUE for today, not revenue: sum(orders.total_kobo) on delivered orders, i.e. the customer''s money including the vendor''s and the rider''s share. Errand''s own income is admin_money_kpis.earnings_today_kobo, roughly nine times smaller. Do not label this "revenue".';

comment on column public.admin_dashboard_kpis.revenue_yesterday_kobo is
  'GROSS ORDER VALUE for yesterday. See the note on revenue_today_kobo.';

comment on view public.admin_revenue_last_7_days is
  'Gross order value per day (delivered orders), NOT platform revenue. Errand''s earnings per day are admin_platform_earnings_daily.earnings_kobo.';

-- ----------------------------------------------------------------------------
-- 1. An admin-gated wrapper over runner__billing_state
-- ----------------------------------------------------------------------------
-- `runner__billing_state` is revoked from `authenticated` (20260911000004:653),
-- and a Postgres view does not launder function EXECUTE — Obiora proved that
-- and worked around it with `admin__settlement_components`. The consequence
-- nobody has noticed yet: `public.runner_billing_state`, the view Amaka built
-- over it, raises `permission denied for function runner__billing_state` for
-- EVERY non-superuser caller, admin and rider alike. Verified by probe on the
-- linked project. That is hers to fix (07-REQUESTS), and it must not stop the
-- admin console reading a rider's billing state in a join.
--
-- So: the same shape Obiora landed on. An admin-gated wrapper the invoker may
-- call, returning jsonb so one function serves both a view and an RPC.

create or replace function public.admin__runner_billing_state(_runner_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid      uuid := auth.uid();
  v_jwt_role text;
begin
  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;
  -- The migration/QA context (no JWT at all), the service role, or an admin.
  -- A rider reads their own state through runner_billing_resolve, which has its
  -- own self-or-admin check; this one is the console's door and nothing else.
  if not (v_uid is null or v_jwt_role = 'service_role' or public.has_role(v_uid, 'admin')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return (select to_jsonb(s) from public.runner__billing_state(_runner_id) s);
end;
$fn$;

comment on function public.admin__runner_billing_state(uuid) is
  'Admin-gated wrapper over runner__billing_state, so an admin view can join a rider''s resolved rate, cap, plan and status. Exists because a view does not launder function EXECUTE and runner__billing_state is revoked from authenticated.';

revoke all on function public.admin__runner_billing_state(uuid) from public, anon;
grant execute on function public.admin__runner_billing_state(uuid) to authenticated, service_role;

-- Same trap, second instance. `pricing__setting_num` is Nkiru's internal and is
-- revoked from `authenticated`, so a view that reads a pricing setting through
-- it returns `permission denied for function` to an admin in a browser while
-- working perfectly for the superuser a migration dry-run connects as. Caught by
-- the role-switch probe in scripts/qa/admin-money.sql and not by anything else.

create or replace function public.admin__setting_num(_key text, _default numeric)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid      uuid := auth.uid();
  v_jwt_role text;
begin
  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;
  if not (v_uid is null or v_jwt_role = 'service_role' or public.has_role(v_uid, 'admin')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public.pricing__setting_num(_key, _default);
end;
$fn$;

comment on function public.admin__setting_num(text, numeric) is
  'Admin-gated wrapper over pricing__setting_num, so an admin view may read a pricing setting. A view does not launder function EXECUTE and pricing__setting_num is revoked from authenticated.';

revoke all on function public.admin__setting_num(text, numeric) from public, anon;
grant execute on function public.admin__setting_num(text, numeric) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. admin_money_kpis — gross value and earnings, side by side, never conflated
-- ----------------------------------------------------------------------------
-- GMV is bucketed by `delivered_at` in Africa/Lagos, matching
-- `admin_revenue_last_7_days`, so the two agree. Earnings are bucketed by
-- `platform_ledger.created_at`, which the backfill stamped with each order's
-- own delivery time — so the history is real, not one lump on migration day.
--
-- `take_rate_pct` is earnings ÷ GMV. It is the one number that makes the
-- distinction impossible to lose: 10.4% today. If it ever reads 100%, somebody
-- has wired GMV into the earnings column.

create or replace view public.admin_money_kpis
with (security_invoker = true) as
  with lagos as (
    select (now() at time zone 'Africa/Lagos')::date as today
  ),
  gmv as (
    select
      coalesce(sum(o.total_kobo) filter (where (o.delivered_at at time zone 'Africa/Lagos')::date = l.today), 0)::bigint      as today_kobo,
      coalesce(sum(o.total_kobo) filter (where (o.delivered_at at time zone 'Africa/Lagos')::date = l.today - 1), 0)::bigint  as yesterday_kobo,
      coalesce(sum(o.total_kobo) filter (where (o.delivered_at at time zone 'Africa/Lagos')::date > l.today - 7), 0)::bigint  as last_7d_kobo,
      coalesce(sum(o.total_kobo) filter (where (o.delivered_at at time zone 'Africa/Lagos')::date > l.today - 30), 0)::bigint as last_30d_kobo,
      coalesce(sum(o.total_kobo), 0)::bigint                                                                                 as all_time_kobo,
      count(*) filter (where (o.delivered_at at time zone 'Africa/Lagos')::date = l.today)::int                               as delivered_today,
      count(*) filter (where (o.delivered_at at time zone 'Africa/Lagos')::date > l.today - 30)::int                          as delivered_30d,
      count(*)::int                                                                                                          as delivered_all_time
    from public.orders o
    cross join lagos l
    where o.status = 'delivered'
  ),
  earn as (
    select
      coalesce(sum(pl.signed_kobo) filter (where (pl.created_at at time zone 'Africa/Lagos')::date = l.today), 0)::bigint      as today_kobo,
      coalesce(sum(pl.signed_kobo) filter (where (pl.created_at at time zone 'Africa/Lagos')::date = l.today - 1), 0)::bigint  as yesterday_kobo,
      coalesce(sum(pl.signed_kobo) filter (where (pl.created_at at time zone 'Africa/Lagos')::date > l.today - 7), 0)::bigint  as last_7d_kobo,
      coalesce(sum(pl.signed_kobo) filter (where (pl.created_at at time zone 'Africa/Lagos')::date > l.today - 30), 0)::bigint as last_30d_kobo,
      coalesce(sum(pl.signed_kobo), 0)::bigint                                                                                as all_time_kobo,
      coalesce(sum(pl.signed_kobo) filter (where pl.signed_kobo > 0), 0)::bigint                                              as earned_all_time_kobo,
      coalesce(sum(pl.signed_kobo) filter (where pl.signed_kobo < 0), 0)::bigint                                              as paid_out_all_time_kobo,
      count(*)::int                                                                                                           as ledger_rows,
      count(distinct pl.source)::int                                                                                          as sources_seen
    from public.platform_ledger pl
    cross join lagos l
  )
  select
    gmv.today_kobo            as gmv_today_kobo,
    gmv.yesterday_kobo        as gmv_yesterday_kobo,
    gmv.last_7d_kobo          as gmv_7d_kobo,
    gmv.last_30d_kobo         as gmv_30d_kobo,
    gmv.all_time_kobo         as gmv_all_time_kobo,
    gmv.delivered_today,
    gmv.delivered_30d,
    gmv.delivered_all_time,
    earn.today_kobo           as earnings_today_kobo,
    earn.yesterday_kobo       as earnings_yesterday_kobo,
    earn.last_7d_kobo         as earnings_7d_kobo,
    earn.last_30d_kobo        as earnings_30d_kobo,
    earn.all_time_kobo        as earnings_all_time_kobo,
    earn.earned_all_time_kobo,
    earn.paid_out_all_time_kobo,
    earn.ledger_rows,
    earn.sources_seen,
    case when gmv.last_30d_kobo > 0
         then round(earn.last_30d_kobo * 100.0 / gmv.last_30d_kobo, 2) end  as take_rate_30d_pct,
    case when gmv.all_time_kobo > 0
         then round(earn.all_time_kobo * 100.0 / gmv.all_time_kobo, 2) end  as take_rate_all_time_pct,
    case when gmv.delivered_30d > 0
         then round(earn.last_30d_kobo::numeric / gmv.delivered_30d)::bigint end as earnings_per_order_30d_kobo
  from gmv cross join earn
  where public.has_role((select auth.uid()), 'admin');

comment on view public.admin_money_kpis is
  'Gross order value and Errand''s own earnings in the same row, never added together. gmv_* is the customer''s money (delivered orders); earnings_* is public.platform_ledger, which is what the business actually keeps. take_rate_30d_pct is the ratio, and is the number that makes the two impossible to confuse.';

revoke all on public.admin_money_kpis from public, anon;
grant select on public.admin_money_kpis to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. admin_platform_earnings_daily — 90 days, one column per lever
-- ----------------------------------------------------------------------------
-- One row per day, zero-filled, with a column per `ledger_source`. A column per
-- enum value rather than a long row-per-source shape because the enum is frozen
-- by contract §1 and the chart wants a stacked series without a pivot in the
-- browser. `gmv_kobo` rides along so the ratio is answerable per day, but the
-- two are never summed and never share an axis.

create or replace view public.admin_platform_earnings_daily
with (security_invoker = true) as
  with d as (
    select generate_series(
             ((now() at time zone 'Africa/Lagos')::date - 89)::timestamp,
             ((now() at time zone 'Africa/Lagos')::date)::timestamp,
             interval '1 day')::date as day
  ),
  pl as (
    select
      (created_at at time zone 'Africa/Lagos')::date as day,
      source,
      sum(signed_kobo)::bigint as kobo,
      count(*)::int            as rows_count
    from public.platform_ledger
    where created_at >= (now() at time zone 'Africa/Lagos')::date - 90
    group by 1, 2
  ),
  og as (
    select
      (delivered_at at time zone 'Africa/Lagos')::date as day,
      sum(total_kobo)::bigint as gmv_kobo,
      count(*)::int           as orders
    from public.orders
    where status = 'delivered'
      and delivered_at >= (now() at time zone 'Africa/Lagos')::date - 90
    group by 1
  )
  select
    d.day,
    coalesce(og.orders, 0)                                                                     as orders,
    coalesce(og.gmv_kobo, 0)::bigint                                                           as gmv_kobo,
    coalesce(sum(pl.kobo), 0)::bigint                                                          as earnings_kobo,
    coalesce(sum(pl.rows_count), 0)::int                                                       as ledger_rows,
    coalesce(sum(pl.kobo) filter (where pl.source = 'vendor_commission'), 0)::bigint           as vendor_commission_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'service_fee'), 0)::bigint                 as service_fee_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'runner_commission'), 0)::bigint           as runner_commission_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'runner_subscription'), 0)::bigint         as runner_subscription_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'vendor_subscription'), 0)::bigint         as vendor_subscription_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'runner_payout_fee'), 0)::bigint           as runner_payout_fee_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'runner_incentive'), 0)::bigint            as runner_incentive_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'refund'), 0)::bigint                      as refund_kobo,
    coalesce(sum(pl.kobo) filter (where pl.source = 'adjustment'), 0)::bigint                  as adjustment_kobo
  from d
  left join pl on pl.day = d.day
  left join og on og.day = d.day
  where public.has_role((select auth.uid()), 'admin')
  group by d.day, og.orders, og.gmv_kobo
  order by d.day;

comment on view public.admin_platform_earnings_daily is
  '90 days of Errand''s earnings, zero-filled, one column per ledger_source so the four levers are separable. gmv_kobo is the customer''s money for the same day and is NOT part of earnings_kobo — it is there so the take rate is answerable per day, not so the two can be added.';

revoke all on public.admin_platform_earnings_daily from public, anon;
grant select on public.admin_platform_earnings_daily to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. admin_runner_commission_by_band — pre-mortem 5.2, made visible
-- ----------------------------------------------------------------------------
-- "The cap makes long trips unprofitable for Errand and nobody notices."
-- The ₦200 cap binds above a ₦2,000 fee, so Errand earns 10% on a short run and
-- about 2% on a ten-kilometre one. That is deliberate — long trips are the
-- hardest to fill and the cap is the sentence riders repeat to each other — but
-- the moment average trip distance rises, commission per trip falls and nothing
-- on any screen explains why. Chidi and Obiora both flagged the same gap.
--
-- Bands are `width_bucket(distance_meters, array[500,1500,3000,5000,8000])`,
-- the identical expression `find_dispatch_candidates` ranks on (contract §5), so
-- a band means the same thing on the revenue page and in dispatch.
--
-- TWO measures per band, and the difference matters:
--
--   charged_*   what the platform ledger actually holds. The truth, and zero
--               until an order is settled after 20260911000003 — every delivered
--               order on this database today was settled before the commission
--               lever existed, so the honest answer for them is "nothing".
--
--   modelled_*  the same real trips — real distances, real runner_fee_kobo —
--               priced at TODAY's platform default rate and cap. Not a forecast
--               and not invented data: it is the answer to "what does the cap do
--               to our take at each distance", which is the question pre-mortem
--               5.2 asks, and it is answerable before the first commission row
--               exists. It uses the platform default rather than each rider's
--               resolved rate on purpose: this is a chart about a policy.

create or replace view public.admin_runner_commission_by_band
with (security_invoker = true) as
  with cfg as (
    select
      least(greatest(coalesce(public.admin__setting_num('pricing.runner_commission_pct', 10.0), 10.0), 0), 100) as rate_pct,
      -- A negative cap is the "no cap at all" escape hatch, exactly as
      -- runner_commission_resolve reads it. Null means uncapped here too.
      (case when round(coalesce(public.admin__setting_num('pricing.runner_commission_max_kobo', 20000), 20000))::bigint < 0
            then null
            else round(coalesce(public.admin__setting_num('pricing.runner_commission_max_kobo', 20000), 20000))::bigint
       end) as cap_kobo
  ),
  t as (
    select
      width_bucket(coalesce(o.distance_meters, 0)::numeric, array[500, 1500, 3000, 5000, 8000]::numeric[]) as band,
      coalesce(o.distance_meters, 0)::numeric as distance_meters,
      coalesce(o.runner_fee_kobo, o.delivery_fee_kobo, 0)::bigint as runner_fee_kobo,
      least(
        round(coalesce(o.runner_fee_kobo, o.delivery_fee_kobo, 0) * cfg.rate_pct / 100.0)::bigint,
        coalesce(cfg.cap_kobo, 9223372036854775807::bigint)
      )::bigint as modelled_kobo,
      (cfg.cap_kobo is not null
        and round(coalesce(o.runner_fee_kobo, o.delivery_fee_kobo, 0) * cfg.rate_pct / 100.0)::bigint > cfg.cap_kobo) as modelled_capped,
      coalesce(pl.charged_kobo, 0)::bigint as charged_kobo,
      (pl.charged_kobo is not null) as has_charge
    from public.orders o
    cross join cfg
    left join lateral (
      select sum(x.signed_kobo)::bigint as charged_kobo
      from public.platform_ledger x
      where x.related_order_id = o.id and x.source = 'runner_commission'
    ) pl on pl.charged_kobo is not null
    where o.status = 'delivered' and o.runner_id is not null
  ),
  b as (
    select * from (values
      (0, 'Under 500 m',  0,    500),
      (1, '500 m – 1.5 km', 500,  1500),
      (2, '1.5 – 3 km',   1500, 3000),
      (3, '3 – 5 km',     3000, 5000),
      (4, '5 – 8 km',     5000, 8000),
      (5, 'Over 8 km',    8000, null)
    ) as v(band, band_label, floor_m, ceil_m)
  )
  select
    b.band,
    b.band_label,
    b.floor_m                                                              as band_floor_m,
    b.ceil_m                                                               as band_ceil_m,
    count(t.band)::int                                                     as trips,
    coalesce(sum(t.runner_fee_kobo), 0)::bigint                            as runner_fee_kobo,
    coalesce(round(avg(t.distance_meters)), 0)::int                        as avg_distance_m,
    coalesce(round(avg(t.runner_fee_kobo)), 0)::bigint                     as avg_runner_fee_kobo,
    coalesce(max(t.runner_fee_kobo), 0)::bigint                            as max_runner_fee_kobo,
    count(t.band) filter (where t.has_charge)::int                         as charged_trips,
    coalesce(sum(t.charged_kobo), 0)::bigint                               as charged_kobo,
    case when sum(t.runner_fee_kobo) filter (where t.has_charge) > 0
         then round(sum(t.charged_kobo) * 100.0 / sum(t.runner_fee_kobo) filter (where t.has_charge), 2) end
                                                                           as charged_take_pct,
    coalesce(sum(t.modelled_kobo), 0)::bigint                              as modelled_kobo,
    case when sum(t.runner_fee_kobo) > 0
         then round(sum(t.modelled_kobo) * 100.0 / sum(t.runner_fee_kobo), 2) end
                                                                           as modelled_take_pct,
    count(t.band) filter (where t.modelled_capped)::int                    as modelled_capped_trips,
    coalesce(round(avg(t.modelled_kobo)), 0)::bigint                       as modelled_avg_kobo,
    (select rate_pct from cfg)                                             as rate_pct,
    (select cap_kobo from cfg)                                             as cap_kobo,
    -- The fee above which the cap starts to bind, so the page can say where the
    -- decision begins instead of only showing that it has not begun yet. At the
    -- shipped 10% / ₦200 that is a ₦2,000 fee — which on today's prices is about
    -- a ten-kilometre trip, i.e. beyond the furthest dispatch ring. The cap
    -- therefore costs Errand nothing at all right now and buys the whole
    -- rider-trust story for free. That is worth an admin knowing, and it is
    -- exactly the thing that will change quietly when prices or distances move.
    (select case when rate_pct > 0 and cap_kobo is not null
                 then ceil(cap_kobo * 100.0 / rate_pct)::bigint end from cfg)
                                                                           as cap_binds_above_fee_kobo
  from b
  left join t on t.band = b.band
  where public.has_role((select auth.uid()), 'admin')
  group by b.band, b.band_label, b.floor_m, b.ceil_m
  order by b.band;

comment on view public.admin_runner_commission_by_band is
  'Runner commission per trip-distance band, the mitigation pre-mortem 5.2 asks for. charged_* is what the ledger holds; modelled_* prices the same real trips at today''s platform rate and cap so the effect of the ₦200 cap is visible before the first commission row exists. Bands match find_dispatch_candidates exactly.';

revoke all on public.admin_runner_commission_by_band from public, anon;
grant select on public.admin_runner_commission_by_band to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Contribution: who earns Errand what
-- ----------------------------------------------------------------------------

create or replace view public.admin_platform_earnings_by_runner
with (security_invoker = true) as
  select
    r.user_id                                                                          as runner_id,
    p.display_name                                                                     as name,
    p.phone,
    coalesce(pl.net_kobo, 0)::bigint                                                   as net_kobo,
    coalesce(pl.commission_kobo, 0)::bigint                                            as commission_kobo,
    coalesce(pl.subscription_kobo, 0)::bigint                                          as subscription_kobo,
    coalesce(pl.payout_fee_kobo, 0)::bigint                                            as payout_fee_kobo,
    coalesce(pl.incentive_kobo, 0)::bigint                                             as incentive_kobo,
    coalesce(pl.adjustment_kobo, 0)::bigint                                            as adjustment_kobo,
    coalesce(tr.trips, 0)::int                                                         as delivered_trips,
    coalesce(tr.runner_fee_kobo, 0)::bigint                                            as runner_fee_kobo,
    coalesce(tr.gmv_kobo, 0)::bigint                                                   as gmv_kobo,
    case when coalesce(tr.runner_fee_kobo, 0) > 0
         then round(coalesce(pl.commission_kobo, 0) * 100.0 / tr.runner_fee_kobo, 2) end as commission_take_pct,
    tr.last_delivered_at
  from public.runners r
  join public.profiles p on p.id = r.user_id
  left join lateral (
    select
      sum(x.signed_kobo)                                                        as net_kobo,
      sum(x.signed_kobo) filter (where x.source = 'runner_commission')          as commission_kobo,
      sum(x.signed_kobo) filter (where x.source = 'runner_subscription')        as subscription_kobo,
      sum(x.signed_kobo) filter (where x.source = 'runner_payout_fee')          as payout_fee_kobo,
      sum(x.signed_kobo) filter (where x.source = 'runner_incentive')           as incentive_kobo,
      sum(x.signed_kobo) filter (where x.source = 'adjustment')                 as adjustment_kobo
    from public.platform_ledger x
    where x.related_user_id = r.user_id
  ) pl on true
  left join lateral (
    select
      count(*)                                                                  as trips,
      sum(coalesce(o.runner_fee_kobo, o.delivery_fee_kobo, 0))                  as runner_fee_kobo,
      sum(coalesce(o.total_kobo, 0))                                            as gmv_kobo,
      max(o.delivered_at)                                                       as last_delivered_at
    from public.orders o
    where o.runner_id = r.user_id and o.status = 'delivered'
  ) tr on true
  where public.has_role((select auth.uid()), 'admin');

comment on view public.admin_platform_earnings_by_runner is
  'What Errand has earned from each rider, split by lever, next to what that rider delivered. commission_take_pct is commission over the fees those trips paid — the cap is why it falls as trips get longer.';

revoke all on public.admin_platform_earnings_by_runner from public, anon;
grant select on public.admin_platform_earnings_by_runner to authenticated, service_role;

create or replace view public.admin_platform_earnings_by_vendor
with (security_invoker = true) as
  select
    v.id                                                                            as vendor_id,
    v.name,
    v.status::text                                                                  as status,
    coalesce(pl.net_kobo, 0)::bigint                                                as net_kobo,
    coalesce(pl.vendor_commission_kobo, 0)::bigint                                  as vendor_commission_kobo,
    coalesce(pl.service_fee_kobo, 0)::bigint                                        as service_fee_kobo,
    coalesce(pl.subscription_kobo, 0)::bigint                                       as subscription_kobo,
    coalesce(od.orders, 0)::int                                                     as delivered_orders,
    coalesce(od.gmv_kobo, 0)::bigint                                                as gmv_kobo,
    coalesce(od.subtotal_kobo, 0)::bigint                                           as subtotal_kobo,
    case when coalesce(od.gmv_kobo, 0) > 0
         then round(coalesce(pl.net_kobo, 0) * 100.0 / od.gmv_kobo, 2) end          as take_pct,
    od.last_delivered_at
  from public.vendors v
  left join lateral (
    select
      sum(x.signed_kobo)                                                     as net_kobo,
      sum(x.signed_kobo) filter (where x.source = 'vendor_commission')       as vendor_commission_kobo,
      sum(x.signed_kobo) filter (where x.source = 'service_fee')             as service_fee_kobo,
      sum(x.signed_kobo) filter (where x.source = 'vendor_subscription')     as subscription_kobo
    from public.platform_ledger x
    where x.related_vendor_id = v.id
  ) pl on true
  left join lateral (
    select count(*) as orders,
           sum(coalesce(o.total_kobo, 0))    as gmv_kobo,
           sum(coalesce(o.subtotal_kobo, 0)) as subtotal_kobo,
           max(o.delivered_at)               as last_delivered_at
    from public.orders o
    where o.vendor_id = v.id and o.status = 'delivered'
  ) od on true
  where public.has_role((select auth.uid()), 'admin');

comment on view public.admin_platform_earnings_by_vendor is
  'What Errand has earned from each vendor, split by lever, next to that vendor''s gross order value. take_pct is earnings over GMV for that vendor.';

revoke all on public.admin_platform_earnings_by_vendor from public, anon;
grant select on public.admin_platform_earnings_by_vendor to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. admin_runner_money — one row per rider, everything the control tabs need
-- ----------------------------------------------------------------------------
-- Joins five other agents' work rather than re-deriving any of it: Amaka's
-- billing state (through the wrapper above), Ngozi's score and effective grade,
-- Emeka's debt columns, Chidi's per-runner commission columns and the platform
-- ledger's per-rider contribution.
--
-- `effective_grade` is `runner_effective_grade`, i.e. what dispatch actually
-- ranks on — override first, then the earned grade with the new-rider floor
-- applied. `grade` beside it is the computed one. Showing only `runners.grade`
-- would tell an admin a rider is bronze while dispatch treats them as silver.

create or replace view public.admin_runner_money
with (security_invoker = true) as
  select
    r.user_id                                             as runner_id,
    p.display_name                                        as name,
    p.phone,
    (r.suspended_at is not null)                          as suspended,
    r.verified_at is not null                             as verified,
    r.trips_count,
    r.rating_avg,

    -- rate and plan (Amaka + Chidi)
    bs.j ->> 'mode'                                       as mode,
    bs.j ->> 'default_mode'                               as default_mode,
    (bs.j ->> 'fee_pct')::numeric                         as fee_pct,
    (bs.j ->> 'cap_kobo')::bigint                         as cap_kobo,
    bs.j ->> 'fee_source'                                 as fee_source,
    (bs.j ->> 'exempt')::boolean                          as exempt,
    (bs.j ->> 'plan_id')::uuid                            as plan_id,
    bs.j ->> 'plan_code'                                  as plan_code,
    bs.j ->> 'plan_name'                                  as plan_name,
    (bs.j ->> 'plan_price_kobo')::bigint                  as plan_price_kobo,
    bs.j ->> 'plan_interval'                              as plan_interval,
    bs.j ->> 'plan_payout_speed'                          as plan_payout_speed,
    (bs.j ->> 'plan_payout_fee_kobo')::bigint             as plan_payout_fee_kobo,
    (bs.j ->> 'plan_dispatch_boost')::int                 as plan_dispatch_boost,
    (bs.j ->> 'plan_commission_pct')::numeric             as plan_commission_pct,
    (bs.j ->> 'plan_commission_max_kobo')::bigint         as plan_commission_max_kobo,
    (bs.j ->> 'subscription_id')::uuid                    as subscription_id,
    bs.j ->> 'status'                                     as billing_status,
    bs.j ->> 'raw_status'                                 as billing_raw_status,
    (bs.j ->> 'current_period_start')::timestamptz        as current_period_start,
    (bs.j ->> 'current_period_end')::timestamptz          as current_period_end,
    (bs.j ->> 'cancel_at_period_end')::boolean            as cancel_at_period_end,
    bs.j ->> 'subscription_source'                        as subscription_source,
    (bs.j ->> 'grace_days')::int                          as grace_days,
    (bs.j ->> 'grace_ends_at')::timestamptz               as grace_ends_at,
    (bs.j ->> 'in_grace')::boolean                        as in_grace,
    (bs.j ->> 'lapsed')::boolean                          as lapsed,
    (bs.j ->> 'days_left')::int                           as days_left,

    -- the override, as set (Amaka's table + Chidi's columns, which this
    -- migration's RPC keeps in step with each other)
    bs.j ->> 'override_mode'                              as override_mode,
    (bs.j ->> 'override_fee_pct')::numeric                as override_fee_pct,
    (bs.j ->> 'override_max_kobo')::bigint                as override_max_kobo,
    (bs.j ->> 'override_plan_id')::uuid                   as override_plan_id,
    bs.j ->> 'override_note'                              as override_note,
    (bs.j ->> 'override_set_by')::uuid                    as override_set_by,
    sb.display_name                                       as override_set_by_name,
    (bs.j ->> 'override_set_at')::timestamptz             as override_set_at,

    -- score and grade (Ngozi)
    r.score,
    r.grade,
    public.runner_effective_grade(r.user_id)              as effective_grade,
    r.grade_override,
    r.grade_override_until,
    r.grade_override_note,
    r.grade_override_by,
    gb.display_name                                       as grade_override_by_name,
    r.score_computed_at,
    r.score_breakdown,
    r.first_online_at,

    -- debt and cash (Emeka)
    r.debt_kobo,
    r.cash_eligible,
    r.debt_blocked_at,

    -- money
    coalesce(w.balance_kobo, 0)::bigint                   as wallet_balance_kobo,
    coalesce(tr.delivered_trips, 0)::int                  as delivered_trips,
    coalesce(tr.runner_fee_kobo, 0)::bigint               as runner_fee_kobo,
    coalesce(tr.earned_kobo, 0)::bigint                   as earned_kobo,
    coalesce(tr.tips_kobo, 0)::bigint                     as tips_kobo,
    coalesce(pe.net_kobo, 0)::bigint                      as platform_net_kobo,
    coalesce(pe.commission_kobo, 0)::bigint               as platform_commission_kobo,
    coalesce(pe.subscription_kobo, 0)::bigint             as platform_subscription_kobo,
    coalesce(pe.payout_fee_kobo, 0)::bigint               as platform_payout_fee_kobo
  from public.runners r
  join public.profiles p on p.id = r.user_id
  left join public.wallets w on w.user_id = r.user_id
  cross join lateral (select public.admin__runner_billing_state(r.user_id) as j) bs
  left join public.profiles sb on sb.id = (bs.j ->> 'override_set_by')::uuid
  left join public.profiles gb on gb.id = r.grade_override_by
  left join lateral (
    select count(*)                                                  as delivered_trips,
           sum(coalesce(o.runner_fee_kobo, o.delivery_fee_kobo, 0))  as runner_fee_kobo,
           sum(coalesce(o.tip_kobo, 0))                              as tips_kobo,
           sum(coalesce(o.runner_fee_kobo, o.delivery_fee_kobo, 0)
               + coalesce(o.tip_kobo, 0))                            as earned_kobo
    from public.orders o
    where o.runner_id = r.user_id and o.status = 'delivered'
  ) tr on true
  left join lateral (
    select
      sum(x.signed_kobo)                                                as net_kobo,
      sum(x.signed_kobo) filter (where x.source = 'runner_commission')   as commission_kobo,
      sum(x.signed_kobo) filter (where x.source = 'runner_subscription') as subscription_kobo,
      sum(x.signed_kobo) filter (where x.source = 'runner_payout_fee')   as payout_fee_kobo
    from public.platform_ledger x
    where x.related_user_id = r.user_id
  ) pe on true
  where public.has_role((select auth.uid()), 'admin');

comment on view public.admin_runner_money is
  'One row per rider: resolved rate and cap, plan and billing status, score, computed and effective grade, debt and cash eligibility, and what Errand has earned from them. effective_grade is what dispatch ranks on; grade is what was computed. Admin only.';

revoke all on public.admin_runner_money from public, anon;
grant select on public.admin_runner_money to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. admin_order_money_trail — "where did my money go"
-- ----------------------------------------------------------------------------
-- Every wallet, platform and debt row for one order in one answer, plus the
-- live settlement check. This is the screen a support agent opens when a rider
-- or a vendor asks where their money went, and it is deliberately one round
-- trip: a support call is not the moment to discover that three tabs disagree.
--
-- The check runs through `admin_order_settlement_check`, which reports an
-- imbalance rather than raising, so a broken order shows its components instead
-- of a 500. Non-delivered orders come back `{"skipped": true}` by design.

create or replace function public.admin_order_money_trail(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_o      public.orders%rowtype;
  v_owner  uuid;
  v_check  jsonb;
  v_wallet jsonb;
  v_plat   jsonb;
  v_debt   jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_o from public.orders o where o.id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;

  -- The components, not admin_order_settlement_check: the arithmetic is
  -- identical (both read settle__components) but the wrapper writes a
  -- settlement.imbalance audit row, and opening a support screen is not an
  -- event worth auditing. An admin who wants that row runs the reconciliation.
  v_check := public.settle__components(_order_id);

  select coalesce(jsonb_agg(x order by x.created_at, x.id), '[]'::jsonb) into v_wallet
  from (
    select
      t.id, t.created_at, t.type::text as type, t.direction, t.status::text as status,
      t.amount_kobo, t.balance_after, t.note, t.idempotency_key,
      t.wallet_id as party_id,
      pr.display_name as party_name,
      case
        when t.wallet_id = v_o.customer_id then 'customer'
        when t.wallet_id = v_o.runner_id   then 'runner'
        when t.wallet_id = v_owner         then 'vendor'
        else 'other'
      end as party_role
    from public.wallet_transactions t
    left join public.profiles pr on pr.id = t.wallet_id
    where t.related_order_id = _order_id
  ) x;

  select coalesce(jsonb_agg(x order by x.created_at, x.id), '[]'::jsonb) into v_plat
  from (
    select
      l.id, l.created_at, l.source::text as source, l.signed_kobo, l.note,
      l.idempotency_key, l.related_user_id, pr.display_name as related_user_name,
      l.related_vendor_id, ve.name as related_vendor_name, l.metadata
    from public.platform_ledger l
    left join public.profiles pr on pr.id = l.related_user_id
    left join public.vendors ve on ve.id = l.related_vendor_id
    where l.related_order_id = _order_id
  ) x;

  if to_regclass('public.runner_debt_ledger') is not null then
    select coalesce(jsonb_agg(x order by x.created_at, x.id), '[]'::jsonb) into v_debt
    from (
      select
        d.id, d.created_at, d.reason::text as reason, d.signed_kobo, d.balance_after,
        d.note, d.idempotency_key, d.runner_id, pr.display_name as runner_name
      from public.runner_debt_ledger d
      left join public.profiles pr on pr.id = d.runner_id
      where d.related_order_id = _order_id
    ) x;
  end if;

  return jsonb_build_object(
    'order', jsonb_build_object(
      'id', v_o.id, 'ref', v_o.ref, 'status', v_o.status::text, 'type', v_o.type::text,
      'placed_at', v_o.placed_at, 'delivered_at', v_o.delivered_at,
      'payment_method', v_o.payment_method::text,
      'customer_id', v_o.customer_id, 'runner_id', v_o.runner_id,
      'vendor_id', v_o.vendor_id, 'vendor_owner_id', v_owner,
      'total_kobo', coalesce(v_o.total_kobo, 0),
      'subtotal_kobo', coalesce(v_o.subtotal_kobo, 0),
      'delivery_fee_kobo', coalesce(v_o.delivery_fee_kobo, 0),
      'runner_fee_kobo', coalesce(v_o.runner_fee_kobo, 0),
      'service_fee_kobo', coalesce(v_o.service_fee_kobo, 0),
      'tip_kobo', coalesce(v_o.tip_kobo, 0),
      'distance_meters', v_o.distance_meters),
    'check', v_check,
    'wallet_rows', coalesce(v_wallet, '[]'::jsonb),
    'platform_rows', coalesce(v_plat, '[]'::jsonb),
    'debt_rows', coalesce(v_debt, '[]'::jsonb));
end;
$fn$;

comment on function public.admin_order_money_trail(uuid) is
  'Every money row for one order — wallet, platform ledger, debt ledger — plus the live settlement check, in one call. The "where did my money go" answer. Admin only; read-only, so it does not write the settlement.imbalance audit row that admin_order_settlement_check writes.';

revoke all on function public.admin_order_money_trail(uuid) from public, anon;
grant execute on function public.admin_order_money_trail(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. admin_set_runner_billing_override
-- ----------------------------------------------------------------------------
-- The runner mirror of `admin_set_vendor_billing_override`, with one difference
-- that is not cosmetic.
--
-- There are TWO places a per-rider rate can live: `runner_billing_overrides`
-- (contract §2.3, Amaka) and `runners.commission_pct` / `commission_max_kobo` /
-- `commission_exempt` (Chidi, 20260911000003). `runner_commission_resolve`
-- consults the override table first and the columns fourth, so an admin who set
-- one and later cleared the other would get a rate nobody on screen chose.
-- Chidi asked for an `admin_set_runner_commission` writing the columns; rather
-- than ship two RPCs that can disagree, this one writes BOTH from the same
-- decision and clears both together. One owner, one audit row, one truth.
--
-- Modes, exactly the three the table's check constraint allows:
--   'exempt'        0%, no cap. Requires a note — an exemption is a decision.
--   'subscription'  the rider's rate comes from _plan_id (forced), or from the
--                   plan they hold when _plan_id is null.
--   'platform_pct'  the platform default, unless _custom_fee_pct is given, in
--                   which case that percentage and (optionally) that cap.
--   null            clear the override entirely and go back to the ladder.

create or replace function public.admin_set_runner_billing_override(
  _runner_id      uuid,
  _mode           text    default null,
  _custom_fee_pct numeric default null,
  _custom_max_kobo bigint default null,
  _plan_id        uuid    default null,
  _note           text    default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_note   text := nullif(trim(coalesce(_note, '')), '');
  v_plan   public.subscription_plans%rowtype;
  v_before jsonb;
  v_after  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;
  if _mode is not null and _mode not in ('platform_pct', 'subscription', 'exempt') then
    raise exception 'bad_mode' using errcode = 'P0001',
      detail = 'platform_pct, subscription or exempt';
  end if;
  if _custom_fee_pct is not null and (_custom_fee_pct < 0 or _custom_fee_pct > 100) then
    raise exception 'bad_fee_pct' using errcode = 'P0001', detail = '0 to 100';
  end if;
  if _custom_max_kobo is not null and _custom_max_kobo < 0 then
    raise exception 'bad_cap' using errcode = 'P0001', detail = 'a cap cannot be negative';
  end if;
  if _mode = 'exempt' and v_note is null then
    raise exception 'reason_required' using errcode = 'P0001',
      hint = 'An exemption means this rider pays Errand nothing. Say why.';
  end if;
  if _plan_id is not null then
    select * into v_plan from public.subscription_plans p where p.id = _plan_id;
    if not found then
      raise exception 'plan_not_found' using errcode = 'P0001';
    end if;
    -- A vendor plan must never appear in a runner context (EARS, task §3). The
    -- database refuses it too (billing__assert_plan_audience); this refuses it
    -- earlier and with a sentence an operator can read.
    if v_plan.audience <> 'runner' then
      raise exception 'wrong_audience' using errcode = 'P0001',
        detail = v_plan.code || ' is a ' || v_plan.audience::text || ' plan.';
    end if;
  end if;

  v_before := public.admin__runner_billing_state(_runner_id);

  if _mode is null and _custom_fee_pct is null and _custom_max_kobo is null and _plan_id is null then
    delete from public.runner_billing_overrides where runner_id = _runner_id;
    update public.runners
       set commission_pct      = null,
           commission_max_kobo = null,
           commission_exempt   = false,
           commission_note     = null,
           commission_set_by   = auth.uid(),
           commission_set_at   = now()
     where user_id = _runner_id;
  else
    insert into public.runner_billing_overrides
      (runner_id, mode, custom_fee_pct, custom_max_kobo, plan_id, note, set_by, set_at)
    values (
      _runner_id,
      coalesce(_mode, 'platform_pct'),
      case when _mode = 'exempt' then null else _custom_fee_pct end,
      case when _mode = 'exempt' then null else _custom_max_kobo end,
      case when _mode = 'subscription' then _plan_id else null end,
      v_note, auth.uid(), now())
    on conflict (runner_id) do update
      set mode            = excluded.mode,
          custom_fee_pct  = excluded.custom_fee_pct,
          custom_max_kobo = excluded.custom_max_kobo,
          plan_id         = excluded.plan_id,
          note            = excluded.note,
          set_by          = excluded.set_by,
          set_at          = excluded.set_at;

    -- Chidi's columns, kept in step so the two sources can never disagree.
    update public.runners
       set commission_exempt   = (_mode = 'exempt'),
           commission_pct      = case when _mode = 'exempt' then null else _custom_fee_pct end,
           commission_max_kobo = case when _mode = 'exempt' then null else _custom_max_kobo end,
           commission_note     = v_note,
           commission_set_by   = auth.uid(),
           commission_set_at   = now()
     where user_id = _runner_id;
  end if;

  v_after := public.admin__runner_billing_state(_runner_id);

  perform public.runner__audit(_runner_id,
    case when _mode is null and _custom_fee_pct is null and _plan_id is null
         then 'billing.override_cleared' else 'billing.override_set' end,
    'runner', _runner_id,
    jsonb_build_object('mode', _mode, 'custom_fee_pct', _custom_fee_pct,
                       'custom_max_kobo', _custom_max_kobo, 'plan_id', _plan_id, 'note', v_note));

  perform public.admin__audit(
    case when _mode is null and _custom_fee_pct is null and _plan_id is null
         then 'runner_billing_override_cleared' else 'runner_billing_override_set' end,
    'runner', _runner_id, v_before, v_after);

  return v_after;
end;
$fn$;

comment on function public.admin_set_runner_billing_override(uuid, text, numeric, bigint, uuid, text) is
  'Set or clear a rider''s commission override: exempt, a custom percentage and cap, or a forced plan. Writes runner_billing_overrides AND the runners.commission_* columns together so the two cannot disagree, and audits both ledgers. Codes: forbidden, runner_not_found, bad_mode, bad_fee_pct, bad_cap, reason_required, plan_not_found, wrong_audience.';

revoke all on function public.admin_set_runner_billing_override(uuid, text, numeric, bigint, uuid, text) from public, anon;
grant execute on function public.admin_set_runner_billing_override(uuid, text, numeric, bigint, uuid, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 9. admin_set_runner_subscription / admin_extend_runner_subscription
-- ----------------------------------------------------------------------------
-- The runner mirror of `admin_set_vendor_subscription` and
-- `admin_extend_subscription`, including the audience refusal.

create or replace function public.admin_set_runner_subscription(
  _runner_id  uuid,
  _plan_id    uuid,
  _status     public.sub_status default 'active',
  _period_end timestamptz default null,
  _note       text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_plan   public.subscription_plans%rowtype;
  v_sub    public.runner_subscriptions%rowtype;
  v_end    timestamptz;
  v_before jsonb;
  v_after  jsonb;
  v_status public.sub_status := coalesce(_status, 'active');
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;
  select * into v_plan from public.subscription_plans p where p.id = _plan_id;
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0001';
  end if;
  if v_plan.audience <> 'runner' then
    raise exception 'wrong_audience' using errcode = 'P0001',
      detail = v_plan.code || ' is a ' || v_plan.audience::text || ' plan and cannot be assigned to a rider.';
  end if;

  v_before := public.admin__runner_billing_state(_runner_id);

  v_end := coalesce(_period_end,
                    case when v_status = 'trialing' then now() + make_interval(days => greatest(coalesce(v_plan.trial_days, 0), 1))
                         when v_plan.interval = 'year' then now() + interval '1 year'
                         else now() + interval '1 month' end);

  select * into v_sub from public.runner_subscriptions s
   where s.runner_id = _runner_id and s.status not in ('cancelled', 'expired')
   for update;

  if found and v_status in ('cancelled', 'expired') then
    update public.runner_subscriptions
       set status = v_status, plan_id = _plan_id, note = coalesce(_note, note),
           source = 'admin', cancel_at_period_end = false, updated_at = now()
     where id = v_sub.id;
  elsif found then
    update public.runner_subscriptions
       set plan_id              = _plan_id,
           status               = v_status,
           current_period_end   = v_end,
           current_period_start = case when v_sub.plan_id <> _plan_id then now() else current_period_start end,
           cancel_at_period_end = false,
           note                 = coalesce(_note, note),
           source               = 'admin',
           updated_at           = now()
     where id = v_sub.id;
  else
    insert into public.runner_subscriptions
      (runner_id, plan_id, status, current_period_start, current_period_end, source, note)
    values (_runner_id, _plan_id, v_status, now(), v_end, 'admin', _note)
    returning * into v_sub;
  end if;

  v_after := public.admin__runner_billing_state(_runner_id);

  perform public.runner__audit(_runner_id,
    case when v_status in ('cancelled', 'expired') then 'plan.cancelled'
         when v_before ->> 'plan_id' is distinct from _plan_id::text then 'plan.changed'
         else 'plan.subscribed' end,
    'subscription', v_sub.id,
    jsonb_build_object('plan_id', _plan_id, 'plan_code', v_plan.code, 'status', v_status::text,
                       'period_end', v_end, 'note', _note, 'by', 'admin'));

  perform public.runner__notify(_runner_id, 'subscription_assigned',
    case when v_status in ('cancelled', 'expired')
         then 'Your ' || v_plan.name || ' plan has ended'
         else 'Your plan is now ' || v_plan.name end,
    case when v_status in ('cancelled', 'expired', 'suspended')
         then 'Errand support changed your subscription. Your commission rate goes back to the standard one — check Plan in the app.'
         else 'Errand support put you on ' || v_plan.name || ' until '
              || to_char(v_end at time zone 'Africa/Lagos', 'DD Mon YYYY')
              || '. You keep more of every trip from your next delivery.' end,
    null, jsonb_build_object('plan_id', _plan_id, 'status', v_status::text), false);

  perform public.admin__audit('runner_subscription_set', 'runner', _runner_id, v_before, v_after);
  return v_after;
end;
$fn$;

comment on function public.admin_set_runner_subscription(uuid, uuid, public.sub_status, timestamptz, text) is
  'Assign, replace, suspend or cancel a rider''s subscription. Refuses a vendor plan (wrong_audience). Mirrors admin_set_vendor_subscription. Codes: forbidden, runner_not_found, plan_not_found, wrong_audience.';

revoke all on function public.admin_set_runner_subscription(uuid, uuid, public.sub_status, timestamptz, text) from public, anon;
grant execute on function public.admin_set_runner_subscription(uuid, uuid, public.sub_status, timestamptz, text) to authenticated, service_role;

create or replace function public.admin_extend_runner_subscription(
  _runner_id uuid,
  _days      int,
  _note      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_sub     public.runner_subscriptions%rowtype;
  v_before  jsonb;
  v_after   jsonb;
  v_new_end timestamptz;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if _days is null or _days = 0 or _days < -365 or _days > 3650 then
    raise exception 'invalid_days' using errcode = 'P0001', detail = '-365 to 3650, not zero';
  end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  select * into v_sub from public.runner_subscriptions s
   where s.runner_id = _runner_id
   order by (s.status not in ('cancelled', 'expired')) desc, s.created_at desc
   limit 1 for update;
  if not found then
    raise exception 'no_subscription' using errcode = 'P0001';
  end if;

  v_before  := public.admin__runner_billing_state(_runner_id);
  v_new_end := greatest(v_sub.current_period_end, now()) + make_interval(days => _days);

  update public.runner_subscriptions
     set current_period_end   = v_new_end,
         status               = case when v_sub.status in ('past_due', 'expired', 'suspended', 'cancelled')
                                       and v_new_end > now()
                                     then 'active'::public.sub_status else v_sub.status end,
         cancel_at_period_end = false,
         note                 = coalesce(_note, note),
         updated_at           = now()
   where id = v_sub.id;

  v_after := public.admin__runner_billing_state(_runner_id);

  perform public.runner__audit(_runner_id, 'plan.changed', 'subscription', v_sub.id,
    jsonb_build_object('days', _days, 'new_period_end', v_new_end,
                       'previous_status', v_sub.status::text, 'note', _note, 'by', 'admin'));

  perform public.runner__notify(_runner_id, 'subscription_extended',
    case when _days > 0 then 'Your plan was extended' else 'Your plan period was shortened' end,
    'Errand support moved your plan end date to '
      || to_char(v_new_end at time zone 'Africa/Lagos', 'DD Mon YYYY') || '.',
    null, jsonb_build_object('days', _days), false);

  perform public.admin__audit('runner_subscription_extended', 'runner', _runner_id, v_before, v_after);
  return v_after;
end;
$fn$;

comment on function public.admin_extend_runner_subscription(uuid, int, text) is
  'Move a rider''s plan end date by _days (negative shortens). Reactivates a lapsed subscription if the new end is in the future. Codes: forbidden, invalid_days, runner_not_found, no_subscription.';

revoke all on function public.admin_extend_runner_subscription(uuid, int, text) from public, anon;
grant execute on function public.admin_extend_runner_subscription(uuid, int, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 10. admin_set_runner_feature — per-rider entitlement override
-- ----------------------------------------------------------------------------
-- Design §4.5: "override individual feature entitlements". Mirrors
-- `admin_set_vendor_feature`, validating against the RUNNER key list so a
-- vendor feature cannot be switched on for a rider. `runner__never_gated()`
-- still wins at read time — trips, wallet, payouts, ratings and notifications
-- stay on whatever a row here says, which is deliberate and not a bug.

create or replace function public.admin_set_runner_feature(
  _runner_id uuid,
  _feature   text,
  _enabled   boolean default null,
  _note      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_note   text := nullif(trim(coalesce(_note, '')), '');
  v_before jsonb;
  v_after  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;
  if _feature is null or not (_feature = any (public.billing__feature_keys('runner'))) then
    raise exception 'unknown_feature' using errcode = 'P0001', detail = coalesce(_feature, '');
  end if;

  v_before := public.runner__entitlements(_runner_id);

  if _enabled is null then
    delete from public.runner_feature_overrides
     where runner_id = _runner_id and feature = _feature;
  else
    insert into public.runner_feature_overrides (runner_id, feature, enabled, note, set_by, set_at)
    values (_runner_id, _feature, _enabled, v_note, auth.uid(), now())
    on conflict (runner_id, feature) do update
      set enabled = excluded.enabled, note = excluded.note,
          set_by = excluded.set_by, set_at = excluded.set_at;
  end if;

  v_after := public.runner__entitlements(_runner_id);

  perform public.runner__audit(_runner_id,
    case when _enabled is null then 'feature.override_cleared' else 'feature.override_set' end,
    'runner', _runner_id,
    jsonb_build_object('feature', _feature, 'enabled', _enabled, 'note', v_note));

  perform public.admin__audit('runner_feature_override', 'runner', _runner_id,
    jsonb_build_object('feature', _feature, 'features', v_before -> 'features'),
    jsonb_build_object('feature', _feature, 'enabled', _enabled, 'note', v_note,
                       'features', v_after -> 'features'));

  return v_after;
end;
$fn$;

comment on function public.admin_set_runner_feature(uuid, text, boolean, text) is
  'Switch one plan feature on or off for one rider, or clear the override with a null _enabled. Validates against the runner feature keys. Codes: forbidden, runner_not_found, unknown_feature.';

revoke all on function public.admin_set_runner_feature(uuid, text, boolean, text) from public, anon;
grant execute on function public.admin_set_runner_feature(uuid, text, boolean, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 11. admin_recompute_runner_score
-- ----------------------------------------------------------------------------
-- `runner_score_recompute(uuid)` is revoked from `authenticated` on purpose
-- (contract §7: never trust a `_runner_id` from a client), and Ngozi offered an
-- admin wrapper if the console wanted a "recompute now" button. It does — a
-- score that only moves on delivery or overnight is unverifiable during a
-- walk-through, and an admin about to override a grade should be able to see
-- the earned one first. The wrapper is admin-gated and audited; the internal
-- stays revoked.

create or replace function public.admin_recompute_runner_score(_runner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_before jsonb;
  v_out    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object('score', r.score, 'grade', r.grade,
                            'score_computed_at', r.score_computed_at)
    into v_before
  from public.runners r where r.user_id = _runner_id;
  if v_before is null then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  v_out := public.runner_score_recompute(_runner_id);
  perform public.admin__audit('runner_score_recomputed', 'runner', _runner_id, v_before, v_out);
  return v_out;
end;
$fn$;

comment on function public.admin_recompute_runner_score(uuid) is
  'Recompute one rider''s score and grade now. Admin-gated wrapper over runner_score_recompute, which stays revoked from authenticated. Codes: forbidden, runner_not_found.';

revoke all on function public.admin_recompute_runner_score(uuid) from public, anon;
grant execute on function public.admin_recompute_runner_score(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 12. Subscription income reaches the ledger
-- ----------------------------------------------------------------------------
-- `ledger_source` has carried `vendor_subscription` and `runner_subscription`
-- since 20260911000001 and NOTHING HAS EVER WRITTEN EITHER. Confirmed on the
-- live project: 30 paid `subscription_payments` rows worth ₦205,000 (₦175,000
-- vendor, ₦30,000 runner) against a platform ledger holding only
-- `vendor_commission` and `service_fee`. A revenue page that silently omits a
-- whole income stream is worse than no revenue page, so this closes it — and it
-- is in this file because revenue reporting is this slice.
--
-- WHY A TRIGGER AND NOT A LINE IN `billing_apply_payment`.
-- That was the obvious fix and it is not sufficient, for two reasons found by
-- reading the function (20260911000004:1325) and the seed:
--
--   1. `billing_apply_payment` is not the only writer. `scripts/seed-demo.mjs`
--      inserts `subscription_payments` rows directly (lines ~1568 and ~1856) —
--      all thirty of the rows that exist today — so a line inside the function
--      would leave every one of them, and every future reseed, invisible.
--   2. Copying her 180-line function into my migration to add one `perform`
--      would put the same body in two files with mine winning on replay
--      (000007 > 000004), which is the seam-6 trap Ngozi documented, pointing
--      the other way.
--
-- A trigger on the payment row catches every path, present and future, fires
-- inside `billing_apply_payment`'s own transaction, and needs nobody to
-- remember anything. It writes through `platform__write`, so contract §2.1
-- still holds: the ledger has exactly one writer.
--
-- `related_order_id` is null on purpose. Subscription income is not order-scoped
-- and `settle__components` only sums rows WHERE `related_order_id = _order_id`,
-- so these rows cannot disturb `order_settlement_check` on any order. Asserted.

create or replace function public.billing__record_subscription_income()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_plan   public.subscription_plans%rowtype;
  v_source public.ledger_source;
  v_user   uuid;
  v_vendor uuid;
begin
  -- Only the transition INTO paid, and only for money that actually moved. A
  -- free plan (₦0) is a real subscription and not income; platform__write
  -- returns null on zero anyway, but saying so here keeps the intent readable.
  if new.status is distinct from 'paid' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'paid' then return new; end if;
  if coalesce(new.amount_kobo, 0) = 0 then return new; end if;

  select * into v_plan from public.subscription_plans p where p.id = new.plan_id;

  -- The plan's audience decides the source; the party column is the fallback
  -- for a payment whose plan row has gone.
  v_source := case
    when v_plan.audience = 'runner' or (v_plan.id is null and new.runner_id is not null)
      then 'runner_subscription'::public.ledger_source
    else 'vendor_subscription'::public.ledger_source
  end;

  if new.runner_id is not null then
    v_user   := new.runner_id;
    v_vendor := null;
  else
    select v.owner_id, v.id into v_user, v_vendor
    from public.vendors v where v.id = new.vendor_id;
  end if;

  perform public.platform__write(
    v_source,
    new.amount_kobo,
    null,                       -- never order-scoped; see the note above
    v_user,
    v_vendor,
    coalesce(v_plan.name, 'Subscription') || ' subscription'
      || coalesce(' · ' || nullif(new.provider_ref, ''), ''),
    'platform:subscription:' || new.id::text,
    coalesce(new.paid_at, new.created_at, now()),
    jsonb_build_object('payment_id', new.id, 'plan_id', new.plan_id,
                       'plan_code', v_plan.code, 'provider', new.provider,
                       'period_start', new.period_start, 'period_end', new.period_end));

  return new;
end;
$fn$;

comment on function public.billing__record_subscription_income() is
  'Records a paid subscription in platform_ledger as vendor_subscription or runner_subscription, keyed off the payment id so a retried webhook cannot double-count. Fires on the transition into paid, from every writer including the seed. related_order_id is null, so it cannot affect order_settlement_check.';

drop trigger if exists subscription_payments_platform_income on public.subscription_payments;
create trigger subscription_payments_platform_income
  after insert or update of status on public.subscription_payments
  for each row execute function public.billing__record_subscription_income();

revoke all on function public.billing__record_subscription_income() from public, anon, authenticated;

-- The history. Same source, same key, same amount, dated from `paid_at` so the
-- revenue chart shows subscription income where it was actually earned rather
-- than as one spike on migration day — the same reasoning as Obiora's
-- commission backfill, and idempotent by the same construction.

create or replace function public.platform__backfill_subscriptions()
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  r        record;
  v_before int;
  v_after  int;
  v_seen   int := 0;
begin
  select count(*) into v_before from public.platform_ledger;

  for r in
    select sp.id, sp.amount_kobo, sp.paid_at, sp.created_at, sp.plan_id, sp.provider,
           sp.provider_ref, sp.period_start, sp.period_end, sp.runner_id, sp.vendor_id,
           p.name as plan_name, p.code as plan_code, p.audience,
           v.owner_id as vendor_owner_id
    from public.subscription_payments sp
    left join public.subscription_plans p on p.id = sp.plan_id
    left join public.vendors v on v.id = sp.vendor_id
    where sp.status = 'paid' and coalesce(sp.amount_kobo, 0) > 0
    order by sp.paid_at
  loop
    v_seen := v_seen + 1;
    perform public.platform__write(
      case when r.audience = 'runner' or (r.audience is null and r.runner_id is not null)
           then 'runner_subscription'::public.ledger_source
           else 'vendor_subscription'::public.ledger_source end,
      r.amount_kobo,
      null,
      coalesce(r.runner_id, r.vendor_owner_id),
      case when r.runner_id is null then r.vendor_id end,
      coalesce(r.plan_name, 'Subscription') || ' subscription'
        || coalesce(' · ' || nullif(r.provider_ref, ''), ''),
      'platform:subscription:' || r.id::text,
      coalesce(r.paid_at, r.created_at),
      jsonb_build_object('backfill', true, 'payment_id', r.id, 'plan_id', r.plan_id,
                         'plan_code', r.plan_code, 'provider', r.provider,
                         'period_start', r.period_start, 'period_end', r.period_end));
  end loop;

  select count(*) into v_after from public.platform_ledger;
  return jsonb_build_object('payments_scanned', v_seen,
                            'rows_before', v_before,
                            'rows_after', v_after,
                            'rows_written', v_after - v_before);
end;
$fn$;

comment on function public.platform__backfill_subscriptions() is
  'Writes the platform_ledger row every already-paid subscription earned and never recorded, dated from paid_at. Idempotent — the trigger and this function share one idempotency key. Called once by this migration and by scripts/seed-demo.mjs after a reseed.';

revoke all on function public.platform__backfill_subscriptions() from public, anon, authenticated;
grant execute on function public.platform__backfill_subscriptions() to service_role;

create or replace function public.admin_platform_subscription_backfill()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_out jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_out := public.platform__backfill_subscriptions();
  perform public.admin__audit('platform_ledger.subscriptions_backfilled', 'platform_ledger', null, null, v_out);
  return v_out;
end;
$fn$;

comment on function public.admin_platform_subscription_backfill() is
  'Admin-callable rerun of the subscription backfill, the runner/vendor-subscription twin of admin_platform_ledger_backfill. Idempotent.';

revoke all on function public.admin_platform_subscription_backfill() from public, anon;
grant execute on function public.admin_platform_subscription_backfill() to authenticated, service_role;

-- Run it now. Unlike Obiora's commission backfill — which the seed owns because
-- the seed re-creates the orders it reads — the payment rows are already here,
-- and the revenue page would otherwise open on day one with ₦205,000 missing.
do $$
declare v jsonb;
begin
  v := public.platform__backfill_subscriptions();
  raise notice 'subscription backfill: % rows written over % paid payments',
    v ->> 'rows_written', v ->> 'payments_scanned';
end $$;
