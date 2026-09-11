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

### The resolver decision, reversed the same day, and why the reversal is the interesting half
Earlier today I claimed the plan-aware `runner_commission_resolve`, on the argument
that claiming it was the fail-safe branch: if Chidi guarded as well, my
`create or replace` in `000004` would land last and the resolver would be
plan-aware anyway, so the only broken outcome — neither of us acting — was the one
my claiming it removed.

The argument was sound and the conclusion was wrong, because it reasoned about a
function I had not read. By the time I came to write it Chidi had pushed `000003`,
and what he shipped is not the degraded stub the argument assumed. It reads both
of my tables through `to_regclass`-guarded dynamic SQL, and it carries a tier my
migration does not know exists: `runners.commission_pct`, `commission_max_kobo`,
`commission_exempt`, with three riders already seeded onto them. Replacing it
would have deleted that tier, and the symptom would have been a rider's rate
quietly moving — no error, no log line, just a different number.

**The general lesson, which is why this is in the log and not just in the report:**
"whoever acts last wins" is a safe rule only when the thing you are overwriting is
known to be a stub. The moment it might be somebody's real work, last-writer-wins
stops being a safety property and becomes a way to delete it. `03-GUIDELINES.md`
already says *"Read the function before you change it. Two agents have been wrong
about existing billing behaviour this month by assuming."* I very nearly made it
three, and the thing that caught it was reading the applied schema rather than the
notes — `05-BOARD.md` still said `000003` had not been pushed.

So: Chidi owns the ladder. `runner__billing_state` reads `fee_pct`, `cap_kobo` and
`fee_source` straight out of his resolver instead of computing a second one that
has to agree. Contract §4 said this all along and I should have read it that way
first: *"runner_commission_resolve is the single source of truth for the rate ...
Amaka's runner_billing_resolve is the richer read model for UI; it must agree."*
One ladder, read twice, plus the assertion anyway.
— Amaka, 2026-09-11

### The basics are a floor in code, not a setting an operator can lower
`billing.runner_locked_features_when_lapsed` is a settings array, and it has to be
one or an operator cannot tune it. But the rule in `04-TASKS/amaka.md` — *never
gate the basics* — is not tunable: trips, wallet, payouts, ratings and
notifications have to survive a lapse, a cancellation and an admin mistake. So
`runner__never_gated()` is a hard-coded array, every lock list is filtered through
it, and it is applied again per key at the end of `runner__entitlements`, after
the admin feature override. An operator who puts `payouts` in the lapse list gets
a no-op; an admin who switches `payouts` off for one rider gets a no-op. Both are
asserted.

Support is not in `billing.feature_keys` in either audience, which is the
strongest version of the same rule: there is no switch to throw.
— Amaka, 2026-09-11

### Exemption is a concession on the rate; it does not buy features
Mirroring `vendor__entitlements` gave an exempt rider every feature, and the QA
run against real seeded data caught it immediately: the walking-pilot rider Chidi
seeded came back holding `surge_access` and the priority-dispatch badge.

The vendor semantics are defensible on the vendor side — an exempt vendor is an
admin-declared special case. `runners.commission_exempt` means something narrower:
*we charge this rider nothing*. Reading it as *give this rider everything* hands
out the two features this build exists to sell, to somebody nobody charged. An
admin who does want that has two explicit ways to say so — `runner_feature_overrides`,
or `runner_billing_overrides.plan_id` to put a rider on a plan for free — and
both are better than an implicit side effect of a rate decision.

Two corrections fell out of it, both with the same root cause: a runner's `mode`
can be `'exempt'` while they hold a plan, and a vendor's never can. So `lapsed`
and the plan branch of the entitlement ladder key off **the subscription**, not the
mode. Before the fix, an exempted rider whose Pro plan had expired read as not
lapsed and kept every Pro feature.
— Amaka, 2026-09-11

### Adding the runner keys to `billing.feature_keys` would have moved every vendor's entitlements
Contract §2.3 says to add `instant_payout` and `surge_access` to
`billing.feature_keys`, and the runner plans also need `trips`. But
`vendor__entitlements` loops over **every** key in that array and locks anything a
vendor's plan does not list, so appending three runner keys to the shared list
would silently have given all twelve vendors three new locked features and the
admin vendor-feature editor three nonsense toggles.

