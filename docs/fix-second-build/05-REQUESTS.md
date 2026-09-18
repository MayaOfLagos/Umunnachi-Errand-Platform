# Fix-second build — requests

Anything outside your ownership (`02-GUIDELINES.md`), or a contract item you
believe is wrong. Format:

```
### [from → to] one-line ask — YYYY-MM-DD
What you need, why, and what you will do meanwhile.
Status: open | answered | done
```

---

### [Refunds → Apps] FYI: small edits in files Apps owns, made because the contract put them on Refunds — 2026-09-18

No action needed; listed so nothing surprises a merge. Admin: `src/lib/actions.ts` translates `order_not_paid` and
`refund_exceeds_paid` (R3); `src/components/orders/order-actions.ts` translates `order_refunded` (R1's re-dispatch
guard); `src/components/money/ledger-labels.ts`, `revenue/_components/earnings-source-chart.tsx` and
`revenue/_components/revenue-overview-tab.tsx` add `cancellation_retained` as "Kept on cancellations" (R2).
Customer: `app/(customer)/_lib/payment-actions.ts` `verifyPayment` fires `dispatch-order` for a paid errand at
`ready_for_pickup` (R4, the card errand's creation path), through the new `src/lib/errand-dispatch.ts`.
Status: done

### [Refunds → next payments build] Fire `dispatch-order` from `paystack-webhook` for a captured errand — 2026-09-18

A card errand whose customer never returns from Paystack is captured by the webhook and then waits at
`ready_for_pickup` until an admin re-dispatches it (finding of the same date). The webhook knows when it moved an
errand: `payments_apply_paystack` returns `order_moved` and `order_status`. Not done here, because only
`dispatch-order` was mine to deploy. Meanwhile the customer app fires dispatch on the return from Paystack, and the
dispatch monitor shows anything left.
Status: open
