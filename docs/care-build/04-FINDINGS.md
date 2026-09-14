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

## 2026-09-14 — customer agent

1. **`stage` cannot answer "is this cancellable".** `customer_orders.stage`
   folds `runner_accepted`, `picked_up` and `en_route` into one `delivering`
   (`20260912000005`, line 169), and §2 of the contract puts the cancel rule
   exactly between the first and the second: a rider who has accepted but not
   collected is still cancellable, one carrying the food is not. The task file
   says "derive from `stage`"; the page derives from `status`, which the same
   view carries beside it. `lib/order-care.ts` holds the list, named after the
   contract's own table.

2. **The `cancelled_*` copy could not come from `stageMeta`.** `stage` says
   only "cancelled" for `cancelled_by_customer`, `cancelled_by_vendor` and
   `cancelled_by_admin`, and `lib/order-display.ts` is frozen. `cancelledBy()`
   in `lib/order-care.ts` tells the three apart for the rail card, the past
   row and the support page's order list. The one-line fix belongs in
   `order-display.ts` when it thaws.

3. **The refund amount comes from `orders.refunded_kobo`, not the event
   payload.** The task file asks the cancelled row to show "the refund amount
   from the event payload", but `customer_order_detail.events` projects only
   `type, created_at, actor_role, eta_minutes, reason` — no payload reaches the
   app. `refunded_kobo` is a column on both views and is the same number, so
   nothing is lost; it is worth knowing that a UI cannot read an event's
   payload today.

4. **An unaccepted order auto-declines after five minutes, with a full
   refund.** `orders.vendor_accept_timeout_minutes` is 5 and an every-minute
   cron declines any older `vendor_pending` order (`20260908000001`, §1161).
   So a paid, cancellable order exists for five minutes on this project and a
   screenshot taken on the sixth has a vendor decline in its timeline. Every
   proof and every frame of a cancellable order has to be taken inside that
   window. It also means `cancelled_by_vendor` is by far the commonest way an
   order ends here, which is why that copy was worth getting right.

5. **The invitee cannot be told who invited them.** `profiles_self_read` is
   `id = auth.uid()`, so the name `customer_apply_referral_code` returns in the
   drawer cannot be read again on the next render. The durable line says
   "Invited with IFEOMA70" instead of "Invited by Ifeoma". Written up in
   `05-REQUESTS.md`; `getInvitedBy()` already has the field.

6. **No seeded customer can enter a referral code.** All 40 are either already
   an invitee (30 have a `referrals` row) or have placed a non-cancelled order
   (the other 10), and §5b refuses both. To prove the entry path the seeded
   `referrals` row for Chinedu Mbah (`IFEOMA70`, pending, referrer Ifeoma Ibe)
   was deleted with the service role; the row that exists for him afterwards
   was written by the RPC. Worth the seed growing one customer who is neither.

7. **Igbo: none added.** The task file asks `/support` to be "bilingual where
   the rest of the app is" and the standing rule is to add no Igbo. The rest of
   the app carries four established Igbo strings (`Zipu m`, the four market
   days, `Nọmba ekwentị`, `Zipu koodu`) and none of them belongs on a support
   page. Invented Igbo for a page nobody has proof-read would be worse than
   English, so the page is English and the rule was followed.

8. **The support page's WhatsApp block is emerald, not orange.** One loud
   thing, and it is the WhatsApp action — but orange is reserved for the
   primary action and the live state, and the profile's referral card already
   sends a code on an emerald WhatsApp button. Two greens saying "WhatsApp" is
   a system; an orange one on support and a green one on the profile is not.

9. **A dispute photo needs the `order-media` bucket, which does not exist
   yet.** Only `runner-media` is in the migrations. The component uploads to
   `order-media/disputes/<order_id>/<uuid>.<ext>` as §4 says and keeps the
   real extension rather than forcing `.jpg`, since the bucket's mime list is
   what will police the file.
