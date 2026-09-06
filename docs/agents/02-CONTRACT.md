# Data contract — views, RPCs, tables

The shapes pages build against. Sections are **IMPLEMENTED** (live on `main`, in `database.ts`) or **PROPOSED** (an agent needs it; Obi implements). Page agents append PROPOSED items under their own domain heading with exact columns/args. Obi edits status lines and adds the migration file name when done, then the supervisor merges and announces. Never change an IMPLEMENTED shape without a request; add a new one instead.

Conventions: money `bigint` kobo · timestamps `timestamptz` · every admin view is `security_invoker = true` and named `admin_<thing>` · every admin RPC is `security definer`, starts with `if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;`, sets `search_path = public, extensions`, writes a row to `audit_log` (`actor_id = auth.uid()`, `action`, `entity_type`, `entity_id`, `before`, `after`) and returns the affected row as `jsonb` (or `void` when nothing sensible to return) · RPC names start with `admin_` · idempotent where a retry is plausible.

## Already implemented (2026-09-06)

**Tables (33):** admin_settings, admin_settings_history, audit_log, custom_errand_details, diaspora_orders, dispatch_events, feature_flags, inventory_events, inventory_items, markets, menu_items, notification_log, order_events, order_items, orders, payment_events, payment_intents, payouts, profiles, push_subscriptions, ratings, referral_codes, referrals, related_vendors, runner_locations (+ default partition), runner_offers, runner_status, runners, tips, user_roles, vendors, villages, wallet_transactions, wallets. Read `packages/db-types/src/database.ts` for columns; read the migrations in `supabase/migrations/` for constraints and RLS.

**Enums:** app_role (customer|runner|vendor_owner|admin) · currency (NGN|GBP|USD|EUR) · order_status (created, vendor_pending, vendor_accepted, preparing, ready_for_pickup, runner_offered, runner_accepted, picked_up, en_route, delivered, cancelled_by_customer, cancelled_by_vendor, failed_no_runner, disputed) · order_type (vendor_order|custom_errand|diaspora) · order_event_type (see `lib/order-events.ts`) · payment_intent_status (pending, processing, authorized, captured, settled, failed, …) · offer_status (pending|accepted|declined|expired) · notification_channel (push|sms|whatsapp|email|in_app) · notification_status (pending|sent|failed|delivered|bounced) · vendor_category (food|groceries|pharmacy|other) · inventory_unit, inventory_event_type, menu_section, locale.

**Views:** admin_dashboard_kpis · admin_orders_by_hour_today · admin_revenue_last_7_days · admin_recent_transactions · admin_recent_activity · admin_top_runners_today · admin_village_heatmap · admin_settings_public.

**RPCs:** has_role(_user_id, _role) · vendors_ranked_for_user(_user_id) · find_dispatch_candidates(_order_id, _radius_meters, _limit, _location_freshness_seconds, _exclude_runners) · advance_order_to_runner_accepted(_order_id, _runner_id).

**Edge Functions:** send-sms (auth hook) · dispatch-order (written, untriggered).

---

## Orders & Dispatch — owner Okoro

### PROPOSED views

- `admin_orders` — one row per order for lists and detail. Columns: `id, ref, type (order_type), status (order_status), customer_id, customer_name, customer_phone, vendor_id, vendor_name, runner_id, runner_name, village_id, village_name, subtotal_kobo, delivery_fee_kobo, service_fee_kobo, tip_kobo, total_kobo, payment_method (text), payment_status (payment_intent_status|null), placed_at, accepted_at, ready_at, picked_up_at, delivered_at, cancelled_at, has_issue (bool: disputed, failed_no_runner, or ready_for_pickup > orders.ready_pickup_timeout), last_event_at`. Sortable/filterable on status, type, village, placed_at.
- `admin_order_items` — `order_id, item_id, name, quantity, unit_price_kobo, line_total_kobo, notes`.
- `admin_order_timeline` — `order_id, event_id, type, actor_id, actor_name, actor_role, payload, created_at` ordered by created_at.
- `admin_dispatch_attempts` — one row per `dispatch_events` row joined to offers: `id, order_id, order_ref, attempt_number, radius_km, candidates_count, outcome, winner_runner_id, winner_name, duration_ms, created_at`.
- `admin_dispatch_offers` — `dispatch_attempt_id?, order_id, offer_id, runner_id, runner_name, status (offer_status), distance_meters, offered_at, responded_at, expires_at`.

### PROPOSED RPCs

