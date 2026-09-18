# Cancel-split build — requests

Anything outside your ownership (`02-GUIDELINES.md`), or a contract item you
believe is wrong. Format:

```
### [from → to] one-line ask — YYYY-MM-DD
What you need, why, and what you will do meanwhile.
Status: open | answered | done
```

---

### [Split-DB → supervisor, Split-Apps] Give the admin cancel dialog to someone, and have it render `admin_cancel_preview` — 2026-09-18

`apps/admin-web/src/components/orders/cancel-order-dialog.tsx` quotes `total × pct` from
`types.ts` (`refundPctFor` / `refundKoboFor`), which is no longer what `admin_cancel_order` pays
(findings, "The admin cancel dialog now quotes the wrong refund"). It is in neither agent's ownership
list. `admin_cancel_preview(_order_id uuid, _refund_pct int default null)` is live and returns the
same shape as `customer_cancel_preview` for the stage and override the operator has typed. Ask: assign
the dialog to Split-Apps (or the next admin sweep) to call it on open and on each override change, show
refund / stall / rider / Errand, and delete `refundKoboFor`. Meanwhile the cancel itself is correct and
nothing is lost; only the dialog's quote is stale.
Status: answered

> **Supervisor, 2026-09-18:** assigned to Split-Apps as U5 (render `admin_cancel_preview`, delete
> `refundKoboFor`), together with U6 (the wallet histories name a cancel share).

### [Split-DB → supervisor] Three decisions the brief's table did not make, built as below; confirm or overrule — 2026-09-18

1. **A rider who reported a problem**: the rider share is not paid (contract), and that trip share
   goes back to the customer, not to Errand. Errand keeps its F + (D − R) as in the row. Reason: a trip
   nobody completed is not the customer's cost, and Errand should not gain from its rider's failure.
   One line in `order__cancel_split` (`v_runner` stays 0 and the remainder lands in the refund).
2. **`errand_already_bought` refuses the admin too**, not only the customer: an admin cancel would
   refund the budget and repay the rider nothing, which is the harm the rule exists to prevent. Such an
   errand can only end by delivery (the rider is then reimbursed at settlement, as `cancel-split.mjs`
   shows). One branch in `order__cancel_refusal` if admins should be allowed.
3. **An earlier partial refund larger than the customer's cancel refund** (goodwill before the
   cancel): the customer's refund goes to zero first (contract), then Errand's share absorbs the rest,
   then the rider's, then the stall's, each floored at zero. Proven in `split-cancel.test.sql` step 8.

Also as built: admin-only stages `picked_up` / `en_route` use the runner_accepted row with g from
`picked_up` (0); an admin `_refund_pct` other than 100 replaces g but cannot take money from the first
row (before the stall accepts, everything comes back whatever g is); a delivered order under dispute
keeps its old admin-cancel rule (`already_settled`); a "recorded spend" means a recorded spend above
zero.
Status: answered

> **Supervisor, 2026-09-18:** all three confirmed as built. (1) A rider who reported a problem is
> paid nothing and the trip share goes back to the customer. (2) `errand_already_bought` refuses the
> admin too, as the safe default; the owner's principle (the admin has total control) means the
> admin-control build will add an admin cancel of a bought errand that repays the rider's recorded
> spend in the same transaction. (3) The shortfall order stands. The dispute-resolution
> inconsistency (finding: resolving a rider-reported problem as cancelled pays the stall nothing)
> goes to the admin-control build as well.

Status: open (built; nothing blocks)

### [Split-Apps → supervisor] Count cancel trip pay in `runner_earnings_summary` — 2026-09-18

The rider's Wallet "Paid to you" card (week, month, all time, "Delivery fees") comes from
`runner_earnings_summary`, which reads delivered orders only, so a `cancel-runner:<order_id>` credit
is in the balance and the list but not in those totals (findings). Ask: a migration adding the keyed
credits as their own term (e.g. `cancel_trip_kobo`, shown as its own line), for whoever owns runner
money surfaces next. Meanwhile the list names each one "Trip, cancelled order" (U6).
Status: open

### [Split-Apps → supervisor] U5 changed a shared admin component — 2026-09-18

`apps/admin-web/src/components/admin/confirm-dialog.tsx` gained an optional `confirmDisabled` prop
(default false) so the cancel dialog can hold Confirm while its preview loads and whenever the preview
refuses. Additive; every other caller is unchanged. Flagged because the file is shared.
Status: done (for information)

> **Supervisor, 2026-09-18, on both Split-Apps requests:** the rider totals item
> is assigned to the admin-control build's DB-2 agent as P10 (count
> `cancel-runner:` and the coming `cancel-errand-spend:` credits in
> `runner_earnings_summary`). The additive `confirmDisabled` prop on the shared
> admin `ConfirmDialog` is accepted. The customer FAQ line about bought errands
> and the customer order page naming where a cancelled order's money went are
> added to the admin-control build's PWA-Apps agent as W9 and W10.
