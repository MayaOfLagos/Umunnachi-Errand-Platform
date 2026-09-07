# Report — Ngozi · Money (/payments, /payouts, /refunds, /wallet-recon)

Branch: `agent/ngozi` · Worktree: `C:\Users\DELL\errand_app-wt\ngozi` · Port: 3105

## Status

**review** as of 07:20 on 2026-09-07. Typecheck: green · Lint: green · Prettier: applied · Last commit: `3a430b1` "[Ngozi] review pass: bulk-approve truthfulness, selection/facet mismatch, bank-list N+1". Dev server stopped, port 3105 free. `main` merged at `0ca5fe7` (Emeka's pages).

Every contract item in the Money section was already IMPLEMENTED by Obi, so no schema refinement or request to Obi was needed. One kit request filed (R-Ngozi-1, non-blocking).

## What was built

- **`/payments`** — `DataTable` on `admin_payments`: reference (mono + copy), provider badge, amount + non-NGN currency marker, status with a refunded-so-far line, customer, order link, created/settled. Facets: status, provider, currency (only shown when more than one is present), created date range. Search across reference / customer / order / phone. Summary strip: count, gross taken, settled, failed, refunded. Row → `Sheet`: full intent, `payment_events` timeline with a `JsonTree` per raw payload, the related order, and refunds booked against the intent (both lazy-loaded through an `adminAction`). CSV export of the whole filtered set.
- **`/payouts`** — four tabs (pending / processing / completed / failed) with live counts off `admin_payouts`; "completed" is the UI word for the database's `paid`, and the failed tab also holds `cancelled`. Table: payee (`UserChip` + runner/vendor badge), amount, period, status, requested, processed, provider ref, reason. Row actions: **Approve** / **Retry** (confirm → `admin_approve_payout` → Paystack → `admin_mark_payout` with whatever came back), **Mark paid manually** and **Mark failed** (a `ResponsiveDialog` for bank-portal transfers, with the bank's reference and a note). Checkbox selection + **bulk approve** on the pending tab with a summed, itemised confirm. Row → `Sheet`: payee, masked destination, period, timeline, and the ledger movements for that payout — which is where the reserve debit and the compensating reversal credit are visible side by side. Banner when Paystack is not configured.
- **`/refunds`** — `DataTable` on `admin_refunds`: order link, customer, refunded (with the order total beneath), reason, status, when, issued by (falling back to "System"). Facets: status, source (admin-issued vs automatic), date range. Summary strip: count, value refunded, how many an admin issued. Header action **Issue refund** → `ResponsiveDialog` with a debounced server-side order lookup showing each candidate's remaining refundable amount, a live order-total / already-refunded / remaining panel, an amount capped at the remainder, and a reason. Explains that refunds go to the wallet, not the card.
- **`/wallet-recon`** — summary tiles (wallets, drifting, total absolute drift, last run). Table on `admin_wallet_recon` ordered drift-first: owner + role, stored balance, computed, drift (sign-aware, tinted, never green), transaction count, last movement, last checked. Facets: drift, role. Header action **Run reconciliation** (confirm that spells out that nothing will be corrected → `admin_wallet_recon_run`). Row → `Sheet`: the wallet's last 50 movements with **Running** (sum of completed movements to that point) against **Stamped** (the balance recorded at the time), the first mismatching row called out, and a **Recheck this wallet** action. When no single movement disagrees, it says so — which is exactly the case for both seeded drift wallets.
- **`src/lib/providers/paystack.ts`** — `import 'server-only'`, reads `PAYSTACK_SECRET_KEY` from `process.env` at call time, never logs or returns it. Exposes `initiateTransfer`, `fetchTransfer`, `refundTransaction`, plus `isPaystackConfigured()` for the banner. Absent key → `{ configured: false }` on every call. No simulate-success path anywhere.
- **`src/components/money/`** — `ProviderBadge`, `MonoRef` (mono reference + copy, full value in `title`), `ProviderNotConfiguredBanner`.

## Endpoints introduced or requested

