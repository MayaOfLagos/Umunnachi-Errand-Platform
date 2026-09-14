# Care build — contract

Frozen once the agents start. A change to a signature or an error code here
goes through `05-REQUESTS.md`, never through a branch.

Every RPC below: `security definer`, `set search_path = public, extensions`,
the actor from `auth.uid()`, errors raised as
`raise exception '<code>' using errcode = 'P0001', detail = ..., hint = ...`
in the house style of `customer_tip_order`
(`supabase/migrations/20260912000011_customer_tip_is_a_tip.sql` — read it
first; it is the reference for locking, idempotency, audit and the two
checks at the end). `not_authenticated` (`42501`) when `auth.uid()` is null.
`execute` granted to `authenticated` only; internal `__` functions revoked
from everyone (and proven revoked as a real actor, not in a dry run).

## 1. The refund seam

`admin__refund_to_wallet(_order_id uuid, _amount_kobo bigint, _reason text, _meta jsonb)`
already exists and already credits the payer's wallet. This build makes it
**the** refund seam:

- It records a `platform_ledger` row, source `refund`, `signed_kobo`
  negative for the amount, tied to the order — the missing half of the 42
  refunds finding. If the `platform_ledger` source enum lacks `refund`, the
  DB agent adds it; if it has it, nothing to add.
- It writes one `order_events` row of type `refunded` with
  `{amount_kobo, reason, meta}`.
- It is idempotent per `(order_id, reason-key)` via `idempotency_key` on
  `wallet_transactions`; a repeat call is a no-op returning the same result.
