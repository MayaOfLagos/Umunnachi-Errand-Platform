# Build Plan — pages, APIs and endpoints

> **Status 2026-09-07:** the admin console is built end to end — every sidebar page, 32 admin views, 42 audited RPCs, five migrations, the dispatch function deployed, a rich deterministic seed, production build green. Delivered by the eight-agent parallel build documented in `docs/agents/`. The admin rows in §2d below are historical; the next milestone is the vendor PWA (`docs/VENDOR-DESIGN.md`), then the order loop in §3.

What to build, in what order, and why that order. Grounded in what is actually in the repo as of 2026-09-06, not in what the earlier specs hoped for. Read with [BACKEND-SPEC.md](./BACKEND-SPEC.md) (principles), [FLOWS.md](./FLOWS.md) (state machine), [ADMIN-SPEC.md](./ADMIN-SPEC.md) (admin pages) and [CONFIG.md](./CONFIG.md) (settings keys).

Legend: ✅ built · 🟡 partial · ⬜ not started · **P0** pilot cannot launch without it · **P1** pilot needs it within the first weeks · **P2** after pilot.

## 0. Where we are

| Layer               | State | Detail                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Schema              | ✅    | 33 tables across 14 migrations: identity/roles, geography (PostGIS in `extensions`), vendors + menu + inventory, runners + status + partitioned locations, orders + items + events, payments + intents + payouts, ratings/tips/referrals, admin settings + history + audit, dispatch events, notification log, push subscriptions, feature flags. RLS baseline on every table. |
| Views               | ✅    | 8 admin views, all `security_invoker`: `admin_dashboard_kpis`, `admin_orders_by_hour_today`, `admin_revenue_last_7_days`, `admin_recent_transactions`, `admin_recent_activity`, `admin_top_runners_today`, `admin_village_heatmap`, `admin_settings_public`.                                                                                                                   |
| SQL functions (RPC) | 🟡    | `has_role`, `vendors_ranked_for_user`, `find_dispatch_candidates`, `advance_order_to_runner_accepted`. Nothing yet for the vendor-side or runner-side transitions.                                                                                                                                                                                                             |
| Edge Functions      | 🟡    | `send-sms` (auth hook, live). `dispatch-order` (full loop written: candidates → offers → poll → advance → `dispatch_events`; **nothing triggers it yet** because no vendor can mark an order ready).                                                                                                                                                                           |
| Auth                | ✅    | Phone OTP for the three PWAs, email + password for admin, role-gated middleware.                                                                                                                                                                                                                                                                                               |
| Customer PWA        | 🟡    | 13 pages, mobile + desktop, **all on dummy data**.                                                                                                                                                                                                                                                                                                                             |
| Vendor PWA          | ⬜    | Auth shell only (`/login`, `/`, `/unauthorized`).                                                                                                                                                                                                                                                                                                                              |
| Runner PWA          | ⬜    | Auth shell only.                                                                                                                                                                                                                                                                                                                                                               |
| Admin               | 🟡    | Dashboard live on real views. Header (theme, notifications, user). `/orders`, `/vendors`, `/runners` are read-only lists with no filters, detail or actions. 18 nav entries have no page yet.                                                                                                                                                                                  |
| Seed                | ✅    | `supabase db push --include-seed` (villages, markets) + `pnpm db:seed:demo` (users, vendors, ~30 orders, transactions).                                                                                                                                                                                                                                                        |

The critical path is obvious from the table: **no order can exist end-to-end until a vendor can publish a menu and mark an order ready, and a runner can accept and deliver.** Everything in section 3 is ordered around closing that loop first.

## 1. API surface

### 1a. Where each kind of write lives

The backend spec's principle is "Postgres + RLS is the API". Applied strictly, that gives three tiers, and the tier decides the endpoint shape:

