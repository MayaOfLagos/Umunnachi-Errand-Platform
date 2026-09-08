# Report — Obi · Schema, RPCs, edge functions, seed (vendor build)

Branch: `vendor/obi` · Worktree: `C:\Users\DELL\errand_app-wt\obi` · Port: 3200 (no dev server needed)

## Status

**done — review** as of 07:50 (09-08) — batches 1–5 of 5 complete. Typecheck: green (root, 9/9) · Lint: n/a (no app code) · Last commit: `35a9567 [Obi] fix: re-time awaiting-vendor demo orders as the last write, not the first`. Hosted project `jglenjrdvnxnfelxxixr` has 20260908000001–000007 applied; types regenerated; demo data seeded via `pnpm db:seed:demo --reset`.

## What was built

- **`20260908000001_vendor_foundation.sql`** — pg_cron enabled; settings `market.eke_epoch_date`, `orders.auto_decline_enabled`; `vendors.preferences/logo_path/display_name`; `notification_log.read_at` (+ unread index); tables `vendor_audit_log`, `vendor_attendance_events` (RLS owner/admin read, no client writes); `market_day(date)`; helpers `vendor__resolve`, `vendor__audit` (ip/UA from `_meta` or request headers), `vendor__notify` (in_app + optional pending push row), `vendor__require_feature` + stubs `vendor_has_feature` / `vendor__feature_reason` (batch 2 makes them real), `vendor__pickup_code`, `vendor__lock_order`, `vendor__queue_row`; views `vendor_store`, `vendor_orders_queue`, `vendor_order_detail`, `vendor_dashboard_today`, `vendor_revenue_last_7_days`, `vendor_notifications`, `admin_vendor_audit_log`; RPCs `vendor_set_open`, `vendor_log_event`, `vendor_update_preferences`, `vendor_update_store`, `vendor_mark_notifications_read`, `vendor_respond_to_order`, `vendor_advance_order`, `vendor_report_issue`; `orders_auto_decline_stale()` + cron `orders-auto-decline-stale` (every minute); grants (`vendor__*` service-role only); realtime for `notification_log`, `vendor_attendance_events`, `vendors`.
- **`20260908000002_vendor_order_parties.sql`** — gated definer helpers `order_party(order_id, user_id)` and `order_payment_summary(order_id)` (+ internal `order__caller_is_party`); queue/detail views rebuilt on them (the invoker views were emptied by `profiles_self_read`); anon revoked from every vendor view.
- **`20260908000003_vendors_bank_details_private.sql`** (security, per main) — `vendor_bank_accounts` brought forward from batch 3; legacy `vendors.bank_*` copied in and nulled, trigger keeps them null; `vendors_owner_update` dropped.
- **`20260908000004_vendor_kyc_billing.sql`** (batch 2) — enums `kyc_status`, `sub_status`; settings `billing.*` (+ `billing.feature_keys`); tables `kyc_requirements` (8 seeded), `vendor_kyc` (backfilled: verified vendors = approved), `vendor_kyc_answers`, `subscription_plans` (free/starter/pro), `vendor_subscriptions`, `subscription_payments`, `vendor_billing_overrides`, `vendor_feature_overrides`; resolver `vendor_billing_resolve()` (effective status computed live), `vendor__entitlements` / `vendor_entitlements` / real `vendor_has_feature` + `vendor__feature_reason`; views `vendor_billing_state`, `vendor_subscription_history`, `admin_vendor_billing`, `admin_subscription_plans`, `vendor_kyc_progress`, `admin_kyc_queue`, `admin_kyc_answers`; RPCs `vendor_save_kyc_answer`, `vendor_submit_kyc`, `vendor_cancel_subscription`, `admin_upsert_kyc_requirement`, `admin_delete_kyc_requirement`, `admin_review_kyc`, `admin_upsert_plan`, `admin_set_plan_active`, `admin_set_vendor_billing_override`, `admin_set_vendor_subscription`, `admin_set_vendor_feature`, `admin_extend_subscription`; internal `billing_apply_payment`, `billing_expire_due` (cron `billing-expire-due` 00:05 UTC).
- **`20260908000005_vendor_catalog_money.sql`** (batch 3) — settings `payouts.min_amount_kobo`, `payouts.max_open_per_user`; columns `menu_items.image_path`, `inventory_items.image_path`, `payouts.bank_account_id`; buckets `vendor-media` (public) + `vendor-kyc` (private) with folder-scoped policies via `vendor_owns_folder(name)`; views `vendor_menu` (unified), `vendor_inventory_events`, `vendor_ratings`, `vendor_ratings_summary`, `vendor_wallet_summary`, `vendor_wallet_ledger`, `vendor_payouts`; RPCs `vendor_upsert_menu_item`, `vendor_set_menu_availability`, `vendor_delete_menu_item`, `vendor_upsert_inventory_item`, `vendor_adjust_stock`, `vendor_request_payout`, `vendor_cancel_payout`, `vendor_remove_bank_account`, `vendor_set_default_bank_account`; realtime for payouts/wallet_transactions/menu_items/inventory_items. Smoke 74/74 (catalogue CRUD both kinds, stock state machine incl. trigger, gating via admin override, money views reconcile with tables, payout request/reserve/cancel/return, bank-account rules, storage folder policies and mime lists, cross-vendor).
- **Edge Functions** (batch 4) — `_shared/{http,auth,paystack}.ts`; `bank-resolve`, `billing-checkout`, `billing-verify`, `paystack-webhook` (no JWT, signature-verified), `dispatch-order` (accepts the vendor owner's / admin's JWT), `send-sms` deployed; `20260908000006_billing_pending_payments.sql` (pending checkout rows completed by `billing_apply_payment`). All deployed; Paystack unset ⇒ `configured:false`. Smoke 27/27.
- **`.qa/vendor-credentials.json`** (git-ignored, in my worktree; main distributed it) — QA email identity on the Chef Obinna's Grill owner because phone logins are disabled on the project.

