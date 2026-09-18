# Cancel-split build — findings

Anything you discover that is not your item. Format:

```
### [agent] one-line title — YYYY-MM-DD
What you saw, where (`path:line`), and what you would do.
```

---

### [Split-DB] The exact shape of `customer_cancel_preview` and `admin_cancel_preview`, for Split-Apps — 2026-09-18

Both are live since `20260917000010`. `customer_cancel_preview(_order_id)` (the order's own customer;
another customer gets `not_your_order`, anon 401) and `admin_cancel_preview(_order_id, _refund_pct)`
(admins; anyone else `forbidden`) return one jsonb:

```
order_id, ref, stage            -- stage = the order's status now
allowed      boolean            -- false: nothing below is computed
refusal      text | null        -- order_not_cancellable | errand_already_bought
hint         text | null        -- the sentence the cancel would raise with
rule         text | null        -- nothing_paid | not_started | no_rider_accepted | rider_accepted
                                --   | admin_full_refund | already_settled (admin, a delivered order under dispute)
refund_pct   int | null         -- share of the FOOD refunded at this stage (g)
is_errand    boolean
rider_reported_problem boolean  -- only when allowed
split_stage  text               -- only when allowed; the stage the table was read at
paid_kobo, already_refunded_kobo,
refund_kobo, vendor_kobo, runner_kobo, platform_kobo   -- bigint | null
```

