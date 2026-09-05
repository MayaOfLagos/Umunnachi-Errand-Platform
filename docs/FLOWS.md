# User Journeys & State Machines

How buyer connects to vendor to runner, and how diaspora payments flow to family. Read alongside [BACKEND-SPEC.md](./BACKEND-SPEC.md) and [DATA-MODEL.md](./DATA-MODEL.md).

## The three-sided marketplace

```
      ┌───────────┐         ┌────────────┐         ┌────────────┐
      │ Customer  │────────▶│   Vendor   │────────▶│   Runner   │
      │  (buyer)  │◀────────│(kitchen/   │◀────────│(motorcycle │
      │           │  status │  market)   │ pickup  │  courier)  │
      └───────────┘         └────────────┘         └────────────┘
            ▲                      │                      │
            │                      │                      │
            └──────────────────────┴──────────────────────┘
                    delivery + rating flow back
```

The platform's job: match a **customer** who wants something to a **vendor** who has it, then find a **runner** to move it. Every party has an app, sees only what they need to see, and gets paid or charged deterministically.

## Order lifecycle

Single state machine covers all three order types (`vendor_order`, `custom_errand`, `diaspora`). Not all states apply to all types — see the "skip" column below.

```
                    ┌─────────────────────────────────────────┐
                    │                                         │
   [customer]       ▼                                         │
   place-order → created                                      │
                    │                                         │
                    │  (skipped for custom_errand)            │
                    ▼                                         │
              vendor_pending ──5 min timeout──▶ cancelled_by_vendor
                    │                                (auto)
                    ├──[vendor declines]──▶ cancelled_by_vendor
                    │
                    ▼
              vendor_accepted
                    │
                    ▼
              preparing (vendor is cooking / packing)
                    │
                    ▼
              ready_for_pickup
                    │
                    ▼  (triggers dispatch-order function)
              runner_offered ────15 s──▶ (offer expires, try next runner)
                    │                     ↑
                    ├──[runner declines]──┘
                    │                             after 3 radius expansions:
                    │─────no runner matched───────▶ failed_no_runner (refund)
                    ▼
              runner_accepted
                    │
                    ▼
              picked_up (runner enters vendor's pickup code)
                    │
                    ▼
              en_route
                    │
                    │  (diaspora only: recipient OTP required)
                    ▼
              delivered
                    │
                    ▼
              [customer rates + optional tip]

   Any state → cancelled_by_customer (with reason + partial refund by stage)
   Any state → disputed (admin escalation)
```

### State transitions table

| From | To | Actor | Trigger | Notes |
|---|---|---|---|---|
| — | `created` | customer | `place-order` fn | Locks menu prices, deducts wallet or opens payment |
| `created` | `vendor_pending` | system | Vendor order type | Skipped for `custom_errand` |
| `created` | `ready_for_pickup` | system | `custom_errand` type | Fast-forward past vendor stages |
| `vendor_pending` | `vendor_accepted` | vendor | Tap "Accept" in vendor PWA | 5-min accept timer |
| `vendor_pending` | `cancelled_by_vendor` | vendor / system | Decline or timeout | Full refund |
| `vendor_accepted` | `preparing` | vendor | Tap "Start preparing" | Optional — some vendors skip |
| `preparing` | `ready_for_pickup` | vendor | Tap "Ready for pickup" | Triggers `dispatch-order` |
| `ready_for_pickup` | `runner_offered` | system | `dispatch-order` fires | Broadcasts to nearest runner |
| `runner_offered` | `runner_accepted` | runner | Tap "Accept" | Single-winner `UPDATE ... WHERE status='pending'` |
| `runner_offered` | `runner_offered` | system | Runner declined / offer expired | Re-dispatch to next |
| `runner_offered` | `failed_no_runner` | system | 3 radius expansions × 5 runners each = 15 fails | Full refund |
| `runner_accepted` | `picked_up` | runner | Enters 4-digit pickup code | Vendor shows the code |
| `picked_up` | `en_route` | runner | Tap "Start delivery" | May auto-fire after pickup |
| `en_route` | `delivered` | runner | Tap "Delivered" + (diaspora: enter OTP from recipient SMS) | Credits runner earnings |
| Any active | `cancelled_by_customer` | customer | Cancel button | Refund % scales with stage |
| Any | `disputed` | customer / vendor / runner | Report issue | Freezes payout, admin reviews |

### Refund rules on customer cancel

| Cancelled at stage | Refund % | Rationale |
|---|---|---|
| `created` / `vendor_pending` | 100% | Nothing has been prepared |
| `vendor_accepted` / `preparing` | 50% | Vendor already spent ingredients |
| `ready_for_pickup` | 20% | Vendor has cooked, needs to eat the loss |
| After pickup | 0% | Runner already moving with your food |

Configurable per-category in `admin_settings.cancellation_policy`.

## Customer → vendor journey

**Actor**: Nzube in Ozzuh Village opens the app at lunchtime.

