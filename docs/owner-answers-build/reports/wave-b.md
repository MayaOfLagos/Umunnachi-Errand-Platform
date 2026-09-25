# Wave B — Apps-Money & Owner's Addendum Report

Comprehensive report for Wave B (Apps-Money items A1–A9 and Owner's Addendum settings items E2–E7).
Executed on branch `main`.

---

## 1. Executive Summary

Wave B completes the user-facing and application-level money features, refund UI flows, plan entitlement displays, marketing terms updates, and the Owner's Addendum configuration settings.

All database invariants and financial settlement balances remain strictly preserved:

- **Delivered orders settlement**: 405 checked / 0 failed.
- **Cancelled orders settlement**: 256 checked / 0 failed; `kept_kobo: 41,415,039` across 79 rows (exact match to main baseline).
- **ADR-004 dispatch invariant**: 21 / 21 assertions passed (`scripts/qa/dispatch-adr004.sql` with prelude).
- **Plan feature gates (G2/G3/G4)**: 26 / 26 assertions passed (`scripts/qa/oa-g2g3g4-plan-features.test.sql`).
- **Monorepo typecheck**: 9 / 9 packages passed clean (`pnpm turbo run typecheck`).

---

## 2. Migration Applied

### `supabase/migrations/20260919000092_settings_for_the_owners_addendum.sql`

Introduces seven new configurable settings and registers public keys in `admin_settings_public`:

1. `support.runner_phone` (`""`, public): Dedicated rider phone line, falling back to `support.phone` when empty.
2. `support.open` (`""`, public): Daily opening time for phone support in `HH:MM` format.
3. `support.close` (`""`, public): Daily closing time for phone support in `HH:MM` format.
4. `hours.enforce_platform_hours` (`false`, public): Controls strict platform operating hours enforcement.
5. `catalogue.track_stock` (`false`, public): Platform inventory tracking toggle.
6. `onboarding.self_serve_enabled` (`false`, public): Rider and vendor self-serve registration toggle.
7. `orders.tip_default_kobo` (`0`, public): Platform default tip amount in kobo.

---

## 3. Wave B Implementations Breakdown

### A1 — Customer Order Cancellation Preview & Refund Display

- **Files**: `apps/customer-pwa/src/app/(customer)/orders/[id]/_components/cancel-order.tsx`, `apps/customer-pwa/src/lib/order-actions.ts`.
- **Behavior**: Cancellation preview now reads `wallet_credit_kobo` and `deduction_kobo` returned by `customer_cancel_preview`. It renders the exact net wallet credit the customer will receive and explicitly breaks out any cancellation deduction fee. Gross `refund_kobo` is never displayed as the credit amount.

### A2 — Customer Wallet & Payout Requests

- **Files**: `apps/customer-pwa/src/components/payment/wallet-view.tsx`, `apps/customer-pwa/src/app/(customer)/_lib/payment-actions.ts`.
- **Behavior**: Reads `wallet.customer_withdrawals_enabled`. When withdrawals are disabled (default), the "Withdraw" button presents the explanatory hint from the backend `customer_request_payout` RPC ("withdrawals_not_offered"), informing customers that wallet funds are stored credit for future orders rather than an open cash-out facility.

### A3 — Admin Cancellation, Dispute & Refund Dialogs

- **Files**:
  - `apps/admin-web/src/components/orders/cancel-order-dialog.tsx`: Displays net credit, deduction, and destination (`wallet` or `source`).
  - `apps/admin-web/src/components/orders/resolve-dispute-dialog.tsx`: Breaks out deduction fee from customer wallet credit.
  - `apps/admin-web/src/app/(admin)/refunds/_components/issue-refund-dialog.tsx`, `apps/admin-web/src/app/(admin)/refunds/_lib/actions.ts`: Provides destination selector allowing card source refunds (`admin_refund_to_source`) only when a Paystack payment intent exists. Displays payment provider reference and explicitly notes that final fund reversal is processed through the Paystack dashboard.

### A4 — Wallet Top-Up Rate Limiting

- **Files**: `apps/customer-pwa/src/components/payment/wallet-view.tsx`.
- **Behavior**: Gracefully catches `wallet_rate_limited` errors thrown by checkout endpoints. Parses `retry_after_seconds` and displays a cooldown notice using the server's provided hint sentence, preventing repeated rapid checkout attempts.

### A5 — Unpaid Order Expiry & Order Care Copy

- **Files**:
  - `apps/customer-pwa/src/app/(customer)/checkout/_components/checkout-view.tsx`: Shows payment timeout notice informing customers that orders unpaid within the window are automatically cancelled with zero charge.
  - `apps/customer-pwa/src/lib/order-care.ts`, `apps/customer-pwa/src/lib/order-display.ts`: Special-cases `status === 'cancelled_by_admin'` with `cancel_reason === 'unpaid_expired'`. Instead of ambiguous "Cancelled by Errand", renders: "Payment timed out — payment was not completed in time and no money was charged."
  - `apps/vendor-pwa/src/app/(vendor)/orders/_lib/accept-rule.ts`: Clearly classifies unpaid orders in vendor queues.

### A6 — Vendor Pro Plan & Priority Dispatch

- **Files**: `apps/vendor-pwa/src/app/(vendor)/billing/page.tsx`, `apps/vendor-pwa/src/app/(vendor)/billing/_components/plan-cards.tsx`, `apps/vendor-pwa/src/lib/entitlements.ts`.
- **Behavior**: Vendor billing presents the Pro plan with `priority_dispatch` entitlement. Clarifies that priority dispatch matches riders faster upon order readiness without artificially altering search ranking or customer discovery.

### A7 — Runner Pro Plan & Surge Access

- **Files**: `apps/runner-pwa/src/app/(runner)/plan/page.tsx`, `apps/runner-pwa/src/app/(runner)/plan/_components/plan-tiers.tsx`, `apps/runner-pwa/src/lib/money.ts`.
- **Behavior**: Runner plan view highlights Runner Pro's `surge_access` entitlement. Directly checks `runner_surge_access().surge_configured`. Because multipliers currently remain at 1.0 and surge zones are unset, clearly indicates that surge pricing is not currently active on the platform, preventing false expectations.

### A8 & E5 — Marketing Terms, Zero Activation Fee & Applications

- **Files**:
  - `apps/marketing/src/app/page.tsx`, `apps/marketing/package.json`, `apps/marketing/next.config.js`.
  - `apps/vendor-pwa/src/components/onboarding/state-screens.tsx`, `apps/vendor-pwa/src/app/unauthorized/page.tsx`, `apps/vendor-pwa/src/app/login/login-form.tsx`.
  - `apps/runner-pwa/src/app/unauthorized/page.tsx`.
- **Behavior**:
  - Updated all marketing and application copy to declare ₦0 activation fee (no registration fee).
  - Published commission terms: 5% (or custom negotiated rate) for vendor stalls; ₦0 / 0% platform commission on rider delivery fees.
  - Added direct WhatsApp and phone apply links using support contact settings.

### A9 — Database Types & Monorepo Settings

- **Files**: `packages/db-types/src/database.ts`, `apps/admin-web/src/components/settings/key-meta.ts`, `apps/admin-web/src/components/settings/draft.ts`, `docs/CONFIG.md`.
- **Behavior**: Added all new settings to admin metadata registry under `support`, `hours`, `catalogue`, and `onboarding`. Updated draft validation to permit empty strings for optional time and phone keys.

---

## 4. Owner's Addendum Settings Breakdown (E2–E7)

- **E2 (Rider Support Contact & Operating Hours)**:
  - `apps/runner-pwa/src/lib/settings.ts`, `apps/runner-pwa/src/app/(runner)/support/page.tsx`.
  - Prefer `support.runner_phone` over general `support.phone`.
  - If `support.open` and `support.close` are configured, evaluate current time in `time.zone`. Hides phone calling CTA when outside operating hours while keeping WhatsApp/email accessible.
- **E3 (Platform Operating Hours)**:
  - `apps/customer-pwa/src/app/(customer)/support/page.tsx`: Displayed in support header eyebrow.
  - `apps/marketing/src/app/page.tsx`: Featured in hero section banner badge.
- **E4 (Enforce Platform Hours)**:
  - Whitelisted in `admin_settings_public` and configured in admin settings with boolean toggle.
- **E5 (Self-Serve Onboarding)**:
  - Whitelisted and configured; application screens display manual onboarding contact workflows when `false`.
- **E6 (Default Tip Amount)**:
  - `apps/customer-pwa/src/lib/orders.ts`, `apps/customer-pwa/src/app/(customer)/orders/[id]/_components/rate-and-tip.tsx`.
  - Reads `orders.tip_default_kobo`. If greater than zero, the tipping drawer pre-selects this chip while preserving full customer ability to change or clear the tip.
- **E7 (Custom Errand Handover Copy)**:
  - `apps/customer-pwa/src/app/(customer)/orders/[id]/page.tsx`.
  - When `order.type === 'custom_errand'`, changes eyebrow to "Handover code" and copy to "Your rider checks this when handing over your items" (replacing stall pickup instructions).

---

## 5. Verification & Test Gates

1. **ADR-004 Dispatch Invariant**:
   - Command: `node scripts/qa/migration-dry-run.mjs scripts/qa/ac-adr004-prelude.sql scripts/qa/dispatch-adr004.sql`
   - Result: **21/21 passed**. Money buys rate and speed; performance buys reach.
2. **G2/G3/G4 Plan Feature Readers**:
   - Command: `node scripts/qa/migration-dry-run.mjs scripts/qa/ac-adr004-prelude.sql scripts/qa/dispatch-adr004.sql scripts/qa/oa-g2g3g4-plan-features.test.sql`
   - Result: **26/26 passed**.
3. **Settlement Balances**:
   - `scripts/qa/settlement-still-balances.sql`: **405 checked / 0 failed**.
   - `scripts/qa/settlement-cancelled-balances.sql`: **256 checked / 0 failed**, `kept_kobo: 41,415,039` across 79 rows (identical to main).
4. **TypeScript Verification**:
   - Command: `pnpm turbo run typecheck`
   - Result: **9/9 packages successful**.
