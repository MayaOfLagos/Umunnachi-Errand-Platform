# Configuration Split — .env vs Admin Settings

Two config systems. They don't overlap. Getting this split right is a security requirement, not a preference.

## The rule

- **Sensitive secrets → `.env` / Supabase Vault** — API keys, SMTP creds, encryption keys, private keys. Never in the database. Never visible to any admin, ever.
- **Business tuning → `admin_settings` table** — fees, radii, timeouts, operating hours, feature flags. Editable by admins without redeploy. Changes take effect immediately.

## What lives in `.env`

**Local dev**: `.env.local` at monorepo root (git-ignored).
**Preview**: Vercel + Supabase env per branch.
**Production**: Vercel + Supabase Vault for edge functions.

| Variable                          | Owner         | Notes                                          |
| --------------------------------- | ------------- | ---------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`        | Supabase      | Public — safe in client bundles                |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`   | Supabase      | Public — RLS-gated                             |
| `SUPABASE_SERVICE_ROLE_KEY`       | Supabase      | **Server-only** — bypasses RLS                 |
| `PAYSTACK_SECRET_KEY`             | Paystack      | **Server-only** — Edge Function + webhook only |
| `PAYSTACK_PUBLIC_KEY`             | Paystack      | Public — Paystack Popup init                   |
| `FLUTTERWAVE_SECRET_KEY`          | Flutterwave   | **Server-only**                                |
| `FLUTTERWAVE_PUBLIC_KEY`          | Flutterwave   | Public                                         |
| `STRIPE_SECRET_KEY`               | Stripe        | **Server-only** — diaspora                     |
| `STRIPE_PUBLIC_KEY`               | Stripe        | Public                                         |
| `STRIPE_WEBHOOK_SECRET`           | Stripe        | Server-only — webhook signature                |
| `TERMII_API_KEY`                  | Termii        | Server-only                                    |
| `TERMII_SENDER_ID`                | Termii        | Server-only                                    |
| `SEND_SMS_HOOK_SECRET`            | our own       | Auth send-sms hook signature                   |
| `RESEND_API_KEY`                  | Resend        | Server-only                                    |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Google        | Restricted to our domains                      |
| `GOOGLE_MAPS_SERVER_KEY`          | Google        | For Distance Matrix from Edge Function         |
| `SENTRY_DSN`                      | Sentry        | Client + server                                |
| `NEXT_PUBLIC_POSTHOG_KEY`         | PostHog       | Public                                         |
| `NEXT_PUBLIC_POSTHOG_HOST`        | PostHog       | Public                                         |
| `VAPID_PUBLIC_KEY`                | our own       | Web Push — public                              |
| `VAPID_PRIVATE_KEY`               | our own       | Web Push — server only                         |
| `VAPID_SUBJECT`                   | our own       | `mailto:ops@errand.ng`                         |
| `UPSTASH_REDIS_URL`               | Upstash       | Rate limiting                                  |
| `UPSTASH_REDIS_TOKEN`             | Upstash       | Rate limiting                                  |
| `SLACK_WEBHOOK_OPS`               | Slack         | Ops incident alerts                            |
| `SMTP_HOST`                       | SMTP provider | If we self-send instead of Resend              |
| `SMTP_USER`                       | SMTP provider |                                                |
| `SMTP_PASS`                       | SMTP provider |                                                |
| `SMTP_FROM`                       | our own       | `noreply@errand.ng`                            |
| `WISE_API_TOKEN`                  | Wise          | Daily FX rate for diaspora                     |
| `INTERNAL_ADMIN_BOOTSTRAP_PHONE`  | our own       | First-time admin grant (dev only)              |

## What lives in `admin_settings`

One row per key. Value is `jsonb` so we can hold scalars, objects, arrays. Every change writes to `admin_settings_history` (append-only audit).

```sql
CREATE TABLE public.admin_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_by  uuid references public.profiles(id),
  updated_at  timestamptz not null default now()
);
```

### Pricing