1. **Home** loads recommended vendors ranked by `vendors_ranked_for_user()` SQL view — combines rating × distance × past-orders × open-now.
2. **Browse** vendor detail → menu items paginated by section. Prices are snapshotted at add-to-cart time.
3. **Cart** shows subtotal + delivery fee estimate (from `pricing-quote` Edge Function using Google Distance Matrix).
4. **Checkout** picks address + payment method. Address defaults to home. Payment defaults to wallet if balance covers total.
5. **Place order** — `place-order` Edge Function:
   - Re-validates menu prices haven't changed
   - Deducts wallet OR opens Paystack payment intent
   - INSERT into `orders` + `order_items` (snapshot prices)
   - Emits `order_events.created`
   - Broadcasts on `vendor-queue:{vendor_id}` — vendor's phone lights up
6. **Vendor accepts** in their PWA → status advances → `order:{id}` channel notifies customer.
7. **Vendor marks ready** → `dispatch-order` Edge Function fires (see next section).
8. **Runner assigned + picking up** → customer sees runner on map (subscribes to `runner-locations:{order_id}`).
9. **Runner delivers** → customer prompted to rate + optionally tip. Rating call debits wallet if tip attached, updates `ratings` table, refreshes vendor + runner aggregate ratings.

## Runner journey

**Actor**: Emeka in Nkwelle. Has the runner role granted. Opens the runner PWA in the morning.

1. **Go online** — toggles `runner_status.status = 'online'`. Starts sending location pings every 8s to `runner_locations`.
2. **Wait** — no offers until dispatch matches him.
3. **Offer arrives** on `runner-offers:{his_id}` channel: pickup address, dropoff address, estimated earnings, distance, 15s countdown.
4. **Accept** → `accept-offer` Edge Function:
   - `UPDATE runner_offers SET status='accepted' WHERE id=X AND status='pending'` — atomic single-winner
   - Sets `orders.runner_id`, advances state to `runner_accepted`
   - Broadcasts on `order:{id}` — customer + vendor see runner assigned
5. **Navigate to pickup** — Google Maps deep-link to vendor address.
6. **Confirm pickup** — vendor reads out the 4-digit code from their PWA. Runner enters it. `confirm-pickup` Edge Function validates + advances state to `picked_up`.
7. **Navigate to dropoff** — same map deep-link.
8. **Confirm delivery** — tap "Delivered". For diaspora orders, prompted to enter the 4-digit OTP that recipient received by SMS. `confirm-delivery` Edge Function validates OTP + advances state to `delivered` + credits runner earnings.
9. **Earnings** — visible on runner PWA in real-time. Paid out weekly via `weekly-payout` cron.

## Dispatch algorithm (deep dive)

The heart of the platform. Runs inside `dispatch-order` Edge Function.

**Input**: `order_id` (in state `ready_for_pickup`).

**Algorithm**:

```
radius_km = 3
attempts = 0
MAX_ATTEMPTS = 3
RADIUS_EXPANSION = [3, 5, 8]   -- km

while attempts < MAX_ATTEMPTS:
  radius_km = RADIUS_EXPANSION[attempts]

  candidates = SELECT r.user_id, r.rating_avg, r.trips_count,
                      ST_Distance(loc.location, order.pickup) AS d
               FROM runners r
               JOIN runner_status s ON s.user_id = r.user_id
               JOIN runner_locations loc ON loc.user_id = r.user_id
                                          AND loc.recorded_at > now() - interval '90 seconds'
               WHERE s.status = 'online'
                 AND ST_DWithin(loc.location, order.pickup, radius_km * 1000)
                 AND NOT EXISTS (
                     SELECT 1 FROM orders o
                     WHERE o.runner_id = r.user_id
                       AND o.status IN ('runner_accepted','picked_up','en_route')
                 )
                 AND r.user_id NOT IN (SELECT runner_id FROM runner_offers
                                       WHERE order_id = ? AND status = 'declined')
               ORDER BY d ASC, rating_avg DESC, trips_count DESC
               LIMIT 5

  if candidates is empty:
    attempts += 1
    continue

  for candidate in candidates:
    INSERT INTO runner_offers (order_id, runner_id, expires_at)
        VALUES (?, candidate.user_id, now() + interval '15 seconds')
    BROADCAST on runner-offers:{candidate.user_id}
    WAIT up to 15 seconds

    if offer accepted:
      UPDATE order set status='runner_accepted'
      return SUCCESS

    if offer expired / declined:
      continue to next candidate

  attempts += 1

UPDATE order set status='failed_no_runner'
REFUND
return FAILURE
```

**Optimizations post-MVP**:
- **Parallel offers**: send to top-2 candidates simultaneously, first-accept wins.
- **Preference weights**: runners can bookmark favorite vendors, get first pick.
- **Batch orders**: single runner picks up 2 orders from same vendor.
- **Surge dispatch**: on high demand, offer a bonus fee to attract runners.

## Diaspora Mode journey

