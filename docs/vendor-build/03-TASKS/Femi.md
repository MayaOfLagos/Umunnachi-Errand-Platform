# Femi — Wallet, payouts, billing (vendor build)

Port 3204 · Branch `vendor/femi` · Worktree `C:\Users\DELL\errand_app-wt\femi` · Wave 3

## You own

`src/app/(vendor)/{wallet,payouts,billing}/**`, `src/components/money/**`, `src/lib/providers/paystack.ts` (vendor app; client-safe helpers only — no secret ever, all provider calls go through the Edge Functions).

## Deliverables

- **`/wallet`.** Balance, this week, all-time, pending payouts from `vendor_wallet_summary`; ledger table from `vendor_wallet_ledger` (signed amounts, order links, fee lines explained); CSV export.
- **`/payouts`.** Bank accounts: add flow = pick bank (list from `bank-resolve` GET), type the account number, **the account name autofills from Paystack** (`bank-resolve` POST) with a verified badge; if not configured, the truthful state; set default, remove (confirm). Request payout: amount (≤ available), account, confirm → `vendor_request_payout`; history from `vendor_payouts` with statuses and bank last4. Gated by `payouts`.
- **`/billing`.** Current mode explained in plain words (platform percentage with the exact fee, or the plan, status, period end, what happens at lapse); plan cards from `subscription_plans` with features; Subscribe / Change plan → `billing-checkout` → Paystack → return to `/billing/return?reference=…` → `billing-verify` → success state; Cancel at period end (confirm) via `vendor_cancel_subscription`; payment history from `vendor_subscription_history`; when the admin has set an override, say so ("Your billing is managed by Errand support"). When lapsed: a banner on every page (request the slot from Amara if missing) with the way back.

## Order of work

Merge main; kit README; `/wallet`; `/payouts` with the not-configured path first, then the real path if a key is present; `/billing` end to end with the seeded plans (checkout not-configured path verified; if `PAYSTACK_SECRET_KEY` is set in the function env, do one real test-mode checkout and verify); screenshots 360/390/1440 light+dark; exercise every action, confirm audit rows.

## Acceptance

All routes on real data · bank verification autofill demonstrated (or truthful fallback) · payout request reserves funds · checkout → verify → subscription active demonstrated in test mode or documented as blocked on the key · lapse banner and locked features consistent with `vendor_entitlements` · typecheck/lint green.
