# Care build — findings

One entry each, dated, with the file, under your agent's heading.

## 2026-09-14 — supervisor, before the build

1. **Tips already match the product decision.** `customer_tip_order`
   (`20260912000011`) charges the customer, credits the rider the full
   amount, writes no `platform_ledger` row "by design", and notifies the
   rider "All of it is yours." Only after `delivered`. Nothing to build.
2. **No customer, vendor or rider can cancel or dispute today.** Only
   `admin_cancel_order` / `admin_mark_disputed` / `admin_resolve_dispute`
   exist; `lib/order-actions.ts` is `rateOrder` and `tipOrder`. The statuses
   and event types have existed since `20260905000007`.
3. **Referral codes are minted only by the seed.** 15 of 40 customers hold
   one; `handle_new_user` inserts a profile and nothing else; nothing
   credits a referral on a first order. `referrals.invitee_first_order_id`
   has never been written by the application.
4. **`support.*` settings exist and are public; no app has `/support`.**
   The customer home rail links to it (404).
5. **Prettier.** 64 files in the customer app, 42 vendor, 59 admin, 1 runner,
   2 marketing, 9 in packages/scripts differed from the repo's output —
   almost entirely Tailwind class order. Formatted in two commits on
   2026-09-14; `simple-git-hooks` + `lint-staged` now run Prettier on every
   commit.
