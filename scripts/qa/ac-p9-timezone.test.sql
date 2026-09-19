-- Admin-control P9 and P10: one timezone, one epoch, and earnings that count a
-- cancelled order's trip pay.
--
--   node scripts/qa/migration-dry-run.mjs \
--     scripts/qa/ac-p9-timezone-before.sql \
--     supabase/migrations/20260918000035_one_timezone_and_earnings_that_count_a_cancel.sql \
--     scripts/qa/ac-p9-timezone.test.sql
--
-- Moves hours.timezone as the QA admin and rolls it back.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

create temp table p9_out (n int, check_name text, ok boolean, detail text) on commit drop;
grant select, insert on p9_out to authenticated;

-- ---------------------------------------------------------------------------
-- A. Nothing moved while the setting says Africa/Lagos.
-- ---------------------------------------------------------------------------

insert into p9_out select 1, 'hours__timezone() is the live setting', public.hours__timezone() = 'Africa/Lagos', public.hours__timezone();

insert into p9_out
select 2, 'no function or view hard-codes the timezone any more', count(*) = 0,
       coalesce(string_agg(name, ', '), 'none')
from (
  select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname <> 'hours__timezone'
     and pg_get_functiondef(p.oid) like '%Africa/Lagos%'
     and pg_get_functiondef(p.oid) not like '%hours.timezone%'
  union all
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm') and pg_get_viewdef(c.oid, true) like '%Africa/Lagos%'
) x;

insert into p9_out
select 3, 'every timezone-shaped view reads exactly as before',
       count(*) filter (where not same) = 0,
       coalesce(string_agg(k, ', ') filter (where not same), 'all ' || count(*)::text || ' identical')
from (
  select b.k, b.v is not distinct from (case b.k
    when 'admin_money_kpis' then (select to_jsonb(x) from public.admin_money_kpis x)
    when 'admin_platform_earnings_daily' then (select jsonb_agg(to_jsonb(x) order by x.day desc) from (select * from public.admin_platform_earnings_daily limit 10) x)
    when 'admin_revenue_last_7_days' then (select jsonb_agg(to_jsonb(x)) from public.admin_revenue_last_7_days x)
    when 'runner_wallet_summary' then (select jsonb_agg(to_jsonb(x) order by x.runner_id) from public.runner_wallet_summary x)
    when 'vendor_wallet_summary' then (select jsonb_agg(to_jsonb(x) order by x.vendor_id) from public.vendor_wallet_summary x)
    when 'vendor_dashboard_today' then (select jsonb_agg(to_jsonb(x) order by x.vendor_id) from public.vendor_dashboard_today x)
    when 'runner_today' then (select jsonb_agg(to_jsonb(x) order by x.runner_id) from public.runner_today x)
    when 'admin_orders_by_hour_today' then (select jsonb_agg(to_jsonb(x)) from public.admin_orders_by_hour_today x)
    when 'admin_runner_fleet' then (select jsonb_agg(to_jsonb(x) order by x.user_id) from public.admin_runner_fleet x)
    when 'admin_runner_directory' then (select jsonb_agg(to_jsonb(x) order by x.user_id) from public.admin_runner_directory x)
    when 'vendor_revenue_last_7_days' then (select jsonb_agg(to_jsonb(x)) from public.vendor_revenue_last_7_days x)
    when 'runner_trips' then (select jsonb_agg(to_jsonb(x) order by x.order_id) from (select * from public.runner_trips limit 50) x)
  end) as same
  from p9_before_views b
) y;

insert into p9_out
select 4, 'market_day names the same day for three weeks around today',
       count(*) filter (where b.name is distinct from public.market_day(b.d)) = 0,
       count(*) || ' days, today is ' || public.market_day(current_date)
from p9_before_market b;

-- ---------------------------------------------------------------------------
-- B. An admin moves the timezone and the figures follow.
-- ---------------------------------------------------------------------------

