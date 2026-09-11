# Obiora — ledger & settlement core

**Wave 1. Everything in this build stands on your slice.** Four other agents call functions you ship. Get the seams right and the rest of the build is safe; get them wrong and eight people are wrong at once.

Migration: `supabase/migrations/20260911000001_money_foundation.sql`
Branch: `money/obiora`

---

## What you own

1. **`platform_ledger`** — the table, its trigger-free write path, RLS, indexes (contract §2.1).
2. **`record_platform_ledger`** — the only function permitted to write it (§3, seam 4).
3. **`orders.runner_fee_kobo`** — the column, the check, the backfill (§2.5).
4. **`runner_confirm_delivery`** — rewritten to the exact order of operations in §3.1. **You are the only person who ever edits this function.**
5. **The five seams** — real implementations for 1 and 4, correct stubs for 2, 3 and 5 (§3).
6. **`order_settlement_check`** — the invariant, callable standalone (§3.2).
7. **Reconciliation extension** — `wallet_recon_*` does not cover `platform_ledger`. Extend it so a recon run checks platform rows and every delivered order's settlement balance.
8. **Backfill the history.** Every already-delivered order has an unrecorded platform take. Write `platform_ledger` rows for them, with the right idempotency keys, so the admin revenue page is not empty on day one.

## What you must not touch

`apply_wallet_transaction` (ADR-002) · vendor billing · anything under `apps/` except types · another agent's migration.

---

## Requirements (EARS)

- When a delivery is confirmed, the system shall record every kobo of the order total across `wallets`, `platform_ledger` and `runner_debt_ledger` such that the four components sum exactly to `orders.total_kobo`.
- When settlement completes, the system shall call `order_settlement_check` inside the same transaction and abort the transaction if the components do not balance.
- When `runner_confirm_delivery` is invoked a second time for the same order, the system shall write no additional ledger rows.
- Where `settle__runner_commission` returns zero, the system shall credit the runner the full `runner_fee_kobo`, preserving today's behaviour exactly.
- The system shall permit `platform_ledger.signed_kobo` to be negative and shall not permit any wallet balance to be negative.
- When an admin requests a reconciliation run, the system shall report drift in wallets **and** in platform ledger totals **and** list any delivered order that fails the settlement check.

## Acceptance criteria

```
Given a delivered order paid digitally with subtotal ₦11,000, delivery fee ₦810,
      service fee ₦275 and 10% vendor commission,
When  runner_confirm_delivery succeeds,
Then  the vendor wallet is credited ₦9,900,
And   the runner wallet is credited ₦810,
And   platform_ledger holds +₦1,100 (vendor_commission) and +₦275 (service_fee),
And   order_settlement_check returns balanced.

Given that same order has already been settled,
When  runner_confirm_delivery is called again,
Then  it raises or returns without writing a single new row in any ledger,
And   every balance is unchanged.

Given a historical order delivered before this migration,
When  the backfill has run,
Then  platform_ledger contains its vendor commission and service fee,
And   order_settlement_check passes for it.
```

## Checklist

- [ ] `ledger_source` enum, `platform_ledger` table, indexes, RLS (admin select only, no write policy)
- [ ] `record_platform_ledger` — `security definer`, revoked from `anon`/`authenticated`, idempotency-key aware (a duplicate key is a silent no-op returning the existing id, never an error)
- [ ] `orders.runner_fee_kobo` + backfill `= delivery_fee_kobo`
- [ ] Seam 1 `settle__resolve_runner_fee` — returns `runner_fee_kobo`, falling back to `delivery_fee_kobo` when zero
- [ ] Seam 2, 3, 5 stubs, each with a comment naming the agent who will implement it
- [ ] `runner_confirm_delivery` rewritten to §3.1 exactly, one transaction, every idempotency key from the table
- [ ] `order_settlement_check` — raises `settlement_imbalance` with a detail naming each component; `{"skipped":true}` for non-delivered
- [ ] Reconciliation extended to platform ledger + settlement checks
- [ ] Historical backfill, idempotent, safe to run twice
- [ ] `pnpm db:types`, typecheck, lint
- [ ] Report shows: a fresh settlement's ledger rows, the same call repeated with zero effect, and a recon run over the seeded database

## Notes

`wallet_transactions.amount_kobo` has a `> 0` check and carries direction in `direction`. `platform_ledger.signed_kobo` carries direction in its sign. They are deliberately different shapes; do not try to unify them.

Announce on `05-BOARD.md` before and after you push. **Nobody else can push a migration until yours has landed** — you are the head of the queue, so push early even if your UI-adjacent work is unfinished.
