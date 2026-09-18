# Cancel-split build — brief

**Owner decision, 2026-09-17: option A.** When a customer cancels a paid order,
the money the customer does not get back goes to whoever did the work: the
stall for food it prepared, the rider for a trip they accepted, Errand for its
service. Until now nobody but Errand kept anything, and until the fix-second
build nothing even recorded it.

Source: four-sides plan section A-B1 ("The cancellation money build") in
`docs/glovo-lessons/01-four-sides-plan.md`, narrowed by the decision below.
**Starts only after `fix2/refunds` is merged**: that build rewrote every refund
path, added `cancellation_retained` ledger rows and taught
`order_settlement_check` the cancelled path as a sum of components. Read
`docs/fix-second-build/reports/refunds.md` first.

## Measured before the decision, 2026-09-17

| Fact                                      | Value                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cancelled orders                          | 165                                                                                                                                                    |
| Money moved on them                       | 161 refunds to customers, ₦1,128,025.43; no stall or rider credit on any                                                                               |
| Cancelled orders that already had a rider | 20, none paid                                                                                                                                          |
| Policy `cancellation.refund_pct`          | created 100, vendor_pending 100, vendor_accepted 50, preparing 50, ready_for_pickup 20 (also used for runner_offered and runner_accepted), picked_up 0 |

## The rule

Write S for `subtotal_kobo` (the food, or an errand's goods budget), D for
`delivery_fee_kobo`, F for `service_fee_kobo`, R for
`least(runner_fee_kobo, delivery_fee_kobo)`, and g for the stage's percentage
in `cancellation.refund_pct`, which from now on means **the share of the food
refunded**.

| Cancelled at                                                                                 | Customer gets back | Stall gets | Rider gets | Errand keeps |
| -------------------------------------------------------------------------------------------- | ------------------ | ---------- | ---------- | ------------ |
| `created`, `vendor_pending`                                                                  | everything paid    | 0          | 0          | 0            |
| `vendor_accepted`, `preparing`, `ready_for_pickup`, `runner_offered` (no rider has accepted) | D + F + S × g%     | S − S × g% | 0          | 0            |
| `runner_accepted` (a rider accepted)                                                         | S × g%             | S − S × g% | R          | F + (D − R)  |

- **Custom errands** have no stall: the stall's share goes back to the
  customer. An errand whose rider has already recorded a spend **cannot be
  cancelled** by the customer (`errand_already_bought`): the rider fronted that
  money and nothing repays them.
- **Nothing paid through Errand** (unpaid, or cash): the order cancels and no
  money moves.
- **Vendor reject, vendor decline, auto-decline, failed dispatch:** unchanged —
  the customer gets everything back and nobody is paid. A stall's or Errand's
  failure is not the customer's cost.
- **A rider who ended the job with `runner_report_problem`** gets no trip share.
- No commission is taken from the stall's or the rider's share: a cancelled
  order is not a sale.
- Every share comes out of the customer's own payment. Errand never pays a
  stall or rider out of its own pocket on a cancel, so no daily cap is needed.
- **Forward only.** Past cancellations stay as recorded by fix-second (platform
  income). All data is demo; no back-pay.

## Who builds what

| Agent          | Scope                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Split-DB**   | the rule in every cancel path, the preview read, the settlement check balancing each cancelled order, notifications with amounts, proofs as each actor                 |
| **Split-Apps** | the customer cancel drawer, the stall's cancellation card, the rider's cancelled screen, the vendor and runner support topics, admin setting label and order money tab |

Split-Apps builds against the contract from the start and verifies against the
real functions once Split-DB is on `main`.

## Definition of done

- A customer cancelling a paid order at each stage in the table sees the exact
  amount back before confirming, and afterwards the customer, stall and rider
  wallets and the platform ledger hold exactly the table's amounts, proven as the
  real customer through REST, twice (the second run changes nothing).
- `order_settlement_check` balances every cancelled order, old and new.
- The customer drawer, stall card and rider screen say who got what, from the
  order's own money rows; nothing is recomputed in TypeScript.
- The runner support topic "nothing is taken off you and nothing is added" and
  the vendor topic "an order that is never delivered earns nobody anything" are
  rewritten to be true.
- `settlement-still-balances.sql`, `loop-end-to-end.mjs`, `care-check.mjs`, the
  migration guard and every touched app's typecheck pass; UI screenshotted at
  360px and 1280px.