| Key                                      | Type   | Default                                       | Description                                                                                                                 |
| ---------------------------------------- | ------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pricing.base_delivery_fee_kobo`         | int    | 60000                                         | ₦600 flat base fee                                                                                                          |
| `pricing.per_km_kobo`                    | int    | 15000                                         | ₦150 per km                                                                                                                 |
| `pricing.min_delivery_fee_kobo`          | int    | 60000                                         | Never lower than this                                                                                                       |
| `pricing.max_delivery_fee_kobo`          | int    | 350000                                        | Cap at ₦3500                                                                                                                |
| `pricing.service_fee_pct`                | number | 2.5                                           | Percentage on order total                                                                                                   |
| `pricing.service_fee_max_kobo`           | int    | 30000                                         | Cap service fee at ₦300                                                                                                     |
| `pricing.night_multiplier`               | number | 1.3                                           | 22:00 → 06:00 uplift                                                                                                        |
| `pricing.rain_multiplier`                | number | 1.15                                          | Uplift applied while `pricing.rain_active` is on                                                                            |
| `pricing.rain_active`                    | bool   | false                                         | The manual weather switch. There is no weather feed — somebody turns it on when it rains                                    |
| `pricing.surge_zones`                    | object | `{}`                                          | `{ "Ozzuh": 1.5, ... }` — per-village multipliers                                                                           |
| `pricing.min_order_kobo.food`            | int    | 100000                                        | Category-specific minimums                                                                                                  |
| `pricing.min_order_kobo.groceries`       | int    | 200000                                        |                                                                                                                             |
| `pricing.min_order_kobo.pharmacy`        | int    | 100000                                        |                                                                                                                             |
| `pricing.vendor_commission_pct`          | number | 10.0                                          | Platform take from vendor payouts                                                                                           |
| `pricing.min_order_rule`                 | text   | `stricter`                                    | Which basket minimum applies: the higher of the stall's and its category's, or the stall's alone (owner answer F21)         |
| `pricing.road_distance_factor`           | number | 1.0                                           | What the measured straight-line distance is multiplied by before the per-km charge. 1.0 charges the straight line (F23)     |
| `pricing.commission_on_boost`            | bool   | false                                         | Whether commission is charged on the part of a rider's fee Errand itself is paying. Off: the boost reaches them whole (F20) |
| `pricing.vendor_activation_fee_kobo`     | int    | 0                                             | What a stall pays to be listed. ₦0, stated in writing rather than implied (owner answer F24)                                |
| `pricing.publish_commission`             | text   | `applicants`                                  | Who may see the standard vendor commission: applicants and signed-in stalls, everybody, or nobody (owner answer F25)        |
| `pricing.custom_errand_service_fee_kobo` | int    | 50000                                         | Flat ₦500 on Zipu m                                                                                                         |
| `pricing.market_day_multipliers`         | object | `{"Eke":1.0,"Orie":1.0,"Afọ":1.0,"Nkwọ":1.0}` | Per-market-day uplift, keyed by `market_day()`. 1.0 everywhere means no effect                                              |
| `pricing.runner_fee_pct_of_delivery`     | number | 100                                           | The runner's share of the customer's delivery fee. 100 means they are paid exactly what was charged. Clamped to 0–100       |

Every one of these is read by **`public.quote_order_pricing`**, and only by it. The fee is
`clamp(round((base + round(km × per_km)) × night × surge × rain × market_day), min, max)` — the
multipliers are combined and rounded **once**. The night window comes from `hours.night_surge_start`
/ `hours.night_surge_end` in `hours.timezone`, not from the description of `pricing.night_multiplier`.

### Payments

| Key                       | Type | Default | Public | Description                                                                                                       |
| ------------------------- | ---- | ------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `payments.wallet_enabled` | bool | `true`  | yes    | Whether a customer may pay for an order from their Errand wallet                                                  |
| `payments.card_enabled`   | bool | `true`  | yes    | Whether card and bank transfer are offered — and, because a top-up is a card payment, whether wallet top-ups work |
| `payments.min_topup_kobo` | int  | `50000` | yes    | The smallest wallet top-up Errand accepts (₦500)                                                                  |
| `orders.tip_default_kobo` | int  | `0`     | yes    | Default tip preselected at checkout (in kobo). 0 = nothing preselected (owner answer F45)                         |

Read through **`public.pay__config`** and surfaced to the customer app by
**`public.customer_payment_config`**, which adds the caller's own balance. Both
are enforced server-side inside `order__take_payment` and
`customer_start_topup`, so a client that sends the payload by hand is refused
the same way the UI is.

**Cash on delivery is not here.** It is `runner.cash_enabled` on the Runner tab,
ships `false`, needs two admins to change, and a trigger on `orders` refuses a
cash order while it is off from every path including the service role. Checkout
reads it and renders nothing for cash when it is false — not a greyed-out
option, nothing at all.

### Refunds & wallet

Owner decisions D1 (F5) and D4 (F9), 2026-09-19. Errand holds the customer's
payment and issues the refund itself, so a refund is Errand credit and arrives
instantly; and every endpoint that moves wallet money is rate limited.

| Key                                       | Type | Default  | Public | Description                                                                                   |
| ----------------------------------------- | ---- | -------- | ------ | --------------------------------------------------------------------------------------------- |
| `refunds.destination`                     | text | `wallet` | no     | `wallet` or `source` — what the admin dialogs propose. Nothing ever reverses a card by itself |
| `refunds.deduction_kobo`                  | int  | `0`      | no     | A flat fee kept out of every refund. At 0 no amount on any order moves                        |
| `wallet.customer_withdrawals_enabled`     | bool | `false`  | yes    | Permanently off (D2/F7). A customer wallet is spend-only                                      |
| `wallet.topup_window_minutes`             | int  | `10`     | yes    | The window the two top-up limits are measured over. Empty turns both off                      |
| `wallet.topup_max_per_window`             | int  | `5`      | yes    | Top-ups one customer may start in the window. Empty = no limit                                |
| `wallet.topup_max_amount_per_window_kobo` | int  | empty    | yes    | Ceiling on the total topped up in the window. Empty = no ceiling                              |
| `wallet.spend_window_minutes`             | int  | empty    | yes    | The same for wallet payments at checkout. Empty = both spend limits off                       |
| `wallet.spend_max_per_window`             | int  | empty    | yes    | Wallet payments one customer may make in the window. Empty = no limit                         |
| `wallet.spend_max_amount_per_window_kobo` | int  | empty    | yes    | Ceiling on the total spent from a wallet in the window. Empty = no ceiling                    |

The deduction is taken in **`public.admin__refund_to_wallet`**, the one funnel
every refund path runs through, and what is kept gets its own `refund_deduction`
row on the platform ledger. `vendor_reject_order`, `vendor_respond_to_order` and
`orders_auto_decline_stale` pass `{"deduct": false}`: the stall said no, so the
customer pays no penalty.

The limits are enforced in **`public.wallet__rate_check`**, called by
`customer_start_topup` (and therefore by `payments-checkout`) and by
`pay__wallet_move` for a wallet spend — both after their own replay check, so a
retry of an attempt already made never trips a limit. The refusal is
`wallet_rate_limited`, with the window and when it frees up in DETAIL as JSON
and a sentence in HINT.

**Pushing money back to a card** is `public.admin_refund_to_source`, admin only,
called by nothing. Not by dispatch, not by a cancel, not by cron, and not by the
service key.

### Dispatch

| Key                                    | Type  | Default     | Description                                                                                                                                                    |
| -------------------------------------- | ----- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dispatch.radius_expansion_km`         | array | `[3, 5, 8]` | Search radius per attempt                                                                                                                                      |
| `dispatch.max_attempts`                | int   | 3           | Total dispatch attempts before failure                                                                                                                         |
| `dispatch.candidates_per_attempt`      | int   | 5           | Runners to try per attempt                                                                                                                                     |
| `dispatch.offer_ttl_seconds`           | int   | 15          | How long a runner has to accept                                                                                                                                |
| `dispatch.location_freshness_seconds`  | int   | 90          | Runner ping must be newer than this                                                                                                                            |
| `dispatch.parallel_offers`             | bool  | false       | Top-N in parallel (post-MVP)                                                                                                                                   |
| `dispatch.priority_head_start_seconds` | int   | 0           | Vendor Pro's priority dispatch: seconds a non-Pro stall's order waits before its first offer, only while a Pro stall is waiting for a rider (owner answer F55) |
| `dispatch.surge_head_start_seconds`    | int   | 0           | Runner Pro's surge access: seconds a rider without it waits before a surge or market-day trip reaches them (owner answer F55)                                  |