The signature feature. A payer abroad orders + pays for a recipient in Umunnachi.

### Payer flow (abroad — e.g. London)

1. **Sign in** — phone OTP with `+44` prefix (or any international). Same auth stack.
2. **Enable Diaspora Mode** — toggle on Customer PWA home.
3. **Recipient details**:
   - Name (required)
   - Phone (Nigerian, required) — encrypted at rest
   - Relationship (optional)
   - Village (required — dropdown of 5 Umunnachi villages)
   - Delivery address text (required)
4. **Browse vendors** — same catalog, filtered to recipient's village + surrounding.
5. **Cart + checkout**:
   - Prices display in **GBP/USD/EUR** (via daily FX rate from Wise API)
   - Payer sees converted total in their currency
   - Recipient never sees prices (privacy)
6. **Payment** — Stripe Checkout in payer's currency. On `stripe-webhook` success:
   - `post-diaspora-order` Edge Function fires
   - Order created with snapshot NGN prices (for vendor payout) + snapshot FX rate + payer currency amount (for finance reconciliation)
   - SMS goes to recipient in **Igbo + English**: *"Ndeewo Mama Ngozi! Nzube sitere n'obodo England zitere gi 3 hot meals. Runner ga-abia n'ime awa 1."*
   - WhatsApp receipt to payer with tracking link + recipient contact
7. **Tracking**:
   - Payer sees live tracking (map + timeline) via tracking link
   - Payer gets push notifications: "Runner assigned", "Runner picked up", "Delivered"
8. **Delivery OTP**:
   - 15 min before ETA, recipient gets SMS: *"Your Errand code is 4829. Give this to the runner to receive your delivery."*
   - Runner enters the 4-digit code on their app at handoff
   - `confirm-delivery` validates OTP → order marked delivered
   - Payer notified with delivery photo + timestamp
9. **Post-delivery**:
   - Payer can rate + tip runner (charged to same Stripe card)
   - Payer can add feedback for recipient
   - Recipient never registers, never installs an app — purely SMS-driven

### Recipient flow (in Umunnachi — no app)

1. Get first SMS confirming the order.
2. Get SMS updates as order progresses.
3. Get final SMS with 4-digit OTP + ETA window.
4. Show OTP to runner on delivery.
5. Optionally reply to any SMS with "HELP" — triggers support to call recipient directly.

### Failure handling (diaspora)

- Recipient doesn't answer phone / no one at address → runner calls payer via masked number
- Order can't be delivered → held at nearest safe location (vendor shop, security post) for 24h
- Refund routed to payer's Stripe card, not recipient
- Payer's WhatsApp is the single support channel

## Wallet flow

Everything runs on wallets. Vendors, runners, and customers each have one.

**Customer wallet**:
- Fund via Paystack popup → `paystack-webhook` credits wallet
- Debit on order placement (if wallet is chosen payment method)
- Refund credits go to wallet by default (opt-out to bank transfer)
- Withdraw to bank via `withdraw` Edge Function → Paystack Transfers API

**Vendor wallet**:
- Credited on order `delivered` transition — order total minus 10% commission (configurable)
- Weekly payout via `weekly-payout` cron on Sundays
- Manual withdraw allowed anytime (min ₦1000)

**Runner wallet**:
- Credited on order `delivered` — delivery fee + any tip
- Weekly payout Sundays or manual withdraw
- Tips are immediate credit, not held

All wallet operations write to `wallet_transactions` (append-only). Idempotency keys prevent double-credit on webhook retries.

## Notification matrix

Who gets notified about what, on which channel.

| Event | Customer | Vendor | Runner | Admin | Recipient (diaspora) |
|---|---|---|---|---|---|
| Order created | ✓ push | ✓ push + sound | | ✓ realtime | ✓ SMS (in Igbo) |
| Order accepted by vendor | ✓ push | | | | ✓ SMS |
| Runner assigned | ✓ push | ✓ push | ✓ push (offer) | ✓ realtime | ✓ SMS |
| Runner picked up | ✓ push | | | | ✓ SMS |
| Runner en route | | | | | |
| ETA 15 min | | | | | ✓ SMS (with OTP for diaspora) |
| Delivered | ✓ push | | | ✓ realtime | ✓ SMS + payer WhatsApp receipt |
| Cancelled | ✓ push | ✓ push | ✓ push if assigned | ✓ realtime | ✓ SMS |
| Payment failed | ✓ push + email | | | ✓ Slack | |
| No runner found | ✓ push | ✓ push | | ✓ Slack (escalate) | ✓ SMS |
| Weekly earnings | | ✓ email | ✓ email | | |

**Channels**:
- Push: Web Push (VAPID) — via `send-notification` fn calling `web-push` lib
- SMS: Termii (in-country) or Twilio (international)
- Email: Resend
- WhatsApp: Termii WhatsApp API (Meta BSP post-pilot)
- Slack: webhook to `#errand-ops`
- Realtime: Supabase Realtime channel for admin dashboards
