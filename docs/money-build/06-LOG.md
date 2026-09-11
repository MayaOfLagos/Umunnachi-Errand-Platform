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

### Cash settles by reversing the rider's credit, not by skipping it
Contract §3.1 step 7 says the rider's wallet credit "does not happen" on a cash order. It does happen —
step 6 is unconditional in the shipped `runner_confirm_delivery`, and that function belongs to Obiora.
So seam 5 writes matching `'-'` rows of the same `tx_type` for the `earning` and `tip` settlement just
credited. `settle__components` counts by type, so the two net to zero, the balance ends where it started,
and `debt_applied` carries `runner_net + tip` exactly as §3.1b requires.

Reversing rather than suppressing is also the better ledger. The rider's wallet history reads
"Delivery fee +₦810 · Cash in hand — applied to what you owe −₦810", which is what actually happened,
instead of an earning that silently never arrives on the one order type where the rider is holding the money.
— Emeka, 2026-09-11

### The cash claim is derived from seam 5's argument, not read from `orders.total_kobo`
§3.1b says debt `+= total_kobo`. Seam 5 computes the claim as `_amount_kobo + earnings_credited`, which is
identical to `total_kobo` for every order that has a vendor, and deliberately different for a custom errand:
there `subtotal_kobo` is the customer's shopping budget, which the rider spends on the customer's behalf
(see `goods_budget` in `settle__components`). Reading `total_kobo` literally would bill the rider for the
customer's groceries. Deriving from Obiora's figure also keeps one authority for what the rider owes —
he computes it from what was actually written, which is the principle the whole check is built on.
— Emeka, 2026-09-11

### Auto-apply is a trigger on `wallet_transactions`, because settlement offers no other seam
`runner_confirm_delivery` calls seam 5 only when the mode is cash, so a digital order has no hook at all and
editing settlement is forbidden (ADR-003). The auto-apply is therefore an `after insert` trigger on
`wallet_transactions`, firing only for a completed `'+'` `earning` row whose wallet belongs to a runner with
`debt_kobo > 0`. It runs inside the settlement transaction, so "one transaction" still holds.

Two deliberate limits. It applies **`earning` only, never `tip`** — tips are never a lever (`01-DESIGN.md` §4.4),
and a rider whose tip is swallowed by a debt they did not choose to incur is exactly how you lose riders. And it
is credit-then-apply rather than apply-then-credit, which the task file asks for and the shipped settlement
function makes impossible; the net effect is identical and nothing outside the transaction can observe the
intermediate balance. The cash path is the one exception to the `tip` rule: there the rider is physically
holding the tip already, so §3.1b applies it too.
— Emeka, 2026-09-11

### Idempotency here cannot use `on conflict (idempotency_key) do nothing`
`apply_wallet_transaction` is a **before** insert trigger that updates `wallets.balance_kobo`. With
`on conflict do nothing`, the trigger still runs and still moves the balance, and then the row is discarded —
a silent double-debit with no row to show for it. The debt ledger's balance trigger has the same shape and the
same trap. Every money write in `000005` therefore pre-checks the idempotency key inside the transaction and
skips the insert entirely, and `debt__write` returns the existing balance so a replay is a no-op that still
answers correctly.
— Emeka, 2026-09-11

### `runner.cash_enabled` ships off, and needs two admins to turn on
The switch is `false`, `is_public = true` (a rider's app has to know whether to offer it at all), and
`requires_dual_approval = true`, so flipping it goes through `admin_settings_pending` exactly like
`pricing.vendor_commission_pct`. Cash is the one lever in this build that can lose real money the moment it
moves, and the audit's standing recommendation is that it stays off at launch (pre-mortem 5.5). A second pair
of eyes costs nothing while the answer is "not yet" and is worth a great deal on the day somebody decides it is.

Behind it, a `before insert or update` trigger on `orders` refuses `payment_method = 'cash'` while the switch is
off. That guard is in a trigger rather than in an RPC on purpose: checkout is not wired yet and whoever wires it
should not be able to create a cash order by accident, from any path, including the service role.
— Emeka, 2026-09-11
