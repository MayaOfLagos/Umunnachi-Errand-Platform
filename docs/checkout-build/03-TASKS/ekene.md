# Ekene — payment

Migration: `supabase/migrations/20260912000004_order_payment.sql` · Branch: `checkout/ekene`
Depends on Ifeoma's seams (`20260912000001`).

## What you own

1. **`order__take_payment`** — replacing Ifeoma's stub. Contract §2.1, exact return shape.
2. **Wallet payment** — debit the customer, and refuse cleanly and specifically when the balance is short.
3. **Customer wallet top-up.** *This does not exist today.* Only `admin_adjust_wallet` and the refund path write a customer balance, so "Pay with Errand wallet" currently works only for someone who already has one. Building it is yours.
4. **Card and transfer** — a `payment_intents` row and a Paystack authorization URL, then the transition to `vendor_pending` once the money is confirmed.
5. **Cash** — rendered **only** when `runner.cash_enabled` is true. It ships `false`. Do not hardcode it either way, and do not delete the option.

## What matters most

**The order must not reach the vendor before the money is real.** Instant settlement moves it to `vendor_pending` inside the same transaction; a redirect leaves it `created` until Paystack confirms.

**A webhook fires more than once.** Every write in your path carries an idempotency key derived from the intent, and a replayed webhook is a no-op rather than a second capture. Paystack *will* retry. A customer charged twice is the worst bug this build could ship, and it is the one most likely to reach production unnoticed.

**Read the deployed Paystack functions before adding a fourth.** `billing-checkout`, `billing-verify` and `paystack-webhook` were deployed on 2026-09-12 and already carry a runner subscription path. This project has already been bitten once by "the deployed function is not the code in the repo" — it surfaced as a live error the platform owner saw on their own screen.

**Never handle card details.** Paystack's hosted checkout does that. Errand never sees a card number, and nothing in your slice should give it the chance to.

## Checklist

- [ ] `order__take_payment` returning the exact contract shape
- [ ] Wallet debit, with a refusal that names the shortfall rather than failing vaguely
- [ ] Customer top-up through Paystack, audited as `wallet.funded`
- [ ] `payment_intents` rows with `purpose = 'order_payment'`
- [ ] Webhook-driven `created` → `vendor_pending`, idempotent under replay
- [ ] Cash gated on `runner.cash_enabled` and absent when false
- [ ] Settings + `key-meta.ts` entries for `payments.*`
- [ ] Audit actions `order.payment_initiated`, `order.payment_settled`, `order.payment_failed`
- [ ] Access proven under `set local role authenticated`, not from a superuser connection

## Evidence

In your report: a wallet order settling instantly; a card order sitting at `created` until the webhook and then moving; **the same webhook delivered twice, changing nothing the second time**; a short-balance refusal; and `order_settlement_check` still passing everywhere.
