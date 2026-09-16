# Fix-first build — findings

Anything you discover that is not your item: a bug, a risk, something the plan
got wrong, something another agent is about to get wrong. Format:

```
### [agent] one-line title — YYYY-MM-DD
What you saw, where (`path:line`), and what you would do.
```

---

### [Money] F5 closes four-sides live defect 7: a dispute can no longer mint an unsettled delivered order — 2026-09-16

`admin_resolve_dispute(_outcome => 'delivered')` used to set `status = 'delivered'` and settle nothing
(`supabase/migrations/20260907000002_admin_rpcs.sql:249-251`). On an order that never went through
`runner_confirm_delivery` that produced a delivered order with no vendor earning, no runner fee and no
ledger rows, which `order_settlement_check` would refuse forever. Measured on 2026-09-16: **10 of the 25
disputed orders have no settlement rows** (e.g. E14002); any one of them resolved as delivered would have
done it. `20260915000021` refuses that case with `dispute_never_settled` before any write, reading
"settled" from the rows settlement writes (new internal `order__was_settled(uuid)`: the `delivered` order
event or the six deterministic settlement keys), never from `delivered_at`. Proven through REST as the QA
admin on E14002 (HTTP 400, nothing written), and in `scripts/qa/f5-refund-paths-checked.test.sql` that a
settled disputed order (E14390) still resolves as delivered and the never-settled one still resolves as
cancelled. The admin order page translates the code (`apps/admin-web/src/components/orders/order-actions.ts`).
Closed; nothing further to do.

### [Money] F4 path search: `admin_issue_refund` has no status guard, so refund-then-deliver is live — 2026-09-16

The contract asked for every path that can refund an order which still goes on to `delivered`. Only two
functions write `orders.status = 'delivered'`: `runner_confirm_delivery` and `admin_resolve_dispute`. Of the
seven callers of `admin__refund_to_wallet`, five set a `cancelled_*` status in the same transaction
(`admin_cancel_order`, `vendor_respond_to_order` decline, `orders_auto_decline_stale`,
`customer_cancel_order`, `vendor_reject_order`) and `admin_resolve_dispute` sets `delivered` before it
refunds. The seventh, **`admin_issue_refund`, checks only that the amount does not exceed `total_kobo`** —
it refunds an order at any status, including `preparing` or `en_route`, which the rider then delivers. So
`settle__deferred_refunds` exists and `runner_confirm_delivery` calls it; proven with a rolled-back refund
at `picked_up` then delivery as the rider on E14076 (balanced, drift 0). `admin_issue_refund`'s guard is
unchanged: refunding a live order is a legitimate admin act.

### [Money] F4 guard is `margin earned OR delivered`, one arm wider than the contract — 2026-09-16

The contract says write the refund ledger row only when the order has a positive per-order ledger row.
`platform__write` refuses zero rows (`signed_kobo <> 0`), so a delivered order whose vendor commission,
service fee, runner commission and delivery margin are all zero has **no** ledger rows. Zero such orders
exist today, but F6 makes Eke Market Fresh's `exempt` real (E14674 has no `vendor_commission` row), so the
case is one zero-service-fee setting away. Under the contract's rule alone a refund on that delivered order
would get no ledger row and its next settlement check would fail. `admin__refund_to_wallet` therefore
writes the row when `v_take > 0 OR v_order.status = 'delivered'` (`20260915000020`, commented). The margin
arm is kept because it also covers a delivered order later disputed and resolved as cancelled, which still
carries the margin it earned. Supervisor: say if you want it narrowed.

### [Money] After F4, an admin refund on an UNPAID order is wallet money with no ledger row anywhere — 2026-09-16

`admin_issue_refund` caps the refund at `total_kobo` minus earlier refunds and never asks whether the order
was paid. On an unpaid order the "refund" is money Errand never received. Before F4 it at least appeared
as a negative `refund` ledger row; after F4 (correctly, for every paid undelivered order) it has none, so
the credit is invisible to the revenue page. Live today: **16 such rows, 16,000 kobo, all on
`cancelled_by_customer` orders, 0 with a ledger row** — every one is `scripts/qa/care-check.mjs` step 4's
idempotency probe (1,000 kobo on the unpaid order), so each care-check run adds one. Not fixed: it is
refund policy, not F4. What I would do: in `admin_issue_refund`, cap at what was actually paid (completed
`spend` rows plus captured intents) and raise `order_not_paid` on zero; a goodwill credit for an unpaid
order is `admin_adjust_wallet` with its own ledger source, not a refund. And move care-check's probe onto a
paid order.

### [Money] Four custom errands sit at `vendor_pending` with no vendor, and nothing moves them on — 2026-09-16

E14555, E14556, E14660 (paid) and E14672 (unpaid) are `type = 'custom_errand'`, `status = 'vendor_pending'`,
`vendor_id is null`, the oldest placed 2026-09-12. `orders_auto_decline_stale` filters
`o.vendor_id is not null`, and `vendor_respond_to_order` raises `forbidden` for them
(`vendor__lock_order`), so three customers' money has been held for four days. Dispatch's or the errand
build's territory, not F5's. Found while building the F5 fixture, which had to move stall orders back to
`vendor_pending` because no real one exists.

### [Money] Q20: over the cap, the invitee loses their welcome bonus too — 2026-09-16

The plan's shape — `{"applies": false, "why": "over_cap"}`, referral `ineligible` — withholds both sides.
The invitee did nothing to reach the referrer's cap and entered a valid code. Implemented as the contract
says. Product call: credit the invitee side and withhold only the referrer's reward. The cap counts only
the referrer's own `referral_credit` rows joined by `related_referral_id`, so that change would not change
what is counted.

### [Money] The F7 contract pointer is `02-CONTRACT.md:99`, not `:53` — 2026-09-16

`docs/vendor-build/02-CONTRACT.md:53` is the `vendor_entitlements` bullet; the `vendor_respond_to_order`
line the plan means is 99. Amended at 99.

### [Money] Two agents' QA runs share one rider and collide — 2026-09-16

`loop-end-to-end.mjs`, `care-check.mjs` and `f6-vendor-rate.mjs` all take rider index 4 (Kingsley Agu) from
`.qa/runner-credentials.json`. My first care-check run halted in step 10 with `already_on_delivery`
(E14681) because another agent's loop run had that rider mid-delivery at 11:38. Rerun clean. A parallel
build will keep hitting it; an env override for the rider index would end it.
