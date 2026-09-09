# Uche — admin side of runners

Branch `runner/uche`, port 3406, `apps/admin-web/**` only. Rewrote `/runners`, built
`/runners/[id]` as a six-tab detail page, and extended `/kyc` into one review queue for
both vendors and runners.

| | |
|---|---|
| Rewritten | `/runners` (list) |
| New | `/runners/[id]` — Overview, Trips, Wallet, Payouts, KYC, Logs |
| Extended | `/kyc` — now `admin_runner_kyc_queue`, vendor + runner in one queue |
| Quality gate | `pnpm -w typecheck` 9/9 · lint clean · build clean (33 routes) · Prettier: see the caveat below |

---

## 1. `/runners` — rewritten against `admin_runner_directory`

Replaced the old `admin_runner_fleet`-backed list (which predates this build and only
carried status/rating/trips) with `admin_runner_directory`: search by name, phone or
email; facets for status, **KYC state** (new), village, rating, active order and
suspended; sortable columns; a KYC badge column next to the status pill. Kept the
Fleet/Map tab split and the URL-driven `DataTable` pattern the rest of the console uses.

Row actions now call the contract's own RPCs instead of the pre-existing ones:

- **Suspend / reinstate** → `admin_set_runner_status` (not the older
  `admin_set_runner_suspended`). It reports `had_active_order` — the toast tells the
  operator to go reassign that order on `/orders` rather than pretending the suspension
  took the delivery off them.
- **Force offline** → kept on `admin_force_runner_offline`; it is a distinct capability
  (kick someone offline without suspending) that `admin_set_runner_status` doesn't cover.
- Dropped **Grant/Revoke runner role** from the row menu. In the old role-based model
  granting `'runner'` created a bare `runners` row; now that runners are onboarded
  through KYC and every row already has one, the action was a no-op dead end on a table
  that only ever lists people who already have one. `/roles` still has generic role
  grant/revoke for anyone who needs it.

## 2. `/runners/[id]` — new, tabbed like `vendors/[id]`

- **Overview** — phone, email, vehicle, plate, village, joined, current status, last
  seen/online-since, last known position, rating, trips (all-time/today), earned today,
  wallet balance, KYC status, verified-at, bank account counts.
- **Trips** — `runner_trips`, outcome filter (all/delivered/active/disputed/cancelled),
  earnings with tip called out separately, rating, and a proof-of-delivery photo link
  (signed URL from the private `runner-media` bucket) where one exists.
