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

### The commission resolver has one owner, and it is the migration that ships first
Settled with Amaka in `07-REQUESTS.md`: `runner_commission_resolve` stays in `20260911000003` and
`20260911000004` does not `create or replace` it. It reads `runner_billing_overrides` and
`runner_subscriptions` through `to_regclass` and dynamic SQL, and pulls every column out of
`to_jsonb(row)` rather than naming it in the query text — so a column that does not exist yet
reads as null instead of failing to parse, and the plan branch simply starts working when the
tables arrive.

A resolver defined by two migrations has a last-writer-wins bug in it from the moment either
owner edits, and this is the function that decides what every rider is paid. The `to_jsonb`
trick is what made one owner cheap enough to be obviously right: it is the same shape as
Obiora's `settle__debt_applied`, which answers 0 before Emeka's debt ledger exists and tells the
truth afterwards with no edit.

Cost of the choice: the dynamic reads are wrapped in `exception when others then <no override> /
<no subscription>`, so a table shaped differently from contract §2.3 reads as "no plan" rather
than taking a delivery down. That is the safe direction — it falls back to the platform default,
never to 0 — but it means a genuine schema mismatch is silent. The four object shapes I depend
on are tabulated in `07-REQUESTS.md` so the mismatch gets caught by reading rather than by a
rider being quietly overcharged.
— Chidi, 2026-09-11

### An exemption outranks a plan; a per-rider rate does not
Both are "an override" and the contract's frozen `source` list has one value for them, but they
sit on opposite sides of the plan in the ladder:

```
overrides.mode = 'exempt'  OR  runners.commission_exempt   -> exempt     ABOVE the plan
overrides.custom_fee_pct                                    -> override   ABOVE the plan
an active (or admin-forced) plan                            -> plan
runners.commission_pct                                      -> override   BELOW the plan
pricing.runner_commission_pct                               -> default
```

`runners.commission_pct` is the mirror of `vendors.commission_pct` and sits exactly where the
vendor column sits in `vendor_billing_resolve` — below the plan. The exemption does not, and the
reason is the failure it prevents: a rider buys Runner Pro at ₦5,000/month for a 0% rate, and a
`commission_pct = 10` somebody set on their row in March silently keeps charging them 10%. A
monthly payment is a newer and more specific statement than a stale column, so the plan wins on
rates. An exemption is not a rate — it is a decision an admin made about a person, usually with a
reason in `commission_note` — and a rider buying a plan is not a reason to start charging them.
So exempt wins, wherever it is written.

The practical consequence for Uche's admin page: toggling "exempt" on a rider always works, and
setting a per-rider percentage on a rider who holds a plan does nothing until the plan lapses.
The page should say so rather than letting an admin discover it.
— Chidi, 2026-09-11

### The offer card asks seam 1 for the fee, not `orders.runner_fee_kobo`
`runner_trip_earnings` calls `settle__resolve_runner_fee(_order_id)` — Obiora's seam, the
function settlement itself calls — rather than reading the column with its own copy of the
`> 0` fallback. Two lines saved is not the point; pre-mortem 5.6 is. The disclosure exists so the
number on the card before acceptance is the number that reaches the wallet, and the only way to
guarantee that is for both to be the same function call. If Obiora ever changes what a rider is
paid (and Nkiru has already raised one reason he should — the `> 0` guard cannot tell "not set"
from "deliberately zero"), the offer card changes in the same commit, with nothing for me to
remember.

Same reasoning one level down: the arithmetic lives only in `runner__commission_amount`, and
both the seam and every disclosure go through `runner__commission_on`. There is exactly one
`round()` in the commission path.
— Chidi, 2026-09-11

### "Zero is invisible" is a boolean, not a convention
`show_commission` is false whenever the deduction is zero, and it is carried on every disclosure:
the two views, `runner_trip_earnings`, `runner_commission_preview`. The alternative — letting
each surface decide with `commission_kobo === 0` — is the kind of rule that holds on three
screens and fails on the fourth, and the fourth screen is where a rider on a zero-rate platform
learns that Errand has commission machinery it has not switched on yet.

