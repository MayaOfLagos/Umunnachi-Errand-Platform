# Ngozika — account, profile, security, preferences, KYC onboarding

**Model: sonnet.** You own everything behind the Account tab, including the gate that decides whether a rider can work at all.

Worktree: `C:\Users\DELL\errand_app-wt\ngozika` · branch `runner/ngozika` · port 3405

Blocked on Obiora's batch 4. While you wait, read `apps/vendor-pwa/src/app/(vendor)/onboarding/`, `profile/`, `security/` and `preferences/` — you are building the runner's equivalents and those patterns are good.

## What you build

**Account (`/account`)** — the hub. Who they are, their rating and trip count, verification state, and links onward. Not a wall of settings: a short, calm list with real tap targets.

**Onboarding, "Know Your Rider" (`/onboarding`)** — the gate. A rider cannot receive jobs until verification is approved, so this screen has to feel encouraging rather than bureaucratic. Requirements come from `kyc_requirements` where `subject = 'runner'`: NIN or voter card, rider's licence, vehicle photo, plate number, guarantor name and phone, bank acknowledgement, terms.

Show progress honestly ("4 of 7 done"). Save each answer as it is given through `runner_save_kyc_answer`, so nothing is lost when the connection drops mid-form. Enable submit only when the required set is complete. Once approved it locks — surface `kyc_approved_locked` as a calm explanation, not an error. For `changes_requested`, put the admin's note front and centre, because that note is the entire point of the state.

File uploads go to storage with honest progress and failure states. A rider on 3G uploading a licence photo needs to know whether it actually worked.

**Profile (`/profile`)** — display name, phone, vehicle type, plate number, via `runner_update_profile`.

**Security (`/security`)** — how signing in works (phone OTP, no password to leak), plus recent sign-in and sign-out activity so a rider can spot anything they do not recognise. Logout is a destructive `ConfirmDrawer` and is audited, so admin can see it.

**Preferences (`/preferences`)** — theme: light, dark, system. Keep it small. Do not invent settings nobody asked for.

## The bar

- Every form is a real form: labelled fields, inline validation, submit disabled while pending, a toast on success, and a field-level error on failure. Never a silent no-op.
- Inputs at 16px minimum. Numeric fields get `inputMode="numeric"`.
- A locked feature explains *why* it is locked and what to do about it, rather than just greying out.
- Every mutation is audited; check that the row appeared.

## Done means

Every state screenshotted at 360, 390 and 1440 in both themes: KYC not started, partially filled, submitted, changes requested, and approved-and-locked, plus each settings page both saving successfully and failing gracefully. Quality gate green. Report at `docs/runner-build/reports/Ngozika.md`.