- **Wallet** — `runner_wallet_summary` headline figures, a drift alert from
  `admin_wallet_recon` (or a quiet "matches" note when there's none), the bank accounts
  on file with verified/default state, the full ledger, and the pre-existing
  "Adjust earnings" action (`admin_adjust_wallet`, ported over unchanged).
- **Payouts** — reuses `/payouts`' own `approvePayout` / `markPayout` actions and
  `MarkPayoutDialog` rather than a parallel copy: those RPCs already operate generically
  on `payouts.user_id`, so there was nothing runner-specific to write. See the finding
  below about revalidation.
- **KYC** — mirrors the vendor KYC tab exactly, including the file-link pattern
  (`runner-kyc` bucket instead of `vendor-kyc`) and the gate: Approve / Request changes /
  Reject are disabled while status is `not_started` or `in_progress`, with a tooltip
  explaining why, same as vendor.
- **Logs** — `runner_audit_log` with action and actor filters and a detail sheet. There
  is no `admin_runner_audit_log` wrapper view (unlike vendor's), so this reads the table
  directly with an embedded `profiles` join — see finding below.

**Resolved from Obiora's report §5:** the old page read `runners.bank_name` /
`bank_account_number` / `bank_account_name`, which batch 3 permanently nulled. The old
`documents-card.tsx` (and `ratings-card.tsx`, `trip-history-table.tsx`) are deleted; bank
details now come from `runner_bank_accounts` in the Wallet tab, and trips/ratings are
folded into the Trips tab (`runner_trips.rating` carries what the standalone ratings card
used to show).

## 3. `/kyc` — one queue, not two pages

Now reads `admin_runner_kyc_queue` (Obiora's view, which unions `admin_kyc_queue` with
the runner side) instead of `admin_kyc_queue` directly. Added a Vendor/Runner toggle
alongside the existing status filter, a Kind column, and routing that sends a vendor row
to `/vendors/:id?tab=kyc` and a runner row to `/runners/:id?tab=kyc`. Sidebar entry
renamed "Vendor checks" → "KYC review" to match; left it under Commerce rather than
inventing a new group, since renaming felt like the more honest fix than relocating it.

## 4. What I deliberately did not do

- **No live map.** `RunnerMapTab` already existed as a designed fallback list (Google
  Maps key isn't set in this environment) and I kept it as-is, just repointed at
  `admin_runner_directory`'s row shape — building an actual map was out of scope for this
  slice and the fallback already reads real coordinates.
- **No bank-account management UI in admin.** Riders manage their own bank accounts from
  their app; admin can see the list (Wallet tab) but adding/removing/verifying one is
  runner-side by design (`bank-resolve` requires the rider's own JWT).

## 5. Things you should check

1. **The ToggleGroup overflow fix** — see `08-FINDINGS.md`. I found and fixed one real
   instance (the Trips outcome filter) by scripting `document.documentElement.scrollWidth`
   at 390 and 360 rather than trusting screenshots alone; worth doing the same check on
   any other `ToggleGroup` filter row anyone adds later.
2. **`runner-payouts-tab.tsx` calls `router.refresh()`** on dialog close rather than
   relying on `approvePayout`/`markPayout`'s own `revalidatePath`, because those actions
   only revalidate `/payouts`, not `/runners/:id`. If the shared payout actions ever grow
   a way to pass extra revalidate paths, this could go back to matching the rest of the
   console's pattern.
3. **No `admin_runner_audit_log` view exists.** The Logs tab reads `runner_audit_log`
   directly with an inline join and infers `actor_role` in TypeScript instead of SQL. Fine
   for one read-only tab; if a second consumer needs the same shape, it's worth promoting
   to a real view instead of copying the join again.

## 6. How it was verified

Signed in as the QA admin (`scripts/qa/login.mjs --base http://localhost:3406`) and drove
every page through `scripts/qa/shot.mjs` against real seeded runners pulled from
`.qa/runner-credentials.json` — the online demo rider (live offers, verified bank,
approved KYC), a suspended one with `kyc_status = not_started` (confirmed the KYC buttons
are disabled and "Reinstate" appears instead of "Suspend"), and one with `submitted` KYC.

**Exercised the actual round trip, not just the render:** approved Nnaemeka Ibe's KYC from
`/runners/:id?tab=kyc` and watched the page update to `Approved` / "QA Admin · just now"
after confirming the dialog — same RPC, same effect the task's "done" criterion asks for.
The `/kyc` queue immediately reflected it too (no longer listed as waiting).

Checked all six tabs plus `/runners` and `/kyc` at 1440 and 390 in both themes by
screenshot, and separately scripted a `scrollWidth` vs `clientWidth` sweep of all six tabs
at 390 **and** 360 to catch what a screenshot can hide — that's how the `ToggleGroup`
overflow in Trips was actually found and confirmed fixed, not just eyeballed. No console
errors or 5xx responses across roughly 20 page loads (`shot.mjs` surfaces both).

One honest caveat: this hosted Supabase project is shared by all six worktrees running in
parallel, so some screenshots show state other agents' testing produced mid-session (the
demo rider picking up new trips, KYC counters moving) — real data, just not static between
my own screenshots.

Prettier: `pnpm exec prettier --check "apps/admin-web/src/**/*.{ts,tsx}"` is red on 336
files for the `core.autocrlf` reason Obiora documented in `08-FINDINGS.md`/`07-REQUESTS.md`
R-2 — none of them are mine, and I did not touch any of them. Every file I actually wrote
or edited is Prettier-clean under `--end-of-line auto`, and I did not run a bare
`--write` across the tree.

Dev server on 3406 stopped before filing this report.