### Timings

| Key                                    | Type | Default | Description                                                                                                                                                               |
| -------------------------------------- | ---- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orders.vendor_accept_timeout_minutes` | int  | 5       | Auto-cancel unaccepted orders                                                                                                                                             |
| `orders.ready_pickup_timeout_minutes`  | int  | 30      | Escalate to admin if no pickup                                                                                                                                            |
| `orders.max_active_per_customer`       | int  | 3       | Concurrent orders limit                                                                                                                                                   |
| `orders.unpaid_expiry_minutes`         | int  | 30      | Cancel an unpaid order after this long; empty means never. The clock runs from the last payment attempt, and an order with money on it is never touched (owner answer F8) |

### Cancellation policy

| Key                                        | Type | Default | Description |
| ------------------------------------------ | ---- | ------- | ----------- |
| `cancellation.refund_pct.created`          | int  | 100     |             |
| `cancellation.refund_pct.vendor_pending`   | int  | 100     |             |
| `cancellation.refund_pct.vendor_accepted`  | int  | 50      |             |
| `cancellation.refund_pct.preparing`        | int  | 50      |             |
| `cancellation.refund_pct.ready_for_pickup` | int  | 20      |             |
| `cancellation.refund_pct.picked_up`        | int  | 0       |             |

### Referrals + growth

| Key                                   | Type | Default | Description                  |
| ------------------------------------- | ---- | ------- | ---------------------------- |
| `referral.reward_referrer_kobo`       | int  | 50000   | ₦500 for the referrer        |
| `referral.reward_invitee_kobo`        | int  | 50000   | ₦500 for the invitee         |
| `referral.min_order_kobo`             | int  | 100000  | Min invitee order to qualify |
| `referral.max_earnings_per_user_kobo` | int  | 5000000 | Anti-fraud cap (₦50k)        |

### Recommendation engine

| Key                             | Type   | Default | Description                           |
| ------------------------------- | ------ | ------- | ------------------------------------- |
| `recs.weights.rating`           | number | 1.0     | Weight on vendor rating               |
| `recs.weights.distance`         | number | 1.0     | Weight on inverse distance            |
| `recs.weights.past_orders`      | number | 0.1     | Boost per past order with this vendor |
| `recs.weights.open_now`         | number | 3.3     | Multiplier when vendor is open        |
| `recs.refresh_interval_minutes` | int    | 15      | Materialized view refresh cadence     |

### Operating hours

| Key                            | Type   | Default        | Description                                                                                                     |
| ------------------------------ | ------ | -------------- | --------------------------------------------------------------------------------------------------------------- |
| `hours.platform_open`          | time   | `06:00`        | Displayed on customer and marketing sites; not enforced unless `hours.enforce_platform_hours` is on             |
| `hours.platform_close`         | time   | `23:00`        | Displayed on customer and marketing sites; not enforced unless `hours.enforce_platform_hours` is on             |
| `hours.enforce_platform_hours` | bool   | `false`        | Whether orders are refused outside platform opening and closing hours. Off by default (owner answer F38)        |
| `hours.night_surge_start`      | time   | `22:00`        | The one night window starts here: `pricing.night_multiplier` applies until `night_surge_end`, wrapping midnight |
| `hours.night_surge_end`        | time   | `06:00`        | The one night window ends here                                                                                  |
| `hours.timezone`               | string | `Africa/Lagos` | Reference timezone                                                                                              |

### Contact + support

| Key                    | Type   | Default               | Description                                                                                      |
| ---------------------- | ------ | --------------------- | ------------------------------------------------------------------------------------------------ |
| `support.phone`        | string | `+2348012345678`      | Displayed to customers. **Still the demo number** — owner action, see `OWNER-DECISIONS.md`       |
| `support.runner_phone` | string | empty                 | Dedicated phone for riders. Empty means riders call the shared support phone (owner answer F30)  |
| `support.open`         | time   | empty                 | HH:MM when phone support opens in platform timezone. Empty means always open (owner answer F30)  |
| `support.close`        | time   | empty                 | HH:MM when phone support closes in platform timezone. Empty means always open (owner answer F30) |
| `support.whatsapp`     | string | `+2348012345678`      | Support WhatsApp deeplink. Still the demo number                                                 |
| `support.hours`        | string | `Mon–Sun 07:00–22:00` | Display copy                                                                                     |
| `support.email`        | string | `support@errand.ng`   | The three support pages' email. A **sample** until the domain is bought; empty hides the link    |
| `admin.support_email`  | string | `ops@errand.ng`       | Admin sidebar → Support. Private, sample until the domain is bought; empty hides the link        |
| `admin.feedback_email` | string | `feedback@errand.ng`  | Admin sidebar → Feedback. Private, sample until the domain is bought; empty hides the link       |
| `brand.name`           | string | `Errand`              | Displayed everywhere                                                                             |
| `brand.tagline`        | string | `Errands, done.`      | Marketing tagline                                                                                |

`scripts/ops/set-domain.mjs <domain>` moves the three addresses and
`payments.fallback_email_domain` to the real domain in one command.

### Platform & catalogue

| Key                             | Type | Default | Description                                                                                                       |
| ------------------------------- | ---- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `catalogue.track_stock`         | bool | `false` | When true, item stock is decremented at checkout and restored on cancel/refund. Off by default (owner answer F39) |
| `onboarding.self_serve_enabled` | bool | `false` | When true, stall onboarding form is open to anyone; off by default, applicants contact ops (owner answer F40)     |

### Market days

| Key                             | Type   | Default             | Description                                                                                     |
| ------------------------------- | ------ | ------------------- | ----------------------------------------------------------------------------------------------- |
| `market.eke_epoch_date`         | date   | `2026-09-09`        | The date the four-day Igbo week counts from. Confirmed by the owner on 2026-09-19               |
| `market.eke_epoch_confirmed_by` | string | `Owner, 2026-09-19` | Who checked it with the market. Empty puts the date back in the admin's "Needs the owner" panel |

### Feature flags

| Key                          | Type | Default | Description            |
| ---------------------------- | ---- | ------- | ---------------------- |
| `features.diaspora_mode`     | bool | true    | Master toggle          |
| `features.custom_errands`    | bool | true    | Zipu m availability    |
| `features.pharmacy_category` | bool | true    | Hide category if false |
| `features.fuel_category`     | bool | false   | Coming soon flag       |
| `features.parcels_category`  | bool | false   | Coming soon flag       |

## Access control

### Who can read `admin_settings`

- Any authenticated user, on **specific whitelisted keys only** (via `admin_settings_public` view, where `is_public = true`):
  - `pricing.*` (customers need to know fees)
  - `hours.*` (customers need to know if we're open)
  - `support.*` (contact info, rider line, support hours)
  - `brand.*`
  - `features.*` (drives client-side feature flags)
  - `payments.*`, `orders.tip_*`, `catalogue.*`, `onboarding.*`
- Admins can read everything.

### Who can write

- Only `admin` role via the admin panel.
- Some sensitive keys (commission %, referral rewards) require **two-admin approval** — flag in `admin_settings.requires_dual_approval boolean`.

RLS policies enforce this.

## Runtime access patterns

### From Edge Functions (server-side)

```ts
import { createAdminClient } from '@errand/api-client/admin';
const sb = createAdminClient();
const { data } = await sb
  .from('admin_settings')
  .select('value')
  .eq('key', 'pricing.per_km_kobo')
  .single();
const perKm = data?.value as number;
```

### From the client (browser)

Client hits the public view once on load, caches in Zustand:

```ts
const { data } = await supabase.from('admin_settings_public').select('key, value');
// Hydrates a client-side settings store; components read via a hook
```

Or dedicated tiny Edge Function `GET /functions/v1/config` returns the whole public snapshot in one shot (cached at CDN edge for 60s).

## Migration + change flow

1. Admin edits a setting in the panel.
2. UPDATE to `admin_settings` triggers `admin_settings_history` insert with before/after values.
3. If `requires_dual_approval`: change goes to `admin_settings_pending`. A second admin approves → move to live.
4. Realtime broadcast on `admin-settings-changed` → open admin sessions see updated values immediately.
5. Client apps: next `/functions/v1/config` fetch picks up change (max 60s CDN cache).

## Never do this

- ❌ Store any secret (API key, SMTP password, private key) in `admin_settings`
- ❌ Expose the service-role key in a client-facing setting
- ❌ Let a non-admin update `pricing.vendor_commission_pct`
- ❌ Change `dispatch.offer_ttl_seconds` above 30s without a load test — you'll pile up expired offers
- ❌ Add a new setting without documenting it here + writing a migration for its default
