# Care build — brief

The customer app can now be used end to end and looks like a product. What it
cannot do is say "no" or "something went wrong": a customer cannot cancel an
order, cannot dispute one, cannot reach support, and cannot refer a friend
even though the tables for all four exist. This build adds those four, on the
database and in the three apps, without touching how money is settled.

## What we are building

1. **Cancel.** A customer cancels their own order until the rider has picked
   it up, and gets the refund the platform's policy says — the same
   `cancellation.refund_pct` policy the admin cancel already uses. A vendor
   can decline an order they cannot fulfil, with a full refund.
2. **Dispute.** A customer disputes a delivered order within a window, with a
   reason, details and an optional photo. It lands in the admin's existing
   dispute queue; `admin_resolve_dispute` already exists and is untouched.
3. **Support.** A `/support` page in the customer, vendor and runner apps,
   driven by the public settings ops already control (`support.phone`,
   `support.whatsapp`, `support.hours`), with the questions each audience
   actually asks.
4. **Referrals.** Every customer gets a code when they become one; the 25
   who do not have one get one now; an invitee can enter a friend's code
   before their first order; both are credited when that first order is
   delivered and meets `referral.min_order_kobo`.

## Decisions already made by the product owner

- Tips are after delivery only and 100% the rider's. **Already true** —
  `customer_tip_order` and `runner_confirm_delivery` both do exactly this.
  Nothing in this build touches a tip.
- Customers can refer others. Codes are issued automatically.
- There is a support page for customers, vendors and runners.
- Cancel and dispute are real mechanisms, not admin-only ones.

## What already exists — do not rebuild it

- `admin_cancel_order`, `admin_mark_disputed`, `admin_resolve_dispute`,
  `admin_issue_refund`, `admin__refund_to_wallet`, the admin orders timeline
  and dispute handling.
- The statuses `cancelled_by_customer`, `cancelled_by_vendor`, `disputed`;
  the event types `cancelled_by_customer`, `cancelled_by_vendor`, `disputed`,
  `refunded`; `orders.cancelled_at`, `orders.cancel_reason`.
- The settlement seams and `order_settlement_check` (ADR-003, money build).
- `referral_codes`, `referrals` (with `invitee_first_order_id`, `status`,
  `rewarded_at`), their self-read policies, `admin_referrals`, and the three
  public `referral.*` settings.
- `wallet_transactions.related_referral_id`.
- `runner_report_problem` (a rider's side of a dispute) and `runner__notify`.
- `getPublicSettings()` in the customer app; the equivalents in vendor and
  runner.

## What this build is not

Not a notifications system (there is no table; SMS is out of scope). Not
Paystack refunds — a card payment is refunded **to the wallet** as credit,
the way the admin refund already works; paying money back to a card is a
later build. Not a change to pricing, commission, plans or settlement
arithmetic: `order_settlement_check` must pass on every order this build
touches, unchanged.

## Non-negotiables

- Every migration is numbered `20260915000NNN`, applied with
  `supabase db push --linked`, followed by `pnpm db:types`, and committed on
  the branch in the same commit as the code that needs it. A migration
  applied to the shared database and absent from `main` breaks the next push
  for everyone (`scripts/qa/prepush-migration-guard.mjs`).
- **A dry run proves arithmetic, not access.** `supabase db query --linked`
  is superuser: every `revoke` is a no-op, RLS is bypassed, `auth.uid()` is
  null. Prove access as the real actor — a customer JWT through the REST
  API, the way `scripts/qa/loop-end-to-end.mjs` does.
- Money is integer kobo. Refunds go through the one seam. Every refund is a
  `platform_ledger` row with source `refund` — this build is where the "42
  refunds came out of margin unrecorded" finding gets closed.
- No browser dialogs; every confirmation is a drawer; the app's own toast.
- Plain Tailwind on each app's own system (customer: cream/ink/orange
  tokens; vendor: its Tailwind v4 theme; runner: Ọsọ). No shadcn outside
  admin. No emoji.
- Secrets stay in `.env`; nothing sensitive goes in a setting or a table.

## Who is building what

- **DB agent** — the migrations and RPCs in `01-CONTRACT.md`, proven as the
  real actors. Merges first.
- **Customer agent** — cancel and dispute drawers, `/support`, the referral
  code entry, on the customer system. Builds against the contract from the
  first hour; verifies against the real RPCs once the DB branch is on `main`.
- **Vendor + runner agent** — starts when the DB branch is merged: the
  vendor's "can't fulfil" drawer, the runner's cancelled-delivery state, and
  `/support` in both apps.

The supervisor writes the contract, answers `05-REQUESTS.md`, merges
`--no-ff`, and runs the loop script after every merge.

## Definition of done

- The loop script passes after every merge.
- A customer cancels a paid order before pickup and their wallet shows the
  refund the policy promised, with a `platform_ledger` row for it.
- A customer disputes a delivered order and it appears in the admin's queue.
- A customer who signs up today has a referral code; one who enters a
  friend's code and completes a qualifying first order sees both wallets
  credited.
- `/support` renders in all three apps from settings, at 360 and 1280, with
  no overflow.
- Typecheck and `next build` clean in every app touched.
