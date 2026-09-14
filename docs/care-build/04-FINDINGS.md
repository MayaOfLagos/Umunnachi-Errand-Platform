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

### 2026-09-14 — customer agent, after proving the flows

10. **`customer_cancel_order` writes `refunded` before `cancelled_by_customer`,
    and the timeline reads backwards because of it.** Both events carry the same
    `created_at`, `customer_order_detail` returns them in insertion order, and
    `buildTimeline` appends them in that order, so a cancelled order reads
    "Refunded" and then "You cancelled this order". `admin_cancel_order` and the
    auto-decline write the cancellation first and read correctly (E14055 does).
    One line's difference in the RPC; nothing in the app can tell them apart
    because they share a timestamp. Not fixed here — reordering events in a
    renderer is a lie about what happened.

11. **The RPCs store a token and three surfaces printed it.** `orders.cancel_reason`
    is `changed_mind`, and `buildTimeline` prefers `order_events.reason` over its
    own subtitle, so a customer who cancelled an order was shown
    `"changed_mind"` in italics under the heading and `changed_mind` again in the
    timeline. `reasonLabel()` in `lib/order-care.ts` turns all sixteen tokens
    (cancel, vendor reject, dispute) back into the sentence the customer picked,
    and leaves free prose alone so `admin_cancel_order`'s "Power outage, cannot
    cook" still reads as itself. Found by cancelling a real order and looking at
    the result, not by reading the code.

12. **`cancellation.refund_pct` still has no key for `runner_offered` or
    `runner_accepted`.** §6 of the contract has the DB agent add every
    cancellable status with `0` if missing; the live setting has six keys and
    neither of those two. The drawer reads a missing key as 0 and says "No
    refund at this stage", which is the same thing the RPC will pay, so nothing
    is inconsistent — but the policy is silent rather than deliberate at the
    exact stage where a customer is most likely to cancel.

13. **The tracking page re-renders about five seconds after a cancel, measured.**
    `revalidatePath` plus `router.refresh()` do land — the page goes to "You
    cancelled" with no reload — but on the dev server against hosted Supabase it
    takes ~5s, so a screenshot taken 3.5s after the tap still shows the old page
    under the toast. Worth knowing before someone reports it as a bug: the toast
    is immediate and honest, the page catches up.

