# Report — Adaeze · Admin: vendor Account/Billing/KYC/Logs tabs, /plans, /kyc, /onboarding-config

Branch: `vendor/adaeze` · Worktree: `C:\Users\DELL\errand_app-wt\adaeze` · Port: 3103

## Status

review as of 2026-09-08 10:23. Typecheck: green · Lint: green (0 warnings) · Prettier: clean · Last commit: `1429d9e` Merge branch 'main' into vendor/adaeze (bringing in Femi/Zara's completed work; no conflicts, no shared files).

## What was built

- **`/vendors/[id]` → Account tab** (`_components/vendor-account-tab.tsx`) — an "Effective entitlements" `DetailList` from `vendor_entitlements(vendor_id)` (onboarding, KYC status, billing mode/status, fee + source, lapsed/exempt/grace), then one row per feature key (`FEATURE_KEYS` in `components/vendor-admin/_lib/labels.ts`) showing the resolved On/Off value, the lock reason chip when off (`onboarding | plan | lapsed | admin`), and any admin override (note, set-by, set-at) with a "Clear override" button. The switch opens a `ConfirmDialog` with an optional note and calls `admin_set_vendor_feature`; clearing calls it again with `_enabled` omitted (its SQL default is `null`, which deletes the override row).
- **`/vendors/[id]` → Billing tab** (`vendor-billing-tab.tsx` + `billing-override-dialog.tsx`, `assign-subscription-dialog.tsx`, `extend-subscription-dialog.tsx`) — resolved state from `admin_vendor_billing` (mode, status, plan, fee + source, period, days left, cancel-at-period-end, grace/lapsed banner), an override panel when one is set, and five actions: Set/change override (`admin_set_vendor_billing_override`, mode-conditional fields), Clear override (mode: `null`, needs a narrow type cast — see Decisions), Assign/Replace subscription (`admin_set_vendor_subscription`), Extend (`admin_extend_subscription`, signed days), Suspend/Reactivate (same RPC with the vendor's current plan, `ConfirmDialog`). Payment history table from `vendor_subscription_history`.
- **`/vendors/[id]` → KYC tab** (`vendor-kyc-tab.tsx`) — status header (`admin_kyc_queue` row: status, submitted-at, waiting hours, answered counts, last review note/reviewer), then every requirement + answer from `admin_kyc_answers` rendered by `type` (text/textarea/phone/date render the raw value; `select` resolves the option label; `checkbox` renders Yes/No; `file` renders a button that fetches a 60s signed URL from the private `vendor-kyc` bucket and opens it). Approve / Request changes / Reject are `ConfirmDialog`s calling `admin_review_kyc`, disabled with a tooltip until the vendor has actually submitted.
- **`/vendors/[id]` → Logs tab** (`vendor-logs-tab.tsx`) — `admin_vendor_audit_log` filtered to this vendor (300-row cap), a client-side action/actor filter plus a dedicated "All events / Stall opened / Stall closed" toggle (attendance is already written into this same audit log by `vendor_set_open`, as `stall.opened`/`stall.closed` — no second query needed), row click opens a `Sheet` with actor/role/IP/user-agent and a `JsonTree` of `meta`.
- **`vendor-tabs.tsx` / `page.tsx`** extended to 9 tabs total and to accept `?tab=` for deep-linking (used by the `/kyc` queue's row links); `_lib/queries.ts` gained the loaders for all of the above; `_lib/actions.ts` (new) holds every mutation.
- **`/plans`** — table (name/code, price+interval, feature chips, commission %, live/ever vendor counts, active switch, edit) plus a create/edit `ResponsiveDialog` with a `FeatureChecklist` (shared component, also usable elsewhere). Activate is immediate; deactivate is a `ConfirmDialog` whose copy states the live vendor count and that they stay on the plan until they change or it lapses (per your direction). No delete control — see Decisions.
- **`/kyc`** — the review queue on `admin_kyc_queue`, sorted waiting-first then by recency client-side (only 12 rows, no pagination needed), a status filter, rows navigate to `/vendors/{id}?tab=kyc`.
- **`/onboarding-config`** — requirement table (label/key, type, required, active switch, up/down reorder, edit, delete) and a create/edit dialog with a `useFieldArray` options editor for `select`-type fields. Delete is guarded client-side (a one-query `answeredKeys` set from `vendor_kyc_answers`) with a disabled+tooltip state, and the RPC itself (`admin_delete_kyc_requirement`) re-checks server-side.

## Endpoints introduced or requested

All RPCs/views already existed from Obi's batch 2 (`20260908000004_vendor_kyc_billing.sql`) — nothing new requested. Used: `admin_set_vendor_feature`, `admin_set_vendor_billing_override`, `admin_set_vendor_subscription`, `admin_extend_subscription`, `admin_review_kyc`, `admin_upsert_plan`, `admin_set_plan_active`, `admin_upsert_kyc_requirement`, `admin_delete_kyc_requirement`, `vendor_entitlements`; reads on `admin_vendor_billing`, `admin_subscription_plans`, `admin_kyc_queue`, `admin_kyc_answers`, `admin_vendor_audit_log`, `vendor_subscription_history`, `kyc_requirements`, `vendor_kyc_answers`.

| Kind | Name | Status | Notes |
| --- | --- | --- | --- |
| action | `setVendorFeature`, `clearVendorFeature`, `setVendorBillingOverride`, `clearVendorBillingOverride`, `setVendorSubscription`, `extendVendorSubscription`, `reviewVendorKyc`, `getKycFileUrl` (`vendors/[id]/_lib/actions.ts`) | implemented (local) | thin `adminAction` wrappers, no new RPCs |
| action | `upsertPlan`, `setPlanActive` (`plans/_lib/actions.ts`) | implemented (local) | |
| action | `upsertRequirement`, `deleteRequirement`, `setRequirementActive`, `setRequirementSortOrder` (`onboarding-config/_lib/actions.ts`) | implemented (local) | reorder is two `admin_upsert_kyc_requirement` calls swapping `sort_order` — no bulk-reorder RPC exists for requirements (unlike categories' `admin_reorder_categories`) |

## Screenshots (looked at, not just taken)

All in `C:\Users\DELL\errand_app-wt\adaeze\.qa\shots\` (git-ignored).

| Page / state | Files |
| --- | --- |
| KYC queue, then the submitted vendor's KYC tab | `kyc-list.png`, `vendor-kyc-tab.png` |
| KYC approve confirm + after (status flips, "Verified" badge appears) | `kyc-approve-dialog.png`, `kyc-after-approve.png`, `kyc-reload-check.png` |
| Account tab: baseline, force-on confirm, after override, after clear | `vendor-account-tab.png`, `feature-confirm-dialog.png`, `feature-after-override.png`, `feature-cleared.png` |
| Billing tab: baseline (lapsed), override set, extended, suspended, reactivated, plan replaced | `vendor-billing-tab.png`, `billing-override-set.png`, `billing-extended.png`, `billing-suspended.png`, `billing-reactivated.png`, `billing-replaced.png` |
| Logs tab: full list, attendance filter, row-detail sheet | `vendor-logs-tab.png`, `logs-attendance-filter.png`, `logs-detail-sheet.png` |
| /plans: list, dialog filled, after create, deactivate confirm (N vendors and 0 vendors), final | `plans-list.png`, `plan-dialog-filled.png`, `plans-after-create.png`, `plan-deactivate-confirm.png`, `plan-deactivate-zero.png`, `plans-final.png` |
| /onboarding-config: list, after create, after reorder, select-type options editor, delete confirm, final | `onboarding-list.png`, `onb-after-create.png`, `onb-after-reorder.png`, `onb-edit-select.png`, `onb-final.png` |
| /audit-log confirming rows for the above | `audit-log-check.png` |
| Dark (1440): Account, Billing, KYC, Logs, /plans, /onboarding-config | `final-{account,billing,kyc,logs}-dark.png`, `final-plans-dark.png`, `final-onb-dark.png` |
| Mobile (390): KYC tab, Account tab, KYC queue | `final-kyc-mobile.png`, `final-account-mobile.png`, `final-kyc-queue-mobile.png` |

Also ran a `document.documentElement.scrollWidth - innerWidth` check at 390px across `/kyc`, `/plans`, `/onboarding-config`, and the vendor Logs/Billing tabs — `0` everywhere.

## Actions exercised against seeded data

All on **Ikenna Gas & Household** (`dba7f07d-b787-4fb2-9092-f72276104c70`), the one seeded vendor with `kyc_status = submitted`:

- **Account**: forced `branding` on with a note (override created, badge + note shown, persisted across reload), then cleared it (reverted to the plan-derived `Off · Not in current plan`). Confirmed via `/audit-log`: `vendor_feature_override` × 2.
- **Billing**: set a `custom_pct` override at 5% with a note (fee/mode flipped immediately, lapsed banner disappeared since custom_pct isn't subscription mode), extended +14 days (`days_left` 11→25), cleared the override (back to `platform_pct` default), suspended the subscription (`Suspended`, lapsed banner back), reactivated (`Active`, fee recalculated to the plan's own commission), replaced the subscription Starter→Pro (fee recalculated again to 5%). Confirmed via `/audit-log`: `vendor_subscription_set`(×2 for suspend/reactivate/replace) `billing_override_set`/`_cleared`, `vendor_subscription_extended`.
- **KYC**: reviewed and **Approved** the submission — status flipped `Submitted → Approved`, vendor's `is_verified`/"Verified" badge appeared on the header, `kyc.approved` row landed in both the vendor's Logs tab and `/audit-log`. This is the one seeded `submitted` vendor, so this run is the actual end-to-end demonstration, not a throwaway.
- **Logs**: confirmed every action above appears with correct actor/action/entity/IP; the "Stall opened" attendance filter correctly narrowed 78→14 events, all `stall.opened`; row-click Sheet showed the right actor role, IP, and a `previous_status: "submitted"` value in the `kyc.approved` row's meta.
- **Plans**: created "QA Test Plan" (₦2,500/mo, 7% commission, Orders+Menu), edited its price, deactivated it (0-vendor copy), deactivated the confirm-copy check on **Pro** (4 live vendors — copy correctly said "4 vendors currently on this plan stay on it…") then cancelled without applying (didn't want to disrupt other agents' demo data). Deleted nothing (no delete control exists — see Decisions).
- **Onboarding config**: created a throwaway `qa_test_field` requirement, moved it up one position (reorder), then deleted it (0 answers → delete succeeds). Confirmed all 8 real seeded requirements show the delete button disabled with "has vendor answers" — the guard is live and correct. Opened the `market` requirement's edit dialog to verify the select-type options editor renders real market UUID→name pairs; cancelled without saving (didn't want to touch shared config).

## Decisions I made alone (review these)

- **No plan-delete control** — `admin_upsert_plan`/`admin_set_plan_active` are the only plan RPCs; there is no `admin_delete_plan`. Raised with main mid-task; confirmed as the intended design (a plan is referenced by subscriptions/payments/overrides, so deleting would orphan or rewrite billing history). `/plans` offers Create/Edit + Activate/Deactivate only, and the page description and dialog both say plans are never deleted.
- **`admin_set_vendor_billing_override`'s `_mode` arg is typed as required `string` by the generated types, but the SQL treats `_mode = null` as "clear the override."** Clearing needs `{ _mode: null } as unknown as Database[...]['Args']` — a narrow, deliberate cast, not a type-safety hole (the underlying Postgres function has no `NOT NULL` on the parameter, it's just that `supabase gen types` doesn't reflect nullability, only whether a default exists). Documented in `08-FINDINGS.md`.
- **Feature-key labels, KYC/billing status tones, and field-type labels live in `components/vendor-admin/_lib/labels.ts`, not in the shared `lib/status.ts` registry.** `lib/status.ts` is keyed by generated enums and owned by the supervisor ("everything else"); rather than extend a frozen file, everything here renders via `<StatusBadge tone={...}>{label}</StatusBadge>` with local label/tone maps. Zero risk of stepping on another agent's work, and it's additive if the supervisor later wants these promoted into the shared registry.
- **Logs tab is a plain client-filtered table, not the full `DataTable` URL-state pattern.** A single vendor's audit trail is small (≤300 rows, capped) and lives inside a tab, not a standalone page — wiring `useTableSearchParams` into a tab would mean the page itself owns pagination state that competes with the `?tab=` param for no real benefit at this scale. Matches how the other existing tabs (Menu, Orders, Payouts) already work.

## Known gaps / follow-ups

- **Seeded KYC file answers don't have real files behind them.** `nin.jpg`/`front.jpg` are DB rows only — `createSignedUrl` correctly returns "Object not found," surfaced as an error toast. Not a bug; there's just nothing real to preview without a vendor actually uploading through Nkem's onboarding wizard first.
- **Popup-blocking bug found and fixed** (see commit `0be23d0`): `window.open()` after an `await` is blocked by real browsers. Fixed for the KYC file link; flagged in `08-FINDINGS.md` because Femi's `billing-checkout` redirect (also `window.open` after an async Edge Function call) is very likely to hit the same thing — worth a quick check on that flow.
- The "QA Test Plan" I created for testing is left in the `subscription_plans` table, deactivated, 0 vendors — harmless, but a supervisor cleanup pass could remove it if a clean seed state matters before the next demo.

## Notes for the supervisor

- No seams into anyone else's files — only touched `apps/admin-web/src/app/(admin)/{plans,kyc,onboarding-config}/**`, the new tab files under `apps/admin-web/src/app/(admin)/vendors/[id]/**`, and `apps/admin-web/src/components/vendor-admin/**`, exactly per ownership. Did not touch `app-sidebar.tsx` — navigated everything by URL as instructed.
- Branch merged main twice: once at the start (main was at `d3f5df9`, my worktree was still on the pre-merge base — see the first log entry) and once at the end to pick up Femi/Zara's completed work (no conflicts, no admin-web files touched by either).
- Dev server stopped (port 3103 free).
