# Fix-second build — findings

Anything you discover that is not your item. Format:

```
### [agent] one-line title — YYYY-MM-DD
What you saw, where (`path:line`), and what you would do.
```

---

### [Riders] `custom-errand.test.sql` has been stale since the budget started being charged — 2026-09-16

`scripts/qa/custom-errand.test.sql` is the acceptance suite for
`20260912000006`, written when an errand's `subtotal_kobo` was deliberately 0.
`20260914000001` made the budget the subtotal, and at least assertions 10, 18,
19, 20, 21 and 27 still expect `subtotal_kobo = 0` (and a total without the
budget), so the file cannot pass against today's schema. P3 changed only the two
`budget_charged` lines, which are its item. I would rewrite the subtotal
assertions to `subtotal_kobo = budget_kobo` and total = budget + fees + tip, or
retire the file in favour of `scripts/qa/p3-errand-quote.test.sql` and the loop.

### [Riders] A stale comment in `order__price` still says an errand's subtotal is 0 — 2026-09-16

`order__price` (live definition, errand branch):
`'subtotal_kobo', (v_quote ->> 'subtotal_kobo')::bigint, -- 0, deliberately`.
It has been the budget since `20260914000001`. Harmless to the arithmetic, but it
is the comment the next reader of the money path trusts. `order__price` is on the
placement path Refunds owns in this build, so I did not touch it; fix it the next
time that function is edited.

### [Riders] The runner KYC file row squeezes the file name to one letter at 360 — 2026-09-16

On `/onboarding` at 360px (Uchenna Nnaji, step 1, screenshot
`docs/fix-second-build/reports/riders/p4-onboarding-refused-360.png`), an uploaded file
reads "n." over "175 KB": the View and Replace buttons take the row and the name
truncates to its first character. `apps/runner-pwa/src/components/onboarding/kyc-field.tsx`,
the `type === 'file'` branch. F14 fixed the vendor side's file row; the runner's was
never in scope. I would stack the two buttons under the name below `sm`, the way A5
stacks the vendor lapse banner. Not touched: layout, not P4.

### [Riders] Both riders who owe cash are over the debt ceiling, and three riders sit at `on_delivery` — 2026-09-16

`runner.max_debt_kobo` is 500,000 kobo. Obiora Nwankwo owes 799,500 and Ifeanyi
Eze 574,000, so neither can go online (`runner__require_under_debt_ceiling`);
Ifeanyi is nonetheless `on_delivery`, which the guard allows because it only
fires on the transition to online. The three `on_delivery` riders are each held
by an order untouched since 2026-09-11: Chukwudi Okoro E14076 (`picked_up`),
Emeka Ude E14078 (`runner_accepted`), Ifeanyi Eze E14074 (`en_route`) — seeded
mid-delivery states five days old. Nothing times an abandoned delivery out, so
dispatch is quietly three riders short in a nine-rider village. They are seed
data, so this is ops hygiene rather than a live defect, but the same state from a
real rider would sit forever. P6's header lists which indexes can actually ride
today (4, 5, 6).

### [Apps] A1: Reinstate brings an unapproved stall back to review, not to `closed` — 2026-09-18

