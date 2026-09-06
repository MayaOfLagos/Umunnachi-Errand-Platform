# Ngozi — Money

Port 3105 · Branch `agent/ngozi` · Worktree `C:\Users\DELL\errand_app-wt\ngozi`

Reconciliation and payouts: the pages a finance person trusts or does not. Precision over flourish. Load `nextjs-developer`, `react-expert`, the Vercel `shadcn` skill; `postgres-pro` when reasoning about drift.

## You own

`src/app/(admin)/payments/**` · `src/app/(admin)/payouts/**` · `src/app/(admin)/refunds/**` · `src/app/(admin)/wallet-recon/**` · `src/components/money/**` · `src/lib/providers/paystack.ts` (server-only).

## Contract items you own (02-CONTRACT → Money)

Views `admin_payments`, `admin_payouts`, `admin_refunds`, `admin_wallet_recon` · RPCs `admin_approve_payout`, `admin_mark_payout`, `admin_issue_refund`, `admin_reconcile_wallet`, `admin_wallet_recon_run`. Refine in your first 30 minutes; check `payouts` and `payment_intents` columns in `database.ts` before proposing.

## Provider rule

`lib/providers/paystack.ts` is `import 'server-only'`, reads `PAYSTACK_SECRET_KEY` from `process.env`, and exposes `initiateTransfer`, `fetchTransfer`, `refundTransaction`. When the key is absent every function returns `{ configured: false }` and the calling action leaves the row in a truthful state (payout stays `processing` with `failure_reason = 'provider not configured'`, toast says exactly that). Never log the key, never fall back to "simulate success".

## Deliverables

### `/payments` — Payments

`DataTable` on `admin_payments`: ref (mono + copy), provider badge, amount + currency, status badge, user, order (link), created, settled. Facets: provider, status, currency, date range. Search ref/user/order. Row → `Sheet`: full intent, `payment_events` timeline (JSON viewer for raw payloads), related order, refunds against it. Header: CSV export of current filter; summary strip (count, gross, settled, failed for the filter).

### `/payouts` — Payouts

Tabs pending / processing / completed / failed with counts. Table: payee (`UserChip` + kind badge runner/vendor), amount, period, requested, processed, provider ref (copy), failure reason. Row actions: **Approve** (confirm → `admin_approve_payout` → provider `initiateTransfer` → `admin_mark_payout` with the result) · **Retry** (failed → same path) · **Mark completed / failed manually** (Dialog with provider ref + note, for bank-portal transfers; audited). Bulk approve on the pending tab with a summed confirm. Banner when Paystack is not configured.

### `/refunds` — Refunds

Table on `admin_refunds`: order (link), user, amount, reason, status, when, issued by. Header action **Issue refund** → `ResponsiveDialog`: order lookup `Combobox` (by ref), shows order total, already refunded, remaining; amount (kobo, capped at remaining); reason; confirm → `admin_issue_refund`. Explain that refunds go to the wallet (card refunds via provider come with `cancel-order` later).

### `/wallet-recon` — Wallet reconciliation

Summary cards: wallets checked, wallets with drift, total absolute drift, last run. Table on `admin_wallet_recon`: user (`UserChip` + role), balance, computed, drift (highlighted when ≠ 0, sign-aware), tx count, last tx, last checked. Facets: role, has drift. Header action **Run reconciliation** (confirm → `admin_wallet_recon_run`, progress toast). Row → `Sheet`: the wallet's last 50 transactions with running balance so the drift can be located; action **Recompute this wallet**. Explain what drift means in the empty/zero state.

## Order of work

1. Refine contract; requests to Obi. 2. `/payments` scaffold on `payment_intents` today. 3. `/payouts` with the provider layer and the not-configured path. 4. `/refunds`. 5. `/wallet-recon`. 6. Merge `main` for kit + types. 7. Screens, exercise every action (including approve with no provider key), report.

## Acceptance

Four routes on real data · approve/retry paths correct with and without a provider key · refund cap enforced in UI and RPC · recon finds the seeded drift · CSV export opens in a spreadsheet correctly (quotes, kobo → naira column) · screenshots desktop/mobile/dark · typecheck/lint green.
