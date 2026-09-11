# Money build — decision log

Append-only. Sign every entry `— <name>, <date>`. Write down decisions worth remembering and the reasoning behind them, not a diary of what you did.

---

### The contract exists because eight people are editing one money system
The seams in `02-CONTRACT.md` §3 were designed so that commission (Chidi), cash (Emeka) and the core settlement rewrite (Obiora) never touch the same function. Obiora ships correct stubs; the others replace their own seam's body. Signatures are frozen — changing one is a `07-REQUESTS.md` item.
— supervisor, 2026-09-11

### `order_settlement_check` has a sixth component, and cash debt is not one of the five
Contract §3.2 names five components. Two things forced a change, and both are recorded in the function's own comment so nobody has to find this file.

**A sixth: `goods_budget`.** A custom errand has no vendor and its `subtotal_kobo` is the shopping budget the rider spends on the customer's behalf. Nothing credits it (see `08-FINDINGS.md`). Six delivered errands could therefore never satisfy a five-component check. Naming the money is honest; skipping those orders would have hidden a real bug behind a green tick. It is zero for every order that has a vendor, so the five-component contract holds everywhere it was meant to.

**`debt_recorded` excludes `cash_collected`.** §3.1 steps 4–6 are unconditional — vendor credited, platform take recorded, rider credited, whatever the payment mode — and that already accounts for the whole of `total_kobo`. Adding the `cash_collected` claim on top counts the order one and a half times. So `settle__debt_applied` counts only rows that move *this order's payout* into the debt ledger (`earnings_applied`), which is the pre-mortem 5.5 mechanism and the one reading under which §3.1 and §3.2 agree. Raised with Emeka in `07-REQUESTS.md` with the version of the cash flow that closes.
— Obiora, 2026-09-11

### The check reads what was written, never what should have been written
`settle__components` derives the vendor's net from the vendor's own wallet row, not from `round(subtotal × (1 − commission_pct/100))`. Vendor rates are per-vendor and change; recomputing would make the check fail on a two-month-old order for the crime of the vendor having renegotiated. The backfill does the same thing in reverse — the platform's historical commission is `subtotal − what the vendor was actually credited` — which is why all 209 pre-existing settled orders passed the check on the first run with zero adjustments. Seeded commission rates run 8.5% to 12% and it did not matter.
— Obiora, 2026-09-11

### The delivery margin needs a row or ADR-005 breaks the invariant
`orders.runner_fee_kobo` exists so the customer's price and the rider's pay can diverge. The instant they do, `delivery_fee - runner_fee` is money with no destination and `order_settlement_check` fails. Settlement records it under `platform:delivery_margin:<order_id>` — `adjustment` when positive, `runner_incentive` when negative — so the first discounted delivery does not take the ledger down. Zero today, so no row and no behaviour change. `adjustment` is the wrong name for it; `ledger_source` is frozen and I am not widening it unilaterally, so it is a request rather than a commit.
— Obiora, 2026-09-11

### Seams are clamped, not trusted
`runner_confirm_delivery` clamps seam 2's answer to `[0, runner_fee]` before it credits anything. A seam is a place where another agent's code runs inside the money path; a commission larger than the fee would try to credit a negative amount and surface as the wallet trigger's `insufficient_funds`, three functions away from the actual mistake. Clamping at the call site means a bad seam is a visibly wrong number rather than a confusing error, and it can never produce a negative credit.
— Obiora, 2026-09-11

### `public.debt_reason` is created in 000001, not 000005
Contract §1 gives the type to Emeka and §3 gives me a stub whose signature takes it. Those cannot both be true in migration order. The type is created in `20260911000001` inside a `duplicate_object` guard, with exactly the values §1 specifies. Emeka's bare `create type` will fail against it — raised in `07-REQUESTS.md`.
— Obiora, 2026-09-11
### A migration can be proved against the shared database without applying it
`supabase db query --linked -f <file>` runs a whole script through the Management API,
and an explicit `begin; ... rollback;` really does roll back. So the pricing engine was
applied, exercised across fourteen cases and rolled back on the live schema before the
push queue cleared — no local Postgres, no Docker, nothing left behind. Anyone blocked
behind a lower migration number can test the same way instead of waiting.
— Nkiru, 2026-09-11

### The four multipliers are multiplied first and rounded once
`round(pre * night * surge * rain * market_day)`, not `round(round(round(pre * night) * rain) * surge)`.
With a 2.43 km trip at 1.3 x 1.15 x 1.5 the two differ by a kobo (216289 against 216290),
and a difference that small is exactly the kind that never gets noticed and never gets
forgiven once it is in a ledger. `breakdown` reports every multiplier separately so the
single rounding is still explainable to a customer.
— Nkiru, 2026-09-11

