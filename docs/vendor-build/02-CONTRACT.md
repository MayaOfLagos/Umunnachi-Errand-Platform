# Data contract — vendor build

Same conventions as the admin contract: money `bigint` kobo · timestamps `timestamptz` · views `security_invoker` · RPCs `security definer` with `search_path = public, extensions` · vendor RPCs are prefixed `vendor_` and start by resolving the caller's vendor (`vendors.owner_id = auth.uid()`, or the explicit `_vendor_id` argument checked against ownership) and raising `forbidden` (42501) otherwise · admin RPCs `admin_` with the `has_role` check · every vendor-side mutation writes `vendor_audit_log` · entitlement-gated RPCs call `vendor_has_feature(_vendor_id, _feature)` and raise `feature_locked` with the reason when false. Statuses: **IMPLEMENTED (migration)** / **PROPOSED**. Page agents append PROPOSED items under their domain; Obi implements and marks them.

Existing and reused: `vendors` (status open|closed|pending_review|suspended, `commission_pct` nullable, `is_verified`, `is_featured`), `menu_items`, `inventory_items`, `inventory_events`, `orders`, `order_items`, `order_events`, `wallets`, `wallet_transactions`, `payouts`, `payment_intents`, `ratings`, `notification_log`, `push_subscriptions`, `admin_settings`, `audit_log`, `feature_flags`, `categories`, and every `admin_*` view/RPC from the admin build.

## Attendance, audit, preferences, store — owner Obi (consumed by Amara, Nkem, Tobi)

**Tables**

- `vendor_audit_log(id uuid pk, vendor_id uuid fk, actor_id uuid fk profiles, action text, entity_type text, entity_id uuid, meta jsonb, ip inet, user_agent text, created_at)` — RLS: owner reads own vendor's rows; admin reads all; inserts only via definer RPCs. Index `(vendor_id, created_at desc)`.
- `vendor_attendance_events(id, vendor_id, actor_id, action text check in ('open','close'), note text, source text check in ('vendor','admin','system'), created_at)`.
- Columns on `vendors`: `preferences jsonb not null default '{}'`, `logo_path text`, `display_name text`, `is_open boolean generated`? — no: keep `vendors.status` as the source (`open`/`closed`), and `vendor_set_open` refuses when status is `suspended` or `pending_review`.

**RPCs**

- `vendor_set_open(_vendor_id, _open bool, _note text) → jsonb` — flips `open`/`closed`, inserts attendance + audit `stall.opened|stall.closed`; refuses on suspended/pending.
- `vendor_log_event(_action text, _meta jsonb) → void` — for client-originated audit events (`auth.logout`, `auth.login`, `preferences.updated` when not via RPC); allowed actions whitelisted in the function.
- `vendor_update_preferences(_prefs jsonb) → jsonb` — validates keys (`accent`, `theme`, `logo_path`, `shop_display_name`, `compact_tables`); gated by feature `branding` except `theme`; audit.
- `vendor_update_store(_payload jsonb) → jsonb` — name, tagline, category, market, village, location, hours, min order, phone; audit `store.updated` with before/after.

**Views**

- `vendor_dashboard_today` — one row per vendor: `orders_today, revenue_today_kobo, pending_count, preparing_count, ready_count, avg_accept_seconds_7d, rating_avg, rating_count, low_stock_count, wallet_balance_kobo, is_open, market_day` (Eke/Orie/Afọ/Nkwọ from a fixed epoch — Obi picks the epoch and documents it in FINDINGS).
- `vendor_notifications` — `notification_log` rows with `channel = 'in_app'` for the owner: `id, title, body, kind, order_id, read_at, created_at`. Add `notification_log.read_at` + RPC `vendor_mark_notifications_read(_ids uuid[])`.
- `admin_vendor_audit_log` — `vendor_audit_log ⋈ profiles` for the admin Logs tab.

## Onboarding / Know-Your-Vendor — owner Obi (consumed by Nkem, Adaeze)

**Tables**

- `kyc_requirements(id, key text unique, label, help, type text check in ('text','textarea','number','phone','date','select','file','checkbox'), options jsonb, required bool, sort_order int, is_active bool, created_at, updated_at)` — admin CRUD; seeded with: business name, owner NIN or voter card (file), shop photo (file), CAC number (optional), address, market, bank details acknowledged (checkbox), terms accepted (checkbox).
- `vendor_kyc(vendor_id pk, status kyc_status enum ('not_started','in_progress','submitted','changes_requested','approved','rejected'), submitted_at, reviewed_by, reviewed_at, review_note)`.
- `vendor_kyc_answers(id, vendor_id, requirement_key, value jsonb, file_path text, updated_at, unique(vendor_id, requirement_key))`.
- Storage bucket `vendor-kyc` (private): owner writes `vendor-kyc/<vendor_id>/…`; admin reads.

