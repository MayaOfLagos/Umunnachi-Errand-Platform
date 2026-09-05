# Backend Specification

The full backend surface for the Umunnachi Errand Platform. Read alongside [DATA-MODEL.md](./DATA-MODEL.md) (schema), [FLOWS.md](./FLOWS.md) (user journeys), and [CONFIG.md](./CONFIG.md) (env vs admin settings).

## Guiding principles

1. **Postgres + RLS is the API layer.** For simple reads and writes (browse vendors, list orders, update profile), the client uses `@supabase/ssr` directly. RLS enforces per-role access. Zero Edge Functions needed.
2. **Edge Functions only for privileged / transactional work.** Payment webhooks, dispatch, notifications, payouts — anything that spans multiple tables, has side effects, or needs to bypass RLS.
3. **Realtime is the transport for state changes.** Postgres CDC + Supabase Realtime → clients subscribe to channels. No polling. No custom WebSocket server.
4. **Everything is idempotent.** Client-generated idempotency keys on all writes. Webhook signatures verified before processing. Payment state machine prevents double-charging.

## Surface area at a glance

```
┌───────────────────────────────────────────────────────────────────────┐
│                         CLIENT SURFACE                                │
│  Customer PWA │ Runner PWA │ Vendor PWA │ Admin Web                   │
└────────────┬──────────────┬─────────────┬──────────────┬──────────────┘
             │              │             │              │
             ▼              ▼             ▼              ▼
   ┌─────────────────────────────────────────────────────────────┐
   │              SUPABASE (single control plane)                │
   │                                                             │
   │  ┌─ Postgres 15 + PostGIS + pgcrypto ─────────────────┐   │
   │  │  Tables + views + RLS + triggers + SQL functions  │   │
   │  │  (this is the API for simple reads/writes)        │   │
   │  └────────────────────────────────────────────────────┘   │
   │                                                             │
   │  ┌─ Auth ───────────┐  ┌─ Storage ─────┐  ┌─ Realtime ──┐│
   │  │  Phone OTP       │  │  Photos       │  │ CDC channels ││
   │  │  (Termii hook)   │  │  Voice notes  │  │              ││
   │  └──────────────────┘  └───────────────┘  └──────────────┘│
   │                                                             │
   │  ┌─ Edge Functions (Deno) ────────────────────────────┐   │
   │  │  dispatch-order       paystack-webhook            │   │
   │  │  pricing-quote        flutterwave-webhook         │   │
   │  │  send-notification    stripe-webhook              │   │
   │  │  weekly-payout        credit-referral             │   │
   │  │  send-sms             confirm-delivery            │   │
   │  └────────────────────────────────────────────────────┘   │
   └─────────────────────────────────────────────────────────────┘
             │              │             │              │
             ▼              ▼             ▼              ▼
   ┌─────────────────────────────────────────────────────────────┐
   │              EXTERNAL SERVICES                              │
   │  Paystack │ Flutterwave │ Stripe │ Termii │ Resend │ Google│
   │           │             │        │        │        │ Maps  │
   └─────────────────────────────────────────────────────────────┘
```

## Access patterns

### Reads (mostly direct Supabase queries + RLS)

| Client action | Data source | Access |
|---|---|---|
| Browse vendors near me | `SELECT * FROM vendors_ranked_for_user(auth.uid())` (SQL view) | RLS: public read on `vendors` |
| Vendor detail | `SELECT * FROM vendors WHERE id = ?` | RLS: public read |
| Vendor menu | `SELECT * FROM menu_items WHERE vendor_id = ?` | RLS: public read where `available = true` |
| My orders | `SELECT * FROM orders WHERE customer_id = auth.uid()` | RLS: customer sees own |
| My wallet | `SELECT * FROM wallets WHERE user_id = auth.uid()` | RLS: user sees own |
| My transactions | `SELECT * FROM wallet_transactions WHERE ...` | RLS: user sees own |
| Vendor's orders (vendor PWA) | `SELECT * FROM orders WHERE vendor_id IN (my_vendors)` | RLS: vendor owner sees own |
| Runner's active offer (runner PWA) | Subscribed via Realtime channel `runner-offers:{id}` | RLS: runner sees own |
| Admin dashboard | `SELECT * FROM admin_dashboard_view` | RLS: admin only |

### Writes (Edge Functions when transactional / cross-table)

