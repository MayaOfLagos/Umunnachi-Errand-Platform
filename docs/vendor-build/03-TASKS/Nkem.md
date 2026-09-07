# Nkem — Onboarding / KYC, store settings, preferences, security, profile, gating UX (vendor build)

Port 3203 · Branch `vendor/nkem` · Worktree `C:\Users\DELL\errand_app-wt\nkem` · Wave 2

## You own

`src/app/(vendor)/{onboarding,settings,preferences,security,profile}/**`, `src/components/onboarding/**`.

## Deliverables

- **`/onboarding` — Know Your Vendor.** A stepped wizard driven by `vendor_kyc_progress` (requirements are admin-configurable, so render by `type`: text, textarea, number, phone, date, select, file → upload to `vendor-kyc/<vendor_id>/`, checkbox). Autosave each answer with `vendor_save_kyc_answer`; progress bar; review step; `vendor_submit_kyc`; states after submit: waiting (what happens next, typical time), changes requested (admin note, which fields), approved (celebration, "Open your stall"), rejected (note, support). The app's gate sends an unapproved vendor here from every locked page; the `Gate` locked state links here.
- **`/settings` — Store.** Name, tagline, category, market, village, location (lat/lng with "use market location"), opening hours per day, minimum order, phone; `vendor_update_store`; audit shown as "last changed by … at …".
- **`/preferences`.** Accent hue swatches (the five), theme (light/dark/system), logo upload (light and dark variants; preview in the header instantly), shop display name, compact tables; `vendor_update_preferences`; gated by `branding` — the locked state explains the plan that includes it and links to `/billing`.
- **`/security`.** Phone shown (login identity), sessions (from Supabase auth via a server helper Obi provides or `auth.getUser` only — do not invent), sign out everywhere, recent security events from `vendor_audit_log` (`auth.*`), a note on how OTP sign-in works. No password UI (phone OTP only).
- **`/profile`.** Owner display name and contact email; avatar initials.
- **Gating UX** across the app: the `Gate` locked panel copy for each reason (`onboarding`, `plan`, `lapsed`, `admin`) — write it once in `src/components/onboarding/locked-copy.ts` and Amara's `Gate` reads it (request the hook if missing).

## Order of work

Merge main; read the kit README; `/onboarding` first (it gates everything) against Obi's batch 2 shapes (local types until they land); then `/settings`, `/preferences`, `/security`, `/profile`; screenshots at 360/390/1440 light+dark; exercise: a seeded `not_started` vendor completes onboarding end to end → Adaeze's review (or `admin_review_kyc` via PostgREST as the QA admin) → the app unlocks.

## Acceptance

Wizard works for every requirement type including file upload · every state screen designed · preferences change the shell live and persist · audit rows for store/preferences/security events · locked states consistent everywhere · typecheck/lint green.
