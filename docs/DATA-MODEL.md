# Data Model

Postgres 15 + PostGIS. All tables have `id uuid default gen_random_uuid() primary key`, `created_at timestamptz default now()`, `updated_at timestamptz default now()` (updated via trigger). All tables carry RLS policies — nothing is public by default.

## Table map by concern

### Identity & roles

| Table | Purpose |
|---|---|
| `profiles` | Extends `auth.users` — display name, phone, preferred language (`en`/`ig`), preferred village |
| `roles` | Enum-like: `customer`, `runner`, `vendor_owner`, `admin` |
| `user_roles` | Many-to-many; one user can hold multiple roles |
| `push_subscriptions` | Web Push subscription per user per device |

### Geography

| Table | Purpose |
|---|---|
| `villages` | Name, `location geography(point)`, boundary polygon, active flag |
| `markets` | Name, village_id, `location geography(point)`, operating hours |

Seeded on migration with the 5 villages + 4 markets from the mockups.

### Vendors

| Table | Purpose |
|---|---|
| `vendors` | Store name, owner_id → profiles, market_id, phone, status (`open`/`closed`/`suspended`), rating agg |
| `menu_items` | Prepared meals — vendor_id, name (en + ig), description, price, image_url, is_available |
| `inventory_items` | Market goods — vendor_id, name (en + ig), unit (enum: `paint`/`custard`/`bottle`/`tuber`/`basket`/`bag`/`piece`), price, stock_qty, low_stock_threshold |
| `inventory_events` | Append-only stock movements (restock, sale, waste, adjustment) for audit |

### Runners

| Table | Purpose |
|---|---|
| `runners` | user_id → profiles, vehicle_type, plate_number, bank details (encrypted), rating agg, trip count |
| `runner_status` | user_id, `status` (`online`/`offline`/`on_delivery`), last_seen_at |
| `runner_locations` | user_id, `location geography(point)`, heading, speed, accuracy, recorded_at. **Partitioned by day**, GiST index on location |

### Orders

| Table | Purpose |
|---|---|
| `orders` | customer_id, vendor_id (nullable — Zipu m has none), runner_id (nullable until assigned), type (`vendor_order`/`custom_errand`/`diaspora`), status, pickup_location, dropoff_location, delivery_village_id, subtotal, delivery_fee, service_fee, total, currency, pickup_code (6-digit), delivery_otp_hash (diaspora only), notes_for_runner, notes_for_recipient |
| `order_items` | order_id, name, qty, unit, unit_price, subtotal (snapshot at order time — never joins back to menu_items for historical accuracy) |
| `order_events` | Append-only event log: `created`, `vendor_accepted`, `runner_offered`, `runner_accepted`, `picked_up`, `en_route`, `delivered`, `cancelled`, `refunded`. Includes actor_id + payload |
| `custom_errand_details` | order_id, description (text), photo_urls, voice_note_url, budget_estimate |
| `diaspora_orders` | order_id, payer_id, payer_country, recipient_name, recipient_phone (encrypted), recipient_relationship, payer_currency, exchange_rate_snapshot |

### Payments

| Table | Purpose |
|---|---|
| `wallets` | user_id, balance_kobo, currency (default NGN) |
| `wallet_transactions` | wallet_id, type (`fund`/`spend`/`tip`/`payout`/`refund`), amount, balance_after, related_order_id, idempotency_key |
| `payment_intents` | Provider-agnostic — provider (`paystack`/`flutterwave`/`stripe`), external_ref, order_id (nullable), user_id, amount, currency, status (see state machine below), raw_webhook_payload |
| `payouts` | Runner/vendor withdrawals — user_id, amount, destination_bank, destination_account, provider (`paystack_transfers`), status, external_ref |

### Post-delivery

| Table | Purpose |
|---|---|
| `ratings` | order_id, rater_id, rated_user_id, stars (1–5), tags (jsonb array — e.g., `["knows_area", "polite"]`), comment |
| `tips` | order_id, from_user_id, to_runner_id, amount |

### Growth

| Table | Purpose |
|---|---|
| `referral_codes` | user_id, code (e.g., `NZUBE2024`), created_at |
| `referrals` | referrer_id, invitee_id, code_used, invitee_first_order_id (nullable), reward_status (`pending`/`credited`/`ineligible`), rewarded_at |

### Ops

| Table | Purpose |
|---|---|
| `notification_log` | user_id, channel (`push`/`sms`/`whatsapp`/`email`), template_key, payload, provider_ref, status |
| `audit_log` | actor_id, action, entity_type, entity_id, before, after (jsonb) — for admin actions |
| `feature_flags` | key, enabled, rollout_percentage, targeting_rules |

## Key state machines

### Order status

```
created
  ├─→ vendor_accepted ──→ preparing ──→ ready_for_pickup
  │                                        │
  │                                        ▼
  ├─→ runner_offered ──→ runner_accepted ──→ picked_up ──→ en_route ──→ delivered
  │       │
  │       └─→ runner_declined ──→ (re-offer or expand radius)
  │
  ├─→ cancelled_by_customer
  ├─→ cancelled_by_vendor
  └─→ failed (no runner, refunded)
```

`vendor_accepted` is skipped for `custom_errand` type orders (no vendor).

### Payment intent

```
pending → authorized → captured → settled
              │            │
              └─→ failed   └─→ refunded (full/partial)
```

## PostGIS usage

- `location geography(point, 4326)` on `villages`, `markets`, `runner_locations`, and `orders.pickup_location` / `orders.dropoff_location`
- GiST index on all location columns
- Dispatch query: `ST_DWithin(runner.location, order.pickup, 3000)` — meters, uses spheroid math
- Village heatmap: `ST_Contains(village.boundary, order.dropoff_location)` aggregated per day

## RLS policy pattern

Default deny. Every table gets policies of the form:

```sql
-- Customers can read their own orders
CREATE POLICY orders_customer_read ON orders
  FOR SELECT USING (customer_id = auth.uid());

-- Vendors can read orders assigned to their vendor
CREATE POLICY orders_vendor_read ON orders
  FOR SELECT USING (
    vendor_id IN (SELECT id FROM vendors WHERE owner_id = auth.uid())
  );

-- Runners can read orders they're offered or assigned
CREATE POLICY orders_runner_read ON orders
  FOR SELECT USING (
    runner_id = auth.uid()
    OR id IN (SELECT order_id FROM runner_offers WHERE runner_id = auth.uid())
  );

-- Admins read everything (checked via user_roles)
CREATE POLICY orders_admin_all ON orders
  USING (has_role(auth.uid(), 'admin'));
```

Writes are more restrictive — most order state transitions happen via Edge Functions with the service role, not direct client writes.

## Non-negotiables

1. **Snapshot pricing on order** — `order_items.unit_price` is copied at order time; menu changes don't retroactively affect historical orders
2. **Encrypted PII** — recipient phone numbers (diaspora), bank account numbers (payouts) encrypted with pgsodium
3. **Idempotency keys** on wallet writes and payment operations — client-generated, unique-indexed
4. **Append-only event tables** — `order_events`, `inventory_events`, `wallet_transactions`, `audit_log` are never updated or deleted, only inserted
5. **Money in kobo** (NGN cents) as `bigint` — never floats. Diaspora amounts stored in minor units of source currency + FX snapshot

## Migration approach

- Supabase CLI (`supabase db diff`, `supabase migration new`)
- Migrations in `supabase/migrations/` as timestamped SQL
- Seed data in `supabase/seed.sql` — villages, markets, roles, admin user
- Types regenerated on every migration: `supabase gen types typescript` → `packages/db-types/`
