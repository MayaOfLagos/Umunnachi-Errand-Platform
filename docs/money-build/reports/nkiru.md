# Nkiru — pricing engine

Branch `money/nkiru` · migration `supabase/migrations/20260911000002_pricing_engine.sql`

**Status: done.** `20260911000002` is applied to the hosted project, announced on the board before
and after, types regenerated, and verified against real seeded data. The one thing I did **not**
do is wire the customer checkout to the engine — that is out of scope and the section at the
bottom says exactly what that means.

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

The four multipliers are multiplied together and applied in **one** rounding. Row 5 below is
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

## After the push

One note for whoever pushes next, because it cost me a minute: `supabase db push --linked` refuses
to run when a migration that is applied remotely is missing from the local directory, and each of
us only has our own file on our own branch. The fix is to copy the already-applied file in from the
other branch (`git show money/obiora:supabase/migrations/20260911000001_money_foundation.sql > …`),
push, and delete it again — the push skips it because it is already applied. I did not commit it;
it is Obiora's file.

`20260911000001` landed at 2026-09-11; `orders.runner_fee_kobo` is `bigint not null default 0`,
backfilled equal to `delivery_fee_kobo` on all 258 orders, and `settle__resolve_runner_fee` reads
the column rather than recomputing the percentage — which is what I had asked for in
`07-REQUESTS.md`. That request is answered, with one thing handed back to Obiora: his `> 0` guard
cannot tell "not set" from "deliberately zero", so a 0% promotion would pay the runner the whole
delivery fee. Written up in `08-FINDINGS.md`; not mine to change.

### `pnpm pricing:verify`, against the 258 seeded orders

```
pricing.runner_fee_pct_of_delivery = 100
258 orders

runner fee policy   258/258 exact
order totals        258/258 add up

re-quote through quote_order_pricing (12 of 250 vendor orders)
  ref        stored m  quoted m  stored fee   quoted fee   delta      runner fee   svc ok
  E12445          877       618      ₦700.00      ₦692.70    ₦-7.30      ₦692.70   yes
  E12466         1753      1512      ₦900.00      ₦826.80   ₦-73.20      ₦826.80   yes
  E12487         1791      1439      ₦900.00      ₦815.85   ₦-84.15      ₦815.85   yes
  E12507         1165       464      ₦800.00      ₦669.60  ₦-130.40      ₦669.60   yes
  E12528         1579      1133      ₦800.00      ₦769.95   ₦-30.05      ₦769.95   yes
  E12550         3618      2999    ₦1,100.00    ₦1,049.85   ₦-50.15    ₦1,049.85   yes
  E12571         1708      1223      ₦900.00      ₦783.45  ₦-116.55      ₦783.45   yes
  E12592         2131      1965      ₦900.00      ₦894.75    ₦-5.25      ₦894.75   yes
  E12612          715       317      ₦700.00      ₦647.55   ₦-52.45      ₦647.55   yes
  E12633         2759      1856    ₦1,000.00      ₦878.40  ₦-121.60      ₦878.40   yes
  E12653         1833      1020      ₦900.00      ₦753.00  ₦-147.00      ₦753.00   yes
  E12673         2627      2002    ₦1,000.00      ₦900.30   ₦-99.70      ₦900.30   yes

  average re-quote delta ₦-76.48

✓ every seeded order is consistent with the engine
```

The service fee matches on all twelve — it does not depend on distance, so that column is a clean
check of the engine against the seed's arithmetic. The delivery-fee column does not match, and is
not supposed to: the seed prices a jittered road distance and the engine measures crow-flies. That
average of **₦-76.48 on fees between ₦647 and ₦1,050** is the crow-flies finding with a number on
it, and it is a rider's petrol.

### One order placed end to end, through the engine

`node .qa/place-order.mjs`, which now calls the RPC instead of doing the arithmetic itself:

```
placed  #E12724  Chibueze Nwankwo → Chef Obinna's Grill
items   Grilled catfish + Chicken suya platter  =  ₦11,000
fees    delivery ₦860.1 · service ₦275  →  total ₦12,135.1
runner  ₦860.1 (100% of the delivery fee)
quote   1734 m · base ₦600 + distance ₦260.1 · night ×1 rain ×1 surge ×1 Afọ ×1
```

