# Cancel-split build — Split-DB report

Branch `split/db`, worktree `C:\Users\DELL\errand_app-wt\split-db`, from `main` at `afa78c7`. Items D1, D2, D3,
D4: all shipped, applied and proven. Written 2026-09-18.

## Migrations applied to the shared database

| Version          | File                                   | Item                                                       |
| ---------------- | -------------------------------------- | ---------------------------------------------------------- |
| `20260917000010` | `the_cancel_split_and_its_preview.sql` | D1, D3 (+ `order__cancel_refusal`, `admin_cancel_preview`) |
| `20260917000011` | `every_cancel_pays_the_split.sql`      | D2                                                         |
| `20260917000012` | `goodwill_after_a_split_cancel.sql`    | a regression D2 caused, found proving it (see below)       |

Each was pushed with `supabase db push --linked` after `supabase migration list --linked` showed only that file (or
010 and 011 together) missing remotely; never `migration repair`. `pnpm db:types` after each push (010/011 added the two
previews and three internals to `packages/db-types/src/database.ts`; 012 changed no signature, so no diff). Each was
first run through `migration-dry-run.mjs` with `split-cancel.test.sql`.

## What was built

**D1 `order__cancel_split(_order_id, _stage, _override_pct)`**: internal (service_role only), `stable`, read-only.
It returns `{order_id, ref, stage, split_stage, rule, refund_pct, is_errand, rider_reported_problem, paid_kobo,
already_refunded_kobo, refund_kobo, vendor_kobo, runner_kobo, platform_kobo}`. It works in integer kobo and rounds the
food share once (`round(S × g / 100.0)`). It asserts refund + stall + rider + Errand = paid − already refunded, and that
no share is negative. "Paid" is fix-second's `order__paid_kobo`. The customer's refund is the remainder, so a checkout
tip comes back and an earlier partial refund comes off the refund first. If the refund would go below zero, Errand's
share absorbs the rest first, then the rider's, then the stall's, each floored at zero. `_override_pct` is clamped to
0..100: 100 is `admin_full_refund`, and any other value replaces g. Rules: `nothing_paid`, `not_started`,
`no_rider_accepted`, `rider_accepted`, `admin_full_refund`, `already_settled`.

**`order__cancel_refusal(_order_id, 'customer' | 'admin')`**: internal. It is the single rule both cancels raise and
both previews report. The new refusal is `errand_already_bought`: a custom errand whose rider has recorded a spend above
zero. The customer's hint points to support.

**D2**: `customer_cancel_order` and `admin_cancel_order` are replaced whole. Each replacement is guarded by the md5 of
the live body it was written against. In one transaction each does:

- refusal
- split at the current stage
- status, intents, offers and rider release (as before)
- refund through `admin__refund_to_wallet`, keys unchanged (`cancel` / F5 derived)
- `order__cancel_pay_shares`: `earning` credits keyed `cancel-vendor:<id>` (stall owner) and `cancel-runner:<id>`
  (rider), no commission, zero writes nothing
- notifications with amounts
- event and audit rows carrying the whole split
- `order__record_retained`, which must equal the split's `platform_kobo` or the cancel raises `cancel_split_mismatch`
- `order_settlement_check`

`admin_cancel_order` now tells the customer (with the refund), the stall and the rider; before, it told nobody.
`order__record_retained`'s metadata `recipient` text now names the split (extract-and-edit).

