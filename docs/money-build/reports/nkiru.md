# Nkiru — pricing engine

Branch `money/nkiru` · migration `supabase/migrations/20260911000002_pricing_engine.sql`

**Status:** built, tested against the live schema, **not yet pushed** — the queue requires
`20260911000001` (Obiora) first, and as of this writing `npx supabase migration list --linked`
shows the last applied migration as `20260909000004`.

---

## What shipped

| | |
| --- | --- |
| `public.quote_order_pricing(uuid, geography, bigint, uuid, timestamptz) → jsonb` | The one server-side price. Customer's lines and the runner's fee as separate numbers. `security definer`, `stable`, `search_path = public, extensions`, execute granted to `authenticated` and `service_role` only. |
| `pricing__runner_fee_kobo(bigint)` | The policy behind `orders.runner_fee_kobo`. One rounding, percentage clamped to 0–100. |
| `pricing__night_multiplier(timestamptz)` | Reads `hours.night_surge_start`/`end` in `hours.timezone`; the window wraps midnight. |
| `pricing__surge_multiplier(uuid)` | `pricing.surge_zones`, keyed by village name (case-insensitive) or village id. |
| `pricing__rain_multiplier()` | `pricing.rain_multiplier` while `pricing.rain_active` is on. |
| `pricing__market_day_multiplier(timestamptz)`, `pricing__market_day_at(timestamptz)` | `pricing.market_day_multipliers`, via the existing `public.market_day()`. |
| `pricing__setting_num/_bool/_obj/_time`, `pricing__clean_multiplier` | Typed, total setting readers. A key edited into the wrong jsonb type falls back to the default instead of raising halfway through pricing an order. |

All `pricing__*` helpers have `execute` revoked from `public`, `anon` and `authenticated`
(contract §7); the quote runs them as its definer.

**New settings** (`insert … on conflict (key) do nothing`):

| Key | Default | Public |
| --- | --- | --- |
| `pricing.runner_fee_pct_of_delivery` | `100` | false |
| `pricing.rain_active` | seeded from `features.rain_multiplier_active`, i.e. `false` | true |
| `pricing.market_day_multipliers` | `{"Eke":1.0,"Orie":1.0,"Afọ":1.0,"Nkwọ":1.0}` — generated from `public.market_day()` rather than written as literals | true |

All three have `apps/admin-web/src/components/settings/key-meta.ts` entries with labels and
consequence copy. `features.rain_multiplier_active` and `pricing.rain_multiplier` had their
descriptions rewritten to name the switch that actually works.

---

## The rule, in one line

```
delivery_fee = clamp( round( (base + round(km × per_km)) × night × surge × rain × market_day ),
                      min_delivery_fee, max_delivery_fee )
service_fee  = min( round(subtotal × service_fee_pct / 100), service_fee_max )
runner_fee   = round( delivery_fee × runner_fee_pct_of_delivery / 100 )
total        = subtotal + delivery_fee + service_fee
```

The four multipliers are multiplied together and applied in **one** rounding. Example 6 below is
the case where that matters: chained rounding gives 216290 kobo, a single rounding gives 216289.

Distance is `ST_Distance(vendors.location, _dropoff)` — PostGIS, server-side. A client-supplied
distance is never read, and there is no parameter to supply one.

---

## Worked examples

Every row is a real call against the hosted database. Settings at their seeded values unless the
scenario says otherwise: base ₦600 · ₦150/km · min ₦600 · max ₦3,500 · service 2.5% capped ₦300 ·
night ×1.3 · rain ×1.15. Vendor is Chef Obinna's Grill; the dropoff is placed at an exact distance
east of it with `ST_Project`. All figures are kobo.

