# Fix-second build — Refunds report

Branch `fix2/refunds`, worktree `C:\Users\DELL\errand_app-wt\fix2-refunds`, from `main` at `f8765ae`, with
`main` (fix2/riders, `7d12514`) merged in at `78a86f2`. Items R1, R2, R3, R4: all shipped, applied and proven.
Written 2026-09-18. The cancel-split build starts from here: read "R2" below first.

## Migrations applied to the shared database

| Version          | File                                         | Item                      |
| ---------------- | -------------------------------------------- | ------------------------- |
| `20260916000010` | `a_refund_never_exceeds_what_was_paid.sql`   | R3                        |
| `20260916000011` | `dispatch_gives_up_and_refunds.sql`          | R1                        |
| `20260916000012` | `ledger_source_cancellation_retained.sql`    | R2 (enum, its own file)   |
| `20260916000013` | `a_cancelled_order_keeps_its_books.sql`      | R2                        |
| `20260916000014` | `cancelled_check_is_a_sum_of_components.sql` | R2 (shaped for the split) |
| `20260916000015` | `a_paid_errand_goes_to_dispatch.sql`         | R4                        |

Every one pushed with `supabase db push --linked --include-all` after `migration list --linked` showed only that
file missing remotely; Riders' `020`–`022` were brought in byte-for-byte first (`3802e07`, blob hashes matched).
`pnpm db:types` after each push, committed with it. **`dispatch-order` was deployed twice**
(`supabase functions deploy dispatch-order --use-api`): after `011` (R1) and after `015` (R4). No other function
was deployed. Every large function was extracted and edited with each anchor asserted to occur exactly once
(carriage returns stripped first: some live bodies were pushed from a CRLF checkout).

## "Paid", measured properly (the first job)

One definition, `order__paid_kobo(order)` = completed wallet `spend` rows + captured naira card intents
(provider not `internal` — the wallet's own mirror — and not `cash`; status `captured`, `settled`,
`partially_refunded` or `refunded`). Measured 2026-09-16 before any change:

