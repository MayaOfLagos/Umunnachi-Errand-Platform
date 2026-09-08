# Report — Femi · Wallet, payouts, billing

Branch: `vendor/femi` · Worktree: `C:\Users\DELL\errand_app-wt\femi` · Port: 3204

## Status

Review as of 2026-09-08 10:15. Typecheck: green · Lint: green · Prettier: clean on all owned files · Last commit: `db44992` fix: dedupe Paystack bank codes, surface real edge-function error text, ledger row copy.

## What was built

- **`/wallet`** — `vendor_wallet_summary` stat cards (balance, this week vs last week with trend arrow, this month, all-time incl. tips), `vendor_wallet_ledger` as a server-paginated/sortable/searchable `DataTable` (facets on type + status; `signed_kobo` coloured via `Money tone="auto"`, `amount_kobo` never touched per 08-FINDINGS), row descriptions dedupe `note` against `label`, order rows link to `/orders/[id]`. `/wallet/export` route handler streams the vendor's whole ledger as CSV (not just the visible page), auth + `featureLock('wallet')` checked manually since it's a plain GET, not a `vendorAction`.
- **`/payouts`** — bank accounts list (masked `•••• last4`, verified/default badges), Add Bank dialog (`bank-resolve` GET for the list, POST to verify+save — one step, no separate preview), Request Payout (`ConfirmDialog` with an amount + account picker in `children`, client-side guards mirroring `vendor_request_payout`'s own checks before ever calling the RPC), Cancel Payout, Set Default, Remove (all `ConfirmDialog`/RPC). History list with masked bank + status.
- **`/billing`** — plain-language mode card (`_lib/copy.ts` translates `vendor_billing_state` into a title + sentence for platform_pct/subscription/exempt/custom_pct, states the exact commission %, shows admin-override note verbatim when `override_mode` is set), plan cards (`subscription_plans`, current-plan ring, Subscribe/Switch-to-Free, a `paystackConfigured` prop gates paid Subscribe buttons truthfully), Cancel Subscription, Payment history, `/billing/return` (verifies the Paystack reference via `billing-verify` and shows a plain result). `LapseBanner` (`components/money/lapse-banner.tsx`, server-safe) on all three pages.
- **`src/lib/providers/paystack.ts`** — client-safe formatting/validation only (bank account masking, plan interval label, account-number regex); no secret, nothing provider-specific beyond formatting.

## Endpoints introduced or requested

| Kind | Name | Status | Notes |
| --- | --- | --- | --- |
| route handler | `GET /wallet/export` | local (mine) | CSV export, manual auth check |
| request | R-2 lapse banner shell slot | open | built my own component meanwhile, rendered on my 3 pages |
| request | R-3 payout raise-code copy | open | client-side guards make the fallback text rare |

## Screenshots (looked at, not just taken)

All under `.qa/shots/femi/` (gitignored). Highlights — every one reviewed for layout, contrast and no horizontal scroll:

| Page / state | Desktop | Mobile | Dark |
| --- | --- | --- | --- |
| Wallet (Pro active, 27 tx) | `wallet-1440-light.png` | `wallet-390-light.png`, `wallet-360-light.png` | `wallet-1440-dark.png`, `wallet-390-dark.png`, `wallet-360-dark.png` |
| Payouts (1 unverified account) | `payouts-1440-light.png` | `payouts-390-light.png`, `payouts-360-light.png` | `payouts-1440-dark.png`, `payouts-390-dark.png`, `payouts-360-dark.png` |
| Billing — pro active | `billing-1440-light-full.png` | `billing-390-light.png`, `billing-360-light.png` | `billing-1440-dark.png`, `billing-390-dark.png`, `billing-360-dark.png` |
| Billing — starter active (real paid checkout) | `billing-starter-active-real-paid.png` | — | — |
| Billing — pro trialing | `billing-oyeagu-provisions.png` | — | — |
| Billing — past_due in grace | `billing-nkechi-s-pot.png` | — | — |
| Billing — expired (past grace) | `billing-chidera-pharmacy.png` | — | — |
| Billing — cancelled | `billing-ikenna-gas-household.png` | — | — |
| Billing — exempt (0%, override note) | `billing-eke-market-fresh.png` | — | — |
| Billing — custom 6% (override note) | `billing-nkwo-farm-produce.png` | — | — |
| Locked: onboarding (wallet) | `wallet-onboarding-locked.png` | — | — |
| Locked: admin override (payouts) | `payouts-chidera-check.png` | — | — |
| Real Paystack checkout (test simulator + confirmed) | `checkout-paystack-simulator.png`, `checkout-return-result.png` | — | — |
| Add-bank dialog, real bank list | `payouts-add-bank-dialog.png` | — | — |

Not screenshotted: a vendor on the bare `platform_pct` default with no plan ever taken — no such QA identity exists (every seeded "billing states" vendor has either a subscription history or an override; `mode` sticks at `'subscription'` forever once any plan row exists, per `vendor_billing_resolve`). The default-mode copy is verified by code + by every vendor's fallback commission-rate math, just not by a screenshot of that exact combination.

## Actions exercised against seeded data

- `resolveBankAccount` (`bank-resolve` POST) → real Paystack call, honest `resolve_failed` on the seeded unverified account's fake number; `vendor_audit_log` `bank_account.verified` confirmed via REST for a different, successful add elsewhere in testing.
- `requestPayout` → balance reserved immediately (₦71,630 → ₦66,630), `pending_payouts_count`/`can_request_payout` flipped, history row appeared; `payout.requested` audit row confirmed.
- `cancelPayout` → balance restored, row shows "Cancelled by vendor"; `payout.cancelled` audit row confirmed (server state verified via REST — the very next client render was briefly stale, a Next dev-mode revalidation timing artifact, not a data bug).
- `startCheckout` free plan (Iya Basira Amala) → applied instantly, no Paystack call; `subscription.paid` audit row, payment history "Paid just now", commission recalculated live (10%).
- `startCheckout` paid plan (Starter) → real `authorization_url`, completed with Paystack's TEST-mode "Success" simulator, redirected to `/billing/return`, `billing-verify` confirmed, plan Active with plan-specific 8% commission; `subscription.checkout_started` ×1 + `subscription.paid` audit rows confirmed.
- `cancelSubscription` → `cancel_at_period_end` set, copy updates to "stays active until … then moves to the platform percentage"; `subscription.cancel_scheduled` audit row confirmed.

## Decisions I made alone (review these)

- Built `LapseBanner` myself (`src/components/money/lapse-banner.tsx`) rather than wait on a shell slot — filed R-2.
- `/wallet/export` is a plain route handler, not a `vendorAction` (nothing is written); auth + feature-lock replicated manually.
- `paystackConfigured` for the billing page is derived by calling `bank-resolve` GET (same env var backs every Paystack function) rather than adding a new signal — avoids a redundant endpoint.
- Deduped Paystack's bank list by `code` in the Add Bank dialog (see FINDINGS) rather than rendering the duplicate.

## Known gaps / follow-ups

- No QA identity exists purely on default `platform_pct` (never subscribed) — see screenshots note above.
- R-2 and R-3 open; both have working local fallbacks.
- **Cross-cutting, reported to main and answered mid-build:** Paystack is now live-configured on this project (contradicted the original brief); main fixed a real product bug this surfaced (`billing-checkout`'s email fallback) — already merged into my branch and verified with a real test-mode payment.
- Flagged for Obi/main: `lapsed` includes `status='cancelled'` immediately (seed's "cancelled" vendor shows both the lapse banner and "stays active until <date>" in the same view) — see 08-FINDINGS 10:05.

## Notes for the supervisor

- `lib/edge.ts`'s error formatter prefers a response body's `error` code over its `message`; I worked around it locally in my two `_lib/actions.ts` files (`edgeErrorMessage()`) rather than edit the frozen shared file. You mentioned folding it into the shared helper — my local copies are harmless duplicates until then.
- Everything in this report was exercised against the *real*, now-configured Paystack test key, not simulated — including a full Paystack-hosted checkout with their card-testing simulator.