`customer_cancel_order` now also returns `rule`, `paid_kobo`, `vendor_kobo`, `runner_kobo`,
`platform_kobo` beside the old `refund_kobo`, `refund_pct`, `previous_status`. The money rows the
stall card and rider screen read: wallet rows keyed `cancel-vendor:<order_id>` (the stall owner's
wallet, type `earning`, note "Food prepared for cancelled order E…") and `cancel-runner:<order_id>`
(the rider's wallet, `earning`, note "Trip on cancelled order E…"); Errand's share is the
`platform_ledger` row `platform:retained:<order_id>`, source `cancellation_retained`. Notifications
(`template_key = 'order_cancelled'`, in_app) carry `vendor_kobo` / `runner_kobo` / `refund_kobo` in
the payload and the amount in the body: "You received ₦X for the food you prepared.", "You were paid
₦X for the trip.".

### [Split-DB] The admin cancel dialog now quotes the wrong refund at every stage after vendor_pending — 2026-09-18

`apps/admin-web/src/components/orders/cancel-order-dialog.tsx` (lines 48-54) and
`apps/admin-web/src/components/orders/types.ts` (`refundPctFor`, `refundKoboFor`) compute
`total × pct / 100` in TypeScript, "exactly what `admin_cancel_order` recomputes server-side". That
stopped being true with `20260917000011`: the percentage is now the share of the FOOD refunded, the
delivery and service fees follow the brief's rule, and the stall and rider are paid. At
runner_accepted on E14918 the dialog would say ₦2,440.07 back; the cancel refunds ₦2,200.00 and pays
the stall ₦8,800.00 and the rider ₦925.35. The dialog is not in either agent's ownership list
(Split-Apps owns `key-meta.ts` and the money view). `admin_cancel_preview(_order_id, _refund_pct)`
returns the server's figures, including with an override typed in; the dialog should render it and
drop `refundKoboFor`. Filed as a request.

### [Split-DB] Resolving a rider's reported problem as "cancelled" pays the stall nothing; cancelling the same order pays it for the food — 2026-09-18

A rider who reports a problem puts the order in `disputed` (`runner_report_problem`); 10 seeded
orders sit there now (E14002, E14008, … E14068, all never settled). An admin can end one two ways.
`admin_cancel_order` now runs the split at the stage it was disputed from (the stall is paid for the
food, the rider nothing, Errand F + (D − R), the customer the rest). `admin_resolve_dispute(…,
'cancelled', …, refund)` is untouched (not in this build's contract) and keeps everything it does not
refund as Errand's `cancellation_retained`: the stall that cooked gets nothing. Two admin buttons, two
answers for the same order. What I would do: send the cancelled outcome of a never-settled dispute
through `order__cancel_split` too (the refund becomes the split's, or the admin's figure when it is
larger), or tell admins to cancel rather than resolve a rider-reported problem.

### [Split-DB] On every order the rider's fee equals the delivery fee, so Errand keeps only the service fee after a rider accepts — 2026-09-18

Measured 2026-09-18: 661 of 661 orders have `runner_fee_kobo = delivery_fee_kobo`. The brief's R =
least(runner fee, delivery fee) is therefore always D, and Errand's share at runner_accepted, F + (D −
R), is always F: on the proofs' orders ₦275.00 of a ₦12,200.35 order (stall orders) and ₦500.00 of
₦5,111.10 (errands). The `least` and the D − R term are built and asserted, and matter only if pricing
ever pays a rider less than the delivery fee. Worth knowing before anyone reads the revenue page's
"Kept on cancellations" drop after this build: most of what used to be kept now goes to the stall.

### [Split-DB] A cancel share reads as "Delivery fee" / "Order earnings" in the wallet histories — 2026-09-18

The shares are `earning` rows, as the contract says, so the history views label them by type:
`20260911000008_runner_money_surfaces.sql:340` ("Delivery fee" for a rider's `earning +`) and
`20260908000005_vendor_catalog_money.sql:358` ("Order earnings" for a stall's). The row's own `note`
is precise ("Trip on cancelled order E14917", "Food prepared for cancelled order E14916"), and the
key prefix (`cancel-runner:` / `cancel-vendor:`) identifies it. If the wallet screens should say
"Cancelled order", they can key on the prefix; no database change is needed for it.

### [Split-DB] The refund seam needed one more condition: goodwill after a split cancel (fixed, 20260917000012) — 2026-09-18

Not one of my named items, fixed because the split caused it. After a cancel where Errand keeps
nothing (at preparing: the customer gets D + F + S × g% back, the stall the rest of the food), an
admin's goodwill refund wrote the customer's credit but no expense row, because the seam's F4 rule
(`admin__refund_to_wallet`) writes one only when the order has a positive ledger row or was delivered;
`order_settlement_check` then refused the refund (`settlement_imbalance`, drift = the goodwill). Loud,
rolled back, nothing wrong on the books, but goodwill on such an order could not be given at all.
`20260917000012` adds: an order that already carries a `cancel-vendor:` or `cancel-runner:` row is
Errand's money for any further refund. Proven: `split-cancel.test.sql` step 17b fails without it and
passes with it; `cancel-split.mjs` row 2 issues 1,000 twice as the admin through REST (one wallet row,
one −1,000 `refund` ledger row, balanced).

### [Split-DB] r3 and r4 test files fail on fixtures fix-second's own R4 step cancelled — 2026-09-18

`scripts/qa/r3-refund-never-exceeds-paid.test.sql` refunds 1,000 twice on E14672 and
`r4-errand-goes-to-dispatch.test.sql` admin-cancels E14659. fix-second R4 resolved both as the admin
(E14672 refunded in full, E14659 cancelled unpaid) after those tests were written, so today they stop
at "Refund exceeds the remaining refundable amount" (detail 0) and `order_not_cancellable`
(`cancelled_by_admin`). The failure is independent of this build (the refusals are the unchanged R3
cap and the unchanged closed-order refusal). Each needs a fixture chosen by shape instead of by ref,
the way `r2-cancelled-order-keeps-its-books.test.sql` picks its disputed fixtures. Not changed:
fix-second's files, and not a cancel-split expectation.

### [Split-DB] The customer drawer quotes total × pct until Split-Apps' U1 lands — 2026-09-18

The split is live on the shared database since `20260917000011`. Until U1 ships, the customer cancel
drawer (`order-care.ts`, `refundKoboFor`-style arithmetic) quotes the old number, which after the
stall has accepted is no longer what the cancel refunds (E14916: the drawer's arithmetic would say
₦6,125.17 (`refundKobo`, floor of total × 50%), the cancel refunded ₦6,750.35 and paid the stall
₦5,500.00). The cancel itself is right;
only the quote is stale. It closes when U1 renders `customer_cancel_preview`.

### [Split-Apps] Closed: the customer drawer and the admin dialog no longer quote total x pct — 2026-09-18

Both Split-DB findings above ("The customer drawer quotes total x pct until Split-Apps' U1 lands",
"The admin cancel dialog now quotes the wrong refund") are closed on `split/apps`: the drawer renders
`customer_cancel_preview` (U1), the dialog `admin_cancel_preview` (U5). Proven by cancelling E14935
and E14936 through the drawer's own button: the rows written equal the figures shown, to the kobo.

### [Split-Apps] The rider's "Paid to you" totals leave out a trip paid on a cancel — 2026-09-18

`runner_earnings_summary` (`20260911000008_runner_money_surfaces.sql:398`) sums fees from orders
`where o.status = 'delivered'`, so a `cancel-runner:` credit is in the rider's balance and in the
wallet list (now named "Trip, cancelled order", U6) but not in the Wallet page's "Paid to you" this
week / this month or its "Delivery fees" line. Chisom Mbah, 2026-09-18: several trip shares in the
list, none in "This week". Nothing is wrong with the money; the card under-reports it. What I would
do: add a `cancel_trip_kobo` term to the summary from the keyed rows. A migration, so not mine
(request filed).

### [Split-Apps] The stall's week and month figures now include cancel shares; the hints said "Delivered orders only" — 2026-09-18

`vendor_wallet_summary` sums every `earning`, so since `011` the Wallet page's "This week" / "This
month" include what cancellations paid for food prepared. The hint under them said "Delivered orders
only"; it now says "Includes pay for cancelled orders" (U6, `wallet/page.tsx`). "Sales today" on the
stall's Today page reads delivered orders and is unaffected.

### [Split-Apps] The customer FAQ "Can I cancel an order?" does not know about errands a rider has bought for — 2026-09-18

`apps/customer-pwa/src/app/(customer)/support/page.tsx:209` says "Yes, up until a rider has collected
it". A custom errand whose rider has recorded a spend is refused earlier (`errand_already_bought`).
The drawer says so when it happens (U1, E14937); the FAQ does not. One sentence to add; the file is
not in my list.

### [Split-Apps] Harness width checks could not fail under mobile emulation — 2026-09-18

Checking `documentElement.scrollWidth <= window.innerWidth` with Playwright's `isMobile: true` passes
on an overflowing page, because the layout viewport widens to fit the content (the admin settings page
reported 657 <= 657 at 360). `scripts/qa/split-apps.mjs` now compares with the viewport it asked for.
`scripts/qa/fix2-apps-*.mjs` use the same `innerWidth` comparison; their "no sideways scroll" passes at
360 are not evidence. Worth a sweep with the corrected check.

### [Split-Apps] Fixed in passing: the admin settings page was 657px wide at 360 — 2026-09-18

The credential warning's key names (`billing.runner_feature_keys`, 208px, no spaces) did not wrap.
`[overflow-wrap:anywhere]` on those `code` elements (`settings/page.tsx`, the page U4 changes). Now 360.

### [Split-Apps] After a cancel the customer is told the refund, not where the rest went — 2026-09-18

The drawer says where the money goes before the tap; once cancelled, the order page's header says only
"₦6,700 is back in your Errand wallet." (E14936). The stall's and rider's rows are theirs by RLS and
`customer_order_detail` carries no shares, so the page cannot say it without a view change. Not in the
contract; a later build could add the shares to `customer_order_detail`.
