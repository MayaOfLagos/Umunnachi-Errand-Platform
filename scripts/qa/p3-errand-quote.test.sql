-- P3 (fix-second build): the errand quote tells the truth about the budget.
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000022_the_errand_quote_tells_the_truth.sql \
--     scripts/qa/p3-errand-quote.test.sql
--
-- Read-only: one select, no table written, so it carries no `qa.dry_run` guard.
-- Asked AS A CUSTOMER (role switch with a real uid in request.jwt.claims),
-- through the same `customer_price_cart` path `place_order` prices with.

select set_config('request.jwt.claims',
  json_build_object('sub', (select o.customer_id from public.orders o
                             where o.type = 'custom_errand' order by o.created_at desc limit 1),
                    'role', 'authenticated')::text, true) is not null as claims_set;

set local role authenticated;

with opts as (
  select public.customer_errand_options() as o
), pt as (
  select v.lng, v.lat from jsonb_to_recordset(public.customer_villages()) as v(lng float8, lat float8) limit 1
), q as (
  select public.customer_price_cart(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'Two loaves of bread and a tin of milk from the market.',
                                 'budget_kobo', 450000),
    'dropoff', jsonb_build_object('line1', '12 Market Road', 'lng', pt.lng, 'lat', pt.lat),
    'tip_kobo', 0)) as q
  from pt
)
select
  (opts.o ->> 'budget_charged')::boolean                                    as options_budget_charged,
  (q.q #>> '{breakdown,budget_charged}')::boolean                           as quote_budget_charged,
  (q.q ->> 'subtotal_kobo')::bigint                                         as subtotal_kobo,
  (q.q ->> 'total_kobo')::bigint                                            as total_kobo,
  (q.q ->> 'total_kobo')::bigint = 450000 + (q.q ->> 'delivery_fee_kobo')::bigint
                                          + (q.q ->> 'service_fee_kobo')::bigint as total_includes_budget,
  q.q #>> '{breakdown,budget_note}'                                         as budget_note,
  current_user                                                              as asked_as
from opts, q;
