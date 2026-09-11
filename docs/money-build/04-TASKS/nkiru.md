# Nkiru — the pricing engine

**Wave 1.** Seven pricing settings exist in `admin_settings` and **no server function reads any of them**. The customer's price is computed in client JavaScript in a QA script, and `pricing.night_multiplier` and `pricing.rain_multiplier` were written for a lever that was never wired. You are building that lever.

Migration: `supabase/migrations/20260911000002_pricing_engine.sql`
Branch: `money/nkiru`

---

## What you own

1. **`quote_order_pricing`** — the server-side quote. One function that, given a pickup, a dropoff and a basket, returns every line the customer will be charged *and* what the runner will be paid.
2. **The multipliers made real** — night, rain, surge zone, market day.
3. **`runner_fee_kobo` policy** — the number Obiora's `orders` column holds.
4. **Seeded reality** — `pnpm db:seed:demo` orders must carry a `runner_fee_kobo` consistent with your engine.

## The shape

```sql
create or replace function public.quote_order_pricing(
  _vendor_id uuid, _dropoff geography(point,4326), _subtotal_kobo bigint,
  _village_id uuid default null, _at timestamptz default now()
) returns jsonb
```

Returns, and every one of these is an integer kobo except the multipliers:

```json
{
  "distance_meters": 2430,
  "delivery_fee_kobo": 96000,
  "runner_fee_kobo": 96000,
  "service_fee_kobo": 27500,
  "subtotal_kobo": 1100000,
  "total_kobo": 1223500,
  "min_order_kobo": 100000,
  "meets_minimum": true,
  "breakdown": {
    "base_kobo": 60000, "distance_kobo": 36450,
    "night_multiplier": 1.0, "rain_multiplier": 1.0, "surge_multiplier": 1.0,
    "clamped_to": null
  }
}
```

Rules, in order:

1. `base + round(distance_km × per_km_kobo)`
2. × night multiplier when the local hour (Africa/Lagos) is 22:00–05:59
3. × surge multiplier for the delivery village, from `pricing.surge_zones`
4. × rain multiplier **only when explicitly switched on** — there is no weather feed; expose it as an admin toggle `pricing.rain_active` (boolean, default false) and read that
5. clamp to `[pricing.min_delivery_fee_kobo, pricing.max_delivery_fee_kobo]`, recording which bound bit in `breakdown.clamped_to`
6. service fee = `min(round(subtotal × service_fee_pct/100), service_fee_max_kobo)`
7. **runner fee** = `round(delivery_fee_kobo × pricing.runner_fee_pct_of_delivery / 100)` — ships at 100, so the two are equal and behaviour is unchanged

Round **once**, at the end of each money line. Never chain rounding through the multipliers.

---

## Requirements (EARS)

- When a quote is requested, the system shall return the customer's delivery fee and the runner's fee as separate values.
- Where `pricing.runner_fee_pct_of_delivery` is 100, the system shall return a runner fee equal to the delivery fee.
- When the computed delivery fee falls outside the configured minimum or maximum, the system shall clamp it and report which bound applied.
- When the local time is between 22:00 and 05:59, the system shall apply `pricing.night_multiplier`.
- Where the delivery village appears in `pricing.surge_zones`, the system shall apply that village's multiplier.
- The system shall compute every money value as an integer number of kobo.

## Acceptance criteria

```
Given base ₦600, ₦150/km, a 2.43 km delivery, no night, no surge,
When  quote_order_pricing is called,
Then  delivery_fee_kobo is 96,450 kobo (₦964.50) before clamping,
And   runner_fee_kobo equals delivery_fee_kobo,
And   breakdown reports every multiplier as 1.0.

Given pricing.runner_fee_pct_of_delivery is set to 80,
When  the same quote is requested,
Then  runner_fee_kobo is exactly 80% of delivery_fee_kobo, rounded once,
And   the customer's total_kobo is unchanged.

Given the local hour is 23:00 and pricing.night_multiplier is 1.3,
When  a quote is requested,
Then  the delivery fee is 1.3× the daytime fee for the same distance,
And   breakdown.night_multiplier is 1.3.
```

## Checklist

- [ ] `quote_order_pricing` — `security definer`, `search_path = public, extensions` (PostGIS distance)
- [ ] `pricing.rain_active` and `pricing.runner_fee_pct_of_delivery` settings added, with `key-meta.ts` entries
- [ ] Callable by an authenticated customer; returns the same numbers the settlement later uses
- [ ] Distance from PostGIS against the vendor's location, not a client-supplied number
- [ ] Seed script updated so demo orders carry consistent `runner_fee_kobo`
- [ ] A table in your report: eight worked examples across distance, night, surge and clamping, with the arithmetic shown
- [ ] `pnpm db:types`, typecheck, lint

## Notes

**Do not wire the customer checkout to this.** `apps/customer-pwa` checkout is still a static mock and rewiring it is out of scope for this build — it is a separate piece of work with its own design pass. Your job is the engine, the settings, and the seeded data being consistent. Say so plainly in your report.

`orders.runner_fee_kobo` is Obiora's column. Wait for his migration to land before you push. Until then, build and test everything else.