| Fact                                | Brief (spend only)    | Measured properly                                                                                                                                            |
| ----------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Paid orders                         | —                     | 548 of 578: 438 wallet (451,465,937 kobo), 110 card (109,916,166 kobo), none both                                                                            |
| Wallet refunds on orders "not paid" | 38 orders, ₦126,702   | **19 orders, 19 rows, ₦190** (19,000 kobo), every one care-check step 4's 1,000-kobo probe on a card order whose payment failed; 19 of the 38 were card-paid |
| Refunds larger than paid            | —                     | the same 19 orders, 19,000 kobo; nothing else                                                                                                                |
| `failed_no_runner` orders           | 3, no refund path     | 3, **already refunded in full by the seed**: E13998 card 551,750, E14026 card 479,750, E14030 wallet 1,300,000                                               |
| Cancelled orders keeping money      | ~42 orders, ~₦333,718 | 48 orders, 36,050,910 kobo on 2026-09-16; **49 orders, 37,026,938 kobo** on 2026-09-17 before R2 (care-check's 20% cancel adds one per run)                  |
| E14672 (custom errand)              | "card, unpaid"        | **paid**: card captured by the webhook, 1,130,416                                                                                                            |
| Diaspora (Stripe) orders            | —                     | 4 delivered, paid in GBP/USD minor units, no naira amount: read as 0 (finding)                                                                               |
| Tips                                | —                     | a tip is a `tip` row, not paid: E14351 total 797,000, paid 787,000 (finding)                                                                                 |

## R3 — a refund never exceeds what was paid through Errand

- `order__paid_kobo`, `order__refundable_kobo` (paid − refund rows, errand change included): service_role only.
- The seam `admin__refund_to_wallet` raises `refund_exceeds_paid` after its replay return, so a repeat still
  answers with its row; the intent moves to `refunded` against paid, not total.
- `admin_issue_refund` raises `order_not_paid` (detail = ref) when paid is zero and caps at paid − refunded
  (same message as before, detail = remaining).
- `customer_cancel_order`, `admin_cancel_order`, `vendor_respond_to_order`, `orders_auto_decline_stale`,
  `vendor_reject_order` and `admin_resolve_dispute` refund `least(policy, refundable)` and never raise for zero.
  `vendor_reject_order` no longer refuses an unpaid order (only cash orders can reach it unpaid).
- care-check step 4's idempotency probe moved onto a paid live order; the unpaid order is now refused through REST.
- Admin translates `order_not_paid` and `refund_exceeds_paid` (`apps/admin-web/src/lib/actions.ts`).
- No backfill of historical credits: the 19 probe credits stay; R2 records them as the expense they were.

Proofs: `r3-refund-never-exceeds-paid.test.sql` 11/11 (rolled back): unpaid E14566 → `order_not_paid`, rows 0→0;
seam → `refund_exceeds_paid`; card-paid E14672 paid+1 refused with detail = paid, 1,000 twice → one row, intent
`partially_refunded`; customer cancel, admin cancel, vendor decline, auto-decline and vendor reject each after a
1,000 refund → refund = paid − 1,000, total refunds = paid; unpaid orders cancel and vendor-reject with 0 refunded;
`admin_resolve_dispute` asked for total + 5,000 refunds exactly what was paid. **REST as the QA admin**
(`fix-second-refunds.mjs r3`): `admin_issue_refund` on unpaid E14566 → 400 `order_not_paid` twice, nothing
written; on E14030 (paid, refunded in full) → 400 exceeds (0); `order__paid_kobo` / `order__refundable_kobo` →
403 as a customer, 401 as anon. care-check (after R3, and again at the end): "an admin refund on the unpaid order
is refused: nothing was paid through Errand — `order_not_paid`" and "cancelling it refunds only what is left".

## R1 — when dispatch gives up, the customer is refunded in full

`order__fail_no_runner(order, detail)`, service_role only, under an advisory lock: `ready_for_pickup` /
`runner_offered` → `failed_no_runner`, offers expired, one `failed_no_runner` event (paid, refund, previous
status), everything refundable back through the seam with key `no_runner`, the customer and the stall told, the
settlement check last. An order that moved on (a rider accepted, the customer cancelled) is left alone and
reported `order_moved_on`; the old edge code overwrote it. A repeat writes nothing at all (no refund, event,
notification or audit row). `dispatch-order` calls it instead of its two direct writes and the refund TODO.
`admin_redispatch_order` now refuses `order_refunded` for a refunded failed order (admin translates it): without
it, a re-dispatched refunded order would be delivered free.

**Backfill** through the same function: E13998 paid 551,750, already refunded 551,750, newly refunded 0;
E14026 479,750 / 479,750 / 0; E14030 1,300,000 / 1,300,000 / 0. **Total newly refunded: 0 kobo** (the seed had
refunded all three).

Proofs: `r1-dispatch-gives-up-and-refunds.test.sql` 10/10. **Through the deployed function** (`r1`): Okezie
Okonkwo placed E14738 (wallet); Chef Obinna's Grill accepted and marked it ready; `dispatch-order` fired with the
owner's JWT with no rider online → 200 `no_runner_matched`, 3 attempts:

```
wallet_tx  spend-   1220035  order-payment:820550d0-...:eabd72d6-...
wallet_tx  refund+  1220035  refund:820550d0-994a-49de-a910-d77421a6acce:no_runner
(no platform_ledger row)
```

Wallet back to exactly ₦30,000.00; customer told "We could not find a rider, so the order was cancelled.
₦12,200.35 is back in your Errand wallet."; stall told. Second dispatch → 409 `wrong_state`, rows 2→2, events
5→5, notifications 10→10. `order__fail_no_runner` → 403 as the customer and the stall; admin re-dispatch → 400
`order_refunded`; customer cancel → 400; admin refund → 400 exceeds; none wrote anything.

**The stall that prepared the food** gets nothing, before and after R1 (finding).

## R2 — a cancelled order's kept money is recorded

Three migrations. `012` adds `ledger_source` `cancellation_retained` (its own file for the enum rule). `013`:

- `order__record_retained(order, at)`: for a cancelled or failed order that never settled, one positive
  `platform_ledger` row, key `platform:retained:<order_id>`, no stall attached (it would read as the stall's
  income on the revenue page); zero writes nothing; a repeat returns the row. Called before the check in
  `customer_cancel_order`, `admin_cancel_order`, `admin_resolve_dispute`, `vendor_respond_to_order`,
  `orders_auto_decline_stale`, `vendor_reject_order` and `order__fail_no_runner`.
- A goodwill refund after the row needs no code: the order now holds a positive ledger row, so F4's rule writes
  the matching negative `refund` row.
- `settle__components` measures an unsettled cancelled/failed order against `paid_kobo` (an unpaid or cash order
  was charged nothing); new keys `paid_kobo`, `retained_kobo`, `basis`, `expected_kobo`. Delivered orders are
  measured exactly as before. `order_settlement_check` checks `cancelled_by_*` and `failed_no_runner`.
- `admin_platform_earnings_daily` gains `cancellation_retained_kobo`; admin labels it "Kept on cancellations".
- The header says in words that who should receive the money was an open owner decision (A-B1).

**The owner decided the split while `013` was being applied**, so `014` (013 was not edited) shapes R2 for it
without building it: `settle__components` adds `cancel_vendor_kobo` and `cancel_runner_kobo`, read from wallet
credit rows keyed **`cancel-vendor:<order_id>`** and **`cancel-runner:<order_id>`** (zero today), counted in the
sum and excluded from `vendor_net`/`runner_net` so a credit typed `earning` counts once. The cancelled check now
reads: **paid through Errand = refunded + kept by platform + paid to the stall + paid to the rider** (every other
component still counted, and zero). `order__record_retained` keeps paid − refunded − stall − rider. Header: the
split is decided and built separately; **no historical re-split**, past cancellations stay platform income.

**Backfill** (`013`, dated at each cancellation): **50 kept-money rows, 38,002,966 kobo** at the push (49 measured
the day before plus one care-check cancel in between); **19 refund-of-unpaid expense rows, −19,000 kobo** (the
care-check probes: Errand's own money, `platform:refund:<wallet row id>`, metadata `backfill = 20260916000013`).
Live now: 52 kept rows, 39,589,011 kobo (the two since are real cancels written by the new code). Before the push
every existing cancelled order was proven in the rolled-back dry run: 174 checked, 0 failed.

Proofs: `r2-cancelled-order-keeps-its-books.test.sql` 13/13 (includes: 50% cancel keeps the other half; repeat
writer returns the row; goodwill twice → one −1,000 refund row; **deleting the kept row makes
`order_settlement_check` raise `settlement_imbalance`**; admin cancel 20% keeps 80%; dispute resolved half keeps
half; unpaid cancel balances at zero; a care-check probe balances with its expense row; disputed still skipped;
delivered basis `total`). `r2-split-ready.test.sql` 4/4: 552 orders balance after `014`; stand-in stall 30,000 +
rider 5,000 credits before a cancel → kept row reduced by 35,000, balanced, `vendor_net`/`runner_net` 0; an
un-netted 2,500 stall credit → `settlement_imbalance` "paid to the stall 2500". **REST** (`r2`): Okezie placed
E14750; the stall accepted and moved it to preparing; the customer cancelled:

```
wallet_tx        spend-                 1220035  order-payment:4d0d8339-...:ecfa5e29-...
wallet_tx        refund+                 610018  refund:4d0d8339-1e94-4e2f-8d19-854c6fe4994a:cancel
wallet_tx        refund+                   1000  refund:4d0d8339-...:8e4a044fb44d4268   (admin goodwill, issued twice)
platform_ledger  cancellation_retained   610017  platform:retained:4d0d8339-1e94-4e2f-8d19-854c6fe4994a
platform_ledger  refund                   -1000  platform:refund:85a64550-4633-4dd7-9cc8-7a8ced3f62a1
```

Balanced (basis paid, drift 0) after the cancel and after the goodwill; second cancel 400, rows unchanged;
`order__record_retained` 403 as the customer; the admin reads `cancellation_retained_kobo` on the revenue view, a
customer reads no rows. Screenshots: `reports/refunds/revenue-1280.png`, `revenue-360.png` ("Kept on
cancellations", ₦386,130, 51 rows at the time).

## R4 — custom errands no longer stall before dispatch

**Root cause.** (1) `place_order` (wallet) and `payments_apply_paystack` (card) moved every paid order
`created → vendor_pending` whatever its type; `docs/FLOWS.md` and the seeded errands say `created →
ready_for_pickup`. `vendor_pending` only a stall can move (`vendor_respond_to_order` refuses with no vendor;
`orders_auto_decline_stale` filters `vendor_id is not null`). (2) Dispatch would have found nobody:
`find_dispatch_candidates` measures from `orders.pickup_location`, null for an errand. (3) A rider could not have
collected one: `runner_confirm_pickup` needs a pickup code only `vendor_advance_order` mints. (4) Nothing fires
`dispatch-order` for an errand, and it accepted only service/admin/the stall owner. (5) The `created` card errands
never expired because nothing expires any `created` order, and the errand form called `place_order` straight
from the browser, which never returns an `authorization_url`, so a card customer was never sent to pay.

**Fix.** `015`: `order__errand_pickup(prep)` (the point the quote priced from: market, village centre or
dropoff, read from the priced breakdown); `place_order` writes it as an errand's `pickup_location`; a settled
(wallet) or captured (card) errand goes to `ready_for_pickup` with `ready_at`, a pickup code and a
`ready_for_pickup` event; the capture event records the real `to_status`; `admin_cancel_order` expires pending
intents like `customer_cancel_order`. `dispatch-order` accepts the JWT of a vendorless errand's own customer and
answers 409 `already_dispatching` while a live offer exists. The customer app fires it after a wallet errand lands
at `ready_for_pickup` (`errand/new/_lib/actions.ts` → `lib/errand-dispatch.ts`) and after a confirmed card payment
(`verifyPayment`, reading the order, so a webhook-first capture is covered); the errand form pays card and
transfer through `payments-checkout`, as checkout does. Residual: a webhook-only capture waits for an admin
re-dispatch (finding and request).

**The six, resolved as the QA admin through REST** (`admin_cancel_order`, each balanced; a second cancel 400
`order_not_cancellable`, nothing changed):

| Order  | Payment           | Was              | Paid      | Refunded  | Result                                  |
| ------ | ----------------- | ---------------- | --------- | --------- | --------------------------------------- |
| E14555 | wallet            | `vendor_pending` | 125,450   | 125,450   | `cancelled_by_admin`, refunded in full  |
| E14556 | wallet            | `vendor_pending` | 125,450   | 125,450   | `cancelled_by_admin`, refunded in full  |
| E14660 | wallet            | `vendor_pending` | 511,935   | 511,935   | `cancelled_by_admin`, refunded in full  |
| E14672 | card (captured)   | `vendor_pending` | 1,130,416 | 1,130,416 | `cancelled_by_admin`, intent `refunded` |
| E14659 | card (never paid) | `created`        | 0         | 0         | `cancelled_by_admin`, intent `failed`   |
| E14661 | card (never paid) | `created`        | 0         | 0         | `cancelled_by_admin`, intent `failed`   |

Reasons written: "Custom errand never reached dispatch: it was put in a stall queue it has no stall for
(fix-second R4). Refunded in full." / "Unpaid custom errand: the errand form never sent the customer to pay, and
nothing was charged (fix-second R4)." Refund rows: `refund:<order_id>:<derived key>` for 125,450, 125,450,
511,935 and 1,130,416; no ledger rows (no margin earned, nothing kept).

Proofs: `r4-errand-goes-to-dispatch.test.sql` 9/9 (wallet errand → `ready_for_pickup` at Oyeagu market with a
code; the rider is a dispatch candidate, accepts and collects with the code; a card errand waits at `created`,
capture moves it to `ready_for_pickup`, a replay changes nothing; a stall order still `vendor_pending` at the stall
with no code; admin cancel of unpaid E14659 expires its intent). **REST** (`r4`): card errand E14792 waits unpaid
with a pickup point and is cancelled with no money; wallet errand E14793 → `ready_for_pickup`; `dispatch-order`
403 as another customer and as a stall owner; fired **as the customer** it offered Tobe Onwuka (a second fire →
409 `already_dispatching`), the rider accepted → 200 ok; collected with the code, 300,000 spent, delivered:

```
wallet_tx        spend-        511110  order-payment:f9e7e58f-...:87bd56d5-...
wallet_tx        earning+       54999  runner-fee:f9e7e58f-47e9-4d44-9c7c-7f9e625a57e4
wallet_tx        adjustment+   300000  errand-reimbursement:f9e7e58f-47e9-4d44-9c7c-7f9e625a57e4
wallet_tx        refund+       100000  errand-change:f9e7e58f-47e9-4d44-9c7c-7f9e625a57e4
platform_ledger  service_fee    50000  platform:service_fee:f9e7e58f-47e9-4d44-9c7c-7f9e625a57e4
platform_ledger  runner_commission 6111  platform:runner_commission:f9e7e58f-47e9-4d44-9c7c-7f9e625a57e4
```

Balanced, drift 0; the customer's wallet fell by fees + 3,000 of goods and the 1,000 unspent came back; dispatch
again → 409 `wrong_state`, nothing changed. Regression with and without `015`: `place-order`, `order-payment`,
`resume-payment`, `order-cart-inventory`, `order-village-from-point` identical (their failures pre-exist; finding).

## Gates, after the last migration (`20260916000015`)

| Gate                                        | Result                                                                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `settlement-still-balances.sql`             | checked 381, failed 0                                                                                                       |
| `settlement-cancelled-balances.sql` (new)   | checked 187, failed 0; kept rows 52, 39,589,011 kobo                                                                        |
| `view-execute-privileges.sql`               | 0 rows                                                                                                                      |
| `loop-end-to-end.mjs` (`QA_RIDER_INDEX=6`)  | ALL CHECKS PASSED, E14794, drift 0                                                                                          |
| `care-check.mjs` (`QA_RIDER_INDEX=6`), next | ALL CHECKS PASSED, 68 checks                                                                                                |
| `fix-second-refunds.mjs` r3 r1 / r2 / r4    | ALL CHECKS PASSED each                                                                                                      |
| Refunds `*.test.sql` via the harness        | r3 11/11, r1 10/10, r2 13/13, r2-split-ready 4/4, r4 9/9; each run directly raises `qa_dry_run_required` and writes nothing |
| `prepush-migration-guard.mjs`               | **FAILS (exit 1)**: `010`–`015` applied but not on `main`; clears when the supervisor merges this branch                    |
| `pnpm --filter admin-web typecheck`         | clean                                                                                                                       |
| `pnpm --filter customer-pwa typecheck`      | clean                                                                                                                       |

## Files

- `supabase/migrations/20260916000010` … `015` (above); `packages/db-types/src/database.ts`
- `supabase/functions/dispatch-order/index.ts`
- `scripts/qa/r1-…`, `r2-cancelled-order-keeps-its-books`, `r2-split-ready`, `r3-…`, `r4-errand-goes-to-dispatch`
  `.test.sql`; `scripts/qa/settlement-cancelled-balances.sql`; `scripts/qa/fix-second-refunds.mjs`
- `scripts/qa/care-check.mjs` (step 4 only); `scripts/qa/f4-refund-margin.test.sql` (step 0 narrowed to what F4
  forbids: it excludes the two refund-row kinds R2 writes on purpose; step 1 now SKIPPED, no paid
  `vendor_pending` order left)
- admin-web: `src/lib/actions.ts`, `src/components/orders/order-actions.ts`, `src/components/money/ledger-labels.ts`,
  `revenue/_components/earnings-source-chart.tsx`, `revenue/_components/revenue-overview-tab.tsx`
- customer-pwa: `src/lib/errand-dispatch.ts` (new), `errand/new/_lib/actions.ts` (new), `errand/new/errand-form.tsx`
  (submit only), `_lib/payment-actions.ts` (`verifyPayment` only)
- `docs/fix-second-build/04-FINDINGS.md`, `05-REQUESTS.md`; screenshots in `reports/refunds/`

## Left on the database by proofs

Real orders, as `loop-end-to-end.mjs` and `care-check.mjs` leave them: E14738 (`failed_no_runner`, refunded in
full), E14750 (cancelled, kept 610,017, goodwill 1,000), E14792 (cancelled unpaid), E14793 and E14794 (delivered),
and each care-check run's orders. Settled or refunded money rows cannot be unwound without unbalancing wallets.
Every `*.test.sql` proof was rolled back.

## Not done

- **Screenshots of the errand form**: its visual output did not change (the submit path did); the card branch ends
  on Paystack's own page, which a test cannot complete. Proven through REST and typecheck instead.
- **Expiring unpaid `created` orders**: needs a timeout setting nobody has chosen (finding).
- **Dispatch from `paystack-webhook` for a webhook-only card errand**: only `dispatch-order` was mine to deploy
  (request, open).