The contract says Reinstate calls `admin_set_vendor_status(…, 'closed')`. For a
suspended stall whose KYC is approved (or which is grandfathered by
`is_verified`, the RPC's own rule for `open`) it does. For a suspended stall whose
KYC was never approved it asks for `pending_review` instead, because `closed` is
unconditional in the RPC and would put an unapproved stall in front of customers,
which F1 forbids, while its owner still could not open it (`vendor_set_open`
refuses `kyc_not_approved`). Approving its KYC later moves it to `closed` on its
own (F2). The dialog says so ("Back in review. Its KYC is not approved, so
customers cannot see it until it is."). No live stall is in this state today
(Ozzuh HealthPlus, the one suspended stall, is approved). If the supervisor wants
`closed` regardless, it is one line: `targetStatusFor` in
`apps/admin-web/src/app/(admin)/vendors/_components/vendor-status-confirm.tsx`.

### [Apps] 131 seeded proof-of-delivery paths point at objects that do not exist — 2026-09-18

The same defect A3 fixed for KYC files, on orders: `scripts/seed-demo.mjs` (the
comment at the `delivered` step says so) writes `orders.delivery_photo_path =
<runner_id>/proof/delivery-<n>.jpg` on about 40% of delivered orders and uploads
nothing. Measured: 131 orders carry that shape and none has an object in
`runner-media` or `order-media`; the 83 real proof photos (from QA loop runs) all
exist. Any screen that signs a delivery photo for a seeded order gets "Object not
found". Not in A3's contract, so not changed: the fix is the same two lines of the
seed (upload a placeholder to the path) plus a repair in the same script shape as
`scripts/repair-seed-kyc-files-and-item-names.mjs`.

### [Apps] Server actions run one at a time, so a KYC save waits behind the file previews — 2026-09-18

Found while proving A2. Next.js queues a page's server actions, and the vendor KYC
wizard's inline previews each call the `getKycFileUrl` action when a file step
renders. On a dev server a `saveKycAnswer` sent after tapping through the file
steps landed 17 seconds or more later. A2 now records the snapshot when the save
is sent, so nothing is saved twice in that window, but the wait is real: a vendor
who changes an answer and closes the app at once may lose it. Moving the signed-URL
read to a route handler (a GET the browser can run in parallel) would take the
previews out of the queue. `apps/vendor-pwa/src/components/onboarding/kyc-file-preview.tsx`.
Not changed: A2 is the save rule, not the preview transport.

### [Apps] The admin vendor page's breadcrumb wraps to three lines at 360 — 2026-09-18

`/vendors/<id>` at 360px: the sticky header's breadcrumb prints the full stall
name and wraps ("QA Fix2 Apps Approved / Hidden / (delete me)" in
`reports/apps/admin-a1-header-make-visible-menu-360.png`), pushing the page down
and overlapping the header's top edge. Pre-existing, and admin is a desktop tool,
but a long real stall name does the same. `components/admin-header.tsx`: truncate
the last crumb below `sm`.

### [Apps] Customer-build finding 16 (the "known for" line) is closed by A3 — 2026-09-18

The stall page's tag line joined item names with the same middle dot the names
carried, so Oyeagu Provisions read as six things. A3's rule (no middle dot in a
name) makes it "Detergent (1kg) · Eggs · Indomie (carton of 40)"
(`reports/apps/customer-stall-item-names-1280.png`). A vendor can still type a
middle dot into a name; `unitSuffix` and the tag join would then behave as before.

### [Supervisor] Answers to the Apps findings — 2026-09-18

- **A1 deviation accepted.** Reinstating a stall whose KYC was never approved
  returns it to `pending_review`, not `closed`: a `closed` stall is visible to
  customers, which F1 forbids for an unapproved stall. The contract's wording was
  written for the approved case; the code is right and the contract is read as
  amended by this note.
- The 131 seeded proof-of-delivery paths with no photo, the KYC saves queued
  behind file-preview actions, and the admin breadcrumb wrapping at 360 go to the
  next sweep; none is a live money or trust defect.

### [Refunds] The stall that cooked for an order no rider collected gets nothing, before and after R1 — 2026-09-18

Contract R1 asked what happens to it today. Nothing: `order__fail_no_runner` refunds the customer everything
they paid and writes no stall credit, exactly as the old edge-function path did (it refunded nothing to anyone).
All four failed orders on the database had been accepted and prepared first (E13998, E14026, E14030 seeded;
E14738 from the R1 proof, `vendor_accepted` then `ready_for_pickup`), so each stall cooked and was paid nothing.
The owner's cancel-split decision (`docs/cancel-split-build/00-BRIEF.md`) keeps it that way on purpose: "failed
dispatch: unchanged — the customer gets everything back and nobody is paid", because every share there comes out
of the customer's own payment and on a failed dispatch the whole payment goes back. Paying the stall here would be
Errand's own money, and a separate decision.

### [Refunds] A custom errand cancelled while dispatch searches now keeps 80% of it — 2026-09-18

A side effect of R4 worth knowing before anyone meets it. An errand used to sit at `vendor_pending`, where
`cancellation.refund_pct` refunds 100%; it now sits at `ready_for_pickup` while dispatch searches, where the same
table refunds 20% and R2 records the other 80% as `cancellation_retained`. That is the existing table applied to
the status an errand always should have had, and it is what a stall order already costs at the same stage. The
cancel-split build fixes it: an errand has no stall, so the food share goes back to the customer, and with no rider
accepted the delivery and service fees come back too. Until it ships, errand cancels in the dispatch window will
read as kept money on the revenue page.

### [Refunds] A card errand whose customer never comes back from Paystack waits at `ready_for_pickup` — 2026-09-18

R4's dispatch trigger for a card errand is the customer's return to `/payment/return`: `verifyPayment` fires
`dispatch-order` for a paid errand at `ready_for_pickup`, whether the webhook or the return confirmed the payment.
If the customer closes Paystack's tab after paying and never returns, the webhook captures the payment and moves
the errand to `ready_for_pickup`, and nothing starts the search. It shows in the admin dispatch monitor (which lists
`ready_for_pickup` orders) and an admin re-dispatch sends it out. A stall order whose vendor app fails to fire
dispatch after "Ready" has the same exposure today. What I would do: have `paystack-webhook` fire `dispatch-order`
for an errand it moved (`order_moved` and `order_status = ready_for_pickup`). Not done here: the brief allowed
deploying `dispatch-order` only, and the webhook is live payment code. Request filed.

### [Refunds] Nothing expires an unpaid `created` order, for stalls or errands — 2026-09-18

Part of R4's root cause for E14659 and E14661, and platform-wide: no job, cron or timeout expires a `created` order
(`20260912000007` says so in its header). The errand half of the cause is fixed (the form now sends a card customer
to Paystack through `payments-checkout`) and the two stuck errands are cancelled. An abandoned checkout still waits
at `created` indefinitely: the stall orders E14409 and E14493 (card, 2026-09-12) are there now. They hold no money
and no stock, and the customer can cancel them or finish paying from the order page. An expiry needs a timeout
nobody has chosen (a setting), so it is not built here; it should end the order through the same path as
`customer_cancel_order`, so that the pending intents expire with it.

### [Refunds] An errand's pickup code has to reach the rider from the customer, and the copy says "the stall" — 2026-09-18

R4 gives a paid errand a pickup code at `ready_for_pickup`, because `runner_confirm_pickup` refuses without one
and the seeded errands all carry one. For a stall order the stall reads the code to the rider at the counter. For an
errand there is no counter: the customer's order page shows the code under "The stall checks this with your rider
at the counter" (`apps/customer-pwa/src/app/(customer)/orders/[id]/page.tsx:193-205`), and the rider's pickup step
says "Enter the code the stall gave you" (`apps/runner-pwa/src/app/(runner)/delivery/_components/delivery-step-machine.tsx`,
and `apps/runner-pwa/src/lib/raise-translation.ts:67`). The R4 proof walked E14793 with the code read from the
order. What an errand's collection handshake should be (the customer reads the code out, the rider photographs the
goods, or no code for an errand) is the errand build's (four-sides R-B1) to decide; the two lines should say "your
customer" for an errand either way.

