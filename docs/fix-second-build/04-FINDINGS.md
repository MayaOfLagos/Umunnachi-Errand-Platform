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