| # | Scenario | m | base + distance | N | S | R | M | before clamp | clamp | **delivery** | **runner** | service | subtotal | total |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | Baseline, 13:00 | 2430 | 60000 + round(2.430 × 15000) = 60000 + 36450 | 1.0 | 1.0 | 1.0 | 1.0 | 96450 | — | **96450** | **96450** | 27500 | 1100000 | 1223950 |
| 2 | Night, 23:00 | 2430 | 96450 | 1.3 | 1.0 | 1.0 | 1.0 | round(96450 × 1.3) = 125385 | — | **125385** | **125385** | 27500 | 1100000 | 1252885 |
| 3 | Surge village ×1.5 | 2430 | 96450 | 1.0 | 1.5 | 1.0 | 1.0 | round(96450 × 1.5) = 144675 | — | **144675** | **144675** | 27500 | 1100000 | 1272175 |
| 4 | Rain switched on | 2430 | 96450 | 1.0 | 1.0 | 1.15 | 1.0 | round(110917.5) = 110918 | — | **110918** | **110918** | 27500 | 1100000 | 1238418 |
| 5 | Night × rain × surge | 2430 | 96450 | 1.3 | 1.5 | 1.15 | 1.0 | round(96450 × 2.2425) = round(216289.125) = 216289 | — | **216289** | **216289** | 27500 | 1100000 | 1343789 |
| 6 | 25 km, clamp max | 25000 | 60000 + round(25.000 × 15000) = 60000 + 375000 | 1.0 | 1.0 | 1.0 | 1.0 | 435000 | **max** | **350000** | **350000** | 27500 | 1100000 | 1477500 |
| 7 | Market-day promo ×0.5, clamp min | 2430 | 96450 | 1.0 | 1.0 | 1.0 | 0.5 | round(96450 × 0.5) = 48225 | **min** | **60000** | **60000** | 27500 | 1100000 | 1187500 |
| 8 | `runner_fee_pct_of_delivery = 80` | 2430 | 96450 | 1.0 | 1.0 | 1.0 | 1.0 | 96450 | — | **96450** | **77160** = round(96450 × 0.8) | 27500 | 1100000 | 1223950 |
| 9 | `runner_fee_pct_of_delivery = 150` | 2430 | 96450 | 1.0 | 1.0 | 1.0 | 1.0 | 96450 | — | **96450** | **96450** — clamped to 100% | 27500 | 1100000 | 1223950 |
| 10 | Service fee cap | 2430 | 96450 | 1.0 | 1.0 | 1.0 | 1.0 | 96450 | — | **96450** | **96450** | round(2000000 × 0.025) = 50000 → **30000** | 2000000 | 2126450 |
| 11 | 500 m, basket under the minimum | 500 | 60000 + round(0.500 × 15000) = 60000 + 7500 | 1.0 | 1.0 | 1.0 | 1.0 | 67500 | — | **67500** | **67500** | 1250 | 50000 | 118750 |

Row 1 is the acceptance criterion: **96,450 kobo (₦964.50) before clamping, runner fee equal to it,
every multiplier reported as 1.0.** Row 8 is the second: 80% of the delivery fee, rounded once,
with `total_kobo` unchanged at 1223950. Row 2 is the third: 1.3× the daytime fee, with
`breakdown.night_multiplier` reading 1.3.

Row 5 is the one worth checking by hand. `96450 × 1.3 × 1.15 × 1.5 = 216289.125 → 216289`.
Rounding at each step instead: `125385 → 144192.75 → 144193 → 216289.5 → 216290`. One kobo, and it
is the difference between an engine you can reconcile and one you cannot.

### Night window edges

| Local time (Africa/Lagos) | `night_multiplier` |
| --- | --- |
| 21:59 | 1.0 |
| 22:00 | **1.3** |
| 05:59 | **1.3** |
| 06:00 | 1.0 |

### Other cases exercised

| Case | Result |
| --- | --- |
| Same inputs quoted twice | Byte-identical jsonb |
| `_village_id` passed explicitly | `breakdown.village_source = "given"` |
| `_village_id` omitted | Falls back to a boundary match, then the nearest active village within 10 km (`"nearest"`), then null |
| Dropoff 25 km out, no village within 10 km | `village_id` null, surge 1.0 — a surge zone cannot be applied to a village nobody is delivering to |
| Surge keyed by village **id** instead of name | ×2.0 applied |
| Surge value set to `"very high"` | Falls back to 1.0 rather than raising |
| `pricing.per_km_kobo` edited to a string | Falls back to 15000 rather than raising |
| `_dropoff` null / `_vendor_id` null / unknown vendor | `dropoff_required` / `vendor_required` / `vendor_not_found` |
| `pricing__runner_fee_kobo(null)` and `(0)` | 0 |
| Migration applied twice in one transaction | No error, no duplicate settings rows |

### Grants, verified from `pg_proc` / `has_function_privilege`

| Function | anon | authenticated | service_role |
| --- | --- | --- | --- |
| `quote_order_pricing` | no | **yes** | yes |
| `pricing__runner_fee_kobo` | no | no | yes |
| `pricing__setting_num` | no | no | yes |