### [Refunds] Four seeded diaspora orders have no naira amount paid, so a refund on them is refused — 2026-09-18

E14145, E14174, E14194 and E14196 (delivered) were paid through Stripe in GBP/USD minor units (`amount_minor` 571,
217, 968, 175, with an `fx_rate` in `raw_metadata`). R3's "paid through Errand" counts naira payments only, so it
reads each as 0 and `admin_issue_refund` answers `order_not_paid`. That is the honest answer for a currency the
ledger does not hold, and the diaspora flow is seed data with no live path. If diaspora ever ships, the intent needs
the captured naira amount recorded.

### [Refunds] A tip is not "paid" for a refund, by the contract's definition — 2026-09-18

"Paid through Errand" is wallet `spend` plus captured card payments. A customer's tip is a `tip` row, not `spend`,
and goes 100% to the rider, so a refund on a tipped order can give back at most what was paid for the order itself
(E14351: total 797,000, paid 787,000, tip 10,000). Correct as far as I can see, since refunding a tip means taking
it back from a rider, but a dispute resolution meant as "everything back" now stops at the order amount with
`Refund exceeds the remaining refundable amount`.

### [Refunds] The admin refund dialog still offers total minus refunded; the server caps at paid — 2026-09-18

`apps/admin-web/src/app/(admin)/refunds/_lib/actions.ts:18` computes `remaining_kobo` as `total_kobo − refunded_kobo`
from `admin_orders`. Since R3, `admin_issue_refund` caps at what was paid through Errand and answers
`order_not_paid` for an unpaid order (both translated in `apps/admin-web/src/lib/actions.ts`), so the dialog can
offer an amount the server refuses. Nothing is lost, since the refusal is loud, but the dialog should read the same
number. `order__refundable_kobo` is internal; an admin-gated read, or a `refundable_kobo` column on `admin_orders`,
would give the dialog the server's figure.

