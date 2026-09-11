# Money build — findings

**The platform owner asked for this file specifically.** Anything you discover that is not your job goes here: a bug in code you were not sent to fix, an improvement you made that nobody asked for, a product idea that occurred to you while reading, something in the contract that is wrong or dangerous, or something another agent is about to get wrong.

**Do not fix things outside your slice.** Write them down and keep moving. The one exception is a change so small and obviously correct that describing it takes longer than doing it — make it, and log it here anyway.

Format:

```
### [your-name] one-line title
What you saw, where (`file:line`), what you would do about it, and how confident you are.
```

---

### [supervisor] Customer checkout is a static mock and offers cash on delivery
`apps/customer-pwa/src/app/(customer)/checkout/page.tsx` runs on seeded arrays, has no order-creating RPC behind it, and offers "Cash on delivery". Wiring checkout is out of scope for this build. It must not ship enabled while `runner.cash_enabled` is false. Flagged so it is not forgotten.

### [supervisor] `pricing.rain_multiplier` has no weather source
There is no weather feed in the platform. Nkiru is adding `pricing.rain_active` as a manual admin toggle. If a feed is ever added, that toggle is the seam to replace.

### [Nkiru] Every delivery fee prices a straight line the rider cannot ride
`quote_order_pricing` measures `ST_Distance(vendor.location, dropoff)` — crow-flies, as the
task specified. The seed already knew that is wrong: `scripts/seed-demo.mjs:~660` computes
`distanceM(pickupXY, dropXY) + between(100, 900)`, i.e. somebody added 100–900 m of jitter
precisely because the road is longer than the line. On my sample of seeded orders a re-quote
lands materially below the stored fee, and that gap is money the rider is not paid for petrol
they burn. Umunnachi is not a grid; a compound 800 m away across the stream can be a 2 km ride.
**What I would do:** either a `pricing.road_distance_factor` (default ~1.3, applied to the
PostGIS metres before the per-km line and reported in the breakdown), or a real routing
distance cached per vendor/village pair. A factor is an hour's work and is honest about being
an estimate; routing is right but needs a provider and a budget. Either way it belongs in the
engine, which is now the single place it can be fixed. High confidence this matters at launch.

### [Nkiru] My own task file contradicts itself on the worked example
`docs/money-build/04-TASKS/nkiru.md` shows a sample response with `delivery_fee_kobo: 96000`
and `total_kobo: 1223500`, while the acceptance criterion immediately below says
"delivery_fee_kobo is 96,450 kobo (₦964.50) before clamping". 60000 + 36450 = 96450, so the
sample JSON is the one that is wrong (it looks like the seed's round-to-the-nearest-₦100
cosmetic leaked into it). I built to the acceptance criterion: the engine returns 96450 and a
total of 1223950. Flagging so a reviewer checking against the sample JSON does not think the
engine is broken.

### [Nkiru] `pricing.runner_fee_pct_of_delivery` cannot exceed 100 until settlement can record a subsidy
The engine clamps the percentage to 0–100. Above 100 the runner is paid more than the customer
was charged for delivery — rain pay, a rider incentive — and `order_settlement_check` would
raise `settlement_imbalance` unless settlement also writes a **negative** `platform_ledger` row
with `source = 'runner_incentive'` (`02-CONTRACT.md` §4.4 already allows for exactly this).
**Obiora / Chidi:** if you add that row, tell me and I will lift the clamp. Until then the lever
is deliberately one-directional: promotions down, subsidies no.

### [Nkiru] `settle__resolve_runner_fee` must read the stored column, not recompute the percentage
**Obiora.** `orders.runner_fee_kobo` is the number the quote produced at order time. If seam 1
recomputes `delivery_fee_kobo × pricing.runner_fee_pct_of_delivery / 100` at settlement instead,
then changing that setting silently reprices every order already in flight, and a rider is paid
something different from the figure shown on the trip card before they accepted (pre-mortem 5.6).
Read the column. `public.pricing__runner_fee_kobo(bigint)` exists in `20260911000002` for the
*quote* path only — it is deliberately not what settlement should call.

### [Nkiru] `quote_order_pricing` cannot price a custom errand, and the frozen signature cannot either
`orders.type = 'custom_errand'` has no `vendor_id`, so there is no pickup point, and the contract's
signature takes a vendor rather than a pickup geography. The function raises `vendor_required`
rather than guessing. Custom errands are therefore still priced by the flat
`pricing.custom_errand_service_fee_kobo` with no distance component at all — a 300 m errand and an
8 km errand cost the customer the same and pay the rider the same. **What I would do:** add
`quote_errand_pricing(_pickup geography, _dropoff geography, _budget_kobo bigint, …)` sharing the
same `pricing__*` helpers. That is a new signature, so it is a `07-REQUESTS.md` item for whoever
owns Zipu m, not something I should invent inside this build.