do $t$
declare
  v_admin uuid := (select u.id from auth.users u where u.email = 'qa-admin@errand.test');
  v_was   jsonb;
  v_now   jsonb;
  v_moved int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  select to_jsonb(x) into v_was from public.admin_orders_by_hour_today x limit 1;
  perform public.admin_update_setting('hours.timezone', '"Pacific/Kiritimati"'::jsonb, 'qa');
  insert into p9_out values (5, 'the reader follows the setting', public.hours__timezone() = 'Pacific/Kiritimati', public.hours__timezone());

  -- A day boundary fourteen hours away moves what "today" contains.
  select count(*) into v_moved
  from p9_before_views b
  where b.k = 'admin_money_kpis'
    and b.v is distinct from (select to_jsonb(x) from public.admin_money_kpis x);
  insert into p9_out values (6, 'a different timezone gives different daily figures', v_moved = 1,
    'admin_money_kpis changed: ' || (v_moved = 1)::text);

  perform public.admin_update_setting('hours.timezone', '"Africa/Lagos"'::jsonb, 'qa');
  select to_jsonb(x) into v_now from public.admin_orders_by_hour_today x limit 1;
  insert into p9_out values (7, 'and back again, to the figure it started with', v_now is not distinct from v_was,
    coalesce(v_now::text, 'no rows'));
  perform set_config('request.jwt.claims', '', true);
end
$t$;

-- ---------------------------------------------------------------------------
-- C. The rider's totals count the trip pay a cancellation credited.
-- ---------------------------------------------------------------------------

create temp table p9_cancel on commit drop as
select wt.wallet_id as runner_id,
       sum(wt.amount_kobo) filter (where wt.idempotency_key like 'cancel-runner:%')       as trip_kobo,
       sum(wt.amount_kobo) filter (where wt.idempotency_key like 'cancel-errand-spend:%') as spend_kobo
from public.wallet_transactions wt
where wt.type = 'earning' and wt.status = 'completed'
  and (wt.idempotency_key like 'cancel-runner:%' or wt.idempotency_key like 'cancel-errand-spend:%')
group by wt.wallet_id;

insert into p9_out
select 8, 'all-time cancel trip pay equals the keyed wallet rows, rider by rider',
       count(*) > 0 and count(*) filter (where not ok) = 0,
       string_agg(detail, ' | ' order by detail)
from (
  select (public.runner_earnings_summary(c.runner_id) -> 'all_time' ->> 'cancel_trip_kobo')::bigint = coalesce(c.trip_kobo, 0)
         and (public.runner_earnings_summary(c.runner_id) -> 'all_time' ->> 'reimbursed_kobo')::bigint = coalesce(c.spend_kobo, 0) as ok,
         format('%s: trip %s/%s, spend %s/%s', p.display_name,
                public.runner_earnings_summary(c.runner_id) -> 'all_time' ->> 'cancel_trip_kobo', coalesce(c.trip_kobo, 0),
                public.runner_earnings_summary(c.runner_id) -> 'all_time' ->> 'reimbursed_kobo', coalesce(c.spend_kobo, 0)) as detail
  from p9_cancel c join public.profiles p on p.id = c.runner_id
  where exists (select 1 from public.runners r where r.user_id = c.runner_id)
) z;

insert into p9_out
select 9, 'payout_kobo grew by exactly the cancel trip pay, and nothing else moved',
       count(*) > 0 and count(*) filter (where not ok) = 0,
       string_agg(detail, ' | ' order by detail)
from (
  select w.win,
         -- Run with the migration in the same transaction, the before-figure is
         -- the old one and the cancel pay is the growth; run against a database
         -- that already has it, the before-figure already includes it.
         (public.runner_earnings_summary(c.runner_id) -> w.win ->> 'payout_kobo')::bigint
           = (b.res -> w.win ->> 'payout_kobo')::bigint
             + case when b.res -> w.win ? 'cancel_trip_kobo' then 0
                    else (public.runner_earnings_summary(c.runner_id) -> w.win ->> 'cancel_trip_kobo')::bigint end
         and (public.runner_earnings_summary(c.runner_id) -> w.win ->> 'fee_kobo')        = (b.res -> w.win ->> 'fee_kobo')
         and (public.runner_earnings_summary(c.runner_id) -> w.win ->> 'commission_kobo') = (b.res -> w.win ->> 'commission_kobo')
         and (public.runner_earnings_summary(c.runner_id) -> w.win ->> 'tips_kobo')       = (b.res -> w.win ->> 'tips_kobo')
         and (public.runner_earnings_summary(c.runner_id) -> w.win ->> 'trips')           = (b.res -> w.win ->> 'trips') as ok,
         format('%s %s: %s -> %s (+%s)', p.display_name, w.win,
                b.res -> w.win ->> 'payout_kobo',
                public.runner_earnings_summary(c.runner_id) -> w.win ->> 'payout_kobo',
                public.runner_earnings_summary(c.runner_id) -> w.win ->> 'cancel_trip_kobo') as detail
  from p9_cancel c
  join p9_before_earn b on b.runner_id = c.runner_id
  join public.profiles p on p.id = c.runner_id,
  unnest(array['today', 'week', 'prev_week', 'month', 'all_time']) w(win)
) z;

