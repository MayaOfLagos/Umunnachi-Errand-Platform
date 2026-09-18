# Cancel-split build — contract

Migrations: **Split-DB `20260917000010`–`019`.** Split-Apps writes none.

---

## Split-DB

### D1 — one function computes the split

- Internal `order__cancel_split(_order_id uuid, _stage text, _override_pct int default null)`
  returns jsonb `{paid_kobo, already_refunded_kobo, refund_kobo, vendor_kobo,
runner_kobo, platform_kobo, rule}` for the brief's table, using the
  fix-second build's definition of "paid through Errand". Read-only. Pure
  arithmetic in integer kobo, rounded once. `refund + vendor + runner +
platform = paid − already refunded`, asserted inside the function.
- If `paid − already refunded` is less than the order total (an earlier partial
  refund), reduce the customer's refund first; never make a stall or rider share
  negative.
- `_override_pct`: `admin_cancel_order`'s existing `_refund_pct`. 100 means a full
  refund and nobody is paid; any other value replaces g.

### D2 — every cancel path pays the split in one transaction

- `customer_cancel_order` and `admin_cancel_order` call D1, then write: the
  refund through `admin__refund_to_wallet`; the stall's share as an `earning`
  credit to the stall owner's wallet, key `cancel-vendor:<order_id>`; the rider's
  share as an `earning` credit to the rider's wallet, key
  `cancel-runner:<order_id>`; Errand's share as the `cancellation_retained`
  ledger row fix-second introduced. Any share of zero writes no row. Then
  `order_settlement_check`.
- Keep the fix-second guards (idempotency keys, `order_not_paid` semantics,
  never raising for an unpaid or cash order).
- `customer_cancel_order` refuses a custom errand with a recorded spend:
  `errand_already_bought`, hint pointing to support.
- The rider share is written only when a rider accepted (`runner_accepted`) and
  the order carries no `runner_report_problem` event.
- Notifications carry amounts: the stall is told what it received for food
  prepared; the rider is told what they received for the trip.

### D3 — the customer sees the amount before confirming

- `customer_cancel_preview(_order_id uuid)`, for the order's own customer only:
  returns the D1 result plus the stage and whether cancelling is allowed (with
  the refusal code if not). The drawer renders this; nothing is computed in
  TypeScript.

### D4 — proofs

- For each row of the brief's table, a paid order cancelled **as the real
  customer through REST**, run twice: wallets and ledger rows exactly as the
  table; the second run changes nothing; `order_settlement_check` balances.
- `admin_cancel_order` with no override and with `_refund_pct => 100`, as the admin.
- An unpaid order and a cash order cancel with no money rows.
- A custom errand with a recorded spend refuses; one without cancels with the
  goods budget refunded.
- A rider who reported a problem receives nothing on the cancel.
- `settlement-still-balances.sql` and the cancelled-order check over every order.
- `scripts/qa/care-check.mjs` cancel expectations updated to the new amounts,
  each change listed in the report.

---

## Split-Apps

### U1 — the customer cancel drawer

- `apps/customer-pwa/src/app/(customer)/orders/[id]/_components/cancel-order.tsx`
  and `apps/customer-pwa/src/lib/order-care.ts`: render `customer_cancel_preview`.
  One sentence for what has already happened at this stage (the stall has
  started; the food is ready; a rider has accepted), then the exact amount back,
  then, when shares exist, one line saying the stall is paid for the food it
  prepared and the rider for the trip — with amounts. Remove `refundPctKey` /
  `refundPct` / `refundKobo` once nothing reads them. The refusal
  `errand_already_bought` renders as a sentence with the support link.

### U2 — the stall is told what it received

- `apps/vendor-pwa/src/components/orders/cancellation-card.tsx`: "You received
  ₦X for food you prepared" from the order's `cancel-vendor:` wallet row, when
  present. Vendor support topic (`support/_lib/topics.ts`, "A customer cancelled
  an order I had already started") rewritten to the new rule, with no numbers
  typed into copy that settings own.

### U3 — the rider is told what they received

- `apps/runner-pwa/src/app/(runner)/delivery/cancelled/[id]/page.tsx`: "You were
  paid ₦X for the trip" from the `cancel-runner:` row, when present. Runner
  support topic ("The order I was carrying was cancelled") rewritten: the line
  "Nothing is taken off you and nothing is added" becomes the truth.

### U4 — admin

- `apps/admin-web/src/components/settings/key-meta.ts` (`cancellation.refund_pct`):
  label and help say it is the share of the **food** refunded at each stage, and
  that delivery and service fees follow the brief's rule.
- The admin order detail's money view shows the stall and rider cancel credits
  and the retained row with plain labels (check what it shows today first).