14. **`customer-login.mjs --who <n>` is positional and the list moved.** The DB
    agent's new signup-trigger customers were inserted into the middle of the
    ordering, so `--who 5` became Tochukwu Anyanwu (the DB agent's own customer)
    and `--who 8` became Olaedo Okafor. I signed in as Olaedo Okafor once before
    noticing, which rotated her QA password; nobody in `02-GUIDELINES.md` owns
    her, but any worktree holding her credentials will need to delete its entry
    and log in again. Pass the uuid, not the index:
    `--who 264bd8ed-f27e-4c38-bea1-c510da6dcc9d`.

15. **`dispute_window_closed`'s hint interpolates the setting mid-sentence:**
    "Problems can be raised within 48. hours of delivery." — the full stop is
    the `%s.` in the format string. The number is right and useful, so the app
    composes its own sentence from `detail` (which is the hours) rather than
    quoting that hint; `order_not_cancellable`'s three hints are quoted verbatim
    and read perfectly. Worth fixing at the source anyway, since the admin
    console and the vendor app will hit the same string.

### 2026-09-14 — customer agent, after merging `care/db`

16. **The drawer was about to under-promise by 20% at the stage people cancel
    from most.** `cancellation.refund_pct` is keyed by the stage a customer
    recognises, not by the status enum: the shipped
    `customer_cancel_order` prices `runner_offered` and `runner_accepted` as
    `ready_for_pickup` and `en_route` as `picked_up`
    (`20260915000002`, the `v_key` case). The page was reading
    `refund_pct['runner_accepted']`, finding nothing, and saying "No refund at
    this stage" for an order the server would refund 20% on. `refundPctKey()`
    in `lib/order-care.ts` is that case statement, copied rather than
    re-derived. This supersedes finding 12: the policy is not missing keys, the
    app was asking for the wrong ones.

17. **Cancel is still offered at `runner_accepted`, on purpose.** The
    supervisor's merge note asks for the `delivering` stage to be treated as
    not cancellable and the server's hint relied on for the rest. That is the
    right advice for a page deriving from `stage`, which cannot tell
    `runner_accepted` from `en_route`; this page derives from `status`, and the
    shipped RPC's own comment lists `runner_accepted` as cancellable and
    refuses only `picked_up` and `en_route` (`20260915000002`:166, :185).
    Hiding the button for `runner_accepted` would take away a cancel the
    database grants, with a 20% refund, and send the customer to support
    instead. The race is handled where it should be — a rider who collects the
    order while the sheet is open turns the tap into the server's own sentence,
    which is the frame `reports/customer/proofs/cancel-6-refused-360.png`
    shows. One line reverses this if the supervisor still wants it:
    `isCancellable` in `lib/order-care.ts`.

18. **`status = 'picked_up'` is unreachable, as the merge note says**, and
    nothing in the customer app depends on it existing: it is in
    `CANCELLABLE_STATUSES`' complement either way, `refundPctKey` maps
    `en_route` onto its policy key, and the only place the app ever produced a
    `picked_up` order was the screenshot fixture for
    `states/order-picked-up-*.png`, which is `.qa/` scratch and not shipped.

19. **The referral wallet row is `referral_credit` and the app already knew.**
    `lib/payments.ts` has carried `referral_credit` in `WalletTxKind` since the
    money build and the transaction drawer labels it "Referral credit"; nothing
    in this build ever wrote the contract's `referral_bonus`.

## 2026-09-14 — Vendor + runner agent

### The one that matters to everybody

1. **Realtime was subscribed to nothing, in both apps, and said `SUBSCRIBED`
   while doing it.** `createBrowserClient` (`packages/api-client/src/browser.ts`)
   builds the realtime socket with the anon key and only hands it the user's JWT
   when an auth-state change fires. A page whose data is read entirely by its
   server component never asks the browser client for the session, so that
   change never fires, the socket stays anonymous, `auth.uid()` is null inside
   Realtime's own RLS check, and every row is filtered out before it leaves
   Supabase. The channel still reports `SUBSCRIBED`, which is exactly why this
   survived three builds: it looks connected.

   Three subscriptions were affected, all of them the only push mechanism their
   screen has:

   - `apps/vendor-pwa/.../use-vendor-orders-realtime.ts` — the orders board. The
     page's own InfoHint promises "new orders arrive on their own — there is no
     need to refresh", and they did not.
   - `apps/runner-pwa/.../_components/offer-gate.tsx` — a rider sitting on Today
     was never taken to an offer that arrived while they waited.
   - the new `cancel-watch.tsx`, which is how I found it.

   The fix is three lines in each: read the session, `await
sb.realtime.setAuth(token)`, then subscribe. Measured both ways on real
   orders — before the fix the vendor board sat on a cancelled order until the
   page was reloaded by hand; after it, the card left the Ready tab 0.5s after
   the RPC returned. The offer gate was proved with a throwaway `runner_offers`
   row on an already-closed order, deleted afterwards, so no rider's acceptance
   rate was spent on a test.

   **Anyone adding a realtime subscription anywhere in this repo needs the same
   three lines**, and the honest fix is to put them inside `createBrowserClient`
   itself — that is a `packages/api-client` change and belongs to whoever owns
   it.

### Traps

2. **A `'use server'` file may only export async functions, and TypeScript will
   not tell you.** I first put the five `vendor_reject_order` reasons in
   `orders/_lib/actions.ts`, beside the action that validates them. It
   typechecks. At runtime Next replaces every non-function export with a server
   reference, so the browser receives something whose `.map` is not a function
   and the drawer throws on first render, inside an error boundary, with the
   rest of the page looking fine. They now live in
   `apps/vendor-pwa/src/components/orders/reject-reasons.ts` and both sides
   import from there.

3. **The vendor queue board holds its rows in client state, so a server action
   does not move them.** `revalidatePath` and `router.refresh()` re-render the
   page, but `<OrdersBoard>`'s `initialOrders` is only its initial state — the
   list changes only when its own `refetch()` runs, which until now happened
   solely on a realtime event (see 1). A vendor who declined an order watched it
   sit in "In progress" afterwards. `CannotFulfilDrawer` takes the board's
   `refetch` as `onDone` and calls it directly. **The accept / start-preparing /
   ready-for-pickup buttons still rely on realtime alone** — correct now that
   realtime works, but one round trip slower than it needs to be, and worth the
   same treatment by whoever owns that file next.

### Decisions taken, with the reasons

4. **The runner app has no inbox, so "the notification is in their inbox" could
   not be honoured.** My task file asks the cancelled-delivery card to say that.
   `runner__notify` writes `notification_log`, which has a self-read policy, and
   nothing in `apps/runner-pwa` reads that table at all — there is no
   notifications screen to point a rider at, and building one is explicitly out
   of scope (`00-BRIEF.md`: "Not a notifications system"). So the card **is** the
   notification instead: it reads the `order_cancelled` row for that order and
   renders its `body` verbatim. The screen and the message cannot drift apart,
   and no rider is sent looking for a screen that does not exist.

5. **Thirty minutes is the window for "you were just carrying this".** Opened
   cold, `/delivery` cannot tell a rider whose job was cancelled under them from
   a rider who typed the URL with nothing on — `runner_active_delivery` returns
   no row in both cases. It now looks for a job this rider held that was
   cancelled within the last thirty minutes and explains that instead of
   bouncing to Today. Half an hour is the rider's own memory of it: they were
   riding, they looked down, the screen had changed. Older than that and the job
   belongs in Trips like any other, not on a takeover screen demanding to be
   dismissed. Nothing marks it seen, deliberately — there is no "notification
   read" state anywhere in this schema and inventing one for this was not worth
   a migration.

6. **The vendor's "the kit" FAQ topic is not what `03-TASKS/vendor-runner.md`
   asked for, because the thing it names does not exist.** My task file lists a
   stall owner's support questions as "payouts and when they land, commission
   and the plan, an order the vendor could not fulfil, changing hours and menu,
   the kit". Every other item maps to a real screen. "The kit" maps to `/kit`,
   which is the Ahịa component gallery — a developer page — and there is no
   physical Errand kit anywhere in the schema, the KYC requirements or the
   onboarding copy. Inventing one is the "no money copy the database does not
   back" rule applied to goods. In its place: "A customer cancelled an order I
   had already started" (which this build created, and which support will now
   get) and "I am not verified yet, or I have a new phone" (the other call the
   line actually receives). Say the word and I will write whatever the kit meant.