insert into p9_out
select 10, 'a rider with no cancellations reads exactly as before, with the two new terms at 0',
       count(*) > 0 and count(*) filter (where not ok) = 0, count(*) || ' riders'
from (
  select (a.res -> 'all_time' ->> 'cancel_trip_kobo')::bigint = 0
     and (a.res -> 'all_time' ->> 'reimbursed_kobo')::bigint = 0
     -- the whole answer, with the two new terms taken back out, is the old answer
     -- Both sides stripped of the two new terms, so this reads the same whether
     -- the before-capture was taken before the migration or after it.
     and (select jsonb_object_agg(e.k,
                   case when jsonb_typeof(e.v) = 'object' and e.v ? 'payout_kobo'
                        then (e.v - 'cancel_trip_kobo') - 'reimbursed_kobo'
                        else e.v end)
            from jsonb_each(a.res) as e(k, v))
         is not distinct from
         (select jsonb_object_agg(e.k,
                   case when jsonb_typeof(e.v) = 'object' and e.v ? 'payout_kobo'
                        then (e.v - 'cancel_trip_kobo') - 'reimbursed_kobo'
                        else e.v end)
            from jsonb_each(b.res) as e(k, v)) as ok
  from p9_before_earn b
  join lateral (select public.runner_earnings_summary(b.runner_id) as res) a on true
  where not exists (select 1 from p9_cancel c where c.runner_id = b.runner_id)
) z;

-- The same money in the wallet card: trip pay counts, a repaid outlay does not.
-- runner_wallet_summary shows a rider their own row, so it is read here as the
-- QA admin, who may see every rider's.
select set_config('request.jwt.claims',
       json_build_object('sub', (select u.id from auth.users u where u.email = 'qa-admin@errand.test'),
                         'role', 'authenticated')::text, true);

insert into p9_out
select 11, 'the wallet card counts cancel trip pay and not the errand repayment',
       count(*) > 0 and count(*) filter (where not ok) = 0,
       string_agg(detail, ' | ' order by detail)
from (
  select s.earnings_all_time_kobo
           = (select coalesce(sum(t.amount_kobo), 0) from public.wallet_transactions t
               where t.wallet_id = s.runner_id and t.direction = '+' and t.status = 'completed'
                 and t.type in ('earning', 'tip')
                 and coalesce(t.idempotency_key, '') not like 'cancel-errand-spend:%')
         and s.errand_reimbursed_all_time_kobo = coalesce(c.spend_kobo, 0)
         and s.errand_reimbursed_all_time_kobo > 0 as ok,
         format('%s: earnings %s, repaid outlay %s (kept out)', p.display_name,
                s.earnings_all_time_kobo, s.errand_reimbursed_all_time_kobo) as detail
  from public.runner_wallet_summary s
  join p9_cancel c on c.runner_id = s.runner_id
  join public.profiles p on p.id = s.runner_id
  where coalesce(c.spend_kobo, 0) > 0
) z;

insert into p9_out
select 12, 'a rider with no repayment sees the wallet card unchanged',
       count(*) > 0 and count(*) filter (where s.errand_reimbursed_all_time_kobo <> 0) = 0,
       count(*) || ' riders'
from public.runner_wallet_summary s
where not exists (select 1 from p9_cancel c where c.runner_id = s.runner_id and coalesce(c.spend_kobo, 0) > 0);

select set_config('request.jwt.claims', '', true);

select n, check_name, ok, detail from p9_out order by n;