## Endpoints introduced or requested

| Kind  | Name | Status | Notes |
| ----- | ---- | ------ | ----- |
| table | vendor_audit_log, vendor_attendance_events, vendor_bank_accounts | implemented (000001, 000003) | |
| view  | vendor_store, vendor_orders_queue, vendor_order_detail, vendor_dashboard_today, vendor_revenue_last_7_days, vendor_notifications, admin_vendor_audit_log | implemented (000001/000002) | shapes in the contract |
| rpc   | vendor_set_open, vendor_log_event, vendor_update_preferences, vendor_update_store, vendor_mark_notifications_read, vendor_respond_to_order, vendor_advance_order, vendor_report_issue, market_day, order_party, order_payment_summary, vendor_has_feature (stub) | implemented | |
| cron  | orders-auto-decline-stale | implemented | `orders.auto_decline_enabled` switch |

## Screenshots

n/a — verification is the PostgREST smoke suite (`scratchpad/smoke-b1.mjs`): 75 checks as two seeded owners, the QA admin and anon — every view, every RPC happy path + validation errors, the order state machine (accept → preparing → ready with pickup code → disputed; decline with refund path), audit trails, notifications, cross-vendor isolation on every new table/view/RPC, admin acting on a vendor (`source: admin`), anon rejected, bank columns null for anon, owner PATCH on `vendors` → 0 rows.

## Actions exercised against seeded data

- Chef Obinna's Grill owner: stall closed/opened (attendance + audit rows), `auth.login` logged with ip/UA, preferences set/cleared, store tagline/min order changed and restored, two test orders driven through the RPCs then deleted.
- QA admin: closed and reopened Mama Ngozi Kitchen (`source: admin`, visible to the owner with `actor_role: admin`).
- Cron auto-declined the 2 seeded stale `vendor_pending` orders with refunds and notifications.

## Entitlements — expected vs actual (smoke-b2, 13 states, all pass)

