# Customer agent — cancel, dispute, support, referral entry

You own `apps/customer-pwa` only. The RPCs are in `01-CONTRACT.md`; build
against them from the first hour, with the calls and error codes exactly as
written. The DB branch merges into `main` while you work; `git merge main`
then, and verify every flow against the real functions before you report.

## Order detail — `app/(customer)/orders/[id]/`

Read Phase 4's `order-timeline.tsx`, `order-rail-card.tsx`, `stage-visuals.ts`
and `rate-and-tip.tsx` first: your two drawers sit beside the rate/tip ones
and speak the same language.

- **Cancel.** A quiet "Cancel this order" text button under the timeline,
  shown only while the contract says the order is cancellable (derive from
  `stage`; the server is the authority and you handle `order_not_cancellable`
  with its hint). Opens a drawer: the refund the policy promises — read
  `cancellation.refund_pct` from `getPublicSettings()` and show "You get
  ₦X back" or "No refund at this stage" honestly — a reason as chips (the
  five in §2, worded for a customer), and one orange "Cancel order" button.
  On success: toast, the page re-renders with the cancelled state, the
  timeline shows the `cancelled_by_customer` event with the refund amount.
- **Dispute.** On a delivered order, within the window, "Something wrong
  with this order?" opens a drawer: reason chips (§4), a details field with
  a live 10–1000 counter, an optional photo (a `PhotoCapture` for the
  customer app, modelled on the runner's, uploading to
  `order-media/disputes/<order_id>/<uuid>.jpg` with the browser client), and
  one orange "Open a dispute" button. On success the order is "Under
  review" (Phase 4 already draws that state) and the page says what happens
  next: support looks at it and the money is decided by them.
- Both drawers use `components/drawer.tsx`; both call server actions in
  `lib/order-actions.ts` in the style of `rateOrder`/`tipOrder`, mapping
  every contract error code to a sentence.
- Copy for the stages: a `cancelled_by_customer` order's rail card and row
  say "You cancelled" and the refund amount from the event payload;
  `cancelled_by_vendor` says "The stall couldn't take it" and "Refunded in
  full".

## Support — `app/(customer)/support/page.tsx` (+ `loading.tsx`)

Reads `support.phone`, `support.whatsapp`, `support.hours` from
`getPublicSettings()`. On the system: a header ("We're here"), the hours as
an eyebrow, two loud-enough actions — WhatsApp (`wa.me/<number>?text=` with
the customer's name and, when `?order=<ref>` is in the URL, the order ref
prefilled) and Call (`tel:`) — then "A problem with an order?" listing the
customer's last five orders as rows that link to the detail with the
dispute drawer open (`?dispute=1`), then five FAQ rows as `<details>`
(refunds and how long they take; cancelling; what a dispute does; the
wallet; diaspora orders). Bilingual where the rest of the app is. The home
rail's "Chat with support" link now resolves.

## Referral entry — profile

Under the referral card (or in its place when the customer has no code
yet), a row "Got a code from a friend?" shown only while the customer has
placed no order (`getOrders()` empty). It opens a drawer with one 52px
uppercase input and "Apply". Calls `customer_apply_referral_code`; on
success the drawer says what happens next in the contract's words with the
real amounts; every refusal is a sentence (`own_code` → "That's your own
code."). Once applied, the row becomes a quiet line: "Invited by Ifeoma ·
₦500 lands after your first order of ₦1,000 or more".

## Gates

- Harness (`MSYS_NO_PATHCONV=1 node scripts/qa/customer-shots.mjs --base
http://localhost:3042 ...`) at 360/390/768/1280 for `/support`,
  `/support?order=<ref>`, `/profile`, and an order detail in each of:
  cancellable, picked up, delivered within window, disputed, cancelled by
  customer, cancelled by vendor — no overflow, no console errors.
- Viewport captures at 360 of: the cancel drawer open with a refund shown;
  the dispute drawer with a photo attached; the referral drawer.
- Against the real RPCs after merging `main`: one real cancel with refund
  (screenshot the wallet row), one real dispute, one real referral code
  applied. State which orders.
- No `window.confirm`; typecheck clean; prettier clean (the hook runs it).