Underneath it, zero was already a no-op in three independent places and I did not have to build
any of them: `platform__write` returns null without inserting when the amount is 0, Obiora's
`commission.charged` audit row is gated on `> 0`, and `runner_confirm_delivery` credits
`v_fee - v_comm`, which is the whole fee. Verified rather than assumed — the exempt trip E12751
settled with **two** `platform_ledger` rows where the others have three, and no audit row.
— Chidi, 2026-09-11

### A view does not launder function EXECUTE, so the disclosure is one granted function
Obiora's finding, applied. The commission line needs `settle__resolve_runner_fee` and
`runner__commission_on`, both internal and both revoked from `authenticated`, and a
`security_invoker` view calling either would fail for the rider it is for. So the two views call
exactly one function — `runner_trip_earnings`, `security definer`, granted to `authenticated`,
with a self-or-admin guard inside — and it calls the internal pair as its definer.

That shape also keeps the admin case working. `runner_pending_offers` is readable by admins as
well as by the rider, so the disclosure could not be a `runner_*` RPC that resolves the caller
with `runner__resolve()`: an admin is not a runner, `runner__resolve()` would raise, and the
whole view would fail for them rather than returning a row without a commission line.
`runner_commission_preview` is the caller-resolving version, for surfaces that have no order.
— Chidi, 2026-09-11
### Amaka owns the plan-aware `runner_commission_resolve`, not Chidi
`000003` runs before my tables exist, so Chidi's resolver cannot see a plan. The contract
offered two ways out and demanded exactly one of us take it. I took it, for one reason that
decides it: **taking it is the fail-safe branch.** If we both act, my `create or replace` in
`000004` lands last and the resolver is plan-aware anyway. If only I act, it is plan-aware. The
only broken outcome is neither of us acting, and me owning it is what removes that outcome —
whereas if I had left it to him, a `to_regclass` guard that quietly returns the default forever
looks exactly like a working resolver.

Second reason: a guard is invisible when it fails. `to_regclass(...) is not null` degrading to
the platform default is indistinguishable, from the outside, from a runner who genuinely has no
plan. A rider on Runner Pro would be charged 10% instead of 0% and the only symptom is a number
that looks plausible. I would rather the plan tier exist in exactly one function body, written
in the migration that also creates the tables it reads.

`runner_commission_resolve` is therefore a projection of `runner__billing_state` — the same
unguarded internal that `runner_billing_resolve` reads. The two cannot disagree on `fee_pct` or
`cap_kobo`, because there is only one expression. The QA assertion contract §4 asks for is still
shipped (`scripts/qa/runner-plans.mjs`), because "cannot disagree by construction" is an argument
and an assertion is evidence.
— Amaka, 2026-09-11

### The basics are a floor in code, not a setting an operator can lower
`billing.locked_features_when_lapsed` is a settings array, and the runner equivalent has to be
one too or an operator cannot tune it. But the rule in `04-TASKS/amaka.md` — *never gate the
basics* — is not tunable: trips, wallet, payouts, ratings and notifications must survive a lapse,
a cancellation and an admin mistake. So `runner__never_gated()` is a hard-coded array and every
lock list is filtered through it. An operator who adds `payouts` to the lapse list gets a no-op
rather than a rider who cannot be paid. Support is not in `billing.feature_keys` at all, in either
audience, which is the strongest version of the same rule: there is no key to switch off.
— Amaka, 2026-09-11

### Adding runner keys to `billing.feature_keys` would have changed every vendor's entitlements
Contract §2.3 says to add `instant_payout` and `surge_access` to `billing.feature_keys`, and the
runner plans also need `trips`. But `vendor__entitlements` loops over **every** key in that array
and locks anything a vendor's plan does not list — so appending three runner keys to the shared
list would have silently added three locked features to all twelve vendors and three nonsense
toggles to the admin vendor-feature editor. Nobody asked for that and nobody would have noticed
for a while.

`billing.feature_keys` is still the union, exactly as the contract says, because that is what
`admin_upsert_plan` validates a plan's features against and a runner plan has to pass it. What
changed is that the two entitlement functions now loop over an audience-scoped list —
`billing__feature_keys_for('vendor' | 'runner')` — seeded so that the vendor list is byte-for-byte
the eleven keys vendors have today. Vendor behaviour is unchanged; that is the whole point. Two
one-line edits in vendor functions (`vendor__entitlements`, `admin_set_vendor_feature`), both
logged in `08-FINDINGS.md`.
— Amaka, 2026-09-11