Every new function is `security definer` with an explicit `search_path`
(`public, extensions` for the quote, which needs PostGIS; `public` for the rest) and every one is
`stable` or `immutable` — the engine writes nothing, so there is no audit row to write.

---

## How it was tested before the queue cleared

`supabase db query --linked -f <file>` runs a whole script through the Management API, and an
explicit `begin; … rollback;` genuinely rolls back — verified by creating a table inside one and
watching `to_regclass` come back null afterwards. So the migration was applied to the **live
schema**, exercised across the cases above, and rolled back, leaving nothing behind. No local
Postgres, no Docker, nothing pushed out of order. Worth knowing for anyone else stuck behind a
lower migration number.

Every case above is in **`scripts/qa/pricing-engine.test.sql`**, so a reviewer can re-run the
acceptance criteria rather than take my word for the table:

```bash
# after 20260911000002 is applied
npx supabase db query --linked -f scripts/qa/pricing-engine.test.sql

# before it is applied, prepend the migration
cat supabase/migrations/20260911000002_pricing_engine.sql scripts/qa/pricing-engine.test.sql > run.sql
npx supabase db query --linked -f run.sql
```

It changes settings as it goes (surge, rain, the runner percentage, `per_km` edited into a string)
and rolls all of it back. Last run: 14 worked examples, 10 checks, every expectation met.

---

## Seeded data

`scripts/seed-demo.mjs`:

- Every order now carries `runner_fee_kobo = round(delivery_fee_kobo × pricing.runner_fee_pct_of_delivery / 100)`
  — the engine's own policy applied to the fee the order actually holds. Guarded on the column
  existing, so the seed still runs against a database where `20260911000001` has not landed.
- The seed's pricing constants (`60000`, `15000`, the `60000`/`350000` clamps, `0.025`, `30000`)
  were hard-coded copies of five `admin_settings` keys. It reads the settings now. The
  round-to-the-nearest-₦100 stays, documented in a comment, as a demo cosmetic.

`scripts/verify-pricing.mjs` (new, `pnpm pricing:verify`) asserts, against real seeded data:

1. `runner_fee_kobo` is exact on every order;
2. `total_kobo = subtotal + delivery + service + tip` on every order;
3. a re-quote of a sample through `quote_order_pricing` — reported, not asserted, because the seed
   prices a jittered road distance and the engine measures crow-flies. That delta is the size of
   the crow-flies problem in naira (see `08-FINDINGS.md`).

`.qa/place-order.mjs` — the script the brief names as the place the fee is computed in client
JavaScript — now calls `quote_order_pricing` and prints the breakdown, falling back to the old
arithmetic with a warning when the RPC is not deployed. `.qa/` is gitignored, so that change is
local to this workspace.

---

## Explicitly not done

**The customer checkout is not wired to this.** `apps/customer-pwa/src/app/(customer)/checkout/page.tsx`
is a static mock over seeded arrays with no order-creating RPC behind it. Rewiring it is a separate
piece of work with its own design pass, and the task says so. What that means concretely: today the
**only** writers of a priced order are the seed and the QA scripts. Nothing in the customer app
calls the engine yet, and no live customer price changes because this migration lands.

**Custom errands are not priced.** The frozen signature takes `_vendor_id`, and a `custom_errand`
order has no vendor and so no pickup point. The function raises `vendor_required` rather than
guessing. Written up in `08-FINDINGS.md` and `07-REQUESTS.md`.

---

## Checklist

- [x] `quote_order_pricing` — `security definer`, `search_path = public, extensions`
- [x] `pricing.rain_active` and `pricing.runner_fee_pct_of_delivery` added, with `key-meta.ts` entries (plus `pricing.market_day_multipliers`)
- [x] Callable by an authenticated customer; `anon` refused
- [x] Distance from PostGIS against the vendor's location
- [x] Seed updated so demo orders carry a consistent `runner_fee_kobo`
- [x] Eleven worked examples with the arithmetic shown, plus the edge cases above
- [x] `pnpm typecheck` — 9/9 packages
- [~] `pnpm lint` — 5/6. `@errand/ui` fails with `'eslint' is not recognized`: the package has no eslint dependency installed. **Pre-existing** — identical failure on `main` before any of my changes. `runner-pwa` carries one pre-existing warning (`_href` unused, `src/components/oso/hero-card.tsx:103`). `admin-web`, the only package I touched, is clean.
- [ ] Migration pushed — **blocked on `20260911000001`**
- [ ] `pnpm db:types` — after the push
- [ ] `pnpm pricing:verify` against reseeded data — after the push