| Kind | Name | Status | Notes |
| ---- | ---- | ------ | ----- |
| view | `admin_payments` | implemented by Obi (20260907000001) | Used as-is. `order_total_kobo` extra column used in the sheet. |
| view | `admin_payouts` | implemented by Obi (20260907000001) | Tabs map onto `status`; `destination_account_masked` is the only account value shown. |
| view | `admin_refunds` | implemented by Obi (20260907000001) | `issued_by_id` null = system, which drives the Source facet. |
| view | `admin_wallet_recon` | implemented by Obi (20260907000001) | Default order is `has_drift` first, then drift size. |
| view | `admin_wallet_recon_summary` | implemented by Obi (20260907000001) | Single row; drives the four tiles. |
| view | `admin_wallet_ledger` | implemented by Obi (20260907000001) | `signed_kobo` / `running_kobo` / `balance_after` / `mismatch` are what the sheet compares. |
| rpc | `admin_approve_payout` | implemented by Obi (20260907000002) | |
| rpc | `admin_approve_payouts` | implemented by Obi (20260907000002) | Bulk; returns `{approved, skipped, ids}`. |
| rpc | `admin_mark_payout` | implemented by Obi (20260907000002/3) | Used for both the provider outcome and manual marking. |
| rpc | `admin_issue_refund` | implemented by Obi (20260907000002) | Enforces the cap server-side; the UI cap is a courtesy on top. |
| rpc | `admin_reconcile_wallet` | implemented by Obi (20260907000002) | |
| rpc | `admin_wallet_recon_run` | implemented by Obi (20260907000002) | |
| action | `approvePayout`, `approvePayouts`, `markPayout`, `loadPayoutLedger`, `exportPayouts` | local (`payouts/_lib/actions.ts`) | All through `adminAction`. |
| action | `loadPaymentDetail`, `exportPayments` | local (`payments/_lib/actions.ts`) | |
| action | `searchRefundableOrders`, `issueRefund`, `exportRefunds` | local (`refunds/_lib/actions.ts`) | |
| action | `runReconciliation`, `reconcileWallet`, `loadWalletLedger`, `exportRecon` | local (`wallet-recon/_lib/actions.ts`) | |
| kit request | R-Ngozi-1 → main | open, **not blocking** | A `Combobox` inside a `Dialog` renders its options but they cannot be clicked. |

## Screenshots (looked at, not just taken)

