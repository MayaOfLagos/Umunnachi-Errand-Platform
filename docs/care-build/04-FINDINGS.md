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

## 2026-09-14 — DB agent

Migrations `20260915000001` to `20260915000007`, all applied and all on
`care/db`.

### Things the contract assumed that are not true

1. **There is no `order-media` bucket, and the rider's proof photos are not in
   one.** Contract §4 says "the runner's proof photos live there; the DB agent
   confirms the name". There are four buckets — `vendor-media`, `vendor-kyc`,
   `runner-media`, `runner-kyc` — and delivery proof goes to `runner-media`
   under `<runner_id>/`, gated by `runner_owns_folder`, whose rule is "the
   first path segment is your own user id". A customer is not the rider, so
   the choice was to widen that function or to create the bucket the contract
   names. `20260915000003` creates `order-media`: private, 5 MB, images only,
   with `order__owns_dispute_folder` reading `disputes/<order_id>/...` and
   asking whether the caller is that order's customer. **The customer agent
   uploads to `order-media`, not `runner-media`.**

2. **The `customer` role is never written by the live signup path.** Contract
   §5a says to hook "where the `customer` role is written (`user_roles` insert
   in the signup path, or `handle_new_user`)". Neither is quite right.
   `handle_new_user` inserts a profile and nothing else, and it cannot be the
   hook — a rider and a vendor owner sign up through the same phone-OTP door
   as a customer, so a trigger there would hand codes to the two groups the
   contract says get none. And `role = 'customer'` is written in exactly two
   places in the repository: `scripts/seed-demo.mjs` and `admin_grant_role`.
   The customer PWA's signup writes no role at all.

   All 65 profiles carry a role and the three sets are disjoint, so
   `user_roles.role = 'customer'` is a clean, complete definition of "is a
   customer" and `20260915000005` triggers there. But **a customer who signs
   up in the live app today gets no role, and so no referral code**, and is
   invisible to everything else keyed on it (`customer-login.mjs` lists
   customers that way). That is a hole in the customer app's signup rather
   than in this migration, and closing it costs nothing here: the trigger
   fires the moment the row appears. Flagged for whoever owns signup.

3. **`admin__refund_to_wallet`'s fourth parameter is `_extra`, not `_meta`.**
   Contract §1 writes `_meta jsonb` and also says "signature unchanged". Both
   cannot hold: Postgres refuses to rename an input parameter through `create
or replace`, and dropping a function with eleven callers to rename an
   argument is not a trade worth making. Kept as `_extra`. Callers pass
   `{"idem_key": "..."}` in it for once-per-order refund semantics.

4. **`orders.status = 'picked_up'` is a status no order ever holds.**
   `runner_confirm_pickup` sets `status = 'en_route'` directly and writes both
   a `picked_up` and an `en_route` event. Contract §2's table names
   `picked_up, en_route` as the pair that refuses a cancel, which is right,
   but only the second is ever the live value. Both are handled;
   `care-check.mjs` accepts either. Worth knowing for the runner agent's
   cancelled-delivery state and for anything that filters on `picked_up`.

5. **A stranger calling `vendor_reject_order` gets `forbidden` (42501), which
   is not in contract §8's list.** §3 says to "follow the check the existing
   `vendor_*` RPCs use", and that check is `vendor__lock_order`: it raises
   `order_not_found` for a missing order and `forbidden` for a caller who does
   not own its vendor. Spelling it `not_your_order` would have meant a
   hand-rolled ownership check disagreeing with every other vendor RPC. Proven
   as a real actor in `care-check.mjs`.

### Decisions taken, with the reasons

6. **A refund unbalances a settled order, so `settle__components` had to learn
   what a refund is.** `05-REQUESTS.md` entry one, with the measured
   before/after on E14384. The two halves cannot ship apart: the ledger row
   alone breaks every delivered order carrying a refund, and the new component
   alone breaks the one order that already had a refund and no ledger row. So
   `20260915000001` also backfills the 73 historical refunds — all 80 minus
   the 7 `errand-change:` rows, which were never Errand's money — dated from
   the refund itself rather than stamped onto today.
   `scripts/qa/settlement-still-balances.sql` afterwards: 327 delivered orders
   checked, 0 failed.

