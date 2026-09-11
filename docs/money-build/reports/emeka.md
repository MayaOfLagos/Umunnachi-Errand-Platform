# Emeka — cash on delivery and the debt ledger

Branch `money/emeka` · migration `supabase/migrations/20260911000005_cash_and_debt.sql`

**Status: built, proven end to end against the live schema, and waiting on Amaka's `000004` to reach `main`
so it can be pushed** (`07-REQUESTS.md` — it is applied to the database but not in the repo, and `db push`
refuses on the mismatch). Everything below was run through the real `runner_confirm_delivery` on the hosted
database inside one transaction that was rolled back, with the migration prepended — Nkiru's method, `06-LOG.md`.

The whole suite was run twice against two different schemas: once with `000003` applied (Chidi's commission
live) and again after `000004` landed (Amaka's plans live). **Identical results both times** — because seam 5
reads what settlement actually wrote rather than recomputing it, a change to the commission upstream changes
the numbers in the rows and never the arithmetic. I also diffed the live definitions of the three functions I
`create or replace` before and after those two migrations: byte-identical, so my copies revert nobody's work.

**The recommendation has not changed: cash stays off at launch.** `runner.cash_enabled` ships `false`,
and turning it on needs two admins. Everything in this slice exists so that the day somebody does turn
it on, nothing about it is a surprise.

---

## What shipped

| | |
| --- | --- |
| `payment_method` enum · `orders.payment_method` · `'cash'` on `payment_provider` | Contract §1, §2.5. Backfilled from what was actually written: an order the customer's wallet was debited for is `wallet`, an order with its own gateway intent and no wallet debit is `card`. Nothing historical is cash. |
| `orders_guard_cash_payment` trigger | Refuses `payment_method = 'cash'` while `runner.cash_enabled` is false — **from every path, including the service role.** |
| `runner_debt_ledger` + `runners.debt_kobo` / `cash_eligible` / `debt_blocked_at` | Contract §2.2. RLS: a rider reads their own rows, an admin reads all, **nobody writes**. |
| `apply_runner_debt_transaction` | The balance trigger, shaped exactly like `apply_wallet_transaction`: stamps `balance_after`, maintains `debt_kobo` and `debt_blocked_at`, raises `debt_underflow` rather than going negative. |
| `debt__write` | The only writer of the debt ledger. Returns the new balance; a replayed idempotency key is a no-op that still answers correctly. |
| `settle__payment_mode` (seam 3) | `'cash'` or `'digital'`. An order that does not exist answers `'digital'` — settlement must never treat an unknown order as cash. |
| `settle__runner_debt` (seam 5) | Contract §3.1b, below. |
| `wallet_transactions_auto_apply_debt` trigger | Earnings clear debt before they are spendable. `earning` only, never `tip`. |
| `runner_repay_debt(bigint)` | Pay in from the wallet. A **suspended** rider may still repay, on purpose. |
| `admin_write_off_runner_debt` · `admin_set_runner_cash_eligible` | Both audited, both notify the rider. |
| `runner__require_under_debt_ceiling` · `runner__can_take_order` · `runner__require_can_take_order` | The ceiling, in one place, called from three. |
| `runner_status_guard_debt_ceiling` trigger | The same rule where a later migration cannot delete it. |
| `runner_debt_summary` · `runner_debt_entries` · `admin_runner_debt` · `runner_cash_config()` | The read models for Kelechi and Uche, agreed in `07-REQUESTS.md`. |
| `debt__seed_demo()` | Demo data by replaying real settled orders through seam 5. |
| Settings + `key-meta.ts` | `runner.cash_enabled` (**false**, public, **dual approval**), `runner.max_debt_kobo` (₦5,000), `runner.debt_auto_apply_earnings` (true), on a new **Runner & cash** tab. |

Three existing functions carry one new line each, marked `-- EMEKA`: `runner_set_status`,
`runner_respond_to_offer`, `find_dispatch_candidates`. **`runner_confirm_delivery` is untouched.**

---

## How a cash order settles, and why it balances

Contract §3.1b, and Obiora's note in `07-REQUESTS.md`, are the same model expressed two ways. Two things
fall out of it that are not in either text, and both are in `06-LOG.md`:

**1. Step 6 credits the rider unconditionally, so seam 5 reverses it rather than skipping it.** §3.1 step 7
says the wallet credit "does not happen" on a cash order — but step 6 belongs to Obiora and is not conditional,
and nobody but Obiora edits that function (ADR-003). So the seam writes matching `'-'` rows *of the same
`tx_type`*. `settle__components` counts by type, so `runner_net` and `tip` net to zero and the balance ends
where it started. The type has to match: an `adjustment` row would not net, and the check would fail.

It is also the better ledger. The rider's history reads **"Delivery fee +₦769.50 · Cash in hand — applied to
what you owe −₦769.50"**, which is what actually happened, instead of an earning that silently never arrives
on the one order type where they are holding the money.

**2. The claim is derived from seam 5's argument, not read from `orders.total_kobo`.** `_amount_kobo +
gross earnings credited` is identical to `total_kobo` for every order that has a vendor, and deliberately
different on a custom errand, where `subtotal_kobo` is the customer's shopping budget. Reading `total_kobo`
literally would bill the rider for the customer's groceries.

### The ₦12,085 order, run for real

`E12775`: ₦11,000 basket · ₦810 delivery · ₦275 service fee · no tip. Vendor on 10%; this rider is on
Chidi's seeded 5% commission override, so the runner commission is ₦40.50 rather than ₦81 — which is the
point of reading what was written rather than recomputing it.

```
runner_confirm_delivery → { payment_mode: "cash", fee_kobo: 81000, commission_kobo: 4050,
                            net_fee_kobo: 76950, debt_kobo: 1131550, balance_kobo: 2800000 }
```

| Ledger | Row | Kobo |
| --- | --- | --- |
| Vendor wallet | `earning` `+` "Order earnings (10% commission)" | **+990,000** |
| Runner wallet | `earning` `+` "Delivery fee ₦810.00 less Errand commission ₦40.50" | +76,950 |
| Runner wallet | `earning` `−` "Cash in hand — applied to what you owe" | −76,950 |
| Platform ledger | `vendor_commission` | +110,000 |
| Platform ledger | `service_fee` | +27,500 |
| Platform ledger | `runner_commission` | +4,050 |
| Runner debt | `cash_collected` "Cash collected from the customer on E12775" | **+1,208,500** |
| Runner debt | `earnings_applied` "Your earnings on E12775 — you kept them in cash" | **−76,950** |

Rider's wallet balance before and after: **2,800,000 → 2,800,000.** Debt after: **1,131,550**, which is
`vendor_net 990,000 + platform_take 141,550` — exactly what settlement said they owe.

```
order_settlement_check(E12775) → balanced: true, drift_kobo: 0
  total 1,208,500 = vendor_net 990,000 + runner_net 0 + tip 0
                  + platform_take 141,550 + debt_recorded 76,950 + goods_budget 0
```

**Run twice.** A second `runner_confirm_delivery` raises `bad_status` before a row is written; a second
`settle__runner_debt` with the same figure writes nothing because both idempotency keys already exist:

```
before { debt 1131550, wallet 2800000, wallet_rows 3, debt_rows 2, platform_rows 3 }
after  { debt 1131550, wallet 2800000, wallet_rows 3, debt_rows 2, platform_rows 3 }   unchanged: true
check_still_balances: true
```

---

## Auto-apply

`runner_confirm_delivery` calls seam 5 only for a cash order, so a **digital** order has no seam at all and
editing settlement is forbidden. Auto-apply is therefore an `after insert` trigger on `wallet_transactions`,
firing only for a completed `'+'` `earning` row whose wallet belongs to a runner with `debt_kobo > 0`. It runs
inside the settlement transaction, so "one transaction" still holds. It is credit-then-apply rather than
apply-then-credit, which the task file asks for and the shipped settlement function makes impossible; the net
effect is identical and nothing outside the transaction can observe the intermediate balance.

`E12776`, a digital order for the same rider while they owed ₦11,315.50 — ₦810 fee (₦769.50 net) and a ₦200 tip:

| | |
| --- | --- |
| Wallet rows | `earning` **+76,950** · `earning` **−76,950** "Applied to what you owe Errand" · `tip` **+20,000** |
| Debt row | `earnings_applied` **−76,950**, balance after 1,054,600 |
| Wallet balance | 2,800,000 → **2,820,000** — moved by the tip and nothing else |
| Debt | 1,131,550 → **1,054,600** |
| Check | `balanced: true`, drift 0 |

**The tip is not touched.** Tips are never a lever (`01-DESIGN.md` §4.4), and a rider whose tip is swallowed by
a debt is a rider you lose. The cash path is the one exception, and only because the rider is physically holding
the tip already. Run twice: `bad_status`, and every number identical.

---

## Repayment

`runner_repay_debt(300000)` — ₦3,000 out of the wallet:

| | before | after |
| --- | --- | --- |
| Wallet | 2,820,000 | **2,520,000** |
| Debt | 1,054,600 | **754,600** |

Wallet row: `adjustment` `−` **"Paid in to Errand against cash you collected"**. Audit row: `debt.repaid`,
`{ source: 'wallet', amount_kobo: 300000, debt_balance_kobo: 754600 }`. Run again: both sides move by exactly
₦3,000 again (a repayment is a second *payment*, not a replay — that is correct). A kobo more than is owed:
`amount_exceeds_debt`, detail `454600`, nothing moved.

**No `platform_ledger` row, and that is not an oversight.** The platform's take was recorded at settlement.
A repayment moves money from one Errand liability (the rider's wallet balance) to another (the debt) —
recording it as income again would count the same money twice.

There is also no separate top-up-and-repay RPC. Funding a wallet is the existing Paystack path; repayment is
always wallet → debt afterwards, so there is one place money leaves a rider's wallet for a debt and one row
to audit.

---

## The ceiling

Three defences, all required (pre-mortem 5.5), all in place:

1. **A ceiling.** `runner.max_debt_kobo`, ₦5,000. At or above it a rider cannot go online and cannot take
   another cash order.
2. **Auto-apply**, above — a working rider pays it down without thinking about it.
3. **Eligibility.** `runners.cash_eligible` defaults to **false**. Only riders an admin has switched on can
   be offered a cash order at all.

A third cash order took the rider to ₦8,686.50. They ended their shift and tried to start another:

```
runner_set_status('online')
  → debt_ceiling
    detail: 868650
    hint:   "You are holding ₦8,686.50 of Errand's money from cash orders, which is the limit.
             Pay it in from your wallet to go back online."
  runner_status after: offline        can_take_another_cash_order: false
```

Second attempt: identical, still offline. Then they repaid down to ₦4,999 and the same call succeeded —
status `online`, `debt_blocked_at` cleared by the balance trigger.

**Where the ceiling is enforced, and why twice.** `runner_set_status` carries the explicit check, so the error
arrives early and reads well. A `before update` trigger on `runner_status` carries the same rule, because
Ngozi's `000006` replaces `runner_set_status`, `runner_respond_to_offer` and `find_dispatch_candidates`, and a
straight `create or replace` from main would delete all three guards with nothing failing (raised by name in
`07-REQUESTS.md`). One shared helper, so there is no duplicated logic — only a second place it is called from.

The trigger deliberately exempts `on_delivery → online`, which is the transition `runner_confirm_delivery`
makes when a rider finishes a job. Blocking there would roll back a completed delivery because of a debt
balance, which is the wrong trade by a long way. **The ceiling stops a rider starting a shift, not finishing one.**

---

## The guards, the grants, and the floor

| Case | Result |
| --- | --- |
| Rider not `cash_eligible`, cash order | `runner__can_take_order` → **false** (digital order for the same rider → true) |
| Rider over the ceiling, cash order | **false** |
| `runner.cash_enabled` false, anything writes a cash order | **`cash_disabled`** raised; `payment_method` stayed `wallet` |
| Write-off with a blank reason | **`reason_required`** |
| Write-off ₦500 by an admin | debt row `write_off` with the actor, `platform_ledger` **−50,000** `adjustment` with **no order id**, `audit_log` row `debt.written_off` |
| Cash eligibility off for one rider | `audit_log` `runner.cash_eligible_set`, rider notified |
| `debt__write` repaying past zero | **`debt_underflow`**; 0 negative wallets, 0 negative debts |
| Every delivered order in the database afterwards | **217 checked, 0 unbalanced** |
| `runner.cash_enabled` when the run ends | **false**, public, dual approval **true** |

Grants (contract §7) — `has_function_privilege('authenticated', …)`:

```
settle__payment_mode false · settle__runner_debt false · debt__write false · debt__seed_demo false
runner__can_take_order false · runner__debt_row false
runner_cash_config TRUE · runner_repay_debt TRUE
admin_write_off_runner_debt TRUE · admin_set_runner_cash_eligible TRUE
```

`runner_debt_ledger`: RLS on, one policy (`runner_debt_ledger_self_read`), `authenticated` may **select** and
nothing else, `service_role` may select and **delete** only (so `--reset` can wipe demo data) — the same shape
Obiora gave `platform_ledger` after the privilege defects he found.

`runner_cash_config()` is the one new client-callable read: `{ cash_enabled, max_debt_kobo, auto_apply_earnings }`.
A rider needs their ceiling to plan around it, and `runner.max_debt_kobo` is `is_public = false` by the contract,
so reading it off `admin_settings` is not possible. No double underscore, because this one *is* for clients.

---

## Idempotency: the trap that shaped every money write here

`on conflict (idempotency_key) do nothing` is **wrong** on both ledgers. `apply_wallet_transaction` is a
*before* trigger that updates `wallets.balance_kobo` itself, so a discarded duplicate row still moves the
balance — a silent double-debit with nothing to show for it. The debt ledger's balance trigger has the same
shape and the same trap. Every money write in `000005` pre-checks its key inside the transaction instead, and
`debt__write` returns the balance already there so a replay still answers correctly. Written up in
`08-FINDINGS.md` because **Amaka and Kelechi are both about to write wallet rows.**

---

## Demo data

`debt__seed_demo()` — called by `pnpm db:seed:demo`, **never by the migration** (demo data does not belong in
one). It marks settled orders as cash and replays them through seam 5 exactly as `runner_confirm_delivery`
would, re-running `order_settlement_check` on each, rather than writing ledger rows by hand: demo data
manufactured by a different code path from the real one proves nothing about the real one. It turns
`runner.cash_enabled` on inside its own transaction and asserts it is back off before it returns.

It produces one rider carrying real debt (still working), one blocked at the ceiling, and one cash-eligible
with a clean slate. It skips riders whose wallet cannot absorb the reversal — a rider who has already withdrawn
that money cannot have the order retold as cash — and is idempotent.

---

## Definition of done

- [x] `payment_method` enum; `orders.payment_method` default `wallet`; `'cash'` on `payment_provider`
- [x] `runner_debt_ledger` + the three `runners` columns, RLS, the balance trigger
- [x] `settle__payment_mode` and `settle__runner_debt` replacing Obiora's stubs — **`runner_confirm_delivery` untouched**
- [x] Auto-apply, ordered so debt is cleared before the money is spendable
- [x] `runner_repay_debt`, `admin_write_off_runner_debt`, `admin_set_runner_cash_eligible` — all audited
- [x] Ceiling enforced in `runner_set_status`, in `runner_respond_to_offer`, in `find_dispatch_candidates`, and in a trigger that survives `000006`
- [x] Settings + `key-meta.ts`: `runner.cash_enabled` **false**, `runner.max_debt_kobo`, `runner.debt_auto_apply_earnings`
- [x] Audit actions `debt.incurred`, `debt.repaid`, `debt.written_off`
- [x] Seed: a rider with debt, one blocked, one clear
- [x] A cash settlement's four ledgers, an auto-apply, a repayment and a blocked go-online, each run twice
- [x] `order_settlement_check` balancing on every one, and on all 217 delivered orders afterwards
- [x] `pnpm typecheck` — **9/9 packages**
- [x] `pnpm --filter @errand/admin-web lint` — clean. `packages/ui` cannot lint on `main` either (no eslint in
      its dependency tree); that is pre-existing and not mine, so I am not ticking a repo-wide `pnpm lint`.
- [ ] **`npx supabase db push --linked`** — blocked behind Amaka's `000004`. Announced when it lands.
- [ ] **`pnpm db:types`** — after the push, not before.
- [ ] `pnpm db:seed:demo` run against the pushed schema — after the push.
- [x] `05-BOARD.md`, `07-REQUESTS.md` (two answered, four raised), `08-FINDINGS.md` (seven), `06-LOG.md` (five)

No runner UI in this slice, so no screenshots: the drawer is Kelechi's and the shape of the data behind it is
agreed in `07-REQUESTS.md`.

---

## Say it plainly

Cash on delivery now works, and it is switched off.

`runner.cash_enabled` is `false`, it is marked `requires_dual_approval` so it takes two admins to change, and
underneath it a trigger refuses to write a cash order from any path while it is false. `runners.cash_eligible`
defaults to `false` as well, so even with the master switch on, cash reaches only riders an admin has
deliberately turned it on for. The flow is built, seeded, and proven against real money in the real settlement
function — and the audit's recommendation stands: **leave it off at launch.**

The two things that must be fixed before anyone reconsiders that are in `08-FINDINGS.md`: a refund on a cash
order currently pays the customer out of a debt Errand is still trying to collect, and a rider can withdraw
their whole wallet while owing money. Neither is reachable while the switch is off. Both are reachable the
minute it moves.
