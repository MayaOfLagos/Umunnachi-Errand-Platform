# Ngozika — account, profile, security, preferences, Know-Your-Rider

Branch `runner/ngozika` · two commits · quality gate green · dev server stopped.

| | |
| --- | --- |
| `2569cfd` | Account hub, the Know-Your-Rider wizard, Profile, Security, Preferences |
| `d53102d` | Visual-QA fixes: 48px tap targets on the step tracker, a real popup for "View", two copy bugs |

---

## What is built

### Account (`/account`)

The hub: an identity card (avatar initials, name, phone, vehicle + plate — each
on its own line so a long name and a plate number don't fight for one
truncated line), a rating and trip-count stat pair, a verification card, and a
four-row nav list onward (Know Your Rider, Profile, Security, Preferences).

The verification card is the one place Account gets opinionated: it shows the
real `runner_kyc.status` as a pill, a suspended-account banner when
`suspended_at` is set (with the real `suspended_reason`, not a generic
message), the admin's `changes_requested` note inline, and a single button
whose label changes with state ("Continue Know Your Rider" vs "View your
documents" once approved). The Know-Your-Rider nav row repeats the status in
words, in `--stop` when it needs attention.

Direct table reads only (`profiles`, `runners` via `getRunnerContext()`,
`runner_kyc`) — no RPC needed for a page that only reads.

### Know Your Rider (`/onboarding`)

The gate. `runner_kyc_progress` cross-joins the nine active `subject='runner'`
requirements, so the wizard drives its steps straight off the rows with no
empty-state special case — same pattern as the vendor wizard, which is the
reference this was built from (`components/onboarding/{types,kyc-field,
state-screens,wizard}.tsx`, ported onto `runner_*` and Ọsọ tokens).

Every step is a `<PrimaryAction>`, not a plain button — the same "step
machine, button label is the instruction" grammar `01-DESIGN.md` §9 specifies
for the delivery flow. The step forward button is `tone="outline"` (§4's
rationing: amber is spent once, on **Submit for review**, the one action that
actually matters on this screen). Checkbox and select answers save the moment
they change; everything else saves when the rider presses Next, and **Next
only advances once that save has actually landed** — a failed save leaves the
rider on the step with the error visible, rather than looking like progress
that a dropped connection then quietly loses. File uploads go straight to the
private `runner-kyc` bucket (`<runner_id>/<key>/<timestamp>-<name>`, matching
the RPC's path check) with a breathing (not spinning — §10's motion budget)
icon badge while `uploading`, and a field-level error plus a toast on
failure, verified against a real network response.

Five states, five screens: `not_started` / `in_progress` share the wizard with
an intro banner; `changes_requested` and `rejected` start the wizard at the
review step with the admin's note **first**, not filed under an accordion;
`submitted` is a calm waiting screen with the real submission timestamp;
`approved` locks with a celebratory, specific explanation ("these answers are
locked... talk to Errand support and they'll reopen it for you") rather than
a bare "cannot edit" — the `kyc_approved_locked` code from `RAISE_MESSAGES` is
defence in depth for a case the UI shouldn't let a rider reach at all.

### Profile (`/profile`)

Display name (its own form, its own save button), phone (read-only — a locked
row with a pointer to Security, because `runner_update_profile` raises
`phone_change_unsupported` on a `phone` key by design), vehicle type (native
`<select>`, styled to the Ọsọ input spec) and plate number (disabled + hinted
when the vehicle is `foot`, matching the KYC requirement's own copy). Two
independent forms, two independent `runner_update_profile` calls with only
the changed keys in the payload.

### Security (`/security`)

Sign-in method explainer, a real two-step phone-change flow (`sb.auth.
updateUser({ phone })` → SMS code → `sb.auth.verifyOtp({ type:
'phone_change' })`, logging `security.phone_change_requested` /
`security.phone_changed` via `runner_log_event` on success), "Sign out
everywhere" behind a `<ConfirmDrawer>` (never `window.confirm`, scope:
`'global'`, audited as `security.sessions_revoked`), and the last 20
`auth.*`/`security.*` rows from `runner_audit_log`.

Phone OTP is disabled on this project (same limitation Obiora and Chinelo
both hit), so the request step **cannot succeed** here — which turned out to
be a genuine, reproducible test of the failure path rather than a gap: it
returns a real GoTrue error ("Unexpected status code returned from hook:
500"), which lands as both a red field border + inline error and a toast,
exactly per the bar. Screenshotted.

### Preferences (`/preferences`)

Theme only — light / dark / system, never locked, `runner_update_preferences`.
`runner_update_preferences` also accepts `offer_sound`, `keep_screen_awake`
and a reserved `auto_accept`; none are exposed, per the task brief's own
"keep it small, do not invent settings nobody asked for."

---

## Verified, not assumed

Screenshotted at **360 (primary), 390 and 1440**, **light and dark**, against
the hosted project, signed in as real seeded riders via
`scripts/qa/runner-login.mjs --who N`:

- **Know Your Rider**, all five states: `not_started` (#9, also suspended —
  the suspended banner and the KYC gate both render together correctly),
  **partially filled** (created live by answering 3 of 9 for #9 through the
  actual UI — "3 of 9 done", correct step dots), `submitted` (#7, real
  timestamp), `changes_requested` (#8, admin's real note, one missing
  required field correctly blocking Submit, then filled live and Submit
  correctly enabling), `approved` (#4, locked explanation).
- A real file upload through the wizard (Playwright `setInputFiles`), the
  "Uploading…" state, and the answer surviving an independent page reload.
- Profile: name save (success toast + `router.refresh()`), an invalid plate
  number (`!!`) rejected server-side with the field turning red, the inline
  error, and the toast — and confirmed the DB value was never touched by the
  rejected write.
- Security: the sign-out `ConfirmDrawer` opening (destructive icon, named
  action on top, "Stay signed in" underneath — never side by side), and the
  phone-change failure path end to end.
- No horizontal scroll, no console errors, no unhandled 5xx anywhere in this
  slice, across every screenshot above.
- Every button I added is ≥48px — see "What I found and fixed" below for the
  one place that wasn't, initially.

`pnpm -w typecheck` (9/9), `pnpm --filter @errand/runner-pwa lint`, `pnpm exec
prettier --check` (touched files only — CRLF noise on untouched files is
pre-existing per Obiora's finding), and `pnpm --filter @errand/runner-pwa
build` are all green from a clean `.next`.

---

## What I found and fixed, mid-build

Real bugs, caught by actually clicking through every state rather than
reading the code back:

1. **The KYC step-tracker dots were 32px — under §8's 48px tap-target floor,
   "no exceptions, including icon buttons."** Ported from the vendor
   wizard's compact overview-strip pattern without carrying the constraint
   over. Fixed the way `<InfoHint>` already solves the same tension: each dot
   is now a 48px button with the small visual circle as a centred span
   inside it. Measured with a Playwright script post-fix: all ten buttons
   (nine steps + Review) report exactly 48×48.
2. **"View" on an uploaded file did nothing — confirmed with Playwright, not
   guessed.** `window.open(signedUrl)` called after `await getKycFileUrl()`
   has lost the click's user-activation window by the time it resolves, and
   Chrome (and Safari) silently drop the popup. This is the exact same
   pattern the vendor onboarding wizard uses for its own "View" button —
   worth someone checking there too. Fixed by opening a blank tab
   synchronously on the click and navigating it once the signed URL comes
   back (`tab.opener = null` in place of `noopener`, since `noopener` returns
   `null` and there'd be nothing left to navigate).
3. Two copy bugs on the Account hub: the identity card's phone + vehicle +
   plate line truncated mid-word at 360px on a real name+plate combination
   (split onto two lines); the suspended-account banner ran the seeded reason
   straight into the trailing sentence with no full stop ("...accepting
   offers Call support...").
4. Removed a duplicated heading on each KYC step — the step card's own title
   repeated the field's label immediately above the field's own label.

Both 1 and 2 are written up in `08-FINDINGS.md` for whoever tests the vendor
build's equivalents next.

## What the supervisor must check

1. **Rider #8 (Uchenna Nnaji, `changes_requested`) now has a real plate
   number (`ANM-455-KJ`) instead of the seeded gap** — I filled it live while
   testing the "changes requested → fix the missing field → Submit enables"
   path, and deliberately did **not** press Submit, so the account is still
   sitting in `changes_requested` for anyone who wants that demo state. If a
   clean re-seed matters before Uche's admin-queue review, say so; otherwise
   this is a more complete, still-accurate example of the state.
2. **R-3 filed against `lib/raise-translation.ts`** (Chinelo's file): one
   mismatched key (`invalid_plate` vs the real `invalid_plate_number`) and a
   handful of missing codes from the profile/KYC/preferences RPCs. None of
   it is broken — everything falls through to the humanised fallback, which
   reads as acceptable English — just less polished than the rest of the
   file. Not blocking.
3. **Seeded KYC file answers (`nin.jpg`, `licence.jpg`, `bike.jpg`) have no
   matching object in the `runner-kyc` bucket**, so "View" on any of those
   rows correctly shows "Object not found" rather than a preview — the
   failure path is proven, there's just nothing seeded to preview. Uploading
   a real file through the wizard (any rider) works end to end. Written up
   in `08-FINDINGS.md` in case it saves someone a debugging session.
4. I could not drive the phone-change flow's **success** path — phone OTP is
   disabled on this project, same limitation already logged against
   `/login`. The request step's failure handling is verified for real; the
   confirm step (`verifyOtp`) is implemented against the documented GoTrue
   contract and mirrors the (working) sign-in OTP flow, but is unexercised
   past that.

## Decisions I made, and why

**`allowSuspended: true` on every action in this slice** (KYC save/submit,
profile update, preferences, phone-change, sign-out). Suspension blocks going
online and taking jobs (`runner_set_status`, `runner_respond_to_offer`) — it
has nothing to do with a rider managing their own account, and the seed
deliberately pairs its one `suspended` rider with its one `not_started` KYC
rider (they're the same person, #9), which only makes sense as a real,
testable path if KYC actions still work while suspended.

**Checkbox and select KYC answers save immediately on change; every other
type saves on Next.** A toggle has no "blur" moment to hang a save off — a
rider who ticks "I accept the terms" and immediately backgrounds the app to
reply to a WhatsApp message should not lose that tick. Text-ish fields save
once, when the rider moves on, so a fast typist isn't firing a request per
keystroke.

**"Next" is a full-width `<PrimaryAction>` in `tone="outline"`, not a plain
`<Button>`.** The delivery step machine already established "button label is
the instruction, one action per screen" as this app's grammar for a
multi-step flow; Know-Your-Rider is a step machine too. `tone="outline"`
keeps `--signal` spent exactly once, on Submit, which is the one action that
actually gates whether the rider can work.

**Profile's phone field is read-only, not just disabled.** `profiles.phone`
mirrors `auth.users.phone`, which is the sign-in identity — `runner_
update_profile` refuses a `phone` key outright rather than half-updating it.
Security owns the real two-step OTP flow that can actually move it.

## What I deliberately did not do

- **No `offer_sound`, `keep_screen_awake` or `auto_accept` toggle on
  Preferences.** The RPC accepts them; the task brief says keep this screen
  small and don't invent settings nobody asked for. `auto_accept: true`
  additionally isn't switched on yet (`not_available`).
- **No village / language fields on Profile.** `runner_update_profile`
  accepts both; the task brief scopes Profile to display name, phone,
  vehicle type and plate number.
- **No `rejected` KYC state screenshot.** It's built (mirrors vendor's, same
  admin RPC path), but nothing in the seed reaches it and it isn't in the
  task's "Done means" list — Submit → `changes_requested`/`approved` are the
  two admin decisions the seed actually demonstrates.
- **No edit to `lib/raise-translation.ts`.** It's Chinelo's file per
  `02-GUIDELINES.md`; filed R-3 instead.

## For anyone building on this

`scripts/qa/shot-w.mjs` — `shot.mjs` with an arbitrary `--width`/`--height`,
defaulting `--state` to `.qa/runner-state.json`. `01-DESIGN.md` §6 is explicit
that 360, not 390, is the width that matters ("the cheap Androids riders
actually carry are 360"), and `shot.mjs` only offers 390 or 1440:

```
node scripts/qa/shot-w.mjs --url http://localhost:3405/account --out .qa/shots/account-360.png --width 360 [--dark] [--full] [--click <selector>]
```
