-- G6 / G7 — the quote fingerprint, before and after.
--
--   npx supabase db query --linked -f scripts/qa/oa-g67-quote-fingerprint.sql
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260919000032_three_pricing_answers.sql \
--     scripts/qa/oa-g67-quote-fingerprint.sql
--
-- The owner's answers on distance (F23, factor 1.0) and the basket minimum
-- (F21, the stricter of the two) are both settings whose default is exactly
-- today's behaviour. "Exactly" is a claim about 700-odd real quotes, so it is
-- measured rather than asserted: every priced order on the platform is quoted
-- again at a fixed instant and the money is hashed.
--
-- Only the money is hashed, never the whole payload: the migration adds keys to
-- `breakdown` (the factor it used, the distance it charged, which rule decided
-- the minimum) and a fingerprint over the raw jsonb would change for that alone
-- and tell nobody anything. What must not move is what the customer pays.
--
-- `_at` is fixed. Night, rain and market-day multipliers all read a clock, and
-- a fingerprint taken at 21:59 and compared with one taken at 22:01 would fail
-- for the honest reason that the night uplift arrived in between.
--
-- Read-only.

with q as (
  select o.id,
         public.quote_order_pricing(
           o.vendor_id,
           o.dropoff_location,
           coalesce(o.subtotal_kobo, 0),
           o.delivery_village_id,
           '2026-09-19T09:00:00Z'::timestamptz) as j
  from public.orders o
  where o.vendor_id is not null
    and o.dropoff_location is not null
),
money as (
  select q.id,
         concat_ws('/',
           q.j ->> 'distance_meters',
           q.j ->> 'delivery_fee_kobo',
           q.j ->> 'runner_fee_kobo',
           q.j ->> 'service_fee_kobo',
           q.j ->> 'total_kobo',
           q.j ->> 'min_order_kobo',
           q.j ->> 'meets_minimum',
           q.j #>> '{breakdown,fee_before_clamp_kobo}',
           coalesce(q.j #>> '{breakdown,clamped_to}', '-'),
           q.j #>> '{breakdown,min_order_source}',
           q.j #>> '{breakdown,base_kobo}',
           q.j #>> '{breakdown,distance_kobo}') as line
  from q
)
select count(*)                                             as quotes,
       md5(string_agg(line, '|' order by id))               as money_fingerprint,
       sum((split_part(line, '/', 2))::bigint)              as delivery_fees_kobo,
       sum((split_part(line, '/', 5))::bigint)              as totals_kobo
from money;