- `related_order_id` **is** set on the wallet row (a refund is part of the
  order's money), and `settle__components` already counts refunds — verify
  `order_settlement_check` still passes after a partial refund on a settled
  order; if it does not, the check needs to learn that a refund after
  settlement reduces `platform_take`, and that is a `05-REQUESTS.md` entry
  before any code, because the check is frozen.

Signature unchanged. Callers below never write wallet rows themselves.

## 2. `customer_cancel_order(_order_id uuid, _reason text) returns jsonb`

Caller must be `orders.customer_id`; otherwise `not_your_order`.

| Order status                                                                                                                                                       | Result                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unpaid (`created` / awaiting payment)                                                                                                                              | status → `cancelled_by_customer`, no money moves, expire any `payment_intents` still `pending`                                                                                                                               |
| paid, before the rider has picked up (placed, accepted, preparing, ready, rider offered, rider accepted — the DB agent reads the enum and lists them in a comment) | status → `cancelled_by_customer`; refund `total_kobo × pct / 100` where `pct` comes from `cancellation.refund_pct[<status key>]` with the same key mapping `admin_cancel_order` uses; refund through the seam when `pct > 0` |
| `picked_up`, `en_route`                                                                                                                                            | `order_not_cancellable`, detail = status, hint = "Your rider already has it. If something is wrong when it arrives, open a dispute, or contact support."                                                                     |
| `delivered`, any cancelled, `failed_no_runner`, `disputed`                                                                                                         | `order_not_cancellable`, detail = status                                                                                                                                                                                     |

Also, copied from `admin_cancel_order` rather than reinvented: expire pending
`runner_offers`; return an assigned rider to `online` if they hold no other
live order; `runner__notify` the rider that the customer cancelled (title
"Order <ref> was cancelled", body says the customer cancelled it and they
are free); `orders.cancelled_at = now()`, `cancel_reason = _reason`;
`order_events` type `cancelled_by_customer`, payload
`{reason, refund_kobo, refund_pct, previous_status}`;
`order__audit('order.cancelled_by_customer', ...)`.

`_reason` is one of `changed_mind | too_slow | wrong_address | ordered_by_mistake | other`
(text, validated; `bad_reason` otherwise).

Returns `{order_id, ref, status, refund_kobo, refund_pct, previous_status}`.

Advisory lock on the order id, `for update` on the row, the two checks last
(`order__price_check` is not relevant to a cancel; `order_settlement_check`
runs only if the order had been settled — a cancel before settlement has no
components to balance; the DB agent decides which applies per status and
writes why in the function's header).

## 3. `vendor_reject_order(_order_id uuid, _reason text) returns jsonb`

Caller must own the order's vendor (`vendors.owner_id = auth.uid()`; follow
the check the existing `vendor_*` RPCs use). Allowed while the order is paid
and before the rider has picked up; otherwise `order_not_rejectable`. Status
→ `cancelled_by_vendor`; **100% refund** through the seam (a vendor's
inability is not the customer's cost); rider released and notified as in §2;
event `cancelled_by_vendor` `{reason, refund_kobo, previous_status}`; audit
`order.cancelled_by_vendor`. `_reason` one of
`out_of_stock | closed | too_busy | cannot_deliver_there | other`.

Returns `{order_id, ref, status, refund_kobo, previous_status}`.

## 4. `customer_dispute_order(_order_id uuid, _reason text, _details text, _photo_path text default null) returns jsonb`

Caller must be the customer. Status must be `delivered`; otherwise
`not_delivered` (detail = status). `delivered_at` must be within
`disputes.window_hours` (new public setting, default 48) of now; otherwise
`dispute_window_closed` (detail = hours). One dispute per order:
`already_disputed` if status is already `disputed` or an event of type
`disputed` exists.

`_reason` one of `not_received | wrong_items | missing_items | damaged | overcharged | rider_conduct | other`;
`_details` 10–1000 characters (`details_too_short` / `details_too_long`);
`_photo_path` optional, must start with `disputes/<order_id>/` when given
(`bad_photo_path`).

Effect: status → `disputed`; event `disputed`
`{reason, details, photo_path, opened_by: 'customer'}`; audit
`order.disputed`. **No money moves.** `admin_resolve_dispute` is where money
moves, and it is untouched. If a rider is attached, `runner__notify` them
that the order is under review (neutral wording; nobody is accused).

Returns `{order_id, ref, status}`.

### Storage for the photo

Bucket `order-media` (the runner's proof photos live there; the DB agent
confirms the name). Policy: an authenticated user may `insert` into
`disputes/<order_id>/*` only for an order they are the customer of, and may
`select` their own; admins read all. Path is `disputes/<order_id>/<uuid>.jpg`.
The customer agent uploads with the browser client before calling the RPC,
exactly as the runner's `PhotoCapture` does (`apps/runner-pwa/.../photo-capture.tsx`
is the reference).

## 5. Referrals

### 5a. Issuing codes

`referral__mint_code(_user_id uuid) returns text` (internal, revoked):
`upper(regexp_replace(split_part(display_name, ' ', 1), '[^A-Za-z]', '', 'g'))`
truncated to 8 characters, or `ERRAND` when that is empty, followed by two
digits; retry on collision up to 20 times, then four digits. Inserts into
`referral_codes` and returns the code; returns the existing code if the user
already has one.

A trigger mints a code when a profile **becomes a customer** — the DB agent
finds where the `customer` role is written (`user_roles` insert in the
signup path, or `handle_new_user`) and hooks there so that every customer
who signs up from now on has a code before they see their profile. Then a
backfill migration mints for every current customer without one (25 today).
Vendors and riders are not customers and get no code.

### 5b. `customer_apply_referral_code(_code text) returns jsonb`

Caller is a customer. `_code` is trimmed and upper-cased. Refuses:
`code_not_found`; `own_code`; `already_referred` (a `referrals` row with
`invitee_id = auth.uid()` exists); `not_a_new_customer` (the caller has any
order that is not cancelled/failed — the code must be entered **before** the
first order, which is the whole point of `invitee_first_order_id`).

Effect: `referrals` row `{referrer_id, invitee_id, code_used, status: 'pending'}`.
Returns `{referrer_name, reward_invitee_kobo, reward_referrer_kobo, min_order_kobo}`
(the amounts from the public settings, so the UI can say what happens next).

### 5c. `settle__referral(_order_id uuid)` — a new seam

Called once, from `runner_confirm_delivery`, **after** the existing seams and
**before** `order_settlement_check`, by the same mechanical insertion the
errand reimbursement used (extract the function's source, insert one
`perform` line, re-create; never retype the function). Idempotent.

Does nothing unless: the order is `delivered`; its customer has a `referrals`
row as invitee with `status = 'pending'` and no `fraud_signals`; this is the
customer's first delivered order; `total_kobo >= referral.min_order_kobo`.

Then: credits the referrer `referral.reward_referrer_kobo` and the invitee
`referral.reward_invitee_kobo` — `wallet_transactions` type `referral_bonus`
(add to the type enum if absent), direction `+`, `related_referral_id` set,
`related_order_id` **null** (a referral bonus is not part of the order's
money and must not enter `settle__components`), idempotency keys
`referral-referrer:<referral_id>` / `referral-invitee:<referral_id>`;
`platform_ledger` two rows, source `referral` (add to the source enum if
absent), negative signed; `referrals.status = 'credited'`,
`rewarded_at = now()`, `invitee_first_order_id = _order_id`; audit
`referral.credited`. A zero reward on either side writes nothing for that
side.

`order_settlement_check` on that order must still pass — it will, because the
bonus carries no `related_order_id`. Prove it in the loop script.

## 6. Settings added (public)

| key                     | default | used by |
| ----------------------- | ------- | ------- |
| `disputes.window_hours` | `48`    | §4      |

`cancellation.refund_pct`, `referral.*`, `support.*` exist. The DB agent
verifies `cancellation.refund_pct` has a value for every cancellable status
key and adds any missing key with `0`.

## 7. Views the apps read

No new views. The customer app reads its orders through `lib/orders.ts`
(`getOrders`, `getOrder`) and `buildTimeline`; `stage` already maps
`cancelled_*` and `disputed`. The vendor app's queue view already excludes
cancelled statuses; the DB agent confirms with one query. The runner's
`runner_active_delivery` returns no row for a cancelled order — the runner
agent handles that as a state, not an error.

## 8. Error codes, complete

`not_authenticated`, `not_your_order`, `order_not_found`,
`order_not_cancellable`, `order_not_rejectable`, `not_delivered`,
`dispute_window_closed`, `already_disputed`, `bad_reason`,
`details_too_short`, `details_too_long`, `bad_photo_path`,
`code_not_found`, `own_code`, `already_referred`, `not_a_new_customer`.
Every one is a `P0001` with a `detail` the UI can show and a `hint` written
for a customer, not a developer.