All under `C:\Users\DELL\errand_app-wt\ngozi\.qa\shots\`.

| Page / state | Desktop | Mobile | Dark |
| ------------ | ------- | ------ | ---- |
| Payments list | `ngozi-payments.png` | `ngozi-payments-mobile.png` | `ngozi-payments-dark.png` |
| Payment sheet (events + refunds) | `ngozi-payments-sheet.png` | — | — |
| Payouts list + not-configured banner | `ngozi-payouts.png` | `ngozi-payouts-mobile.png` | `ngozi-payouts-dark.png` |
| Payouts — processing / completed / failed tabs | `ngozi-payouts-processing.png`, `ngozi-payouts-completed.png`, `ngozi-payout-retry-toast.png` (failed tab empty state) | — | — |
| Approve confirm (no provider key) | `ngozi-payout-approve-confirm.png` | — | — |
| Retry confirm (funds-not-re-reserved copy) | `ngozi-payout-retry-confirm.png` | — | — |
| Bulk approve confirm | `ngozi-payout-bulk-confirm.png` | — | — |
| Mark-outcome dialog | `ngozi-payout-mark-dialog.png` | — | — |
| Payout sheet + ledger reversal | `ngozi-payout-sheet.png`, `ngozi-payout-sheet-ledger.png` | — | — |
| Refunds list | `ngozi-refunds.png` | `ngozi-refunds-mobile.png` | `ngozi-refunds-dark.png` |
| Issue refund — search, over-cap, valid, toast | `ngozi-refund-dialog-search.png`, `ngozi-refund-dialog-overcap.png`, `ngozi-refund-dialog-valid.png`, `ngozi-refund-toast.png` | `ngozi-refund-drawer-mobile.png` | — |
| Wallet recon list | `ngozi-wallet-recon.png` | `ngozi-wallet-recon-mobile.png` | `ngozi-wallet-recon-dark.png` |
| Wallet ledger sheet (running vs stamped) | `ngozi-recon-sheet.png` | — | — |
| Run reconciliation confirm + toast | `ngozi-recon-run-confirm.png`, `ngozi-recon-run-toast.png` | — | — |
| Audit trail for my actions | `ngozi-audit-payouts.png`, `ngozi-audit-recon.png`, `ngozi-audit-refund.png` | — | — |

Three bugs were found by looking at these and fixed: the wallet drift read green for a positive value, the ledger's Running/Stamped columns were cut off by the sheet width, and the disabled refund button named the amount it was refusing.

## Actions exercised against seeded data

All against the live seed, as the QA admin, with `PAYSTACK_SECRET_KEY` empty (so the not-configured path is the one that ran).

- **Approve payout** (Uchenna Nnaji, ₦3,900) → row moved pending → **processing**, `Reason` column reads "Paystack not configured", provider ref stayed empty. Audit: `payout.approved` + `payout.marked_processing`. Toast shown.
- **Bulk approve** (Chidera Nnaji, ₦8,200, selected via checkbox) → pending 3 → 1, processing → 3. Audit: `payout.approved` + `payout.marked_processing`. Summed confirm listed the payee and total.
- **Mark paid manually** (Uchenna Nnaji, ref `FT26090744120`, note "Paid from the Moniepoint portal…") → row moved to **paid**, `failure_reason` cleared, provider ref stored, Completed count 16 → 17. Audit: `payout.marked_paid`. Toast shown.
- **Retry a failed payout** (Ikenna Igwe, ₦139,700) → the confirm showed the funds-not-re-reserved warning with the payee's live balance (₦166,500); after confirming, Failed 1 → 0 and the row moved to processing with "provider not configured". Audit: `payout.approved` + `payout.marked_processing`.
- **Payout ledger sheet** on that payout shows the two append-only rows: −₦139,700 "Payout to Kuda ••••1187" and +₦139,700 "payout reversed", both completed.
- **Issue refund** (₦250 on order #E10594) → refund row created, refunds 53 → 54, value refunded ₦388,706 → ₦388,956, admin-issued 5 → 6; the payment intent moved to **partially_refunded** with `refunded_kobo = 250` (visible on /payments and in the CSV). Audit: `refund.issued`. Toast: "₦250 credited to Kelechi Anyanwu's wallet for order #E10594."
- **Refund cap** — entering ₦999,999 against a ₦1,620 order turned the field red with "That is more than the ₦1,620 still refundable on this order." and disabled Save. The RPC enforces the same cap independently.
- **Run reconciliation** → toast "2 wallets drifting · 65 wallets checked · ₦370 unaccounted for in total" — exactly the two deliberately seeded drift wallets (+₦250 customer, −₦120 vendor). "Last run" and every row's "Last checked" moved to "just now". Audit: `wallet_recon.run`.
- **Recheck one wallet** (Basira Adeyemi) → toast "Still drifting by ₦120 — Stored ₦72,690 against ₦72,810 of transactions. Nothing was changed." Audit: `wallet.reconciled`. Balance untouched, as intended.
- **CSV export** (/payments) → `payments-2026-09-07.csv`, 222 data rows (the whole filtered set, not the page), UTF-8 BOM so ₦ renders, CRLF, kobo converted to naira in the "Amount (₦)" column. Opened and checked. The payouts export keeps the account number masked.

## Decisions I made alone (review these)

1. **The refund order picker is an inline search + result list, not a `Combobox`** (the task file said Combobox). A Combobox portals its option list to `document.body`; inside a Dialog that lands outside the dialog's own portal and the options render but cannot be clicked — confirmed with `document.elementFromPoint` at the option's centre, which returns the dialog body. Filed as R-Ngozi-1. The inline list also behaves better in the mobile Drawer.
2. **`/payouts` gained a row-detail `Sheet`** that the task file did not ask for. It is where the reserve debit and the reversal credit are visible together, which is the one thing about the payout model an operator has to be able to see.
3. **The "failed" tab also shows `cancelled`** payouts — both are "did not happen", and a fifth tab for one seeded row would be noise.
4. **Gross taken on /payments sums naira only**, with a hint naming how many intents were charged in another currency. Diaspora orders are in GBP/USD, whose minor units are pence and cents; adding them to a kobo figure would be wrong.
5. **Drift is never coloured green.** `Money tone="auto"` would show +₦250 as a credit; on a reconciliation page unexplained money is a problem whichever way it points.
6. **`admin_reconcile_wallet` and `admin_wallet_recon_run` report, they never correct.** Both confirms say so explicitly. Fixing a drift is a wallet adjustment on /customers, which is audited as such.
7. **Summary strips read a capped slice** (2,000 rows) and say "at least" when the filter matches more. The pending-payout total returns null rather than a silently short number.

## Known gaps / follow-ups

- **The provider path has never run against a real Paystack key.** Everything on the configured branch — bank-code resolution, recipient creation, transfer, and the paid/processing split on Paystack's reply — is written from the API shape but exercised only through the `{ configured: false }` branch. It needs one real run in staging before anyone trusts it with money.
- `fetchTransfer` is implemented and exported but nothing calls it yet. The natural use is a "check with Paystack" action on a stuck `processing` payout; that needs the key first.
- `refundTransaction` is likewise unused — it belongs to the card-refund path that `cancel-order` will own.
- Bulk approve sends transfers one at a time inside a single server action. With a real key and a large batch this could outrun the action timeout; it wants a queue or an Edge Function before it is used on more than a handful.
- `/wallet-recon` always sorts drifting wallets first, so a column sort orders within that grouping rather than globally. Deliberate — the drifting rows are the reason the page exists — but the sort arrows do not hint at it.
- R-Ngozi-1 (Combobox-in-Dialog) is open and worth fixing in the kit before another agent hits it; it fails silently and looks correct in a screenshot.

## Notes for the supervisor

- **Seed state changed** by the QA pass, deliberately and in a state that still demos well: payouts are now pending 1 / processing 3 / completed 17 / failed 0 (was 3 / 1 / 16 / 1), and there is one extra refund (₦250 on #E10594, which moved that intent to `partially_refunded`). The failed tab is empty, so `/payouts?tab=failed` shows the designed empty state rather than a row; if you want a failed payout back for the demo, mark one of the processing ones failed from the UI — it will also write the reversal credit.
- Two wallet-recon runs were recorded (one full, one single-wallet), so "Last run" reads recently.
- No frozen file was touched. `components/growth/stat-strip.tsx` is imported read-only, the same way /notifications and /referrals use it.
- One correction to the contract's wording, no action needed: `admin_wallet_recon_summary` reports the latest run of *either* scope, so a single-wallet recheck becomes "last run". The page words the two cases differently rather than claiming the book was checked.