**RPCs** — vendor: `vendor_save_kyc_answer(_key, _value, _file_path) → jsonb` (moves `not_started → in_progress`), `vendor_submit_kyc() → jsonb` (all required answered → `submitted`, audit); admin: `admin_upsert_kyc_requirement(_payload) → jsonb`, `admin_delete_kyc_requirement(_key) → void` (refuses when answers exist; deactivate instead), `admin_review_kyc(_vendor_id, _decision text in ('approved','rejected','changes_requested'), _note) → jsonb` (sets `vendors.is_verified` on approve, status `open`/`closed` unchanged; audit both logs; in-app notification to the owner).

**Views** — `admin_kyc_queue` (vendor, owner, status, submitted_at, waiting hours, answered/required counts), `admin_kyc_answers` (answers ⋈ requirements for the review screen), `vendor_kyc_progress` (owner's requirements ⋈ answers with `is_answered`).

**Gating rule**: `vendor_entitlements` returns `onboarding_complete = (vendor_kyc.status = 'approved')`. Until then, the app allows `/onboarding`, `/profile`, `/security`, `/settings` (store basics) and locks everything else with reason `onboarding`.

## Billing, subscriptions, features — owner Obi (consumed by Femi, Nkem, Adaeze, Amara's `Gate`)

**Feature keys** (the vocabulary of gating; the seed's plans reference them): `orders`, `menu`, `inventory`, `wallet`, `payouts`, `ratings`, `analytics` (dashboard charts), `branding` (preferences: accent, logo, display name), `notifications`, `priority_dispatch`, `featured_listing`.

**Tables**

- `subscription_plans(id, code text unique, name, description, price_kobo, interval text check in ('month','year'), trial_days int, features text[], commission_pct numeric null, is_active bool, sort_order, created_at, updated_at)` — seed: `free` (₦0, features orders/menu/inventory/wallet/payouts/ratings/notifications, commission null → platform), `starter` (₦5,000/mo, + analytics, commission 8), `pro` (₦15,000/mo, + branding, priority_dispatch, featured_listing, commission 5).
- `vendor_subscriptions(id, vendor_id, plan_id, status sub_status enum ('trialing','active','past_due','suspended','cancelled','expired'), current_period_start, current_period_end, cancel_at_period_end bool, source text ('self','admin'), note, created_at, updated_at)` — one current row per vendor (partial unique index on status not in cancelled/expired).
- `subscription_payments(id, subscription_id, vendor_id, plan_id, amount_kobo, currency, provider, provider_ref text unique, status text ('pending','paid','failed'), period_start, period_end, paid_at, raw jsonb, created_at)`.
- `vendor_billing_overrides(vendor_id pk, mode text check in ('platform_pct','subscription','custom_pct','exempt'), custom_fee_pct numeric, plan_id uuid, note, set_by, set_at)`.
- `vendor_feature_overrides(vendor_id, feature text, enabled bool, note, set_by, set_at, primary key (vendor_id, feature))`.
- `vendor_bank_accounts(id, vendor_id, bank_code, bank_name, account_number text, account_last4 text generated, account_name text, verified bool, verified_at, provider_raw jsonb, is_default bool, created_at)` — RLS owner read; writes only via the `bank-resolve` function (service role) and `vendor_remove_bank_account`.

**Admin settings keys** (added with defaults): `billing.default_mode` = `platform_pct` | `subscription`; `billing.grace_days` = 3; `billing.locked_features_when_lapsed` = `['branding','analytics','priority_dispatch','featured_listing']`; `billing.locked_features_on_platform_pct` = `['branding','analytics','priority_dispatch','featured_listing']`; `billing.subscription_required` = false (when true, a vendor with no subscription in subscription mode is treated as lapsed).

**Resolution** (`vendor_billing_state` view, one row per vendor): `mode` = override.mode if present, else `billing.default_mode`; `plan` = override.plan_id or the current subscription's plan; `status` = subscription status or `none`; `fee_pct` = override.custom_fee_pct → plan.commission_pct → `vendors.commission_pct` → `pricing.vendor_commission_pct`; `lapsed` = status in (`past_due` beyond grace, `suspended`, `cancelled`, `expired`) or (mode = subscription and status = none and `billing.subscription_required`); `exempt` = override.mode = 'exempt'.

**RPCs**

- `vendor_entitlements(_vendor_id uuid default null) → jsonb` — `{ vendor_id, onboarding_complete, mode, plan: {code,name}, status, period_end, lapsed, fee_pct, features: { key: bool }, reasons: { key: 'onboarding'|'plan'|'lapsed'|'admin' } }`. Order: feature override → onboarding → exempt (all on) → mode/plan/lapsed rules.
- `vendor_has_feature(_vendor_id, _feature) → bool` (used inside other RPCs).
- Vendor: `vendor_cancel_subscription(_at_period_end bool) → jsonb`, `vendor_remove_bank_account(_id) → void`, `vendor_request_payout(_amount_kobo, _bank_account_id) → jsonb` (reserves funds as the existing payout flow does; audit).
- Admin: `admin_upsert_plan(_payload) → jsonb`, `admin_set_plan_active(_id, _active) → jsonb`, `admin_set_vendor_billing_override(_vendor_id, _mode, _custom_fee_pct, _plan_id, _note) → jsonb` (null mode clears), `admin_set_vendor_subscription(_vendor_id, _plan_id, _status, _period_end, _note) → jsonb`, `admin_set_vendor_feature(_vendor_id, _feature, _enabled, _note) → jsonb` (null enabled clears), `admin_extend_subscription(_vendor_id, _days, _note) → jsonb`.
- Internal (service role only, execute revoked from anon/authenticated): `billing_apply_payment(_reference, _vendor_id, _plan_id, _amount_kobo, _paid_at, _raw) → jsonb` — idempotent on reference; creates/extends the subscription period, inserts the payment, audits; `billing_expire_due() → int` for cron (moves past `current_period_end` + grace to `expired`, `past_due` at period end).

**Views** — `vendor_billing_state` (above), `admin_vendor_billing` (vendor ⋈ state ⋈ override ⋈ plan for the admin tab and `/plans` usage counts), `vendor_subscription_history` (payments for the owner).

**Edge Functions (Obi; secrets in function env, never in DB)**

- `bank-resolve` — POST `{ bank_code, account_number }` with the user's JWT; verifies caller owns a vendor; calls Paystack `GET /bank/resolve`; on success upserts `vendor_bank_accounts` (verified) and returns `{ account_name, bank_name, id }`; when `PAYSTACK_SECRET_KEY` is absent returns `{ configured: false }`. Also `GET` → the Paystack bank list, cached 24h in memory.
- `billing-checkout` — POST `{ plan_id }`; initialises a Paystack transaction (amount from the plan, metadata `{ kind: 'subscription', vendor_id, plan_id }`), returns `{ authorization_url, reference }`; not-configured path returns `{ configured: false }`.
- `billing-verify` — POST `{ reference }`; verifies with Paystack; calls `billing_apply_payment`; returns the new billing state.
- `paystack-webhook` — `charge.success` with `metadata.kind = 'subscription'` → `billing_apply_payment` (idempotent), signature-verified. (P1; the verify-on-return path is P0.)
- `dispatch-order` — accept the **order's vendor owner JWT** in addition to service role, so the vendor app can fire it after `ready_for_pickup` without any secret.

## Orders — owner Obi (consumed by Tobi)

- `vendor_orders_queue` view — the owner's orders with customer name/phone, items summary, totals, ages, `accept_deadline_at` (`placed_at + orders.vendor_accept_timeout_minutes`), pickup code when ready, runner name/phone, issue flags.
- `vendor_order_detail` view — one order with items, events, runner, money.
- RPCs `vendor_respond_to_order(_order_id, _action text in ('accept','decline'), _reason) → jsonb` (`vendor_pending` → `vendor_accepted` | `cancelled_by_vendor` with full refund via the existing refund path; audit; in-app + push notification to the customer via `notification_log`), `vendor_advance_order(_order_id, _to order_status in ('preparing','ready_for_pickup')) → jsonb` (generates `pickup_code` on ready; audit), `vendor_report_issue(_order_id, _note) → jsonb` (marks disputed with vendor note).
- Realtime publication already includes `orders`, `order_events`.
- Cron (pg_cron): auto-decline `vendor_pending` older than the timeout (existing M2 job) — Obi ships it now; `billing_expire_due` nightly.

## Catalogue — owner Obi (consumed by Zara)

- RPCs `vendor_upsert_menu_item(_payload) → jsonb`, `vendor_set_menu_availability(_id, _available) → jsonb`, `vendor_delete_menu_item(_id) → void`, `vendor_upsert_inventory_item(_payload) → jsonb`, `vendor_adjust_stock(_id, _delta, _reason) → jsonb` (writes `inventory_events`), gated by `menu` / `inventory`; audit each.
- Storage bucket `vendor-media` (public read; owner writes `vendor-media/<vendor_id>/…`).
- Views `vendor_menu` (owner's items with stock), `vendor_ratings` (ratings ⋈ orders ⋈ customers, with tags).

## Money — owner Obi (consumed by Femi)

- Views `vendor_wallet_summary` (balance, pending payouts, this week's earnings, all-time), `vendor_wallet_ledger` (owner's `wallet_transactions` with signed amounts, order refs), `vendor_payouts` (owner's payouts with bank last4 and status).

## Seed additions (Obi)

Plans (3); subscriptions across vendors (5 active incl. 2 pro, 1 trialing, 1 past_due inside grace, 1 past_due beyond grace, 1 expired, 1 cancelled, rest none on platform pct); 1 billing override (custom 6%), 1 exempt; feature overrides (one vendor with `featured_listing` on, one with `payouts` off + note); KYC requirements (8) and states (9 approved, 1 submitted, 1 changes_requested, 1 not_started — the pending-review vendor); answers and placeholder file paths; attendance events for the last 14 days; vendor audit rows (open/close, login/logout, menu edits, payout requests); verified bank accounts for 8 vendors; subscription payments matching periods; in-app notifications for each vendor; `notification_log.read_at` on some. Demo vendor sign-in: Obi documents the deterministic dev OTP path in FINDINGS (the `send-sms` hook logs OTPs when Termii is unset; or a seeded password-less magic path) so `scripts/qa/vendor-login.mjs` can sign in `+2348010000011` (Chef Obinna's Grill owner).