| State | mode | status | lapsed | fee | on | off |
| --- | --- | --- | --- | --- | --- | --- |
| platform_pct (default) | platform_pct | none | false | 10 | orders, menu, inventory, wallet, payouts, ratings, notifications | branding, analytics, priority_dispatch, featured_listing (plan) |
| KYC not_started | platform_pct | none | false | 10 | — | everything (onboarding); an admin override on `orders` beats it |
| subscription, no plan, not required | subscription | none | false | 10 | Free-plan set | analytics, branding (plan) |
| starter active | subscription | active | false | 8 | + analytics | branding, priority_dispatch, featured_listing (plan) |
| pro trialing | subscription | trialing | false | 5 | all 11 | — |
| pro, period ended 1 d ago | subscription | past_due (in grace) | false | 5 | all 11 | — |
| pro, period ended 5 d ago | subscription | expired (effective) | true | 10 | core | branding, analytics, priority_dispatch, featured_listing (lapsed) |
| pro suspended | subscription | suspended | true | 10 | core | premium (lapsed) |
| after admin_extend_subscription +30 d | subscription | active | false | 5 | all | — |
| cancelled (immediate) | subscription | cancelled | true | 10 | core | premium (lapsed) |
| cancelled + subscription_required | subscription | cancelled | true | 10 | core | premium (lapsed) |
| exempt | exempt | — | false | 0 | all 11 | — (a feature override off still wins: reason admin) |
| custom_pct 6 | custom_pct | — | false | 6 | core | premium (plan) |

## Decisions I made alone (review these)