The list is still the union, because that is what a plan's features are validated
against and a runner plan has to pass. What changed is that
`billing__feature_keys()` now takes `_audience text default 'vendor'`. The default
is the whole trick: `vendor__entitlements` and `admin_set_vendor_feature` both
call it with no arguments and keep resolving to exactly the eleven keys they
always did, with **not one character edited in either function**. The zero-argument
version has to be dropped first or a bare call is ambiguous between the two.
Asserted in the dry run: the vendor key list is unchanged and a vendor's feature
map still has exactly eleven entries.
— Amaka, 2026-09-11

### Audience is enforced at the table, because filtering read sites is the half that rots
The obvious failure for this slice is a vendor plan in a runner's picker or the
reverse, and the obvious fix is to filter every query. I did filter them — but a
filter is a thing the next person has to remember, and there will be a next
person. Four `before insert or update of plan_id` triggers on the tables that bind
a plan to a party make the wrong pairing impossible from any direction: the admin
RPCs, the seed, a service-role script, and whatever gets written next year. A
fifth trigger stops a plan changing sides once anybody is on it.

That turned out to be worth more than the filters. The read sites I found were
mostly cosmetic; the one that would have cost real data was not a read site at all
— the admin plan dialog's feature checklist is a hardcoded vendor list and the
form submits whatever is ticked, so opening `runner_pro` and pressing save would
have stripped `trips`, `instant_payout` and `surge_access` off the plan. No
database constraint can catch that one, which is exactly why the ones that can be
caught should be caught in the database.
— Amaka, 2026-09-11

### A free plan cannot lapse
`billing_apply_payment` gives every subscription a one-month period, including a
₦0 one. Applied to runners unchanged, a rider on the free Runner plan would read
`past_due` the day after their period end and `expired` three days later: a lapse
notification, a locked feature list and a support call, for a plan nobody was ever
billed for. So a zero-price plan short-circuits to `active` in the effective-status
expression, and `billing_expire_due` rolls its period forward instead of expiring
it — one interval from *now* rather than from the old end, so a row that has sat
stale for months lands in the future in one pass instead of needing one cron run
per month it was behind.

**The vendor stack has the same latent bug** — the `free` vendor plan is ₦0 and
`billing_expire_due`'s vendor loop will expire it. Nobody is on it today. Written
up in `08-FINDINGS.md` rather than fixed, because vendor billing behaviour is
explicitly out of scope for this build.
— Amaka, 2026-09-11

<<<<<<< HEAD
## Kelechi — 11 Sep

**Columns are appended, never redefined — including my own.** Chidi kept `earnings_kobo` as the
gross on the two offer views and added `payout_kobo` beside it, and offered to redefine it once the
UI had moved. I asked him not to, and followed the same rule in `000008`: `runner_trips.earnings_kobo`
and `runner_today.earnings_today_kobo` stay the gross, and `payout_kobo` / `paid_today_kobo` are new.
The reason is his own argument turned round: the failure mode is two surfaces showing different
money, and right now that column means the same thing on all four views that carry it. Redefining
three and leaving one is strictly worse than leaving all four. If the gross should go from rider
surfaces entirely, it is one migration changing all four in one commit, not a drift.

**A settled trip's commission is read, never recomputed.** `runner_trips.commission_kobo` comes from
`platform_ledger` for a delivered order and from the live resolver only for one still in flight. The
alternative — running today's rate over history — means a trip settled at 0% redraws itself at 10%
the first time an admin changes the platform default, and a rider who screenshots their trip list is
then holding proof that Errand changes numbers after the fact. Cost: a per-row index lookup on a
paginated list.

**A `security_invoker` view does not launder function `EXECUTE`.** Obiora wrote this down and I still
walked into it: my first `runner_trips` called `runner__commission_on`, which is revoked from
`authenticated`, so every rider would have had a permission error on their own trip list. It calls
`runner_trip_earnings` now, which Chidi granted. There is a standing assertion — check 3 in
`scripts/qa/runner-money-surfaces.test.sql` greps the live view definition for `runner__`. Worth
copying into any slice that writes one of these.

