# Fix-second build — contract

Migrations: **Refunds `20260916000010`–`019`, Riders `20260916000020`–`029`.**
Apps writes no migration; if it needs one, `05-REQUESTS.md`.

Every new named error goes into the translating app's `raise-translation.ts` (or
admin's `lib/actions.ts` sentence map) in the commit that first raises it.

---

## Refunds

### R1 — when dispatch gives up, the customer is refunded in full

Four-sides plan A-B2 ("On expiry, refund 100% automatically"); live defect 2.

- One internal `order__fail_no_runner(_order_id uuid)`, `security definer`,
  service-role only: in one transaction it sets `failed_no_runner`, refunds
  everything paid and not yet refunded through `admin__refund_to_wallet` with the
  explicit key `no_runner`, writes the order event, and notifies the customer and
  the stall. Idempotent: a second call changes nothing.
- `supabase/functions/dispatch-order` calls it where it gives up today (read the
  function; there is a TODO where the refund should be). Deploy only
  `dispatch-order`, only after the migration is applied:
  `supabase functions deploy dispatch-order`.
- Backfill the three existing `failed_no_runner` orders through the same function
  (or its refund half), reporting each order's paid, already-refunded and newly
  refunded amounts.
- The stall that prepared food for an order no rider collected: say in a finding
  what happens to it today. Paying it is A-B1, not this build.

### R2 — a cancelled order's kept money is recorded

Four-sides plan A-B1 "Record the retained portion first"; live defect 1, the
bookkeeping half only.

- A new `ledger_source` value (name it plainly, e.g. `cancellation_retained`)
  and a positive `platform_ledger` row, key `platform:retained:<order_id>`,
  written by every path that cancels a paid order and refunds less than was paid.
  Find them all (`customer_cancel_order`, `admin_cancel_order`, any other).
- `order_settlement_check` learns the cancelled path: for a cancelled order,
  paid = refunded + retained. **Prove on every existing cancelled order before you
  push** (rolled back) and backfill the retained rows so they all balance. Update
  `scripts/qa/settlement-still-balances.sql` or add a sibling so cancelled orders
  are checked too.
- The admin revenue view shows the new source, labelled plainly.
- The migration header says in words that who _should_ receive this money is an
  open owner decision (A-B1), so no reader mistakes the row for that decision.

### R3 — a refund never exceeds what was paid through Errand

Money finding "After F4, an admin refund on an UNPAID order…" and money-build
finding "A refund on a cash order would pay the customer twice over".

- One definition of "paid through Errand" for an order: completed wallet spend
  plus captured card payments. Use it everywhere below. Cash collected at the
  door is not paid through Errand.
- `admin_issue_refund` raises `order_not_paid` when paid is zero and caps at
  paid minus already refunded.
- The automatic paths (customer cancel, vendor decline, auto-decline, vendor
  reject, admin cancel, R1) refund the smaller of what their policy says and paid
  minus already refunded, and **never raise for zero**: a cancel of an unpaid or
  cash order still cancels.
- `scripts/qa/care-check.mjs` step 4's idempotency probe moves onto a paid order.
- Goodwill for an unpaid order is `admin_adjust_wallet`, unchanged. No backfill of
  historical credits; report the corrected count and kobo.

### R4 — custom errands no longer stall before dispatch

Money finding "Four custom errands sit at `vendor_pending` with no vendor".

- Find the root cause: why a `custom_errand` with no stall reaches
  `vendor_pending` (a status only a stall can move), and why `created` card
  errands from 2026-09-14 never expired. Fix the path so a new errand goes
  straight to dispatch (or expires unpaid) the way the errand build intended.
- Resolve the six stuck orders: refund the paid ones in full and cancel them with
  an honest reason; let the unpaid ones expire or cancel them. List each.

---

## Riders

### P1 — a rider cannot withdraw money they owe (live defect 3)