**D3**: `customer_cancel_preview(_order_id)` is for the order's own customer. `admin_cancel_preview(_order_id,
_refund_pct)` is for admins. Both return the split plus `stage`, `allowed`, `refusal` and `hint`; the shape is written
out in `04-FINDINGS.md`.

**012**: one condition in the refund seam's F4 rule. On an order that already carries a `cancel-vendor:` or
`cancel-runner:` row, any further refund is Errand's money and gets its negative `refund` ledger row. Without it, an
admin's goodwill after a cancel where Errand kept nothing (for example at `preparing`) raised `settlement_imbalance`.

**Not touched**: `vendor_reject_order`, `vendor_respond_to_order`, `orders_auto_decline_stale`, `order__fail_no_runner`,
`admin_resolve_dispute`, `settle__components`, `order_settlement_check` (the shape fix-second built was filled, not
rewritten). **Forward only**: the 53 kept rows from before the split (40,565,039 kobo) are unchanged. All 16 share rows
on the database (11 orders) were written in the same transaction as their own cancel (`cancelled_at = created_at`).

### Decisions the table did not make (request filed for confirmation)

- A rider who reported a problem is paid nothing (contract). The trip share R goes back to the customer, not to Errand.
- `errand_already_bought` also refuses `admin_cancel_order`.
- Shortfall order: the customer's refund first, then Errand, then the rider, then the stall.
- `picked_up` / `en_route` (admin only) use the runner_accepted row with g from `picked_up`.
- A never-settled `disputed` order is read at the stage it was disputed from. A settled one keeps the old rule
  (`already_settled`).
- On the first row everything comes back whatever the override (except that 100 is also a full refund).

## Proofs, as the real actors through REST (`scripts/qa/cancel-split.mjs`, `QA_RIDER_INDEX=5`)

**Cast**

| Role     | Who                                                   | How                                                                       |
| -------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| Customer | `split-db@customer.errand.demo`, a dedicated QA login | places orders with `place_order` and cancels with `customer_cancel_order` |
| Stall    | Chef Obinna's Grill (owner JWT)                       | accepts and advances orders                                               |
| Rider    | Chisom Mbah (index 5, own JWT)                        | accepts offers, reports a problem, records a spend, collects, delivers    |
| Admin    | `qa-admin@errand.test`                                | `admin_cancel_order`, `admin_issue_refund`, `admin_cancel_preview`        |

The service role only reads state back, creates the QA login, puts the rider online at the pickup point, writes the
offer, and calls `order_settlement_check`. The expected amounts are computed in the script from each order's own S, D,
F, runner fee and tip. Each case also checks:

- the preview shows exactly the amounts the cancel then paid
- no commission or other ledger row appears
- each of the three wallets moved by exactly its share
- `order_settlement_check` balances (basis paid, drift 0)
- a second cancel is refused (`order_not_cancellable`) and changes nothing: same wallet, ledger, event and
  notification counts

Two full runs, both `ALL CHECKS PASSED`:

| Run | When                     | Checks | Orders           | Output                                |
| --- | ------------------------ | ------ | ---------------- | ------------------------------------- |
| 1   | after 010 and 011        | 85     | E14857 to E14867 | `split-db/cancel-split-rest-run1.txt` |
| 2   | after 012, the final one | 95     | E14915 to E14925 | `split-db/cancel-split-rest-run2.txt` |

The rows below are from run 2. On every order the rider's fee equals the delivery fee (661 of 661), so R = D, and
Errand's share after a rider accepts is F.

**Row 1: `vendor_pending`, customer.** E14915: S 1,100,000, D 92,535, F 27,500, paid 1,220,035. The customer got
₦12,200.35 back. Stall, rider and Errand got 0.

```
wallet_tx        spend-       1220035  customer  order-payment:9225e6fe-…:909d1fa9-…
wallet_tx        refund+      1220035  customer  refund:9225e6fe-134f-4118-8f43-e16955671c2d:cancel
```

**Row 2: `preparing` (g 50), customer, tip 5,000.** E14916, paid 1,225,035.

| Party    | Rule                  | Amount                                        |
| -------- | --------------------- | --------------------------------------------- |
| Customer | D + F + S × 50% + tip | ₦6,750.35 (92,535 + 27,500 + 550,000 + 5,000) |
| Stall    | S − S × 50%           | ₦5,500.00                                     |
| Rider    | —                     | 0                                             |
| Errand   | —                     | 0                                             |

The stall was told: "You received ₦5,500.00 for the food you prepared." Afterwards the admin issued ₦10.00 goodwill
twice. The result was one wallet row and one −1,000 `refund` ledger row, and the order balanced (012).

```
wallet_tx        spend-       1225035  customer  order-payment:bb0cd946-…:767754a7-…
wallet_tx        refund+       675035  customer  refund:bb0cd946-63e3-4bd4-9e22-4354c1226ca3:cancel
wallet_tx        earning+      550000  stall     cancel-vendor:bb0cd946-63e3-4bd4-9e22-4354c1226ca3
(after the goodwill) wallet_tx refund+ 1000 customer; platform_ledger refund -1000
```

**Row 3: `runner_accepted` (g 20), customer, tip 5,000.** E14917. The stall accepted and marked it ready, and the rider
accepted through `runner_respond_to_offer`.

| Party    | Rule          | Amount    |
| -------- | ------------- | --------- |
| Customer | S × 20% + tip | ₦2,250.00 |
| Stall    | S − S × 20%   | ₦8,800.00 |
| Rider    | R             | ₦925.35   |
| Errand   | F + (D − R)   | ₦275.00   |

The rider was told: "Ngozi Splitcheck cancelled this order. You were paid ₦925.35 for the trip. You are free to take
another." The rider was back online afterwards.

```
wallet_tx        spend-       1225035  customer  order-payment:ecbceb47-…:dfe58a4f-…
wallet_tx        earning+       92535  rider     cancel-runner:ecbceb47-db2f-4e1b-ada3-cc3042263239
wallet_tx        earning+      880000  stall     cancel-vendor:ecbceb47-db2f-4e1b-ada3-cc3042263239
wallet_tx        refund+       225000  customer  refund:ecbceb47-db2f-4e1b-ada3-cc3042263239:cancel
platform_ledger  cancellation_retained     27500  Errand    platform:retained:ecbceb47-db2f-4e1b-ada3-cc3042263239
```

**`admin_cancel_order`, no override, at `runner_accepted`.** E14918, as the admin. Customer ₦2,200.00, stall ₦8,800.00,
rider ₦925.35, Errand ₦275.00. The admin preview showed the same amounts. The customer was told "Errand cancelled this
order. ₦2,200.00 is back in your Errand wallet.", and the stall and rider were told too.

```
wallet_tx        refund+       220000  customer  refund:f62e5354-7a1c-4d43-80e9-0b8d49acc536:a6807a345dc56ccb
wallet_tx        earning+       92535  rider     cancel-runner:f62e5354-7a1c-4d43-80e9-0b8d49acc536
wallet_tx        earning+      880000  stall     cancel-vendor:f62e5354-7a1c-4d43-80e9-0b8d49acc536
platform_ledger  cancellation_retained     27500  Errand    platform:retained:f62e5354-7a1c-4d43-80e9-0b8d49acc536
```

**`admin_cancel_order`, `_refund_pct => 100`, at `runner_accepted`.** E14919. The customer got ₦12,200.35 back (the full
amount paid). Nobody else was paid, and no ledger row was written.

```
wallet_tx        refund+      1220035  customer  refund:0d687036-d08f-4b2f-90e4-b0550e87af8f:9474737ff430d828
```

**A rider who reported a problem.** E14920. The rider accepted, then called `runner_report_problem`, which put the order
in `disputed`. The customer's preview said "This order is already under review.", and `customer_cancel_order` was
refused. The admin then cancelled.

| Party    | Rule                         | Amount    |
| -------- | ---------------------------- | --------- |
| Customer | S × 20% + R                  | ₦3,125.35 |
| Stall    | S − S × 20%                  | ₦8,800.00 |
| Rider    | nothing (reported a problem) | ₦0.00     |
| Errand   | F + (D − R)                  | ₦275.00   |

```
wallet_tx        earning+      880000  stall     cancel-vendor:9087590b-2ae0-428e-927b-6b4d4c0d546e
wallet_tx        refund+       312535  customer  refund:9087590b-2ae0-428e-927b-6b4d4c0d546e:3ca3c15196720acd
platform_ledger  cancellation_retained     27500  Errand    platform:retained:9087590b-2ae0-428e-927b-6b4d4c0d546e
```

**Unpaid.** Card order E14921, waiting at `created`, cancelled by the customer: rule `nothing_paid`, 0 wallet rows, 0
ledger rows, balanced at 0. The second cancel was refused and nothing changed.

**Cash.** Cash is switched off on the live project (`runner.cash_enabled`, a two-admin setting): `place_order` with cash
returns 400 `cash_disabled`. The cancel of a cash order is proven only in the rolled-back dry run (step 16: a cash order
at `preparing` cancels with rule `nothing_paid` and no rows).

**Errand with no rider yet.** E14922, at `ready_for_pickup`: the customer got ₦5,111.10 back, which is everything paid,
₦4,000 budget included. No other rows.

**Errand a rider accepted, nothing bought, tip 3,000.** E14923.

| Party    | Rule        | Amount                                 |
| -------- | ----------- | -------------------------------------- |
| Customer | S + tip     | ₦4,030.00 (budget 400,000 + tip 3,000) |
| Rider    | R           | ₦611.10                                |
| Errand   | F + (D − R) | ₦500.00                                |

```
wallet_tx        earning+       61110  rider     cancel-runner:511d1075-0829-4eab-9734-3be594a3badd
wallet_tx        refund+       403000  customer  refund:511d1075-0829-4eab-9734-3be594a3badd:cancel
platform_ledger  cancellation_retained     50000  Errand    platform:retained:511d1075-0829-4eab-9734-3be594a3badd
```

**Errand with a recorded spend.** E14924. The rider recorded ₦2,500 spent with a receipt. Then:

- The customer's preview showed `errand_already_bought` with "Your rider has already bought the goods with their own
  money, so this errand can no longer be cancelled. Contact support and we will sort it out with you."
- `customer_cancel_order` was refused with the same code and hint.
- `admin_cancel_order` was refused with the same code.
- Nothing moved.

The rider then collected the goods and delivered, and was repaid at settlement: `errand-reimbursement` 250,000,
`errand-change` 150,000, balanced.

**Access.**

| Probe                                                                                              | Result           |
| -------------------------------------------------------------------------------------------------- | ---------------- |
| Another customer calls the preview or the cancel                                                   | `not_your_order` |
| Anon calls the preview                                                                             | 401              |
| Customer or stall calls `order__cancel_split`, `order__cancel_refusal`, `order__cancel_pay_shares` | 403              |
| Customer calls `admin_cancel_preview`                                                              | `forbidden`      |

The dry run repeats these under `set local role authenticated` / `anon`.

## Proofs in the rolled-back dry run (`scripts/qa/split-cancel.test.sql`)

`node scripts/qa/migration-dry-run.mjs supabase/migrations/20260917000012_goodwill_after_a_split_cancel.sql
scripts/qa/split-cancel.test.sql` passes all 20 steps. The steps cover:

- each row of the table, the tip, and preview = cancel
- a second cancel refused, and the shares and kept row written again adding nothing
- the rider problem
- an earlier 1,000 refund (the customer's refund shrinks)
- an earlier refund larger than the cancel refund (Errand's share absorbs the 700 surplus)
- admin cancel with no override, with 100, and with 0 (0 replaces g)
- errands at `ready_for_pickup` and `runner_accepted`, and `errand_already_bought` for customer and admin
- an unpaid card order and a cash order
- a settled disputed order (`already_settled`, 10%, no share rows)
- goodwill after a split cancel (17b). **This step FAILS without 012 and passes with it.**
- 595 finished orders balancing
- access under `set local role`

## Gates, after the last migration (`20260917000012`)

| Gate                                                      | Result                                                                                                    |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `settlement-cancelled-balances.sql`                       | checked 217, failed 0; kept rows 62, 40,857,539 kobo (was 192/0, 53 rows, 40,565,039 before this build)   |
| `settlement-still-balances.sql`                           | checked 389, failed 0                                                                                     |
| `view-execute-privileges.sql`                             | 0 rows                                                                                                    |
| `cancel-split.mjs` (`QA_RIDER_INDEX=5`), run 2            | ALL CHECKS PASSED, 95 checks                                                                              |
| `care-check.mjs` (`QA_RIDER_INDEX=5`), run 2              | ALL CHECKS PASSED — care build, 74 checks                                                                 |
| `loop-end-to-end.mjs` (`QA_RIDER_INDEX=5`), run 2         | ALL CHECKS PASSED — order E14934, drift 0                                                                 |
| `split-cancel.test.sql` via the harness                   | 20/20                                                                                                     |
| `r2-cancelled-order-keeps-its-books` / `r2-split-ready`   | 13/13 / 4/4, after the updates listed below                                                               |
| `r1`, `f4`, `f5`, `f7-f10`, `p1`, `p2` `.test.sql`        | 0 failures each (with 012)                                                                                |
| `r3`, `r4` `.test.sql`                                    | fail on fixtures fix-second's R4 cancelled (E14672, E14659), independent of this build (finding)          |
| `prepush-migration-guard.mjs`                             | **FAILS (exit 1)**: 010, 011, 012 applied but not on `main`; clears when the supervisor merges `split/db` |
| typecheck `@errand/db-types`, `customer-pwa`, `admin-web` | clean                                                                                                     |

Care-check and loop were also green after 010/011, before 012 (run-1 outputs saved).

## `care-check.mjs`: cancel expectations changed

1. **Step 4** (`vendor_pending`):
   - The title says "before the stall accepts — everything back".
   - It now asserts refund = everything paid (was `total × 100%`, the same number), and `vendor_kobo`, `runner_kobo`
     and `platform_kobo` all 0.
   - New check: `customer_cancel_preview` quoted the same refund before the tap.
2. **Step 4 probe comment**: an earlier refund comes off the customer's refund first (the assertion is unchanged).
3. **Step 6** (`runner_accepted`): this asserted only `refund_pct 20`. It now also asserts:
   - refund = 20% of the food + tip
   - `cancel-vendor:` = the rest of the food
   - `cancel-runner:` = R
   - exactly one ledger row, `cancellation_retained` = F + D − R
   - the rider's wallet went up by exactly R, and the stall's by at least its share (the stall's wallet is shared with
     other agents' runs)
   - the order balances (basis paid)
4. **Step 6 notification**: the rider's `order_cancelled` notification now has to say "₦X for the trip" (previously it
   only had to exist).
5. **Step 11**: `order__cancel_split` and `order__cancel_pay_shares` are added to the internals that must be out of a
   customer's reach.

## Other test files changed

- **`r2-cancelled-order-keeps-its-books.test.sql`**
  - Step 1 used to cancel at `preparing` and expect half the total kept. It now cancels at `runner_accepted` and
    expects kept = paid − refund − stall − rider = the split's share.
  - Step 5 used to expect admin 20% to keep 80% of the total. It now expects nothing kept, the stall paid 80% of the
    food, and the customer refunded D + F + 20% of the food.
- **`r2-split-ready.test.sql`**
  - Step 0 and step 2 now pick a kept order from before the split.
  - Step 1 (stand-in rows under the split's keys before a cancel) now expects `cancel_split_mismatch` and nothing kept.

Each change is explained in its file.

## Findings and requests (details in `04-FINDINGS.md`, `05-REQUESTS.md`)

- **Findings**
  - The exact preview shape, for Split-Apps.
  - The admin cancel dialog still quotes `total × pct`, which is now wrong; it belongs to no agent (request filed).
  - `admin_resolve_dispute(cancelled)` on a rider-reported dispute pays the stall nothing, while `admin_cancel_order`
    on the same order pays it.
  - R = D on all 661 orders, so Errand keeps F after a rider accepts.
  - Cancel shares read as "Delivery fee" / "Order earnings" in the wallet history views.
  - The seam regression, fixed by 012.
  - The r3/r4 fixtures.
  - The customer drawer quotes the old number until U1 lands.
- **Requests**
  - Assign the admin cancel dialog and have it render `admin_cancel_preview`.
  - Confirm the three decisions above.

## Left on the database by proofs

These are real orders, as `loop-end-to-end.mjs` and `care-check.mjs` leave them:

- E14857–E14867 (run 1) and E14915–E14925 (run 2), the QA customer's only orders: cancelled with their shares, except
  E14866 and E14924, the delivered errands (E14867 and E14925 are the access-probe orders, cancelled at
  `vendor_pending`)
- each care-check run's orders
- loop orders E14876 and E14934

Settled money cannot be unwound without unbalancing wallets. Every `*.test.sql` was rolled back. The QA customer
`split-db@customer.errand.demo` stays (it has orders) and holds its float.

## Not done

- **A live cash-order cancel through REST**: cash is off on the project, and turning it on needs two admins and would
  open cash ordering to every customer. It is proven in the dry run only (step 16).
- **The migration guard** fails until `split/db` is merged into `main` (by design).
- **The admin cancel dialog** is not changed: it is outside my ownership (request filed).
- **`admin_resolve_dispute`** is not changed: it is outside the contract (finding).