- `admin_cancel_order(_order_id uuid, _reason text) → jsonb` — force-cancel from any active state to `cancelled_by_customer`-equivalent admin cancel (use `cancelled_by_vendor`? **decision needed**: propose a new `cancelled_by_admin` enum value; Obi to confirm), refund per stage policy into wallet (`wallet_transactions` type `refund`), `order_events.note_added` with reason, audit.
- `admin_mark_disputed(_order_id, _reason) → jsonb`.
- `admin_resolve_dispute(_order_id, _resolution text, _refund_kobo bigint) → jsonb`.
- `admin_add_order_note(_order_id, _note) → jsonb` (`order_events.note_added`).
- `admin_redispatch_order(_order_id) → jsonb` — resets to `ready_for_pickup` and re-fires dispatch (trigger/pg_net or returns a flag for the server action to call the Edge Function).
- `admin_reassign_runner(_order_id, _runner_id) → jsonb`.

### Realtime

Publication must include `orders`, `order_events`, `runner_offers`, `dispatch_events`, `runner_status` for the live pages.

## Commerce — owner Adaeze

### PROPOSED views

- `admin_vendors` — `id, name, owner_id, owner_name, owner_phone, category, market_id, market_name, village_id, village_name, status (open|closed|suspended… confirm enum/text), rating_avg, rating_count, orders_7d, revenue_7d_kobo, commission_pct (nullable override), is_verified, is_featured, created_at`.
- `admin_menu_items` — `id, vendor_id, vendor_name, name, section, price_kobo, is_available, stock_qty (from inventory_items when linked), photo_path, updated_at`.
- `admin_categories` — from a new `categories` table (see tables).

### PROPOSED tables

- `categories (id uuid pk, slug text unique, name text, description text, icon text, sort_order int, is_enabled bool, vendor_category vendor_category, created_at, updated_at)` seeded with food/groceries/pharmacy/other plus fuel/parcels (disabled). RLS: public read of enabled; admin write.

### PROPOSED RPCs

- `admin_set_vendor_status(_vendor_id, _status, _reason) → jsonb` (suspend/reinstate/close).
- `admin_verify_vendor(_vendor_id, _verified bool) → jsonb`.
- `admin_feature_vendor(_vendor_id, _featured bool) → jsonb`.
- `admin_set_vendor_commission(_vendor_id, _pct numeric) → jsonb` (null = platform default).
- `admin_upsert_menu_item(_payload jsonb) → jsonb`, `admin_set_menu_item_availability(_id, _available) → jsonb`, `admin_delete_menu_item(_id) → void`.
- `admin_upsert_category(_payload jsonb) → jsonb`, `admin_delete_category(_id) → void`.

## Fulfillment & People — owner Emeka

### PROPOSED views

- `admin_runner_fleet` — `user_id, name, phone, status (runner_status), rating_avg, trips_count, active_order_id, active_order_ref, last_seen_at, last_lat, last_lng, village_name, is_suspended, joined_at`.
- `admin_runner_trips` — per runner: `order_id, ref, status, vendor_name, delivered_at, earnings_kobo, rating`.
- `admin_customers` — `id, name, phone, email, village_name, joined_at, orders_count, ltv_kobo, last_order_at, wallet_balance_kobo, is_banned, referral_code`.
- `admin_users_roles` — `user_id, name, phone, email, roles (app_role[]), joined_at, last_sign_in_at (from auth via a security definer helper — Obi to confirm feasibility)`.

### PROPOSED RPCs

- `admin_set_runner_suspended(_user_id, _suspended bool, _reason) → jsonb` (forces offline).
- `admin_force_runner_offline(_user_id) → jsonb`.
- `admin_adjust_wallet(_user_id, _amount_kobo bigint, _reason text) → jsonb` (positive credit / negative debit, `wallet_transactions` type `adjustment`, audit).
- `admin_set_user_banned(_user_id, _banned bool, _reason) → jsonb`.
- `admin_grant_role(_user_id, _role app_role) → void`, `admin_revoke_role(_user_id, _role) → void` (refuse revoking your own admin).

## Money — owner Ngozi

### PROPOSED views

- `admin_payments` — from `payment_intents` ⋈ profiles ⋈ orders: `id, provider, provider_ref, amount_kobo, currency, status, user_id, user_name, order_id, order_ref, created_at, settled_at, failure_reason`.
- `admin_payouts` — `id, kind (runner|vendor), user_id, user_name, amount_kobo, status (pending|processing|completed|failed), provider_ref, requested_at, processed_at, failure_reason, period_start, period_end`.
- `admin_refunds` — refunds as `wallet_transactions` type `refund` ⋈ orders ⋈ profiles (+ provider refunds when we have them): `id, order_id, order_ref, user_id, user_name, amount_kobo, reason, status, created_at`.
- `admin_wallet_recon` — per wallet: `wallet_id, user_id, user_name, role, balance_kobo, computed_kobo (sum of transactions), drift_kobo, tx_count, last_tx_at, last_checked_at`.

