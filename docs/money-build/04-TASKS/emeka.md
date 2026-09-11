# Emeka — cash on delivery and the debt ledger

**Wave 2. This is the most dangerous slice in the build.** Today the customer checkout offers "Cash on delivery — Pay runner in cash", and settlement credits the vendor ₦9,900 and the runner ₦810 **without knowing how the order was paid**. If cash were ever taken, the runner would pocket ₦12,085 *and* Errand would credit ₦10,710 it never received.

Your job is to make cash safe — and then leave it switched off.

Migration: `supabase/migrations/20260911000005_cash_and_debt.sql`
Branch: `money/emeka`
Depends on: Obiora's seams (wave 1).

---

## The schema fact that shapes your whole slice

`apply_wallet_transaction` (`20260907000001_admin_views_batch1.sql:255`) raises `insufficient_funds` on any row that would take a balance below zero. **Runner debt therefore cannot be a negative wallet balance.** It gets its own ledger (ADR-002).

Do not "fix" the wallet trigger. That non-negative invariant protects customer funds and every payout path; relaxing it globally to serve one role is a bad trade, and it was considered and rejected.

## What you own

1. **`payment_method` enum + `orders.payment_method`**, and `'cash'` added to `payment_provider`.
2. **`settle__payment_mode`** — replacing Obiora's stub.
3. **`runner_debt_ledger`** + `runners.debt_kobo` / `cash_eligible` / `debt_blocked_at`, with a trigger mirroring `apply_wallet_transaction`.
4. **`settle__runner_debt`** — replacing Obiora's stub.
5. **Auto-apply** — earnings clear debt before reaching the wallet, when `runner.debt_auto_apply_earnings` is on.
6. **Repayment** — `runner_repay_debt`, paying down from wallet balance or a Paystack top-up.
7. **The ceiling** — `runner.max_debt_kobo` blocks going online and blocks further cash orders.
8. **Admin** — `admin_write_off_runner_debt`, `admin_set_runner_cash_eligible`, both audited.
9. **The switch** — `runner.cash_enabled`, shipping **`false`**.

## How a cash order settles

The runner has physically collected `orders.total_kobo`. So:

- The vendor is credited normally — they are owed their money regardless of how the customer paid.
- The platform records its take normally.
- The runner is credited their net fee and tip normally.
- **And the runner incurs a debt of `vendor_net + platform_take`** — the portion of the cash in their pocket that is not theirs.

`order_settlement_check` still balances, because `debt_recorded` is one of its four components. If your arithmetic makes it fail, your arithmetic is wrong.

## The failure mode you are guarding against

Riders accumulate debt, stop working, and the ledger fills with money that will never arrive. Three defences, all required:

1. **A ceiling.** At `runner.max_debt_kobo` (₦5,000 default) the runner cannot go online and cannot take another cash order.
2. **Auto-apply.** Earnings clear debt before reaching the wallet, so a working rider pays it down without thinking about it.
3. **Eligibility.** `runners.cash_eligible` defaults to **false**. Only riders in good standing, switched on by an admin, can take cash orders at all.

And the standing recommendation from the audit: **cash stays off at launch.** Build it, seed it, test it, prove it, and ship the switch in the off position. Say so in your report.

---

## Requirements (EARS)

- Where `runner.cash_enabled` is false, the system shall not assign a cash payment method to any new order.
- When a cash order is settled, the system shall credit the vendor, the runner and the platform exactly as for a digital order, and shall record a runner debt equal to the vendor's and platform's combined share.
- The system shall never allow `runners.debt_kobo` to be negative.
- The system shall never allow a wallet balance to be negative, and shall not modify `apply_wallet_transaction`.
- Where `runner.debt_auto_apply_earnings` is true and a runner has debt, the system shall apply new earnings to the debt before crediting the wallet.
- Where a runner's debt reaches `runner.max_debt_kobo`, the system shall prevent them going online and shall state the amount owed.
- Where a runner is not `cash_eligible`, the system shall not offer them a cash order.
- When a runner repays debt, the system shall reduce the balance and write an audited ledger row.
- When an admin writes off debt, the system shall record who did it and why.

## Acceptance criteria

```
Given a ₦12,085 cash order: ₦9,900 vendor, ₦810 runner fee, ₦1,375 platform take,
When  it settles,
Then  the vendor wallet is credited ₦9,900,
And   the runner wallet is credited ₦810,
And   platform_ledger records ₦1,375,
And   runner_debt_ledger records +₦11,275 for that runner,
And   order_settlement_check balances.

Given a runner owing ₦11,275 with auto-apply on,
When  they complete a digital trip earning ₦810,
Then  ₦810 goes to the debt, their debt becomes ₦10,465,
And   their wallet balance is unchanged,
And   the ledger shows the earning and the application as separate rows.

Given a runner whose debt has reached ₦5,000 with max_debt_kobo ₦5,000,
When  they try to go online,
Then  they are refused with a message naming the amount owed,
And   runner_status remains offline.

Given runner.cash_enabled is false,
When  an order is created,
Then  payment_method is never 'cash'.

Given a runner who repays ₦3,000 from their wallet,
When  the repayment completes,
Then  debt falls by ₦3,000, the wallet falls by ₦3,000,
And   a debt.repaid audit row exists.
```

## Checklist

- [ ] `payment_method` enum; `orders.payment_method` default `'wallet'`; `'cash'` on `payment_provider`
- [ ] `runner_debt_ledger` + columns on `runners`, RLS, the balance trigger
- [ ] `settle__payment_mode` and `settle__runner_debt` replacing Obiora's stubs
- [ ] Auto-apply inside settlement, ordered so debt is cleared before the wallet credit
- [ ] `runner_repay_debt`, `admin_write_off_runner_debt`, `admin_set_runner_cash_eligible` — all audited
- [ ] Ceiling enforced in `runner_set_status` and in dispatch eligibility
- [ ] Settings + `key-meta.ts`: `runner.cash_enabled` (**false**), `runner.max_debt_kobo`, `runner.debt_auto_apply_earnings`
- [ ] Audit actions `debt.incurred`, `debt.repaid`, `debt.written_off`
- [ ] Seed: one demo runner carrying real debt, one blocked at the ceiling, one cash-eligible and clear
- [ ] Report shows a cash settlement's four ledgers, an auto-apply, a repayment, and a blocked go-online
- [ ] `pnpm db:types`, typecheck, lint

## Notes

**Do not remove the cash option from the customer checkout.** That page is a static mock and rewiring checkout is a separate piece of work; touching it now creates a merge conflict with nobody. Write in `08-FINDINGS.md` that it remains unwired and must not ship enabled.

The runner-facing debt UI is **Kelechi's**. Give him what he needs — a view or RPC with the balance, the ledger and the repayment affordance — and agree its shape in `07-REQUESTS.md`. Build the data, not the drawer.