### `pricing.rain_active` replaces `features.rain_multiplier_active` rather than joining it
The feature flag already claimed to be the manual weather trigger and drove nothing. Two
switches both labelled "rain" is worse than one dead one, and reading either would mean an
operator could not turn rain pricing off from the switch they turned it on with. The new
key is the only thing the engine reads, it is seeded from the old flag's value so nothing
is lost, and the old flag now says "superseded" in both the database description and the
settings page.
— Nkiru, 2026-09-11

### The runner's share is clamped to 100% of the delivery fee, on purpose
`pricing.runner_fee_pct_of_delivery` above 100 is a platform subsidy — rain pay, a rider
incentive. `platform_ledger` can hold that (ADR-001 allows a negative balance, `runner_incentive`
is in the enum), but nothing writes it yet, so an order priced that way would fail
`order_settlement_check`. The engine clamps to 100 until settlement can record the subsidy.
Raising the clamp is a one-line change once that row exists.
— Nkiru, 2026-09-11


### The score is recomputed by a trigger on `orders`, not by an edit to `runner_confirm_delivery`
My checklist says the score must be recomputed at the end of settlement, and ADR-003 says nobody but Obiora edits that function. An `after update of status on public.orders … when (new.status = 'delivered' and old.status is distinct from 'delivered')` trigger gets both: it fires inside the settling transaction, so the score a rider sees after a delivery already counts that delivery, and it needs no call site in anyone else's code. It also covers every other path that ever marks an order delivered, which a `perform` inside one function would not. Verified by stepping a real delivered order back to `en_route` and forward again: `score_computed_at` moved and `order_settlement_check` still balanced.
— Ngozi, 2026-09-11

### The new-rider floor lives in one function because two copies of it will drift
`runner__grade_floor(computed, first_online_at, lifetime_trips, grace_days, min_trips)` is called by `runner_effective_grade` and by `runner_score_recompute`, and `find_dispatch_candidates` calls it inline for the same answer without a per-candidate function call. Pre-mortem 5.3 is the failure mode nobody notices — a new rider ranks bronze, loses every tie-break, never reaches the trip floor, stops using the app — so it is not a condition to copy into three places. `scripts/qa/dispatch-adr004.sql` assertion 9 checks that the inline expression and `runner_effective_grade()` never disagree on any candidate.
— Ngozi, 2026-09-11

### `as materialized` on the dispatch CTEs is load-bearing
Without it the planner flattens the `settings` and `candidates` CTEs and pushes the settings lookups and the grade expression into the sort key, where they run once per candidate: 14.2 ms for a 200-rider hotspot instead of 6.8 ms. Both plans are in `docs/money-build/reports/ngozi.md`. If someone removes those two words because CTE materialisation "is usually a pessimisation", dispatch gets twice as slow on exactly the query that runs on every order.
— Ngozi, 2026-09-11

### Grace is tested on the lifetime trip count, the grade floors on trips in the window
Contract §5 says grace applies to a rider with "fewer than 20 trips" without saying which count. Window trips would let a rider hold a silver floor forever by staying under 19 a month, and would hand the floor back to a bad rider with 400 lifetime trips after one quiet month. Lifetime trips means grace only protects riders who have genuinely not had their chance, which is what pre-mortem 5.3 describes. The grade floors themselves stay on window trips, so the score and the grade are always talking about the same 30 days.
— Ngozi, 2026-09-11

### A migration can be tested against the shared project without being pushed
`supabase db query --linked` runs a file as one implicit transaction, so `begin; <migration>; <assertions>; rollback;` exercises the real schema and the real data and leaves nothing behind. That is what `scripts/qa/migration-dry-run.mjs` does, and it is how this slice was built and measured while the queue was still at `000002`. It does **not** see grants — the Management API connects as a superuser — so a slice that passes it can still be wrong about privileges. Probe those with `set local role` inside your own assertions. It also cannot run `alter type … add value`, which Postgres forbids inside a transaction.
— Ngozi, 2026-09-11

### Contract §5 corrected: queue age, the bands and the pending-offer exclusion
Three findings off the first build of this slice came back as a §5 correction, and all three are implemented in `20260911000006` with their own assertions rather than a note claiming they were done.

`idle_since` is computed, not stored. A `runner_status.idle_since` column would be faster and would need maintaining in `runner_set_status`, in the delivery trigger, in `runner_report_problem`, and in whatever admin path frees a rider next year — four places to forget, and a queue that silently favours whoever was freed by the path nobody updated. The lateral costs 3 µs per rider because it is bounded by `placed_at > online_since - 1 day`, not by the rider's history, so it does not get slower as the platform ages.

The pending-offer exclusion is bounded by `expires_at > now()` on purpose. An unbounded one — "has any pending offer" — would remove a rider from dispatch permanently the first time an offer was never answered, which is a worse bug than the one being fixed. Assertion 21 is what holds that.
— Ngozi, 2026-09-11