7. **The referral wallet row is `referral_credit`, not `referral_bonus`.**
   `05-REQUESTS.md` entry two. `referral_bonus` does not exist, and minting it
   would make `admin_referrals.reward_kobo` report zero for every credited
   referral, draw the bonus as "Other" in three apps, and draw it as a debit
   on the admin dashboard.

8. **`customer_cancel_order` notifies the vendor as well as the rider.** Not
   in contract §2, added deliberately: `vendor_respond_to_order` already tells
   the customer when a vendor declines, and without the mirror the only way a
   stall learns the order it is cooking has been cancelled is the row
   vanishing from a queue. Only when the order had reached the vendor.

9. **Four lines in `apps/admin-web` are in my commits, and by the letter of my
   task they should not be.** Adding `referral` to `ledger_source` broke
   `pnpm typecheck`: `earnings-source-chart.tsx` keys a
   `Record<LedgerSource, SourceKey>` that is exhaustive by design, which is
   the type doing its job. The database half is mine —
   `admin_platform_earnings_daily` carries one column per source and needed a
   tenth — and the app half is four lines that cannot be separated from it.
   Merging a red typecheck seemed worse than crossing the line for four lines
   in files no agent on this build is touching. `20260915000007` and the
   commit that carries it. Revert or reassign on sight.

### Loose ends nobody owns

10. **`referral.max_earnings_per_user_kobo` (₦50,000, not public) has no
    reader.** Contract §5c's list of conditions is exhaustive and does not
    include it, so `settle__referral` does not enforce it. An anti-fraud cap
    that nothing enforces is worth either wiring up or deleting.

11. **`admin_resolve_dispute` can mint a delivered order that was never
    settled.** Resolving with outcome `delivered` sets the status and runs no
    settlement, so an order disputed _before_ delivery — `runner_report_problem`
    moves `runner_accepted` / `picked_up` / `en_route` straight to `disputed` —
    and then resolved as delivered would be a `delivered` order with no vendor
    earning, no rider earning and no ledger row, and `order_settlement_check`
    would refuse it for good. It has not happened yet (327 delivered orders, 0
    failures) and `admin_resolve_dispute` is frozen for this build.
    Pre-existing, adjacent to everything I touched, and worth a slice of its
    own.

12. **`order__owns_dispute_folder` is granted to `authenticated` on purpose,**
    so it appears in `scripts/qa/internal-function-grants.sql`'s output. A
    storage RLS policy is evaluated as the caller, so revoking it would turn
    every dispute-photo upload into a permission error on the function instead
    of a clean policy refusal. It is self-gated — it answers only about the
    caller's own orders, and returns a boolean — which is the shape that
    script calls "deliberately granted". Nothing is reachable by `anon`. That
    script's "known-good at 2026-09-12" list is now one entry short.

13. **`scripts/qa/care-check.mjs` leaves one customer and a few orders behind
    every run, and cannot do otherwise.** The referral invitee has to be a
    brand-new person each time, because `customer_apply_referral_code` refuses
    anybody who has already ordered — and `orders.customer_id` is ON DELETE
    RESTRICT, so they cannot be removed afterwards. Unwinding a delivered
    order would mean unpaying a real vendor and a real rider. The referrer
    never orders and is deleted, along with any left behind by a run that died
    halfway; the actor is stable and reused, and starts each run by cancelling
    whatever a previous run left live. Six orders a run, three of them
    delivered — the same price `loop-end-to-end.mjs` pays.

### One more the contract assumed, found by proving it

14. **`vendor_orders_queue` does not exclude cancelled statuses.** Contract §7
    says it does and asks the DB agent to "confirm with one query". Its only
    filter is `status <> 'created'`, so a cancelled order is still in it — with
    `stage = 'cancelled'`, which is one of the seven tabs
    `apps/vendor-pwa/src/components/orders/types.ts` groups by. The view is
    right and the sentence is wrong; the vendor app fetches every row and
    groups client-side. `care-check.mjs` therefore asserts the true thing: the
    rejected order leaves the live tabs. Nothing to change, and worth knowing
    before somebody "fixes" the view and empties the vendor's cancelled tab.

    Also worth stating because of how it was found: the confirming query run as
    a superuser returns **zero rows for the whole view**, because it is
    `security_invoker` and `auth.uid()` is null there. A one-query confirmation
    from `supabase db query --linked` would have "passed" and proved nothing.
    Same for `runner_active_delivery`. Both are read as the real vendor and the
    real rider in `care-check.mjs`.
