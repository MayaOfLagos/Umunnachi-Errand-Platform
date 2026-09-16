# Fix-first build — Lifecycle report

Agent: Lifecycle. Branch `fix/lifecycle`, worktree `C:\Users\DELL\errand_app-wt\fix-lifecycle`,
from `main` at `0e865d7`. Items: F1, F2, F3, F9, F11, F12, Q19. Written 2026-09-16.

Every item in `01-CONTRACT.md` for Lifecycle shipped. Nothing on the list is left
undone. One gate is red for reasons outside this branch (care-check, three checks
that assert Money's pre-F4 rule) and one is red by construction until the
supervisor merges (the pre-push guard). Both are explained under Gates.

## Migrations applied to the shared database

| Version          | File                                       | Item    |
| ---------------- | ------------------------------------------ | ------- |
| `20260915000010` | `stall_hidden_until_approved.sql`          | F1 + F2 |
| `20260915000011` | `one_writer_of_is_verified.sql`            | F9      |
| `20260915000012` | `kyc_queue_knows_if_the_stall_is_live.sql` | F3      |
| `20260915000013` | `no_minimum_basket_wall.sql`               | F11     |
| `20260915000014` | `media_bucket_images_only.sql`             | F12     |
| `20260915000015` | `one_night_window.sql`                     | Q19     |

`011` onwards were pushed with `supabase db push --linked --include-all`, because
Money's `020` landed between my `010` and `011`. That flag inserts an out-of-order
local file; it is not `migration repair`. Before each push I ran
`supabase migration list --linked` and brought Money's applied files in
byte-for-byte from `fix/money`, each in its own commit: `020`, `021`, `022`, then
`023` + `024`. When `022` was applied but not yet committed on `fix/money` I waited
rather than push. `pnpm db:types` after every push, committed with the migration.

Money's `fix/money` had brought in my `010`–`014` at the time of writing, not yet
`015`.

## What each item does

**F1 — hidden until approved** (`010`). `admin_create_vendor` defaults to
`pending_review` and refuses an explicit `open` with `kyc_not_approved`.
`admin_set_vendor_status(…, 'open')` raises `kyc_not_approved` (detail = the KYC
status) unless `vendor_kyc.status = 'approved'` or `vendors.is_verified`; `closed`,
`suspended` and `pending_review` stay unconditional. No audit row for the refusal,
as the contract's correction says; the comment on the function says why.
**Addition the plan does not name, kept from the draft:** `vendor_set_open` refuses
to _open_ a stall whose KYC is not approved and which is not grandfathered, with the
same `kyc_not_approved`. Without it a stall moved to `closed` before approval (the
two backfilled stalls, for a start) could be opened by its owner — the same defect
by a second door. Closing is never refused.
Backfill: a two-pass do-block. Pass one moves nothing; it collects every stall open
without approved KYC and **raises and stops, naming each one, if any is not Ikenna
Gas & Household or Uche Suya Spot**. Pass two moves exactly those through
`vendor__set_attendance(…, false, 'admin', 'Fix-first build F1 (20260915000010): …')`,
raising a notice per stall, and the block ends by asserting none is left. Fewer than
two found is a notice, not an error, so a freshly seeded database (which now
creates both `closed`) still migrates. The draft already had the stop-on-unknown
check; I rewrote it to report every unexpected stall at once and added the final
assertion. Proven by a negative dry run with Nkwo Farm Produce forced `open`: the
migration stopped with "F1 backfill stopped. These stalls are open without approved
KYC and are not the ones the brief decided: Nkwo Farm Produce (…, KYC not_started)".
`scripts/seed-demo.mjs` creates both stalls `closed`.

**F2 — approval moves a hidden stall to closed** (`010`). New internal
`vendor__set_attendance(_vendor_id, _open, _source, _note)` — the status write, the
attendance row and the vendor audit row, extracted unchanged from `vendor_set_open`,
which now calls it; revoked from `public, anon, authenticated`, execute to
`service_role`; the table's single-writer comment updated. `admin_review_kyc` gains
`_keep_hidden boolean default false`; the three-argument signature is dropped
explicitly and grants re-issued. On `approved`, a `pending_review` stall becomes
`closed` through the helper with source `admin`, unless `_keep_hidden`; `open`,
`closed`, `suspended` are never moved. The notification body is written per real
stall status ("… is approved. Open your stall from the Errand app when you are ready
to take orders." for the closed case). Admin: `reviewVendorKyc` passes `keepHidden`;
the KYC tab's Approve dialog has "Approve without making the stall visible", default
off, shown only for a `pending_review` stall, and its description says what approval
will do. Vendor PWA: `ApprovedState` branches on `ctx.vendor.status` (closed → Open
your stall; open → you are live; pending_review → Errand has not made it visible
yet, no button; suspended → support). `vendor_pending_review` in
`raise-translation.ts` is now true in both cases it fires; `kyc_not_approved` is
translated per KYC status. `docs/vendor-build/02-CONTRACT.md` amended.
Admin-web has no `raise-translation.ts` (it shows P0001 text verbatim), so
`kyc_not_approved` is mapped to a sentence in `apps/admin-web/src/lib/actions.ts`.

**F9 — one writer of `is_verified`** (`011`). `admin_verify_vendor(uuid, boolean)`
dropped, asserted gone, `audit_log` row; column comment names the one writer. Admin
loses `verifyVendor` and `toggleVerified`; the Verify/Unverify item in the vendors
row menu and the vendor header menu becomes "Review verification", which opens the
vendor's KYC tab.

**F3 — the queue sees the stall** (`012`). `admin_runner_kyc_queue` carries
`vendor_status` (`q.vendor_status` / `null::public.vendor_status`, appended to both
branches). `kyc-queue-table.tsx` has a Stall column and the two filters: "Approved
but not live" (approved KYC, stall `pending_review` — `closed` counts as live because
it is browsable and the owner opens it) and "Live but not verified" (stall `open`,
not verified).

**F11 — no minimum-basket wall** (`013`). Column default 0; every row 0 (the
do-block reports the count and kobo cleared and asserts none left);
`admin_create_vendor` coalesces to 0; `pricing.min_order_kobo` =
`{"food":0,"groceries":0,"pharmacy":0,"other":0}` with an asserted shape and an
`audit_log` row carrying the old value. `key-meta.ts` gains `other` ("Everything
else"). Seed creates every stall at 0. `catalogue-reads.test.sql:125` now asserts a
non-negative floor. Customer surfaces needed no change: `vendor/[id]/page.tsx:95`
already hides the "min" fact at 0 and the cart never shows a standing floor line.

**F12 — images only** (`014`). Re-counted first: 14 objects, all `image/png`, 0 svg,
0 gif (same after). The migration re-counts and refuses to narrow if an svg/gif has
appeared, then sets `allowed_mime_types` to jpeg/png/webp, asserts it, and audits.
`MEDIA_ACCEPT` narrowed in the same commit, and the upload sheet's error copy no
longer offers GIF or SVG. Stated honestly in the migration header: the storage
origin is cross-origin to every PWA, so this is a trusted-host and phishing problem,
not session theft.

**Q19 — one night window** (`015`). Grepped first for
`features.rain_multiplier_active`: every app, package, edge function, script and
migration in the repo; on the live database every function definition, view,
materialized view, RLS policy, cron job, and `admin_settings_pending`. Readers: the
`key-meta.ts` entry labelling it superseded, `pricing-engine.test.sql` printing its
description, and the one-time seed in `20260911000002` that copied its value into
`pricing.rain_active`. Nothing reads its value, so it is removed from
`admin_settings`, `feature_flags` and `key-meta.ts` together, with an `audit_log`
row holding both deleted rows; not on the dual-approval list, no pending proposal.
The migration repeats the catalogue search and refuses to delete if a reader has
appeared. Night: `hours.night_surge_start/end` described as the one night window;
`hours.platform_open/close` described and labelled "display only, not enforced" (not
relabelled as a refusal), and asserted not to claim the surge any more.
`docs/CONFIG.md` and `pricing-engine.test.sql` updated.

## Proofs, as the real actor

All through the REST or storage API with the actor's own JWT, in
`scripts/qa/stall-lifecycle.mjs` unless stated. Last full run after `015`: **34
checks, 0 failed.**

| Proof                                                        | Actor                                 | Result                                                                                                                                               |
| ------------------------------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_set_vendor_status(Nkwo Farm Produce, 'open')` refused | admin JWT                             | `kyc_not_approved` (detail `not_started`), status unchanged                                                                                          |
| `closed` then `suspended` on Nkwo still succeed              | admin JWT                             | both succeed                                                                                                                                         |
| Nkwo put back to `pending_review`                            | admin JWT                             | via `admin_set_vendor_status(…, 'pending_review', null)`; live now `pending_review`, no suspended reason                                             |
| `admin_create_vendor` with explicit `open` refused           | admin JWT                             | `kyc_not_approved`                                                                                                                                   |
| `admin_create_vendor` creates `pending_review`, floor 0      | admin JWT                             | `pending_review`, `min_order_kobo` 0                                                                                                                 |
| The hidden stall is unreadable                               | throwaway customer JWT                | `vendors?id=eq.…` returns 0 rows                                                                                                                     |
| `admin_review_kyc(approved, _keep_hidden => true)`           | admin JWT                             | stays `pending_review`, 0 attendance events                                                                                                          |
| `admin_review_kyc(approved)`                                 | admin JWT                             | `closed`, 1 attendance event: action `close`, source `admin`; notification body is truthful                                                          |
| Owner opens the approved stall                               | Nkwo owner JWT                        | `vendor_set_open(true)` → `open`, event source `vendor`                                                                                              |
| Owner cannot open an unapproved stall (second door)          | Ikenna Gas & Household owner JWT      | `kyc_not_approved` (detail `submitted`)                                                                                                              |
| Backfill moved exactly the two stalls                        | service-role read                     | Ikenna Gas & Household and Uche Suya Spot `closed`, each with one admin `close` event noted "Fix-first build F1"; 0 stalls open without approved KYC |
| Backfill stops on an unknown stall                           | dry run (superuser, rolled back)      | stopped naming Nkwo Farm Produce                                                                                                                     |
| `admin_verify_vendor` gone                                   | admin JWT                             | 404 "Could not find the function public.admin_verify_vendor"                                                                                         |
| Zero floors                                                  | service-role read                     | all four categories 0; no stall with a floor                                                                                                         |
| Tiny grocery basket prices                                   | throwaway customer JWT                | `customer_price_cart`, 1 × Ugu leaves (₦500) at Eke Market Fresh: priced, subtotal 50000 kobo, floor 0, no `below_minimum_basket`                    |
| SVG refused by `vendor-media`                                | Chef Obinna's Grill owner JWT         | 400 `InvalidMimeType` "mime type image/svg+xml is not supported"                                                                                     |
| PNG still accepted                                           | same                                  | 200; proof object deleted, 0 left                                                                                                                    |
| Rain flag gone, readers none                                 | superuser catalogue search after push | only `pricing.rain_active`, `pricing.rain_multiplier` remain                                                                                         |

Everything created for a proof was removed and checked afterwards: 0 test vendors,
0 `qa-lifecycle-*` auth users, 0 notifications for the test stalls, 0 orphaned vendor
audit rows, `vendor-media` still 14 objects. The status changes on Nkwo Farm Produce
remain in `audit_log`, as real admin actions should.

## Gates

| Gate                                                                                       | Result                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx supabase db query --linked -f scripts/qa/settlement-still-balances.sql` (after `015`) | `checked 355, failed 0, first_failure (none)`                                                                                                                                                                                                                                         |
| `node scripts/qa/loop-end-to-end.mjs` (after `015`)                                        | ALL CHECKS PASSED — order E14681, settlement drift 0 kobo; vendor_commission ₦550.00 on ₦11,000 (5%, Money's F6 Pro rate)                                                                                                                                                             |
| `node scripts/qa/care-check.mjs` (after `015`)                                             | **61 pass, 3 fail.** The three are `care-check.mjs:463`, `:500`, `:536`, all asserting a negative `refund` ledger row on an order that never delivered — the rule Money's F4 (`020`) removed on purpose. Request to Money in `05-REQUESTS.md`. No failure touches a Lifecycle change. |
| `node scripts/qa/prepush-migration-guard.mjs`                                              | **exit 1** — "the push queue is broken": `010`–`015` and `020`–`024` are applied but not on `main`. Check 1 (every applied version has a local file on this branch) passes; check 2 can only pass once the supervisor merges.                                                         |
| `scripts/qa/view-execute-privileges.sql` (after F3, and again at the end)                  | 0 rows                                                                                                                                                                                                                                                                                |
| `scripts/qa/catalogue-reads.test.sql` under `migration-dry-run.mjs`                        | 14/14 PASS, no fixture left                                                                                                                                                                                                                                                           |
| `pricing-engine.test.sql` under the dry-run harness with `015`                             | ran clean; `legacy_flag_removed: true`                                                                                                                                                                                                                                                |
| `pnpm --filter admin-web typecheck`                                                        | clean                                                                                                                                                                                                                                                                                 |
| `pnpm --filter vendor-pwa typecheck`                                                       | clean                                                                                                                                                                                                                                                                                 |
| customer-pwa                                                                               | not touched                                                                                                                                                                                                                                                                           |

## Screenshots

`docs/fix-first-build/reports/lifecycle/`, each at 360 and 1280, no page errors and no
console errors on any:

- `admin-kyc-tab-keep-hidden-*` — the Approve dialog with the checkbox ticked
- `admin-kyc-queue-approved-not-live-*` — one throwaway stall, KYC Approved, Stall Pending review
- `admin-kyc-queue-live-not-verified-*` — empty, as the backfill left it
- `admin-vendors-row-menu-*` and `admin-vendor-header-menu-*` — "Review verification", no Verify toggle
- `vendor-approved-closed-*` — Nkechi's Pot owner, closed branch

Looking at them caught three defects, fixed before handoff: the checkbox label was
squeezed beside its description and promised a status-menu path that does not exist;
the F3 filter group pushed the page 100px sideways at 360; "Review verification"
wrapped in the header menu.

## Files

Migrations: the six above. Types: `packages/db-types/src/database.ts`.
Admin: `vendors/[id]/_components/vendor-kyc-tab.tsx`, `vendors/[id]/_components/vendor-header-actions.tsx`,
`vendors/[id]/_lib/actions.ts`, `vendors/[id]/page.tsx`, `vendors/_components/vendors-table.tsx`,
`vendors/_lib/actions.ts`, `vendors/_lib/use-vendor-toggles.ts`, `kyc/_components/kyc-queue-table.tsx`,
`components/settings/key-meta.ts`, `lib/actions.ts`.
Vendor: `components/onboarding/state-screens.tsx`, `app/(vendor)/onboarding/page.tsx`,
`lib/raise-translation.ts`, `components/catalog/media.ts`, `components/catalog/photo-upload.tsx`.
Scripts: `scripts/qa/stall-lifecycle.mjs` (new), `scripts/seed-demo.mjs`,
`scripts/qa/catalogue-reads.test.sql`, `scripts/qa/pricing-engine.test.sql`.
Docs: `docs/vendor-build/02-CONTRACT.md`, `docs/CONFIG.md`, `04-FINDINGS.md`,
`05-REQUESTS.md`, this report.

Merge note: the pre-commit Prettier hook re-padded every table in `docs/CONFIG.md`,
so its diff is 231 lines for five changed rows (20/17 with `-w`). `fix/money` does
not touch that file, so it should merge cleanly; anyone else editing it may meet a
whitespace conflict.

## Findings and requests written

- Finding: I committed a QA fixture (`QA sold-out shelf item`, three rows on Eke Market
  Fresh) to the live catalogue by running `catalogue-reads.test.sql` outside the
  rollback harness; deleted, verified, and a guard proposed.
- Finding: "Reinstate" asks for `open`, which F1 refuses for an unapproved stall and
  which bypasses the owner-opens rule for an approved one.
- Finding: no admin control moves `pending_review` to `closed` except re-approving KYC.
- Finding: `hours.platform_open/close` are displayed by no app.
- Finding: the admin vendors list is 1357px wide at 1280.
- Finding: the vendor lapsed-subscription banner is cramped at 360.
- Finding: `RejectedBanner` still links `mailto:` (for F15).
- Request to Money: update three `care-check.mjs` expectations for F4.

## Not done

Nothing on the Lifecycle list. Outside it and deliberately untouched: the
Reinstate target status, the vendors-list overflow, the lapsed banner, the `mailto:`
(all in findings). `support.phone`/`support.whatsapp` placeholders are Apps' note.