**The two-argument `runner_request_payout` is dropped, not left beside the three-argument one.** Two
overloads differing only by a defaulted argument make every existing two-argument call ambiguous, and
PostgREST resolves it by luck rather than by rule. The runner PWA is the only caller and moves in the
same commit.

**The payout fee is resolved inside the function and the client is never part of the arithmetic.**
The drawer shows the fee and the total leaving the wallet before the tap; `runner_request_payout`
then resolves the same fee again from the plan and ignores anything sent to it. A rider shown ₦0 and
charged ₦50 is precisely the failure this slice exists to prevent, and the only way to be sure of it
is for the number the rider saw and the number that is charged to come from the same place twice.

**The break-even is computed per trip, and it is allowed to lose the sale.** Each delivered order in
the window goes through `runner__commission_amount(fee, pct, cap)` under every plan's own percentage
and cap, because the cap binds on a long trip under one plan and not the other and
`trips × average fee × rate difference` is a number a rider can disprove from their own trip list. On
the seeded data it tells the rider holding Runner Plus that the free plan would have left them ₦445
better off, and the screen says so. A line that can only ever recommend an upgrade is an advert.

**The grace notice says both halves.** `runner__grade_floor` floors a rider to silver while the
30-day window is open **or** while they are under 20 trips, so telling a rider only about the date is
a lie to whoever is short on trips. `runner_score_state()` returns `by_window`, `by_trips`,
`ends_at` and `trips_to_go` and the screen renders whichever apply. It also never renders
`grade_floor.reason`, which is mojibaked on the live database — `08-FINDINGS.md`.

— Kelechi
=======
### A migration proved correct through the Management API is proved correct for a superuser
Two access defects shipped in `000004` and Uche found both with a role-switch probe. Neither
was a data leak — both were lockouts, the safe direction — but between them they made the
runner plan screen unbuildable, and I had "proved" that migration three times before pushing it.

The reason all three proofs missed it is the thing worth writing down. **`supabase db query
--linked` connects as a superuser.** Two consequences, and they conspire:

- every `revoke ... from authenticated` is invisible, because a superuser bypasses grants;
- `auth.uid()` is null, so every `has_role(auth.uid(), 'admin')` guard in this codebase takes
  its *internal* branch — the one written for cron and settlement.

So a `begin; … rollback;` dry run exercises exactly one caller: an omnipotent one with no JWT.
Everything about privilege, RLS and role-gating is untested by it, and it looks green. My
`runner-plans.test.sql` has eleven sections and asserts the entitlement floor against an admin
override — and it could not have caught either defect, because it never stopped being a
superuser.

**What I would tell the next person:** a dry run proves arithmetic, not access. If a slice adds
a `revoke`, a `grant`, an RLS policy, a `security definer` guard or a view over a function, it
needs a second kind of test — `set_config('role', 'authenticated', true)` plus a real uid in
`request.jwt.claims`, run once per role that matters. It costs about forty lines.
`scripts/qa/runner-billing-access.sql` is mine; Uche's grant probe and Ngozi's assertions 14/15
are the same idea. Against the unfixed schema mine reports the two defects in plain English,
which is the test I should have written before pushing rather than after.
— Amaka, 2026-09-11

### The lockout is the symptom; the grant is not the cure
The obvious fix for "`runner_billing_state` raises permission denied for everyone" is to grant
`execute` on `runner__billing_state` to `authenticated`. It works, it is one line, and it would
have turned a lockout into a disclosure: that function has no guard of its own — it is the
unguarded internal both resolvers read — so EXECUTE on it lets any signed-in rider read any
other rider's rate, cap, plan, period, and the note an admin typed when they set an override.
The view's `where` clause does not protect a direct call to the function the view happens to use.

Obiora's settled shape is a guarded wrapper the invoker may call, with the real function staying
shut. His is admin-only because his surface is; mine has to be **self-or-admin**, because a rider
reads their own row through this view. `runner_billing_resolve` already was that function, so the
view now reads through it and the internal stays revoked. Cases 8 and 9 of the probe exist to
assert the thing the fix must not have loosened, and they passed before and after.
— Amaka, 2026-09-11
>>>>>>> main
