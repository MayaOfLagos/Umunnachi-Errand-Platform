# Adanna — the custom errand

An errand is the thing Errand is named after: no vendor, no menu — a rider buys what you asked for and brings it. Today `apps/customer-pwa/src/app/(customer)/errand/new` is a mock, and the platform cannot price one at all.

Migration: `supabase/migrations/20260912000006_custom_errand.sql` · Branch: `checkout/adanna`

## What you own

1. **`order__price` for errands** — replacing Ifeoma's vendor-only implementation when `type = "custom_errand"`. Nkiru's `quote_order_pricing` **raises `vendor_required`** for these deliberately, rather than guessing; read her note in `docs/money-build/07-REQUESTS.md` before you decide how to price one.
2. **The errand flow** — description, budget, dropoff, placed through `place_order`.
3. **`custom_errand_details`** — the table already exists. `budget_kobo` is what the customer authorises; `reimbursement_kobo` is what the rider actually spent.

## Read this before you design anything

**There is an unresolved money bug in errands. It is not yours to fix — but do not make it worse.**

Six delivered errands carry a `reimbursement_kobo` that was never credited to anybody. Riders bought goods with their own money and were never paid back, and the customers never got their change. `settle__components` carries a `goods_budget` component that names that money explicitly rather than letting the errands pretend to balance — grep `goods_budget` and you will find exactly which orders have unattributed money in them.

So: **do not invent a settlement path for errands.** Price them, place them, and write in `06-FINDINGS.md` what a correct reimbursement flow would look like. The platform owner has that decision pending, and it needs answering before errands can honestly be sold.

An errand has no subtotal in the menu sense. Decide — and write down in `07-LOG.md`, with your reasoning — whether the budget is charged up front, held, or settled on delivery. Whatever you choose, `order__price_check` must still balance.

## Checklist

- [ ] `order__price` handling `custom_errand` without breaking the vendor path
- [ ] The errand flow placing a real order through `place_order`
- [ ] `custom_errand_details` written correctly
- [ ] `order__price_check` balances for an errand
- [ ] A finding written on the reimbursement gap, with what you would do about it
- [ ] Screenshots at **360px**, then 320 and 430

**This is the slice most likely to be cut if scope bites.** If you are blocked, say so early rather than half-building it. An errand flow that takes a customer's money and cannot pay the rider back is worse than no errand flow at all.