### [Refunds] The admin order money page still says "skipped" for a cancelled order — 2026-09-18

`order_settlement_check` checks cancelled and failed orders since `20260916000013`, but the admin wrapper
`admin_order_settlement_check` and the money page (`apps/admin-web/src/app/(admin)/orders/[id]/money/page.tsx:84`,
`skipped = order.status !== 'delivered'`) still treat every non-delivered order as skipped. `settle__components`
now returns `basis`, `paid_kobo`, `retained_kobo`, `cancel_vendor_kobo` and `cancel_runner_kobo`, so the page could
show a cancelled order as "paid = refunded + kept (+ stall + rider)". The cancel-split build's admin money tab is the
natural place.

### [Refunds] The revenue page's all-time earnings jumped by the backfilled kept money — 2026-09-18

After `20260916000013` the admin revenue page shows "Kept on cancellations" at about ₦386,000 over 51 rows (38% of
income, all time), dated at each cancellation back to late July. That is decision 1 applied to history, not new
money this week; anyone comparing the take rate before and after 2026-09-17 will see it rise for that reason. At
360px the chart legend, now eleven sources, scrolls sideways, as it already did at ten
(`docs/fix-second-build/reports/refunds/revenue-360.png`).

### [Refunds] Three older QA test files fail before this build — 2026-09-18

Run through `migration-dry-run.mjs` with and without `20260916000015`, with identical results: `place-order.test.sql`
fails 3 (its "every `order__` internal is revoked" check finds `order__owns_dispute_folder`, which the care build
exposes to `authenticated` on purpose for the dispute-photo storage policy, plus two stale fixture checks);
`order-cart-inventory.test.sql` fails 2 (stale fixtures); `custom-errand.test.sql` stops at
`insufficient_wallet_balance` because its fixture customer is short (Riders filed its staleness above). None is
caused by this build; each needs its assertion or fixture brought up to date. `f4-refund-margin.test.sql` step 0 was
narrowed by this build (see the report); its step 1 now reports SKIPPED because no paid `vendor_pending` order is
left once R4 resolved the stuck errands.

### [Refunds] The agents' shared CLI login and scratchpad collide — 2026-09-18

Two tooling traps for the next parallel build. `supabase db query --linked` intermittently failed with `password
authentication failed for user "cli_login_postgres"` while another agent's CLI was re-initialising the same
temporary login role; a retry after 20 seconds always worked. And the session scratchpad directory is shared by the
three agents: another agent's `q.mjs` replaced mine mid-task. Each agent should work in its own subfolder of it.
