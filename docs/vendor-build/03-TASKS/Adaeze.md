# Adaeze — Admin side of the vendor build

Port 3103 (admin app) · Branch `vendor/adaeze` · Worktree `C:\Users\DELL\errand_app-wt\adaeze` · Wave 3

You built the admin commerce pages; this extends them. Same admin kit, same house pattern (`adminAction`, `DataTable`, dialogs, `StatusBadge`). The supervisor adds the sidebar entries; you build the pages.

## You own

`apps/admin-web/src/app/(admin)/{plans,kyc,onboarding-config}/**`, the new tabs under `apps/admin-web/src/app/(admin)/vendors/[id]/**` (Account, Billing, KYC, Logs) and their `_components`, `apps/admin-web/src/components/vendor-admin/**`.

## Deliverables

- **Vendor detail → Account tab.** Feature switches for every feature key (from the contract) showing the resolved value (plan/default) and the override state; toggling writes `admin_set_vendor_feature` with a note; "clear override" per feature; an "Effective entitlements" panel calling `vendor_entitlements(vendor_id)` so admin sees exactly what the vendor sees and why.
- **Vendor detail → Billing tab.** Resolved state from `admin_vendor_billing` (mode, plan, status, period, fee %, lapsed); set override (`ResponsiveDialog`: mode platform % / subscription / custom % / exempt, plan, fee, note); assign or replace a subscription (`admin_set_vendor_subscription`), extend days, change status (suspend/reactivate with confirms); payment history.
- **Vendor detail → KYC tab.** Status, submitted at, every requirement with the answer (files open from `vendor-kyc` via signed URLs — request a helper from `main` if the admin kit lacks it), decision: Approve / Request changes / Reject with note (`admin_review_kyc`, destructive confirm on reject).
- **Vendor detail → Logs tab.** `admin_vendor_audit_log` table with action/actor/date facets and a JSON meta viewer; attendance events surfaced with an "open/close" filter.
- **`/plans`.** Plans table (name, price, interval, features as chips, commission, vendors on plan, active); create/edit dialog with a feature-key checklist; activate/deactivate (confirm); cannot delete a plan in use.
- **`/kyc`.** Queue on `admin_kyc_queue`: waiting first, facets by status, row → vendor detail KYC tab.
- **`/onboarding-config`.** Requirements list with reorder, create/edit dialog (label, key, type, options, required, help), deactivate/delete (delete refuses when answers exist).

## Order of work

Merge main (needs Obi v-batch 2); tabs first (Account, Billing, KYC, Logs), then `/plans`, `/kyc`, `/onboarding-config`; screenshots desktop/mobile/dark; exercise every action and confirm `audit_log` rows on `/audit-log`.

## Acceptance

Every admin control over a vendor's account works and is audited · the KYC review flow unlocks a seeded submitted vendor end to end (coordinate with Nkem via the log) · plans CRUD with the in-use guard · typecheck/lint green.
