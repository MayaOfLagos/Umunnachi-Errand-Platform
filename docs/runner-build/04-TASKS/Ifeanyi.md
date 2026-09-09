# Ifeanyi — trips, wallet, payouts

**Model: sonnet.** You own the money. Riders check this screen more often than any other, and they will not forgive a number that is wrong.

Worktree: `C:\Users\DELL\errand_app-wt\ifeanyi` · branch `runner/ifeanyi` · port 3404

Blocked on Obiora's batch 3. While you wait, read `apps/vendor-pwa/src/app/(vendor)/wallet/` and `payouts/` — you are building the runner's version of the same thing, and that slice already solved the hard parts.

## What you build

**Trips (`/trips`)** — history from `runner_trips`. A **list with hairline separators, not twelve stacked cards** (`01-DESIGN.md` §5). Each row: when, the route, distance, what they earned, and the rating if there is one. Group by day with a sticky day header. Paginate or lazily load; never pull 500 rows onto a phone. An empty state that reads like a person wrote it.

**Wallet (`/wallet`)** — balance and available as the hero figures, Barlow Condensed with `tabular-nums`. Then the ledger from `runner_wallet_ledger`, filterable and paginated. Make the difference between *balance* and *available* obvious: money reserved against an open payout is the single most common support question, and an InfoHint on the hero is exactly where that belongs.

**Payouts (`/payouts`)** — bank accounts and withdrawals. Adding an account uses the existing `bank-resolve` Edge Function: the rider types an account number, picks a bank, and the real account name comes back from Paystack. **Dedupe the bank list by code** — Paystack's list genuinely contains duplicate codes and React throws on the keys. The vendor build hit this exactly.

Requesting a payout: validate amount, verified account, sufficient available balance, and no open payout **client-side first**, so the rider gets a real sentence rather than a raw error code. Cancelling uses `ConfirmDrawer`, never a browser dialog.

## Things to get right

- **Integer kobo everywhere.** `signed_kobo` carries direction, `amount_kobo` is magnitude. Never do money arithmetic in floats.
- Every raise code your RPCs can throw needs a human sentence in `RAISE_MESSAGES`. That file is Chinelo's — file a request in `07-REQUESTS.md` with your list and ship against the fallback meanwhile.
- Numbers use `tabular-nums` so they do not jitter as they update.
- A failed payout must never silently look like a success.

## Done means

Every state screenshotted at 360, 390 and 1440 in both themes: empty wallet, populated ledger, no bank account, unverified account, payout requested, payout processing, payout cancelled, insufficient funds. You have run a real payout request against seeded data and seen both the fund reservation and the audit row. Quality gate green. Report at `docs/runner-build/reports/Ifeanyi.md`.