| Client action | Handler | Why not direct SQL |
|---|---|---|
| Place order (cart checkout) | `POST /functions/v1/place-order` | Locks menu prices, deducts wallet or creates payment intent, inserts order + items, triggers dispatch |
| Runner accepts an offer | `POST /functions/v1/accept-offer` | Single-winner via `SELECT ... FOR UPDATE SKIP LOCKED`, updates order state, broadcasts |
| Confirm pickup with vendor code | `POST /functions/v1/confirm-pickup` | Validates pickup code, transitions order state |
| Mark delivered (regular) | `POST /functions/v1/confirm-delivery` | Optionally validates OTP (diaspora), credits runner, prompts customer for rating |
| Fund wallet | Paystack Popup → `paystack-webhook` credits wallet | Never trust client-reported "paid" |
| Withdraw to bank | `POST /functions/v1/withdraw` → Paystack Transfers | KYC checks + rate limits |
| Post custom errand | `POST /functions/v1/post-errand` | Same as place-order but no vendor step |
| Post diaspora order | `POST /functions/v1/post-diaspora-order` | Recipient onboarding + FX snapshot + Stripe intent |
| Rate + tip runner | `POST /functions/v1/submit-rating` | Updates aggregate rating + optionally debits wallet for tip |
| Cancel order | `POST /functions/v1/cancel-order` | Calculates refund based on stage, triggers refund flow |

Plain reads that don't fit the "direct SQL" pattern:
- **`GET /functions/v1/pricing-quote?pickup=..&dropoff=..`** — returns delivery fee estimate. Uses Google Distance Matrix + admin_settings pricing rules. Cached per (pickup_hex, dropoff_hex, hour_bucket) in Redis for 10 min.

## Edge Function inventory

Full list of functions to build (targets: Deno runtime, deploy via `supabase functions deploy`):

| Function | Trigger | Roadmap month |
|---|---|---|
| `send-sms` | Supabase Auth send-sms hook | Month 1 (done) |
| `place-order` | HTTP POST from customer PWA | Month 2 |
| `paystack-webhook` | Paystack webhook | Month 2 |
| `flutterwave-webhook` | Flutterwave webhook | Month 2 |
| `pricing-quote` | HTTP GET | Month 2 |
| `dispatch-order` | HTTP POST or DB trigger on order ready_for_pickup | Month 3 |
| `accept-offer` | HTTP POST from runner PWA | Month 3 |
| `confirm-pickup` | HTTP POST from runner PWA | Month 3 |
| `confirm-delivery` | HTTP POST from runner PWA | Month 3 |
| `cancel-order` | HTTP POST | Month 3 |
| `send-notification` | Called by other functions internally | Month 3 |
| `submit-rating` | HTTP POST from customer PWA | Month 3 |
| `withdraw` | HTTP POST from any PWA | Month 3 |
| `weekly-payout` | Scheduled (cron) | Month 3 |
| `stripe-webhook` | Stripe webhook (diaspora only) | Month 4 |
| `post-diaspora-order` | HTTP POST from customer PWA in diaspora mode | Month 4 |
| `credit-referral` | Called by place-order on invitee's first eligible order | Month 4 |

## Realtime channels

Postgres CDC → Supabase Realtime. Every channel scoped to a specific entity so we don't fan out unnecessary traffic.

| Channel | Publishers | Subscribers | Payload |
|---|---|---|---|
| `order:{order_id}` | `order_events` INSERT trigger | Customer of order, vendor owner, assigned runner | Status change, ETA update |
| `runner-offers:{runner_id}` | `dispatch-order` function | The runner | New offer with countdown deadline |
| `vendor-queue:{vendor_id}` | `orders` INSERT with matching vendor_id | Vendor owners for that vendor | New pending order |
| `runner-locations:{order_id}` | `runner_locations` INSERT (throttled) | Customer + admin | `{lat, lng, heading, speed}`, max 1/8s |
| `admin-orders` | `orders` INSERT + UPDATE | Admin dashboard | Full order row (with runner + vendor joined) |
| `admin-runners` | `runner_status` UPDATE + `runner_locations` INSERT (aggregated) | Admin runner map | Current fleet state |
| `notifications:{user_id}` | `notification_log` INSERT | The user (any surface) | Push notification body |

**Throttling**: `runner_locations` is heavy. Insert-side throttle enforced by client (min 8s between pings). Broadcast-side throttle enforced by a Postgres function that gates the trigger. Non-active orders don't get their runner's location broadcast at all.

## Background jobs

| Job | Schedule | Function |
|---|---|---|
| Auto-cancel unaccepted orders | Every 30s | Cancel orders in `vendor_pending` state older than 5 min. Refund. |
| Auto-expire runner offers | Every 5s | Mark offers past their `expires_at` as expired. Trigger re-dispatch. |
| Refresh `vendors_ranked_for_user` materialized view | Every 15 min | Rebuild personalized ranks. |
| Refresh `related_vendors` co-occurrence view | Nightly at 03:00 WAT | Rebuild "customers who ordered X also ordered Y". |
| Weekly runner payouts | Sundays 09:00 WAT | Aggregate week's deliveries, initiate Paystack transfers. |
| Weekly vendor payouts | Sundays 09:00 WAT | Same, minus 10% commission. |
| Purge old `runner_locations` | Nightly at 02:00 WAT | Drop partitions > 30 days old. |
| Reconcile pending payments | Every 10 min | Re-query provider status for payments stuck in `pending` for > 15 min. |
| Send morning digest (admin) | Weekdays 08:00 WAT | Email admin yesterday's KPIs + issues. |