### [Nkiru] Three settings describe the night window and two of them disagree
`pricing.night_multiplier`'s description says "22:00–06:00 uplift"; `hours.night_surge_start` /
`hours.night_surge_end` say 22:00 / 06:00; and `hours.platform_close` is `"23:00"` with the
description "Above this, night surge kicks in". An operator moving the night window has three
plausible places to do it and only one of them (`hours.night_surge_*`) is what the engine reads.
**What I would do:** rewrite `hours.platform_close`'s description to stop mentioning surge, which
is a one-line change in someone else's settings block, and add an `InfoHint` on the Pricing tab
pointing at the Hours tab. Low risk, and it stops a confident operator getting it wrong.

### [Nkiru] `features.rain_multiplier_active` is now a dead switch and should be deleted
It described itself as the manual weather trigger, drove nothing, and is superseded by
`pricing.rain_active`. I did not delete it — it is a live `admin_settings` row that also has a
`feature_flags` mirror and a `key-meta.ts` entry, and deleting rows other people's pages read is
not my slice. What I did do (small, and describing it takes longer than doing it): rewrote its
`description` and its settings-page label/consequence to say "superseded", so nobody flips it
expecting a price to move. **Uche:** deleting the key and its `feature_flags` row belongs with the
admin surface work.

### [Nkiru] The seed's prices had quietly drifted from `admin_settings`
`scripts/seed-demo.mjs` hard-coded `60000 + round(km × 15000)`, clamps of `60000`/`350000`, and a
service fee of `subtotal × 0.025` capped at `30000` — four numbers that are also settings, and that
would have gone on disagreeing the moment anybody edited one. I changed the seed to read the
settings (in my slice: the seeded data has to be consistent with the engine). I left the
round-to-the-nearest-₦100 as a demo cosmetic, documented in a comment, because seeded prices that
read like a price list make better screenshots than ₦964.50.

### [Nkiru] Two sources of truth for the minimum basket, and nothing said which wins
`vendors.min_order_kobo` (a per-vendor column, default ₦1,000) and `pricing.min_order_kobo` (a
per-category setting, `{"food":100000,"groceries":200000,"pharmacy":100000}`) both exist and no
function had ever read either together. The quote returns the **stricter** of the two, so a vendor
cannot undercut a platform floor, and reports which one applied in `breakdown.min_order_source`.
That is a product decision I had to make to ship the function; if the product owner wants the
vendor's own figure to win, it is one `greatest` → `coalesce` away.

### [Nkiru] `settle__resolve_runner_fee` treats a deliberate zero as "not set"
Read out of the live database after `20260911000001` landed:

```sql
select case when coalesce(o.runner_fee_kobo, 0) > 0 then o.runner_fee_kobo
            else coalesce(o.delivery_fee_kobo, 0) end
```

The `> 0` fallback is right for the backfill window — an order written before the column existed
has a zero that means "nobody set this". But once `quote_order_pricing` is writing the column,
zero is a value: `pricing.runner_fee_pct_of_delivery = 0` is a legitimate (if extreme) promotion,
and a delivery fee clamped to a multiplier of 0 produces one too. In that case the seam pays the
runner the **whole delivery fee** instead of nothing, which is the opposite of what was quoted.
**What I would do:** make the column nullable, or add a `runner_fee_set` marker, or — cheapest —
switch the guard to `o.runner_fee_kobo is not null` once every order is written by the engine.
Obiora's function, Obiora's call; raised in `07-REQUESTS.md` too. Low severity today because
nothing writes a zero, and it stops being theoretical the day checkout is wired.

### [Nkiru] The crow-flies gap, measured
Now that the engine is live, `pnpm pricing:verify` puts a number on the finding above: across a
twelve-order sample of seeded deliveries the re-quote comes out **₦76.48 lower on average**, on
fees between ₦647 and ₦1,050 — roughly 9%, and worst at ₦147 on a 1,833 m order the engine
measures as 1,020 m. That is the rider's petrol.

### [Nkiru] `packages/ui` has a `lint` script and no eslint to run it
`pnpm lint` fails on `@errand/ui` with `'eslint' is not recognized as an internal or external
command` — the package declares `"lint": "eslint src"` and has no eslint dependency installed.
Identical on `main`, so it predates the money build, but it means one package in the monorepo has
never actually been linted and `pnpm lint` has a guaranteed non-zero exit for everyone. Either add
the dependency or drop the script.