### PROPOSED RPCs

- `admin_approve_payout(_payout_id) → jsonb` (pending → processing; the server action then calls the provider or, if not configured, leaves it processing with a note).
- `admin_mark_payout(_payout_id, _status, _provider_ref, _failure_reason) → jsonb`.
- `admin_issue_refund(_order_id, _amount_kobo, _reason) → jsonb` (wallet refund; audit).
- `admin_reconcile_wallet(_wallet_id) → jsonb` (recompute and record a snapshot; returns drift).
- `admin_wallet_recon_run() → int` (all wallets; used by the page's "Run reconciliation" and later by cron).

## Growth & Platform — owner Chidi

### PROPOSED views

- `admin_referrals` — `id, referrer_id, referrer_name, invitee_id, invitee_name, code, status, invitee_first_order_id, invitee_first_order_at, reward_status, reward_kobo, created_at, fraud_flags (text[])` where flags are computed: same_phone_prefix, rapid_chain (>5 in 24h by referrer), invitee_cancelled_first_order.
- `admin_notifications` — `notification_log` ⋈ profiles: `id, channel, user_id, user_name, template, status, provider_ref, error, sent_at, created_at`.
- `admin_audit_log` — `audit_log` ⋈ profiles: `id, actor_id, actor_name, action, entity_type, entity_id, before, after, ip_address, created_at`.

### PROPOSED tables

- `announcements (id uuid pk, title text, body_md text, audience app_role[] , starts_at timestamptz, ends_at timestamptz, is_active bool, created_by uuid, created_at, updated_at)`. RLS: authenticated read of active ones matching their role; admin write.

### PROPOSED RPCs

- `admin_upsert_announcement(_payload jsonb) → jsonb`, `admin_delete_announcement(_id) → void`.
- `admin_flag_referral(_id, _flag text, _note text) → jsonb`, `admin_void_referral_reward(_id, _reason) → jsonb`.
- `admin_resend_notification(_id) → jsonb` (inserts a fresh `notification_log` row, status pending).

## Settings — owner Ifeoma

### PROPOSED tables

- `admin_settings_pending (id uuid pk, key text, proposed_value jsonb, proposed_by uuid, proposed_at, approved_by uuid, approved_at, rejected_by, rejected_at, note text)` — dual approval queue.

### PROPOSED RPCs

- `admin_update_setting(_key text, _value jsonb, _note text) → jsonb` — validates the key exists; if `requires_dual_approval` and no pending row: insert pending and return `{ status: 'pending' }`; else write value, history row, audit, return `{ status: 'applied', value }`.
- `admin_approve_setting(_pending_id) → jsonb` — a _different_ admin than `proposed_by` applies it.
- `admin_reject_setting(_pending_id, _note) → jsonb`.
- `admin_set_feature_flag(_key text, _enabled bool) → jsonb` — writes `feature_flags` (and mirrors `features.*` in `admin_settings` if that is where clients read; Obi to confirm the single source of truth).

### Views

- `admin_settings_with_pending` — `key, value, description, is_public, requires_dual_approval, updated_at, updated_by_name, pending_id, pending_value, pending_by_name, pending_at`.
- `admin_settings_history_view` — history ⋈ profiles.

## Schema & Data — owner Obi

Implements everything above in migration files `supabase/migrations/2026090700NN_<domain>.sql` (NN sequential, Obi's numbering only), regenerates `packages/db-types/src/database.ts`, and extends `scripts/seed-demo.mjs`. Seed targets: 12 vendors across 4 categories and 4 markets with 60+ menu items and inventory; 10 runners (4 online with fresh locations); 40 customers; 250 orders over the last 45 days with realistic status mix (≈70% delivered, some cancelled, a few disputed, 2–3 failed_no_runner, a live handful in progress today); order events for every transition; runner offers and dispatch events for dispatched orders; payment intents (Paystack + a couple of Stripe diaspora); payouts (completed weekly + 3 pending + 1 failed); refunds; ratings + tips; referrals with a fraud-looking chain; notification_log rows for the notification matrix; audit_log rows from the admin RPCs; announcements; a couple of pending dual-approval settings.

Rules: additive migrations only, `create or replace` / `if not exists`, every view `security_invoker`, every RPC per the conventions above, `set local search_path = public, extensions;` at the top of every migration that touches geography. After each push: `pnpm db:types`, typecheck, commit, log `@main MERGE: <what>`.
