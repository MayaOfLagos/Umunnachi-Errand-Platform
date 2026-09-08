# Report — Nkem · Onboarding/KYC wizard, store settings, preferences, security, profile, gating UX

Branch: `vendor/nkem` · Worktree: `C:\Users\DELL\errand_app-wt\nkem` · Port: 3203

## Status

review as of 2026-09-08 09:35. Typecheck: green · Lint: green (0 warnings) · Prettier: clean · Last commit: `58b7a44` fix: client-only api-client import, checkbox answered-state, select review labels.

## What was built

- **`/onboarding`** — stepped Know-Your-Vendor wizard driven entirely by `vendor_kyc_progress` (cross-joined per active `kyc_requirements`, so it renders whatever the admin has configured — currently 8 requirements: text, 2 files, textarea, select, 2 checkboxes). One step per requirement + a Review step. Autosaves on Next/step-jump via `vendor_save_kyc_answer`; file requirements upload straight from the browser to `vendor-kyc/<vendor_id>/<key>/<file>` then save `{ file_path, value: { name, size, mime } }` (matches the seed convention); a "View" link on an already-uploaded file fetches a 5-minute signed URL through a server action. Review step lists every answer (select shows its option label, not the raw id) with per-row Edit jumps and a live progress bar; "Submit for review" calls `vendor_submit_kyc`. Page branches on `kyc_status`: `approved` → celebration + "Open your stall"; `submitted` → waiting screen (no editing, matches the RPC's own lock); `changes_requested` / `rejected` → the same editable wizard, landed on Review, with a banner carrying the admin's note; `not_started` / `in_progress` → the wizard from step 1 with an intro banner.
- **`/settings`** (Store) — name, tagline, category, market/village selects, lat/lng with a "Use market location" button, opening hours (single daily window — see gaps), minimum order, phone, all through `vendor_update_store`; "Last changed by … at …" from the latest `store.updated` row in `vendor_audit_log`.
- **`/preferences`** — Theme (light/dark/system) is always editable, applies instantly via `next-themes`, persists through the existing `setThemePreference` action. Branding (accent, logo, shop display name, compact tables) sits inside `<Gate feature="branding">`: locked shows the standard `LockedState` explaining the plan and linking to `/billing`; unlocked shows the real controls. Accent applies to `<html>` immediately on click (no flash) and saves partially (`vendor_update_preferences` merges only the changed key); logo uploads to the public `vendor-media` bucket and previews right away; display name + compact tables save together with a `router.refresh()` so the shell (top bar, sidebar) picks up the new values without a full reload.
- **`/security`** — login identity (phone), a "Sign out everywhere" control (`auth.signOut({ scope: 'global' })`, since there is no session-list API without the service role — confirmed this actually revokes the session, not just a UI toggle), and the last 20 `auth.*`/`security.*` rows from `vendor_audit_log` as "recent security activity".
- **`/profile`** — owner display name (direct `profiles` update, audited via the whitelisted `profile.updated` action) and contact email (`auth.updateUser`, which requires confirming from the new address before it takes effect — never silently changes the sign-in identity) with an initials avatar.
- **`src/components/onboarding/`** — `wizard.tsx`, `kyc-field.tsx` (renders all 8 requirement types), `state-screens.tsx` (waiting/approved/changes-requested banner/rejected banner/intro banner), `types.ts` (local row/option/file-meta helpers), `locked-copy.ts` (see Decisions below).

## Endpoints introduced or requested

| Kind   | Name                                                                                              | Status                | Notes                                                                    |
| ------ | --------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| action | `saveKycAnswer`, `submitKyc`, `getKycFileUrl` (`(vendor)/onboarding/_lib/actions.ts`)                            | implemented (local)   | wrap `vendor_save_kyc_answer` / `vendor_submit_kyc` / a signed-URL read                                            |
| action | `updateStore` (`(vendor)/settings/_lib/actions.ts`)                                                              | implemented (local)   | wraps `vendor_update_store`                                                                                        |
| action | `updateBranding` (`(vendor)/preferences/_lib/actions.ts`)                                                        | implemented (local)   | wraps `vendor_update_preferences`, partial payload                                                                 |
| action | `signOutEverywhere` (`(vendor)/security/_lib/actions.ts`)                                                        | implemented (local)   | `auth.signOut({ scope: 'global' })` + `security.sessions_revoked` audit                                            |
| action | `updateDisplayName`, `updateContactEmail` (`(vendor)/profile/_lib/actions.ts`)                                   | implemented (local)   | direct `profiles` write + `auth.updateUser`                                                                        |
| util   | `apps/vendor-pwa/src/app/(vendor)/settings/_lib/geo.ts` — `decodeEwkbPoint`                                      | local, request R-1 n/a | `markets.location` comes back as raw hex EWKB over PostgREST, not GeoJSON, and there's no lat/lng view — decoded client-side rather than requesting a new view. |
| request | R-1 — nicer `raise-translation.ts` copy for KYC codes (`requirement_not_found`, `kyc_incomplete`, …)             | open, non-blocking     | filed in `06-REQUESTS.md`; current humanised fallback is acceptable                                                |

## Screenshots (looked at, not just taken)

All in `C:\Users\DELL\errand_app-wt\nkem\.qa\shots\` (git-ignored). 360/390/1440 + 1440-dark for every page unless noted.

| Page / state                          | Files (prefix)                              |
| -------------------------------------- | -------------------------------------------- |
| Onboarding — not_started, step 1       | `onboarding-not_started-1440.png` (1440 only — see gaps) |
| Onboarding — file uploaded / checkbox step / full review (walkthrough) | `onboarding-file-uploaded-1440`, `onboarding-checkbox-step-1440`, `onboarding-review-1440`, `onboarding-review-after-reload-1440` |
| Onboarding — changes_requested         | `onboarding-changes_requested-{360,390,1440,1440-dark}` |
| Onboarding — submitted (waiting)       | `onboarding-submitted-{360,390,1440,1440-dark}` (+ `onboarding-submitted-toast-1440`) |
| Onboarding — approved                  | `onboarding-approved-{360,390,1440,1440-dark}` |
| Onboarding — rejected                  | `onboarding-rejected-{360,390,1440,1440-dark}` |
| Settings (Store)                       | `settings-{360,390,1440,1440-dark}` (+ `settings-saved-toast-1440`, `settings-market-location-1440`) |
| Preferences — locked (branding)        | `preferences-locked-{360,390,1440,1440-dark}` |
| Preferences — unlocked (pro)           | `preferences-unlocked-{360,390,1440,1440-dark}` (+ `preferences-accent-changed-1440`) |
| Security                               | `security-{360,390,1440,1440-dark}` (+ `security-signout-dialog-{1440,390}`, `security-signout-done-390`) |
| Profile                                | `profile-{360,390,1440,1440-dark}` (+ `profile-saved-toast-1440`) |

## Actions exercised against seeded data

- **KYC wizard, full walkthrough** (Nkwo Farm Produce, `not_started` → `submitted`): filled all 8 requirement types including two real file uploads to `vendor-kyc`, reloaded mid-way to confirm autosave persisted server-side (not just client state — this caught a real bug, see Decisions), submitted, landed on the waiting screen. Then reviewed as QA admin (`admin_review_kyc` via PostgREST) to `rejected` with a note, confirmed the wizard reopens for editing with the note banner and the same 8/8 answers intact.
- **Store settings**: changed the tagline, saved, confirmed the success toast, confirmed the new value survives a reload, confirmed "Last changed by you at …" updates. Clicked "Use market location" and confirmed lat/lng actually changed to the market's decoded coordinates (not saved, since I didn't click Save).
- **Preferences**: as a locked (starter/changes_requested) vendor, confirmed the branding card shows the gate's `LockedState` with the correct reason and a working link to `/billing`; theme switch still works. As Mama Ngozi Kitchen (pro), changed the accent (confirmed instant DOM update *and* persistence after reload) and saved display name + compact tables together (both persisted).
- **Profile**: changed the display name, confirmed the toast + persistence, then restored the original value.
- **Security**: opened the "Sign out everywhere" `ConfirmDialog` (screenshotted at 1440 and 390), confirmed it, and verified the session was genuinely revoked (a fresh page load with the old cookies redirected to `/login` — not just a client-side toggle) and that `Signed out everywhere` shows up in the vendor's own recent-activity list after signing back in.

## Decisions I made alone (review these)

- **`locked-copy.ts` re-exports `lib/entitlements`'s `lockCopy` instead of holding its own copy.** By the time I started, Amara's `Gate`/`LockedState` already read good, complete copy for all four reasons from `lib/entitlements.ts` (frozen for me). Forking a second copy would create drift, not consistency. Logged in `08-FINDINGS.md`.
- **Single daily opening-hours window, single logo (no light/dark variants).** `vendor_update_store` only has one `opens_at`/`closes_at` pair and `vendor_update_preferences` only accepts one `logo_path` key — both schema/RPC constraints, not something I can add client-side. Built against what exists; noted as a possible follow-up.
- **"Use market location" decodes raw EWKB client-side** (`settings/_lib/geo.ts`) rather than requesting a new `markets` view — PostgREST returns `geography` columns as hex WKB, and there's no lat/lng view for markets the way there is for `vendor_store`. ~25 lines, reusable if anyone else needs it.
- **Security page has no session list**, only "Sign out everywhere" — there is no session-list API without the service role, per the task's own instruction not to invent one.
- **Contact email uses `auth.updateUser`**, which requires confirming from the new address (`double_confirm_changes`) before it takes effect, so testing it never risked breaking any QA login credentials.

## Known gaps / follow-ups

- Onboarding's `not_started`/`in_progress` wizard only has a 1440 screenshot — the vendor I used for the full walkthrough (Nkwo Farm Produce) moved on to `submitted` then `rejected` as part of exercising the flow end to end (as the task asked), and no other seeded vendor was in `not_started`/`in_progress` afterward. The same wizard component is fully covered at all breakpoints/themes via the `changes_requested` and `rejected` states, which render identically apart from the banner.
- R-1 (nicer copy for a handful of KYC raise codes in `raise-translation.ts`) is open but non-blocking; the generic humanised fallback reads fine ("Kyc incomplete.", "Invalid answer.").
- No `rejected` vendor existed in the seed; I created one via `admin_review_kyc` as the QA admin to get a real screenshot and to prove the wizard reopens correctly. Nkwo Farm Produce is now `rejected` rather than `not_started` in the shared demo data as a result — flagged in the log for Adaeze/main.

## Notes for the supervisor

- Real bug worth everyone knowing: importing anything from the bare `@errand/api-client` package name inside a `'use client'` file drags `next/headers` into the client bundle and 500s (a cryptic, misleading error that looks unrelated to the actual page). Always use the `@errand/api-client/browser` subpath from client components. Logged in `08-FINDINGS.md` with the exact error text so it's greppable.
- Also logged: `vendor_kyc_progress`'s `is_answered` counts a saved `false` as answered (only a missing row means unanswered) — worth knowing for anyone else rendering checkbox-shaped KYC/settings fields off that view.
- All five of my routes are on real data end to end; no seams to Tobi's, Femi's or Zara's areas.
