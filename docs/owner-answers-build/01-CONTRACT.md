# Owner-answers build — contract

Every item names the owner answer it comes from. Read `00-BRIEF.md` first, and
`docs/OWNER-DECISIONS.md` for the answers in the owner's own words.

**Every new setting**: a row in `admin_settings` with a plain `description`, the
right `is_public`, a `key-meta.ts` entry with a plain label and an editor that
matches its shape (never raw JSON for a list or a map), and every surface that
reads it. A default equals today's behaviour unless the item says otherwise. A
value of 0 or `[]` set by the admin is honoured, never replaced by a fallback.

---

## Refunds (migrations `20260919000020`–`029`)

- **R1 = D1, the destination.** New `refunds.destination` (`wallet` | `source`,
  default `wallet`, private) and `refunds.deduction_kobo` (default **0**,
  private). Every path that refunds a customer — `order__fail_no_runner`,
  `order__cancel_split`, `admin_cancel_order`, `admin_resolve_dispute`,
  `admin__refund_to_wallet` — credits the wallet by the same amount it refunds
  today, minus `refunds.deduction_kobo` when it is set, never below zero, and
  records the deduction as its own `platform_ledger` row (source
  `refund_deduction`) so Errand's kept money is still provable. At `0`, every
  amount on every existing order is unchanged: that is the assertion.
- **R2 = D1, the card path becomes deliberate.** A new
  `admin_refund_to_source(_order_id, _amount_kobo, _reason)`: admin only, capped
  by what was actually paid minus what has already been refunded (the F3 rule
  from fix-second stands), idempotent on `refund-source:<order_id>:<n>`, and it
  books the same components as the wallet path so the settlement check still
  balances. Nothing in the system may call it automatically — prove that with a
  grep gate in your report.
- **R3 = D1, what the customer is told.** `customer_cancel_preview`,
  `admin_cancel_preview` and `admin_dispute_preview` each carry the destination
  and the deduction, so no screen has to guess or compute.
- **R4 = D2.** `wallet.customer_withdrawals_enabled` gains a description that
  says spend-only is the decision, not a stage; the customer wallet RPCs refuse
  a withdrawal with `withdrawals_not_offered` rather than a generic refusal.
- **R5 = D4, the limits.** New `wallet.topup_max_per_window`,
  `wallet.topup_window_minutes`, `wallet.topup_max_amount_per_window_kobo` and
  the same three for spend (`wallet.spend_*`). Defaults: **5 top-ups per 10
  minutes**, amount ceiling empty (no ceiling), spend limits empty. Enforced in
  one place both `payments-checkout` and the wallet RPCs call —
  `wallet__rate_check(_user, _kind, _amount_kobo)` — refusing
  `wallet_rate_limited` with the window and when it frees up, so the app can say
  it in words. Empty on any key means that limit is off.
- **R6 = D4, proved as the actor.** A dry run proves arithmetic, not access:
  prove the refusal over REST as a real signed-in customer, six top-ups in a
  row, and prove the sixth succeeds once the window has passed (move the setting
  rather than sleeping ten minutes, then put it back).

## Plans-Guards (migrations `20260919000030`–`049`)

- **G1 = D3.** New `orders.unpaid_expiry_minutes` (default **30**, empty =
  never, public). `orders_expire_unpaid()` cancels `created` orders older than
  that with reason `unpaid_expired`, touching no money because none was taken,
  and `cron.schedule('orders-expire-unpaid', '* * * * *', …)` runs it — the
  pattern `orders_auto_decline_stale` already uses. An order with a payment
  attempt in flight is never cancelled; say in your report how you proved that.
- **G2 = D5, the stall half.** `vendor_has_feature(v, 'priority_dispatch')`
  makes that stall's ready orders reach riders first — in the dispatch order,
  never in the customer's list. ADR-004 is the guard:
  `scripts/qa/dispatch-adr004.sql` must stay green, and a Pro stall that is
  further away must still lose to a nearer one in `customer_vendors`.
- **G3 = D5, the rider half.** `runner_has_feature(r, 'surge_access')` gives
  that rider first sight of surge and market-day trips — a head start measured
  in seconds (`dispatch.surge_head_start_seconds`, default 0 so nothing changes
  until the admin sets it), never a second offer and never a bigger fee.
- **G4 = D5, the plans.** Both features become tickable again in the admin plan
  editor, and `/plans` loses its "2 features on sale do nothing yet" alert —
  which must disappear because the features now have readers, not because the
  alert was removed. Say which plans carry them.
- **G5 = D6/F20.** `pricing.commission_on_boost` (default **false**): when
  Errand pays a rider more than the delivery fee, commission is taken only up to
  the delivery fee.
- **G6 = D6/F21.** `pricing.min_order_rule` (`stricter` | `vendor`, default
  `stricter`), read wherever a basket is checked. Every floor is ₦0 today, so
  nothing changes until one is set.
- **G7 = D6/F23.** `pricing.road_distance_factor` (default **1.0**) applied in
  `quote_order_pricing` and anywhere else a straight-line distance becomes a
  price. At 1.0 every existing quote is identical — assert that.
- **G8 = D6/F24 and F25.** Public `pricing.vendor_activation_fee_kobo` (0) and
  `pricing.publish_commission` (`applicants` | `public` | `hidden`, default
  `applicants`). The database half: expose both where an applicant or a
  signed-in stall can read them, and never expose a negotiated per-stall rate to
  anyone but that stall.

## Apps — wave B (no migrations)

- **A1.** Every screen that says a refund goes back to the card says Errand
  credit instead, with the deduction when there is one — customer order page,
  cancel drawer, support FAQ, failed-dispatch copy.
- **A2.** The customer wallet page states spend-only as the rule (D2), dropping
  "contact support to withdraw".
- **A3.** The admin refund and dispute dialogs choose the destination, show the
  deduction, and offer "Refund to card" as a deliberate, confirmed action (R2).
- **A4.** The top-up sheet says the limit in words when `wallet_rate_limited`
  comes back, naming when it frees up. Never a raw error code.
- **A5.** The vendor Orders page and the customer checkout say what happens to
  an unpaid order, from `orders.unpaid_expiry_minutes` (G1).
- **A6.** The vendor plan and billing screens describe priority dispatch
  truthfully — faster to riders, never higher in a customer's list (ADR-004).
- **A7.** The rider plan screen describes surge access the same way, and the
  head start in seconds when it is set.
- **A8.** The stall terms and the applicant-facing copy state the ₦0 activation
  fee (G8) and, when `pricing.publish_commission` allows it, the standard rate.
- **A9.** Every PWA modal is a drawer; shadcn stays admin-only; no emoji; no
  browser dialogs; existing Igbo copy is kept and no new Igbo is written.

---

## Gates every agent runs before reporting done

1. `pnpm db:types`, then typecheck every app you touched.
2. `node scripts/qa/prepush-migration-guard.mjs` before any `db push`.
3. `scripts/qa/settlement-still-balances.sql` (405 checked / 0 failed) **and**
   `scripts/qa/settlement-cancelled-balances.sql` (253 / 0) — both green, same
   numbers as `main`.
4. `scripts/qa/dispatch-adr004.sql` green (Plans-Guards, with the prelude).
5. Every refusal proved as the real actor over REST with their own JWT.
6. UI you changed, screenshotted at 360 and 1280, looked at before you report.