| Tier                    | Use it for                                                                                                                                               | Shape                                                                                                  | Auth                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| **Direct table access** | Simple reads and own-row writes                                                                                                                          | `supabase.from(...)` with RLS                                                                          | user JWT                                          |
| **SQL function (RPC)**  | Any state transition that touches only the database: order status changes, wallet movements, ratings                                                     | `supabase.rpc('name', args)` — `security definer`, checks `auth.uid()` itself, runs in one transaction | user JWT                                          |
| **Edge Function**       | Anything that touches an external service or must bypass RLS with side effects: payment providers, SMS/push/email, distance APIs, dispatch orchestration | `POST /functions/v1/<name>`, JSON in/out, `{ error, detail? }` envelope                                | user JWT, or service role for internal + webhooks |

**Proposed change to BACKEND-SPEC (needs a yes):** the spec lists `accept-offer`, `confirm-pickup`, `confirm-delivery`, `submit-rating` and `credit-referral` as Edge Functions. Each is a single database transaction with no external call, so they belong in tier 2 as RPCs. That is cheaper (no cold start on the hot dispatch path), atomic by construction, and matches the precedent already in the schema (`advance_order_to_runner_accepted`). Broadcasts still happen because Realtime is driven by Postgres CDC, not by the function. The `config` function is dropped too: clients read `admin_settings_public` directly. If agreed, this becomes ADR-13 in DECISIONS.md.

### 1b. Edge Function endpoints

| Endpoint                                 | Called by                                                                    | Does                                                                                                                                                                                                                                                                 | Status                  | Milestone              |
| ---------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------- |
| `POST /functions/v1/send-sms`            | Supabase Auth hook                                                           | Termii OTP delivery                                                                                                                                                                                                                                                  | ✅                      | —                      |
| `POST /functions/v1/dispatch-order`      | DB trigger on `orders` → `ready_for_pickup` (pg_net), or admin "re-dispatch" | Runner matching loop, offers, `dispatch_events`, `failed_no_runner` + refund                                                                                                                                                                                         | 🟡 written, untriggered | M2                     |
| `POST /functions/v1/pricing-quote`       | Customer cart/checkout, vendor PWA, diaspora                                 | Delivery fee from `admin_settings.pricing.*` + distance. **Start with PostGIS straight-line × road factor**, swap in Google Distance Matrix in M4; response shape must not change                                                                                    | ⬜ P0                   | M1                     |
| `POST /functions/v1/place-order`         | Customer checkout                                                            | Re-price cart against `menu_items`, apply minimums and fees, **wallet path**: debit + insert `orders`/`order_items`/`order_events` in one transaction (via an RPC it calls). **Card path**: create `payment_intents` row + Paystack init, return `authorization_url` | ⬜ P0                   | M2 (wallet), M3 (card) |
| `POST /functions/v1/paystack-webhook`    | Paystack                                                                     | Verify signature, `payment_events` append, `payment_intents` state machine, wallet credit or order confirm, idempotent by provider ref                                                                                                                               | ⬜ P0                   | M3                     |
| `POST /functions/v1/cancel-order`        | Customer, vendor, admin                                                      | Calls `cancel_order` RPC (transition + refund % by stage). For card-paid orders also raises a Paystack refund                                                                                                                                                        | ⬜ P0                   | M3                     |
| `POST /functions/v1/withdraw`            | Any PWA wallet page                                                          | KYC + rate-limit checks, Paystack Transfer, `payouts` row                                                                                                                                                                                                            | ⬜ P1                   | M3                     |
| `POST /functions/v1/weekly-payout`       | pg_cron Sundays 09:00 WAT                                                    | Aggregate vendor + runner earnings, Paystack Transfers, `payouts` rows                                                                                                                                                                                               | ⬜ P1                   | M3                     |
| `POST /functions/v1/send-notification`   | Database Webhook on `notification_log` INSERT                                | Fan-out per channel: Web Push (VAPID), Termii SMS/WhatsApp, Resend email. Updates `notification_log.status`                                                                                                                                                          | ⬜ P0                   | M4                     |
| `POST /functions/v1/stripe-webhook`      | Stripe                                                                       | Diaspora payment confirmation → `post-diaspora-order`                                                                                                                                                                                                                | ⬜ P1                   | M5                     |
| `POST /functions/v1/post-diaspora-order` | `stripe-webhook`                                                             | Recipient onboarding, FX snapshot, order insert, Igbo + English SMS                                                                                                                                                                                                  | ⬜ P1                   | M5                     |
| `POST /functions/v1/flutterwave-webhook` | Flutterwave                                                                  | Hot-backup provider, same contract as Paystack                                                                                                                                                                                                                       | ⬜ P2                   | post-pilot             |
| `POST /functions/v1/export-my-data`      | Profile page                                                                 | NDPR data export                                                                                                                                                                                                                                                     | ⬜ P2                   | post-pilot             |