- Admins may call `vendor_set_open`, `vendor_update_preferences`, `vendor_update_store` with `_vendor_id`; the vendor log records them as `actor_role: admin`.
- `vendor_set_open` is idempotent (`changed:false`) rather than an error when already in the requested state.
- `revenue_today_kobo` = delivered-today subtotal (vendor's gross, not order total); `sales_today_kobo` = today's non-cancelled subtotal.
- `vendor_mark_notifications_read` writes no audit row.
- Market-day anchor is a setting (`market.eke_epoch_date`, default 2026-01-01 = Eke) — the owner should set a real Eke day once.
- Auto-decline goes live immediately with the setting-based kill switch (it removes the admin's seeded `vendor_slow` demo state within a minute).
- Batch numbering shifted: batch 2 is `20260908000004_vendor_kyc_billing.sql`; batch 3 will be `…000005`.
- Effective subscription status is computed live in the resolver; the nightly cron only materialises + notifies (so a lapse locks instantly without waiting for the job).
- `exempt` ⇒ fee 0; a plan's commission applies only while the subscription is in good standing (trialing/active/past_due); lapsed vendors fall back to the vendor/platform commission.
- Subscription mode with no plan and `subscription_required = false` ⇒ the Free-plan feature set (every key except `locked_features_when_lapsed`).
- `vendor_kyc` backfilled from `vendors.is_verified` so existing vendors are not locked with reason `onboarding`.
- KYC answers freeze while submitted and after approval; `admin_review_kyc` also sets `vendors.is_verified`.

## Known gaps / follow-ups

- Phone logins disabled on the project (product owner) — blocks the real OTP login; QA path is email+password.
- Admin actor names are null in the owner's view of `admin_vendor_audit_log` / `last_attendance.actor_name` (profiles RLS) — role is shown; fine for now.
- `vendor_orders_queue.issue = 'stuck_dispatch'` fires only when the dispatcher stalls; `dispatch-order` accepting the vendor JWT is batch 4.

## Notes for the supervisor

- Merge order: 000001 → 000002 → 000003 are already applied on the hosted DB; merging the branch is docs + types + SQL files only. Amara/Tobi should `git merge main` after for the generated types.

## Batch 5 — the seed (final)

A prior session (same branch, cut off by the account rate limit) had already written nearly all of this into `scripts/seed-demo.mjs` plus `20260908000007_billing_mode_follows_subscription.sql` as an uncommitted-looking WIP (it was in fact committed, `b8f8d3d`). I merged `main` (49da200 — Amara's design system + kit, now on the branch), ran `pnpm install` (lockfile had moved; vendor-pwa typecheck failed on missing modules until then), confirmed root typecheck green, then ran the seed twice.

**Migration 000007** (`20260908000007_billing_mode_follows_subscription.sql`, already applied on hosted): fixes `vendor_billing_resolve` so `mode = override.mode ?? 'subscription' when the vendor holds any subscription row ?? billing.default_mode` — previously a vendor who paid through `billing-checkout` still resolved to `platform_pct` (the default mode) and got none of their plan's features, because mode was decided before checking whether a subscription existed. Same signature/return shape, so no type or view changes needed.

**First run** (`--reset`) completed cleanly (exit 0) with every contract state present, but I caught a real bug when I verified immediately after: the two "awaiting vendor" demo orders (`E11122`/`E11123`) had already been auto-declined (`cancelled_by_vendor`, "Vendor did not accept in time") by the every-minute cron. Root cause: `NOW = Date.now()` is captured once at the top of the script, but a full run makes thousands of sequential REST calls (269 orders + full trails, ~900 wallet transactions, KYC, billing, attendance, ~680 vendor audit rows, notifications…) and took long enough end to end that `NOW-1min`/`NOW-2min` was already past the 5-minute `orders.vendor_accept_timeout_minutes` window by the time the script exited. Fixed (`35a9567`): the two orders are now re-timestamped against a **freshly captured** `Date.now()` as the literal last write in `main()`, with a defensive cleanup first (deletes the cron's refund `wallet_transactions` row, `vendor_declined|cancelled_by_vendor|refunded` order_events and `order_declined|order_auto_declined` notifications) in case the cron fired mid-run — so it self-heals regardless of how long the rest of the run took. Full write-up in `08-FINDINGS.md` (07:44 entry). Re-ran `--reset`; both orders came out `vendor_pending` with 138s/198s left on the accept clock at verification time.

### Seed counts (second, final run)

| Entity | Count | Notes |
| --- | --- | --- |
| demo users | 63 | 40 customers, 10 runners, 12 vendor owners, 1 demo admin |
| vendors | 12 | food/groceries/pharmacy/other across the 4 markets |
| orders | 269 | 204 delivered, 34 cancelled_by_customer, 14 cancelled_by_vendor, 4 cancelled_by_admin, 3 failed_no_runner, 2 disputed, **2 vendor_pending** (the awaiting-vendor pair), rest mid-flight live states |
| vendor_bank_accounts | 9 | **8 verified, 1 unverified** (demo vendor's legacy migrated account — the "verify this account" path) |
| vendor_kyc | 12 | **9 approved, 1 submitted, 1 changes_requested, 1 not_started** — matches the contract exactly |
| vendor_kyc_answers | 83 | placeholder file paths under `<vendor_id>/<key>/…` in `vendor-kyc` |
| vendor_subscriptions | 10 | 5 active (2 Pro, 3 Starter), 1 trialing, 1 past_due (in grace), 2 that resolve to `expired` (one raw past_due beyond grace, one raw expired), 1 cancelled |
| subscription_payments | 21 | matching every paid period |
| vendor_billing_overrides | 2 | 1 exempt (Eke Market Fresh), 1 custom_pct 6% (Nkwo Farm Produce) |
| vendor_feature_overrides | 2 | Iya Basira `featured_listing` on; Chidera `payouts` off with a note |
| vendor_attendance_events | 259 | 14 days, incl. an admin close on the suspended vendor |
| vendor_audit_log | 681 | logins/logouts, stall open/close, menu/inventory edits, payouts, bank verification, KYC, subscriptions, admin overrides |
| notification_log (vendor rows) | 74 | 65 with `read_at` set |
| wallets with drift | 2 | deliberate (+₦250 customer, −₦120 vendor) for `/wallet-recon` |

### Verification (against the final run)

- **QA password grant**: `POST /auth/v1/token?grant_type=password` with `.qa/vendor-credentials.json` returns 200; returned `user.id` matches `owner_id` in the file.
- **`vendor_entitlements()` per billing state** (spot-checked all 12 vendors via `admin_vendor_billing` ⋈ `vendor_entitlements(_vendor_id)`):
  - Pro active (Chef Obinna's Grill, Mama Ngozi Kitchen): fee 5%, all 11 features on, `reasons: {}`.
  - Starter active (Iya Basira, Mama Chika, Uche Suya): fee 8%, `branding`/`priority_dispatch`/`featured_listing` locked reason `plan`.
  - Pro trialing (Oyeagu Provisions): fee 5%, all on (trialing counts as good standing).
  - past_due in grace (Nkechi's Pot): `in_grace: true`, `lapsed: false`, still fee 8% and premium features on — the grace period is honoured.
  - past_due beyond grace / effectively expired (Chidera Pharmacy) and raw expired (Ozzuh HealthPlus): both `lapsed: true`, fall back to vendor/platform commission, premium features locked reason `lapsed`.
  - cancelled (Ikenna Gas): `lapsed: true`, **and** `onboarding_complete: false` (this vendor is also the `submitted`-KYC one) — reason `onboarding` wins over `lapsed` for every key, exactly per the rule order in the contract.
  - exempt (Eke Market Fresh): fee 0, all on.
  - custom_pct 6% (Nkwo Farm Produce): fee 6, but `onboarding_complete: false` (this is also the `not_started`/pending_review vendor) so every key is locked reason `onboarding` — the override sets the fee, not the gate.
- **`vendor_dashboard_today`** (demo vendor): `is_open: true`, `market_day: "Afọ"` (2026-09-08, matches the epoch formula), `pending_count: 2`, `active_count: 4`, `wallet_balance_kobo: 7,163,000`, `unread_notifications: 3`, `last_attendance` populated.
- **`vendor_orders_queue`**: both `vendor_pending` rows present post-seed with `accept_seconds_left` 138 and 198 (comfortably inside the 5-minute window at verification time).
- **KYC queue** (`admin_kyc_queue`): 9 `approved`, 1 `submitted` (Ikenna Gas), 1 `changes_requested` (Uche Suya, with the reviewer's note), 1 `not_started` (Nkwo Farm Produce) — matches `vendor_kyc` table counts exactly.
- **Wallet ledger reconciliation** (`admin_wallet_recon`): exactly 2 rows with `has_drift: true` (`+25,000` / `-12,000` kobo = the deliberate `+₦250`/`-₦120`), nothing else drifted.
- **`vendor_wallet_summary`** (demo vendor): `balance_kobo` 7,163,000, `earnings_all_time_kobo` 18,153,000, `paid_out_all_time_kobo` 10,990,000, `default_bank_account.verified: true` — view arithmetic is internally consistent (payouts already netted out, per the earlier payout-money-flow finding).

### Decisions made alone (batch 5)

- The demo vendor (Chef Obinna's Grill) is Pro/active/KYC-approved/all-unlocked so the QA harness sees every gated surface by default; a second vendor (Ikenna Gas) is deliberately both KYC-`submitted` and billing-`cancelled` so "onboarding beats lapsed" is demonstrable, not just documented.
- Kept the legacy migrated bank account on the demo vendor unverified (per the standing decision in the task brief) rather than "fixing" it, so the bank-verification nudge has something to point at.
- Re-timing the two live orders as the literal last write rather than moving them earlier in the script: simplest fix that doesn't disturb the order-children generation pipeline (items/events/dispatch are built generically for the full `orders` array before any of this could run), and it also self-heals if the cron wins the race on a slower run.

### Known gaps / follow-ups (batch 5)

- The re-timing fix reduces the risk window to "however long the last few summary queries take" (seconds) but doesn't make it mathematically impossible for the cron to win — if a run is ever slow enough that even those last queries cross a full minute boundary at exactly the wrong instant, the defensive cleanup runs but the timestamps would already be the same freshly-captured ones, so it is at worst a no-op, not a regression.
- Two seed `--reset` runs were needed (see above); `.qa/vendor-credentials.json` changed twice today. Final IDs/password are whatever is in that file right now on `main`'s distribution — treat any earlier copy as stale.