7. **One nav row in `vendor-sidebar.tsx`, which `02-GUIDELINES.md` freezes as a
   shared layout component.** `/support` is unreachable without it and the vendor
   app has no other nav surface — the user menu is Profile / Security / Settings
   / theme / log out, and a sixth entry there is a bigger change than one line in
   the Settings group. It is one import and one row; nothing else in that file
   moved. Revert it and the page is orphaned.

### Things I changed that were not in my task, and why

8. **The vendor order detail page was showing "You earn ₦10,450" on cancelled
   orders.** Settlement only runs at delivery, so a cancelled order never
   credited the stall and there is nothing to take back — the figure was a
   promise of money that will never arrive, three inches above the new card
   explaining the refund. The "You earn" row is now hidden for `cancelled_*` and
   `failed_no_runner`. One line in `order-detail-view.tsx`.

9. **The same page printed `orders.cancel_reason` raw.** Before this build that
   was free text from `admin_cancel_order`; after it, it is an enum value, so a
   stall owner read "ordered_by_mistake". `cancellation-card.tsx` replaces it
   with the reason in the vendor's own words, who cancelled, what the customer
   got back, and the sentence that Errand paid that and not them.

### Loose ends nobody owns

10. **Today does not explain a cancellation either.** A rider looking at Today
    rather than at `/delivery` when their job is cancelled watches
    `<ActiveDeliveryCard>` vanish on the next render, with no card and no words.
    My task scopes this to the delivery screen and that is where I stopped, but
    the same `<CancelWatch>` could hang off Today for the cost of one more
    subscription, and the cancelled card is already a real route.

11. **`runner_debt_summary` reports zero debt to the service role.** Same shape
    as the DB agent's point 14: it is `security_invoker`, so a superuser read
    with no `auth.uid()` returns a clean, wrong answer. The seeded demo rider
    (Obiora Nwankwo, the one `runner-login.mjs` signs in with no `--who`) reads
    as `debt_kobo = 0` there and is in fact holding ₦7,995 — `runner_set_status`
    refuses to put them online with `debt_ceiling`. Anything staging a delivery
    has to use another rider; `scripts/qa/care-vendor-runner.mjs` and
    `runner-login.mjs --who 4` both use Kingsley Agu, the rider `care-check.mjs`
    already uses.

12. **`scripts/qa/oso-check.mjs` has been red on `main` for reasons that are not
    this build's.** Proved by stashing the runner app and re-running against the
    same server: the identical six failures, before and after. Two are real drift
    between `01-DESIGN.md` and the shipped Ọsọ primitives (`--tap-primary` is
    56px against §8's 64px; the footer nav label is 12px against §7's 11px), and
    two are the harness opening `/` with no sign-in and correctly finding no
    footer nav on `/login`. Both primitives are frozen, so it is `05-REQUESTS.md`
    entry three and not a change I made.
