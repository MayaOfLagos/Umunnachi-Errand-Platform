# Vendor + runner agent — decline, cancelled state, support in both apps

You start when the DB branch is on `main`; the RPCs are real from your first
commit. You own `apps/vendor-pwa` and `apps/runner-pwa`. Each app has its
own design language and its own rules — read
`docs/vendor-build/` and `docs/runner-build/01-DESIGN.md` (Ọsọ) before you
write a class. Vendor toasts are `react-hot-toast`; runner toasts are
`components/oso/toast`. Drawers for every confirmation on mobile.

## Vendor — `apps/vendor-pwa`

- **"Can't take this order"** on an order the vendor has (queue and detail):
  a drawer with the five reasons from `01-CONTRACT.md` §3 worded for a
  stall owner, a sentence that the customer is refunded in full, and one
  primary button. Calls `vendor_reject_order` through a server action in
  the app's existing action style; maps `order_not_rejectable` to a
  sentence. Hidden once the rider has picked up.
- **Cancelled by the customer**: the queue already drops the order (confirm
  with a screenshot); the detail page, if opened from history, shows the
  `cancelled_by_customer` event and the refund in the vendor's words.
- **`/support`** on the vendor system, from the same three settings:
  WhatsApp and Call, hours, then the questions a stall owner asks —
  payouts and when they land, commission and the plan, an order the vendor
  could not fulfil, changing hours and menu, the kit.

## Runner — `apps/runner-pwa`

- **Cancelled while assigned**: `runner_active_delivery` returns no row once
  the customer or vendor cancels. The delivery screen currently treats no
  row as "nothing active"; a rider who was mid-job sees their screen go
  blank. Detect the transition (the last known order id is no longer active
  and its status is `cancelled_*`) and show one Ọsọ card: "That order was
  cancelled", who by, "You're free — back to jobs", and the notification the
  RPC sent is in their inbox. No money copy unless a cancellation fee
  exists (it does not in this build; say nothing rather than something
  wrong).
- **`/support`** on Ọsọ, from the same settings: WhatsApp and Call, hours,
  then a rider's questions — earnings and when the wallet pays out, debt
  and cash orders, plans and the score, a problem at the door (which links
  to the existing report-problem flow), the errand spend screen.

## Gates

- Vendor: `scripts/qa/vendor-login.mjs` then screenshots at 360/390/768/1280
  of the queue with the decline drawer open, the decline done (queue without
  the order, customer wallet refunded — query it), and `/support`.
- Runner: `scripts/qa/runner-login.mjs`; a delivery cancelled under a rider
  mid-job (use `customer_cancel_order` as the customer via REST while the
  rider holds it) and the cancelled card at 360/390; `/support` at
  360/390/768/1280; `scripts/qa/oso-check.mjs` still passes.
- Typecheck both apps; prettier clean; no `window.confirm`; no emoji.
