# Obi — Schema, RPCs, edge functions, seed (vendor build)

Port 3200 (rarely needed) · Branch `vendor/obi` · Worktree `C:\Users\DELL\errand_app-wt\obi`

You are again the only writer of the database and the Edge Functions. Everything in [02-CONTRACT.md](../02-CONTRACT.md) is yours to implement; the page agents build against it. Ship in batches and announce each. Load `postgres-pro`, `sql-pro`, the Supabase plugin skill.

## Batches

**Batch 1 — foundation views + attendance/audit/preferences/store + orders (announce within ~60 min).** Migration `20260908000001_vendor_foundation.sql`: `vendor_audit_log`, `vendor_attendance_events`, `vendors.preferences/logo_path/display_name`, `notification_log.read_at`, RPCs `vendor_set_open`, `vendor_log_event`, `vendor_update_preferences` (feature check stubbed to true until batch 2 lands, then real), `vendor_update_store`, `vendor_mark_notifications_read`, `vendor_respond_to_order`, `vendor_advance_order`, `vendor_report_issue`; views `vendor_dashboard_today`, `vendor_notifications`, `vendor_orders_queue`, `vendor_order_detail`, `admin_vendor_audit_log`; the market-day function (`market_day(date) → text`, epoch documented in FINDINGS); cron auto-decline of stale `vendor_pending`. Push, types, typecheck, commit, log `@main MERGE: Obi v-batch 1`.

**Batch 2 — KYC + billing + features.** Migration `…000002_vendor_kyc_billing.sql`: all tables, enums, settings keys, RPCs, views in the contract's KYC and Billing sections, including `vendor_entitlements`, `vendor_has_feature`, `vendor_billing_state`, the admin RPCs, `billing_apply_payment` and `billing_expire_due` (execute revoked from anon/authenticated), cron for `billing_expire_due`. Then wire `vendor_update_preferences` to the real `branding` check. Announce `@main MERGE: Obi v-batch 2`.

**Batch 3 — catalogue + money + buckets.** Migration `…000003_vendor_catalog_money.sql`: catalogue RPCs/views, money views, `vendor_bank_accounts`, `vendor_request_payout`, `vendor_remove_bank_account`, storage buckets `vendor-media` (public read, owner write under `<vendor_id>/`) and `vendor-kyc` (private, owner write, admin read) with policies. Announce.

**Batch 4 — Edge Functions.** `bank-resolve`, `billing-checkout`, `billing-verify`, `paystack-webhook` (P1), and the `dispatch-order` change accepting the order's vendor-owner JWT. Secrets only from function env (`PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET`); each function has a truthful `{ configured: false }` path. Deploy what can be deployed; document what needs a secret set in the dashboard. Shared `_shared/` helpers for JWT verification and JSON responses.

**Batch 5 — seed.** Extend `scripts/seed-demo.mjs` per the contract's seed section, keeping `--reset` exact. Document the demo vendor sign-in path for the QA harness in FINDINGS (the deterministic dev OTP: with Termii unset the `send-sms` hook logs the code — confirm it is deployed or provide an equivalent; if impossible, seed a demo vendor owner with an email+password identity as well and tell Amara). Announce `@all SEED RESET` before running.

**Batch 6** — work `06-REQUESTS.md` addressed to you.

## Acceptance

Every contract item IMPLEMENTED with its migration; root typecheck green after each type regen; seed clean from `--reset`; `vendor_entitlements` verified for each seeded billing state (write the expected-vs-actual table in your report); RLS verified: a vendor owner cannot read another vendor's rows on any new table (test with two seeded owners through PostgREST); Edge Functions smoke-tested with a curl using a vendor JWT.