- `runner_request_payout` caps the amount at wallet balance minus `debt_kobo`,
  raising `payout_exceeds_free_balance` with the free amount in the detail. No
  automatic repayment, no ledger row.
- The runner payouts screen shows the free amount and one sentence saying why,
  rendered from the server's number, not recomputed in TypeScript.
- Prove as one of the two indebted riders through REST.

### P2 — a zero rider fee is a real value (live defect 6)

- `settle__resolve_runner_fee`: `runner_fee_kobo is not null`, not `> 0`.
  Measured: no existing order changes. Settlement seam — extract-and-assert, and
  run the loop.

### P3 — the errand quote tells the truth (live defect 8)

- `quote_errand_pricing` stops returning `budget_charged: false`; the errand form
  line saying Errand does not hold the budget is corrected. Grep every reader of
  `budget_charged` first.

### P4 — the runner's signed KYC URL is for its own folder only

- Same guard F13 put on the vendor side:
  `apps/runner-pwa/src/app/(runner)/onboarding/_lib/actions.ts`.

### P5 — a suspended rider sees how to reach support

- `apps/runner-pwa/src/app/(runner)/account/page.tsx:135` draws the existing
  `SupportChannels` from `getSupportLinks`; nothing when no channel is set.

### P6 — parallel QA runs stop sharing one rider

- `loop-end-to-end.mjs`, `care-check.mjs` and `f6-vendor-rate.mjs` (and any other
  script taking a fixed rider index) read the index from an env var, defaulting
  to today's value. Document it in each script header.

### P7 — a test that writes cannot run outside its rollback harness

- Every `scripts/qa/*.test.sql` that writes refuses to run unless
  `qa.dry_run = 'on'`; `scripts/qa/migration-dry-run.mjs` sets it. Prove that
  running one directly with `supabase db query --linked -f` raises and writes
  nothing, and that the harness still passes it.

---

## Apps

### A1 — reinstate makes a stall `closed`; an approved hidden stall can be made visible

- `vendor-status-confirm.tsx` and its callers: Reinstate calls
  `admin_set_vendor_status(…, 'closed')`, copy "Visible again. The owner opens it."
- For a stall at `pending_review` whose KYC is approved, a "Make visible" action
  calling `admin_set_vendor_status(…, 'closed')`. Never write `vendors` directly.

### A2 — the KYC wizard saves only what changed

- `apps/vendor-pwa/src/components/onboarding/wizard.tsx`: persist on step change
  only when the value differs from the last saved value.

### A3 — seed data that matches reality

- `scripts/seed-demo.mjs`: KYC file answers upload a placeholder image to the
  path they record (or write no file answer). Repair the live Uche Suya Spot and
  Ikenna Gas & Household answers by uploading placeholders to the recorded paths.
- Customer-build finding 5: seed item names that carry their own size and then
  repeat or contradict the unit. Fix the seed names; repair the live rows the same
  way the seed would.

### A4 — the admin vendors list fits a 1280px viewport

- `/vendors` has `scrollWidth` 1357 at 1280. The table scrolls inside its own
  container or its columns fit.

### A5 — the vendor "subscription has lapsed" banner at 360px

- Stack the Renew button under the text below `sm`.

### A6 — a featured stall never outranks a nearer one (ADR-004)

- `apps/customer-pwa/src/app/(customer)/(shop)/page.tsx:47` and any other place
  that hoists `is_featured`: order by distance band first, `is_featured` only as a
  tie-break inside a band. Say in the report how wide a band is and why.

### A7 — the customer is told their money is back when dispatch fails

- `apps/customer-pwa/src/lib/order-display.ts` and the order page: a
  `failed_no_runner` order says no rider could be found **and** that what they
  paid is back in their wallet, reading the refund from the order's own money
  rows. Write it against R1's contract; verify on a real order once Refunds is on
  `main`, or in your report say it is verified against the backfilled three.