Cross-cutting for every function: shared `_shared/` module for the service-role client, JSON helpers, signature verification, idempotency-key check against `audit_log` or a small `idempotency_keys` table, and Sentry capture. Build `_shared` with the first new function.

### 1c. SQL functions (RPC)

| Function                                                  | Called by                | Guards                                                               | Does                                                                                                                                                  | Status | Milestone |
| --------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | --------- |
| `has_role(_user_id, _role)`                               | middleware, policies     | —                                                                    | Role check                                                                                                                                            | ✅     | —         |
| `vendors_ranked_for_user(_user_id)`                       | customer home            | —                                                                    | Rating × distance × past orders × open-now                                                                                                            | ✅     | —         |
| `find_dispatch_candidates(...)`                           | `dispatch-order`         | service role                                                         | Nearby online runners, fresh location, no active order                                                                                                | ✅     | —         |
| `advance_order_to_runner_accepted(_order_id, _runner_id)` | `dispatch-order`         | service role                                                         | Winner assignment                                                                                                                                     | ✅     | —         |
| `vendor_respond_to_order(_order_id, _action)`             | Vendor PWA queue         | caller owns the vendor; order in `vendor_pending`                    | `accept` → `vendor_accepted`; `decline` → `cancelled_by_vendor` + full refund; writes `order_events`                                                  | ⬜ P0  | M2        |
| `vendor_advance_order(_order_id, _to)`                    | Vendor PWA               | owner; legal transition only                                         | `preparing`, `ready_for_pickup` (generates `pickup_code`). The `ready_for_pickup` UPDATE fires the dispatch trigger                                   | ⬜ P0  | M2        |
| `place_order_tx(payload jsonb)`                           | `place-order` fn         | service role                                                         | The transactional core of placing an order (re-price, wallet debit, inserts). Kept in SQL so the function body stays thin                             | ⬜ P0  | M2        |
| `respond_to_offer(_offer_id, _action)`                    | Runner PWA               | caller is `runner_offers.runner_id`; offer `pending` and not expired | `accept` → single-winner `UPDATE … WHERE status='pending'`, then `advance_order_to_runner_accepted`; `decline` → `declined`                           | ⬜ P0  | M2        |
| `confirm_pickup(_order_id, _code)`                        | Runner PWA               | caller is `orders.runner_id`; status `runner_accepted`               | Code check → `picked_up` → `en_route`                                                                                                                 | ⬜ P0  | M2        |
| `confirm_delivery(_order_id, _otp, _photo_path)`          | Runner PWA               | caller is runner; status `en_route`; diaspora → OTP must match       | → `delivered`; credits runner wallet (fee + tip), vendor wallet (total − commission); `order_events`; inserts `notification_log` rows for the fan-out | ⬜ P0  | M2        |
| `cancel_order(_order_id, _reason)`                        | `cancel-order` fn, admin | customer owns order, or admin                                        | Refund % by stage from `admin_settings.cancellation.*`, wallet refund for wallet-paid, status + event                                                 | ⬜ P0  | M3        |
| `submit_rating(_order_id, _stars, _tags, _tip_kobo)`      | Customer PWA             | customer owns order; `delivered`; one rating per order               | `ratings` + `tips` + wallet transfer; refresh vendor/runner aggregates                                                                                | ⬜ P1  | M4        |
| `set_runner_status(_status)`                              | Runner PWA               | caller is a runner                                                   | `online`/`offline`; refuses `offline` with an active order                                                                                            | ⬜ P0  | M2        |
| `admin_adjust_wallet(_user_id, _kobo, _reason)`           | Admin customers/runners  | admin                                                                | Manual credit/debit + `audit_log`                                                                                                                     | ⬜ P1  | M3        |
| `admin_update_setting(_key, _value)`                      | Admin settings           | admin; dual-approval keys go to pending                              | Writes value + `admin_settings_history` + `audit_log`                                                                                                 | ⬜ P1  | M4        |

