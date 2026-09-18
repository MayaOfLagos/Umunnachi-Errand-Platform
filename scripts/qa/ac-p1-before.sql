-- Admin-control P1: capture the state the migration must not change.
--
--   node scripts/qa/migration-dry-run.mjs \
--     scripts/qa/ac-p1-before.sql \
--     supabase/migrations/20260918000031_plans_decide_featured_and_priority.sql \
--     scripts/qa/ac-p1-plans.test.sql
--
-- Read-only: temp tables only, dropped at the dry run's rollback.

create temp table p1_before_vendor (vendor_id uuid primary key, ent jsonb, bill jsonb) on commit drop;
insert into p1_before_vendor
select v.id, public.vendor__entitlements(v.id),
       (select to_jsonb(s) from public.vendor_billing_resolve(v.id) s)
from public.vendors v;

create temp table p1_before_runner (runner_id uuid primary key, ent jsonb, boost int) on commit drop;
insert into p1_before_runner
select r.user_id, public.runner__entitlements(r.user_id), public.dispatch__plan_boost(r.user_id)
from public.runners r;

create temp table p1_before_star (vendor_id uuid primary key, star boolean) on commit drop;
insert into p1_before_star select v.id, v.is_featured from public.vendors v;