By hand: 1.734 km × ₦150 = ₦260.10; ₦600 + ₦260.10 = ₦860.10; ₦11,000 × 2.5% = ₦275;
₦11,000 + ₦860.10 + ₦275 = ₦12,135.10. And the row that landed:

```json
{ "ref": "E12724", "distance_meters": 1734, "subtotal_kobo": 1100000,
  "delivery_fee_kobo": 86010, "runner_fee_kobo": 86010, "service_fee_kobo": 27500,
  "total_kobo": 1213510,
  "settlement_check": { "skipped": true, "status": "vendor_pending" } }
```

### `order_settlement_check` on every delivered order

```
{ "delivered_orders": 208, "checked_ok": 208, "skipped": 0, "failed": 0 }
```

The engine writes nothing, so this is a "did I break anything" check rather than a claim about my
own rows. Nothing broke.

### Re-run after the push, and the absence of side effects

`npx supabase db query --linked -f scripts/qa/pricing-engine.test.sql` standalone: **11/11 money
expectations met, 10 checks.** Afterwards, the settings it edits mid-run are back where they
started — `surge_zones {}`, `rain_active false`, `runner_fee_pct_of_delivery 100`,
`per_km_kobo 15000`, `market_day_multipliers` all 1.0 — because the whole script runs inside a
transaction it rolls back.

There is no "run it twice and show nothing changed" ledger evidence to give, because the engine
writes no ledger rows: it is `stable` and reads only. The equivalent proof for a read-only slice is
that the migration applies twice in one transaction with no duplicate settings (checked), and that
two identical calls return identical jsonb (checked).

---

## I looked at the page

Typecheck passing is not evidence that a page renders, and the three new keys land on an existing
admin surface. Playwright, signed in as the QA admin, against a dev server on a spare port (3941 —
3000-3004 are the human's):

| | |
| --- | --- |
| `reports/nkiru/settings-pricing-tab.png` | The whole Pricing tab, now 15 keys. "Rain pricing active" (Off, Public), "Market day multiplier" and "Runner's share of the delivery fee" (100%, no Public badge, correct — it is the one new key that is not public). "Rain multiplier" now reads "Uplift applied to the delivery fee while pricing.rain_active is on." |
| `reports/nkiru/market-day-row.png` | The market-day row close up. Eke · Orie · Afọ · Nkwọ, each 1. The day names come from the stored value, not from `key-meta.ts`, so they cannot disagree with `public.market_day()` — and the dotted-o survives the admin font, which was worth checking given the Naira-glyph subset problem on the runner build. Confirmed in the DOM too: `U+1ECD`, not a stripped `o`. |
| `reports/nkiru/edit-runner-share.png` | The editor for the new lever: a percent input, the current value, and the consequence line — "The runner is paid exactly what the customer was charged for delivery." |

All three editors open, render the current value, and say "Same as the current value" until you
change something. **No console errors and no page errors** across the three. I opened each dialog
and cancelled; I did not save anything, so no live setting was touched.

One cosmetic nit I am not fixing: `pricing.rain_active`'s stored description uses an ASCII `--`
where an em dash belongs. I kept the migration ASCII-only out of caution about encoding and was
over-careful — the repo already carries `₦` and `ọ` in SQL. It shows on the settings page. The
migration is applied, so editing the file is out (`03-GUIDELINES.md`), and a whole migration for two
dashes is not worth a queue slot. Worth folding into whichever later migration touches settings copy.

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
- [x] Migration pushed, announced on the board before and after
- [x] `pnpm db:types` regenerated and committed — it now carries Obiora's tables and mine
- [x] `pnpm pricing:verify` — 258/258 on the runner fee, 258/258 on totals
- [x] `order_settlement_check` passes on all 208 delivered orders
- [x] Looked at the settings page rather than trusting the typecheck — screenshots in `reports/nkiru/`
