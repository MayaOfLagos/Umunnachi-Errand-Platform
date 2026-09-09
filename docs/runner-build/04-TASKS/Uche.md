# Uche — the admin side of runners

**Model: sonnet.** You make the runner visible to ops. Your acceptance test is a round trip: something a rider does in the runner app shows up in the admin console seconds later.

Worktree: `C:\Users\DELL\errand_app-wt\uche` · branch `runner/uche` · port 3406

You are the only person editing `apps/admin-web/**`. Blocked on Obiora's batches 1 and 4. While you wait, read `apps/admin-web/src/app/(admin)/vendors/[id]/` — the vendor detail tabs are the pattern you are matching.

**Admin is shadcn under the admin tokens.** Do not bring Ọsọ into the admin console; the two apps look different on purpose.

## What you build

**`/runners` (rewrite)** — today it is a read-only list with no filters. Make it the real directory from `admin_runner_directory`: search, filter by availability and KYC state, sortable columns, status pills. Follow the existing admin table pattern with URL-driven state, so a filtered view can be copied to someone else.

**`/runners/[id]` (new)** — the detail page, tabbed like the vendor one:

- **Overview** — who they are, vehicle, rating, trips, current status, last seen.
- **Trips** — delivery history with earnings.
- **Wallet** — balance, ledger, and any drift.
- **Payouts** — payout history plus the admin approve and reject actions, matching how `/payouts` already behaves.
- **KYC** — the submission with every answer and file, and Approve / Request changes / Reject. Mirror the vendor KYC tab, including gating on status: `admin_review_runner_kyc` refuses `not_started`, so disable the buttons rather than letting ops hit an error.
- **Logs** — their audit trail, filterable by action.

**KYC review queue** — extend the existing `/kyc` page to cover runners as well as vendors, from `admin_runner_kyc_queue`, waiting ones first, with a filter for which kind. One queue, not two pages.

## The house rules for admin

- Short page descriptions, with the long explanation behind the `info` prop on `PageHeader` — the InfoHint pattern. Do not write explanatory paragraphs under a title; that convention was cleaned up deliberately across the whole console and is recorded in memory.
- Every route needs a matching `loading.tsx` skeleton shaped like the real page.
- Destructive actions use the existing `ConfirmDialog`. No browser dialogs, ever.
- Breadcrumbs open with the sidebar group the page lives under, not an arbitrary word.
- Toasts are the admin's own `components/ui/toast`, never sonner.

## Done means

Every page and tab renders real seeded data at 1440 and 390 with no horizontal scroll and no console errors. You have approved a runner's KYC from admin and seen it take effect on the runner side, and approved a payout and seen the state change. Quality gate green. Report at `docs/runner-build/reports/Uche.md`.