Triggers, not endpoints: `orders` → `ready_for_pickup` calls `dispatch-order` via `pg_net`; `orders` → first `delivered` for an invitee credits the referral (`referral.*` settings); `admin_settings` UPDATE writes history; `wallet_transactions` INSERT maintains `wallets.balance`.

### 1d. Views still needed

| View                                                                                    | Backs                                        | Milestone |
| --------------------------------------------------------------------------------------- | -------------------------------------------- | --------- |
| `vendor_order_queue` (orders + items + customer name for the vendor's shops)            | Vendor PWA `/orders`                         | M2        |
| `runner_earnings_summary` (today / week / all-time per runner)                          | Runner PWA `/earnings`, admin runner profile | M2        |
| `admin_live_orders` (order row joined to customer, vendor, runner, village, issue flag) | Admin `/orders` table + Sheet                | M2        |
| `admin_dispatch_attempts` (`dispatch_events` + `runner_offers` per attempt)             | Admin `/dispatch`                            | M2        |
| `admin_runner_fleet` (runner + status + last location + active order)                   | Admin `/runners` table + map                 | M2        |
| `admin_payments`, `admin_payouts`, `admin_refunds`                                      | Money pages                                  | M3        |
| `admin_wallet_recon` (`sum(transactions)` vs `balance` per wallet)                      | `/wallet-recon`                              | M3        |
| `admin_customers` (orders count, LTV, last order)                                       | `/customers`                                 | M3        |

### 1e. Realtime

Postgres CDC needs the tables in the publication: `alter publication supabase_realtime add table orders, order_events, runner_offers, runner_status, runner_locations, notification_log;` — RLS applies to subscriptions, so each client only receives its own rows.

| Channel (filter)                                 | Subscriber                                  | Milestone |
| ------------------------------------------------ | ------------------------------------------- | --------- |
| `orders` / `order_events` where `id = :order_id` | Customer tracking page, vendor order detail | M2        |
| `runner_offers` where `runner_id = auth.uid()`   | Runner PWA offer card                       | M2        |
| `orders` where `vendor_id in (my vendors)`       | Vendor queue                                | M2        |
| `orders` (all) + `runner_status`                 | Admin live orders, runner fleet             | M2        |
| `runner_locations` where `order_id = :order_id`  | Customer live map, admin map                | M4        |
| `notification_log` where `user_id = auth.uid()`  | In-app notification bell on every surface   | M4        |

### 1f. Scheduled jobs (pg_cron)

| Job                                                                                     | Every            | Milestone |
| --------------------------------------------------------------------------------------- | ---------------- | --------- |
| Auto-cancel `vendor_pending` older than `orders.vendor_accept_timeout_minutes` (refund) | 30 s             | M2        |
| Expire `runner_offers` past `expires_at`                                                | 5 s              | M2        |
| Refresh recommendation ranks / `related_vendors`                                        | 15 min / nightly | M1 / M4   |
| Weekly payouts (calls `weekly-payout`)                                                  | Sun 09:00 WAT    | M3        |
| Reconcile `payment_intents` stuck in `pending` > 15 min                                 | 10 min           | M3        |
| Wallet reconciliation snapshot                                                          | daily            | M3        |
| Drop `runner_locations` partitions > 30 days                                            | nightly          | M4        |

### 1g. Storage buckets

| Bucket                                           | Writer          | Reader                             | Milestone |
| ------------------------------------------------ | --------------- | ---------------------------------- | --------- |
| `vendor-media` (menu + shop photos)              | vendor owner    | public                             | M1        |
| `proof-of-delivery`                              | assigned runner | order's customer, vendor, admin    | M2        |
| `errand-attachments` (Zipu m photo + voice note) | customer        | vendor/runner on that order, admin | M5        |
| `runner-documents` (licence, vehicle, bank)      | runner          | admin only                         | M4        |

## 2. Pages

### 2a. Customer PWA (`apps/customer-pwa`)

All 13 exist on dummy data; the work is wiring, not layout. "Reads" and "Calls" name the data source each page moves to.

| Route                         | Purpose                                                | Reads                                                              | Calls                                                 | Milestone                  |
| ----------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------- | -------------------------- |
| `/`                           | Home: recommended vendors, categories, diaspora toggle | `vendors_ranked_for_user`, `admin_settings_public`                 | —                                                     | M1                         |
| `/search`, `/category/[slug]` | Find vendors + items                                   | `vendors`, `menu_items`                                            | —                                                     | M1                         |
| `/vendor/[id]`                | Menu, add to cart                                      | `vendors`, `menu_items`, `inventory_items`                         | —                                                     | M1                         |
| `/cart`                       | Cart + fee estimate                                    | local cart store                                                   | `pricing-quote`                                       | M1                         |
| `/checkout`                   | Address, payment method, place                         | `wallets`, profile address                                         | `place-order`                                         | M2 (wallet), M3 (card)     |
| `/orders`                     | My orders                                              | `orders`                                                           | —                                                     | M2                         |
| `/orders/[id]`                | Tracking: timeline, runner card, cancel, rate          | `orders`, `order_events`, Realtime; map + `runner_locations` in M4 | `cancel-order`, `submit_rating`                       | M2 / M3 / M4               |
| `/wallet`                     | Balance, transactions, fund, withdraw                  | `wallets`, `wallet_transactions`                                   | Paystack Popup → webhook, `withdraw`                  | M3                         |
| `/profile`                    | Details, village, addresses, referral code, language   | `profiles`, `referral_codes`                                       | direct updates                                        | M1 (basic), M5 (referrals) |
| `/errand/new`                 | Zipu m custom errand                                   | —                                                                  | `place-order` with `custom_errand` type + attachments | M5                         |
| `/notifications`              | In-app inbox                                           | `notification_log`, Realtime                                       | mark-read update                                      | M4                         |
| `/login`                      | Phone OTP                                              | ✅                                                                 |                                                       | —                          |
| `/diaspora` (new)             | Recipient details, currency, Stripe checkout           | `villages`, FX                                                     | `post-diaspora-order` via Stripe                      | M5                         |

### 2b. Vendor PWA (`apps/vendor-pwa`) — build from scratch, Tailwind, drawer dialogs on mobile

| Route                 | Purpose                                                      | Reads                                              | Calls                                             | Milestone |
| --------------------- | ------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------- | --------- |
| `/`                   | Today: pending count, revenue, open/closed toggle, low stock | `vendor_order_queue`, `wallets`, `inventory_items` | update `vendors.status`                           | M1        |
| `/menu`, `/menu/[id]` | Menu CRUD: name, section, price, photo, availability         | `menu_items`                                       | direct insert/update, `vendor-media` upload       | M1        |
| `/inventory`          | Stock with local units (paint, custard, tuber…)              | `inventory_items`, `inventory_events`              | direct                                            | M1        |
| `/profile`            | Shop details, market, location pin, hours, bank details      | `vendors`, `markets`                               | direct                                            | M1        |
| `/orders`             | Queue with 5-min accept timer, active, history               | `vendor_order_queue`, Realtime                     | `vendor_respond_to_order`, `vendor_advance_order` | M2        |
| `/orders/[id]`        | Items, customer note, **pickup code display**, runner status | `orders`, `order_items`, `order_events`            | `vendor_advance_order`                            | M2        |
| `/wallet`             | Balance, payout history, withdraw                            | `wallets`, `wallet_transactions`, `payouts`        | `withdraw`                                        | M3        |
| `/ratings`            | Ratings + tags received                                      | `ratings`                                          | —                                                 | M4        |

### 2c. Runner PWA (`apps/runner-pwa`) — build from scratch, mobile-first

| Route            | Purpose                                                                                 | Reads                                                                | Calls                                                                        | Milestone |
| ---------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------- |
| `/`              | Online toggle, current offer (countdown drawer), active delivery card, today's earnings | `runner_status`, `runner_offers` Realtime, `runner_earnings_summary` | `set_runner_status`, `respond_to_offer`, location pings → `runner_locations` | M2        |
| `/delivery/[id]` | Active job: pickup nav link, code entry, delivered (+ diaspora OTP, photo)              | `orders`, `order_items`, vendor + customer contact                   | `confirm_pickup`, `confirm_delivery`, `proof-of-delivery` upload             | M2        |
| `/earnings`      | Today / week / all-time, payouts, withdraw                                              | `runner_earnings_summary`, `payouts`                                 | `withdraw`                                                                   | M3        |
| `/history`       | Completed trips with ratings                                                            | `orders`, `ratings`                                                  | —                                                                            | M3        |
| `/profile`       | Documents, vehicle, bank details                                                        | `runners`, `runner-documents`                                        | direct                                                                       | M4        |

Location pings are a client-side loop while `online` or on a job: `navigator.geolocation.watchPosition`, throttled to one insert per 8 s, stopped when `offline`.

### 2d. Admin (`apps/admin-web`) — shadcn

| Route                                                | State   | Work remaining                                                                                                                     | Milestone |
| ---------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `/`                                                  | ✅      | Realtime refresh of KPIs later                                                                                                     | M4        |
| `/orders`                                            | 🟡 list | Filters (status, type, village, range), `admin_live_orders`, row Sheet, actions (contact, force-cancel, dispute, refund), Realtime | M2        |
| `/orders/[id]`                                       | ⬜      | Timeline, parties, items, money breakdown, notes, actions; map in M4                                                               | M2        |
| `/dispatch`                                          | ⬜      | Attempts list + candidate detail from `admin_dispatch_attempts`; manual re-dispatch button                                         | M2        |
| `/runners`                                           | 🟡 list | `admin_runner_fleet`, filters, suspend / force-offline / role grant, map view in M4                                                | M2        |
| `/runners/[id]`                                      | ⬜      | Profile, trips, earnings, ratings, documents                                                                                       | M3        |
| `/vendors`                                           | 🟡 list | Filters, suspend / verify / commission                                                                                             | M1        |
| `/vendors/[id]`                                      | ⬜      | Info, menu + stock, orders, ratings, payouts                                                                                       | M1        |
| `/menu`, `/categories`                               | ⬜      | Cross-vendor menu moderation; category list + feature flags per category                                                           | M1        |
| `/orders-all`                                        | ⬜      | Historical orders with export                                                                                                      | M3        |
| `/customers`                                         | ⬜      | Directory, LTV, credit wallet, ban                                                                                                 | M3        |
| `/payments`, `/payouts`, `/refunds`, `/wallet-recon` | ⬜      | Money pages on the M3 views; approve/retry payouts; CSV export                                                                     | M3        |
| `/settings`, `/feature-flags`                        | ⬜      | Tabbed editor over `admin_settings` via `admin_update_setting`, dual approval, change history                                      | M4        |
| `/roles`                                             | ⬜      | Grant/revoke roles (`user_roles`) with audit                                                                                       | M4        |
| `/audit-log`                                         | ⬜      | Filterable `audit_log`                                                                                                             | M4        |
| `/notifications`                                     | ⬜      | `notification_log` audit ("did the SMS go out?")                                                                                   | M4        |
| `/referrals`                                         | ⬜      | Chain + fraud signals                                                                                                              | M5        |
| `/announcements`                                     | ⬜      | Markdown banner per audience (needs an `announcements` table)                                                                      | M5        |

## 3. Build order

Each milestone has an exit test you can run by hand with the seeded accounts. Nothing in a later milestone is needed to pass an earlier one.

### M1 — The catalog is real

Vendor PWA menu / inventory / profile / open toggle · customer home, search, vendor, cart on live tables · `pricing-quote` (straight-line) · admin vendors detail + menu/categories · `vendor-media` bucket.
**Exit:** a vendor signs in on their phone, adds a dish with a photo, opens the shop; a customer sees it ranked on home and gets a fee in the cart.

### M2 — One order, end to end, paid from wallet

`place-order` + `place_order_tx` (wallet path) · checkout wiring · vendor queue + `vendor_respond_to_order` / `vendor_advance_order` · dispatch trigger via pg_net · runner PWA home + delivery job + `set_runner_status`, `respond_to_offer`, `confirm_pickup`, `confirm_delivery` · location pings · customer tracking page on Realtime · admin live orders, order detail, dispatch monitor, runner fleet · cron: auto-cancel, expire offers · `proof-of-delivery` bucket.
**Exit:** seeded customer with a funded wallet orders from a seeded vendor; vendor accepts and marks ready; a runner who is online gets the offer, accepts, enters the pickup code, delivers; both wallets move; admin watched it happen live.

### M3 — Money in and out

`paystack-webhook` + wallet funding UI · card path in `place-order` · `cancel-order` + `cancel_order` · `withdraw` · `weekly-payout` + cron · reconciliation jobs · admin payments / payouts / refunds / wallet-recon / customers / orders-all · runner earnings + history.
**Exit:** a card top-up lands in the wallet via webhook, a cancelled order refunds the right percentage, a runner withdraws to a bank, Sunday payouts run, and wallet-recon shows zero drift.

### M4 — It feels alive and it's operable

`send-notification` + Database Webhook + push subscriptions on all surfaces · in-app notification inbox · `submit_rating` + tips · Google Maps on customer tracking and runner nav · live runner location channel · admin runner map · settings editor with dual approval · roles, audit log, notifications audit · Distance Matrix in `pricing-quote`.
**Exit:** a vendor's phone buzzes on a new order, the customer watches the bike move on a map, rates and tips, and an admin changes the per-km fee without a deploy.

### M5 — Signature features

Stripe + `stripe-webhook` + `post-diaspora-order` + diaspora UI + recipient SMS in Igbo and English + delivery OTP · Zipu m custom errands with attachments · referrals with the credit trigger and the admin fraud view · announcements · feature flags UI.
**Exit:** someone in London pays in GBP and a relative in Nkwelle receives the delivery by giving the runner a code from an SMS.

### The first three tickets

1. **Vendor PWA: menu, inventory, profile, open toggle.** Unblocks everything; no backend work needed beyond the `vendor-media` bucket and a `vendors.status` RLS check.
2. **`pricing-quote` + `place-order` (wallet path) + `place_order_tx`**, and wire `/cart` and `/checkout` to them. First Edge Function with the `_shared` module, so it sets the pattern.
3. **Vendor order queue RPCs + the dispatch trigger.** The moment `vendor_advance_order(..., 'ready_for_pickup')` fires `dispatch-order`, the engine that already exists starts doing work.

## 4. Conventions to hold across all of it

- **Money is integer kobo everywhere.** No floats in any endpoint, view, or client.
- **Every write carries an `idempotency_key`** (client-generated UUID). Functions return the original result on replay.
- **Every transition writes `order_events`** with `actor_id` and a `payload`. The admin timeline, the notifications bell, and the dispatch monitor all read from it.
- **Views for admin, RLS for users.** Admin pages never query base tables directly when a joined view can carry the shape; user-facing apps read their own rows through RLS.
- **Types regenerate on every migration**: `pnpm db:types`, commit the diff, typecheck before pushing.
- **PWAs stay on Tailwind v3 with drawers on mobile; admin stays on shadcn + Tailwind v4.** Plain English until the translation infra lands.
- **Secrets in env only.** Anything that is a key, token, password, or SMTP credential never touches `admin_settings`.