Scheduling: use `pg_cron` extension for DB-level jobs, Supabase scheduled functions for HTTP-triggered ones.

## Order lifecycle state machine

See [FLOWS.md § Order lifecycle](./FLOWS.md#order-lifecycle) for the full diagram + transition table.

## Payment state machine

```
                          ┌─→ authorized ─→ captured ─→ settled
                          │
    pending ─→ processing ┤
                          │
                          └─→ failed
     (any state)
        │
        ├─→ refunded (full or partial)
        └─→ disputed (chargeback opened)
```

Every state change writes to `payment_events` (append-only audit log). Webhook handlers are idempotent by external ref.

## Recommendation engine

See [ADR-11](./DECISIONS.md#adr-11) for the choice. MVP: SQL ranker view.

```sql
CREATE OR REPLACE FUNCTION vendors_ranked_for_user(_user_id uuid)
RETURNS TABLE (vendor_id uuid, score numeric) AS $$
  SELECT
    v.id,
    (
      v.rating_avg
      * (1.0 / (1.0 + ST_Distance(v.location, u.location) / 1000.0))
      * (1.0 + coalesce(past_orders.n, 0) * 0.1)
      * (CASE WHEN v.status = 'open' THEN 1.0 ELSE 0.3 END)
    ) AS score
  FROM vendors v
  CROSS JOIN LATERAL (
    SELECT p.village_id, vill.location
    FROM profiles p
    JOIN villages vill ON vill.id = p.village_id
    WHERE p.id = _user_id
  ) u
  LEFT JOIN LATERAL (
    SELECT count(*) AS n
    FROM orders o
    WHERE o.customer_id = _user_id AND o.vendor_id = v.id
      AND o.status = 'delivered'
  ) past_orders ON true
  ORDER BY score DESC;
$$ LANGUAGE sql STABLE;
```

Tunable weights live in `admin_settings.rank_weights` (JSONB). Post-MVP: pgvector embeddings for semantic search across menu items.

## Rate limits + abuse

| Endpoint | Limit | Enforcement |
|---|---|---|
| OTP send | 5 per hour per phone, 30 per hour per IP | Supabase Auth default + Termii dashboard |
| Place order | 10 per hour per user | Upstash Redis counter in `place-order` |
| Post custom errand | 5 per hour per user | Same |
| Pricing quote | 60 per minute per user | In-memory cache first, then Redis |
| Runner location ping | 1 per 8s per runner | Client-throttled + server check |
| Any Edge Function | 100 req/min per user (baseline) | Supabase built-in |

## Security

- **All writes go through server** (Edge Function or RLS-gated direct SQL). Never trust "client says order was paid".
- **Webhook signature verification** before parsing body. `payment_events` records signature hash for audit.
- **PII encryption at rest** via pgsodium for: recipient phone, bank account numbers, payout details. Public keys visible to service_role only.
- **No secrets in the DB**. All API keys, SMTP, and payment secrets live in Supabase Vault or env. Admin settings hold *business* config only. See [CONFIG.md](./CONFIG.md).
- **NDPR compliance**: user data export endpoint (`GET /functions/v1/export-my-data`), delete endpoint with 30-day grace period.
- **Runner background check**: manual admin review before granting `runner` role. No self-service runner onboarding for v1.

## Testing

- **Vitest** for pure logic units (state machine transitions, pricing math, dispatch scoring).
- **Supabase local + pgTAP** for RLS policy tests. Every policy has at least one "should allow" and one "should deny" test.
- **Playwright** for critical flows: place order → tracked → delivered.
- **k6** for dispatch load test: simulate 500 concurrent orders + 200 online runners, measure time-to-first-runner-accept.

## Observability targets

- `orders.dispatch_latency_ms`: p50 < 3s, p95 < 8s
- `orders.time_to_pickup_min`: p50 < 15min, p95 < 25min
- `payment_intents.settlement_latency_ms`: p50 < 2s (webhook → wallet credit)
- `edge_function.error_rate`: < 0.5%
- `realtime.channel_lag_ms`: p95 < 500ms

Emitted via Sentry (errors), PostHog (product events), Supabase Logs (raw), Metabase (finance queries).
