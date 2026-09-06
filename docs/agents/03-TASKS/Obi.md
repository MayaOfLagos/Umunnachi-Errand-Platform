# Obi — Schema & data

Port 3100 (you rarely need a dev server) · Branch `agent/obi` · Worktree `C:\Users\DELL\errand_app-wt\obi`

You are the **only** writer of the database: migrations, generated types, seed data, Edge Functions. Every other agent depends on you, so your first batch matters more than its polish. Ship views early, RPCs second, rich seed third. Load the `postgres-pro` and `sql-pro` skills and the Supabase plugin skill (`supabase-postgres-best-practices`).

## You own

`supabase/migrations/**` · `supabase/seed.sql` · `packages/db-types/**` · `scripts/seed-demo.mjs` · `supabase/functions/**` · the IMPLEMENTED status lines in `02-CONTRACT.md`.

You are the only agent allowed to run: `supabase db push`, `pnpm db:types`, `pnpm db:seed:demo [--reset]`, `supabase functions deploy`. Run them from **your worktree**; the CLI is linked to project `jglenjrdvnxnfelxxixr` (hosted, no Docker, `--linked` never `--local`). PostGIS lives in the `extensions` schema: `set local search_path = public, extensions;` at the top of any migration touching geography. Node is 20: scripts talk to Supabase with plain `fetch`, never `supabase-js`.

## Read first

`docs/DATA-MODEL.md`, every file in `supabase/migrations/`, `scripts/seed-demo.mjs`, `packages/db-types/src/database.ts` (skim), `docs/CONFIG.md`, `docs/agents/02-CONTRACT.md` (all domains).

## Order of work

### Batch 1 — list views + new tables (target: announce within 60–90 minutes)

Migration `20260907000001_admin_views_batch1.sql`:

- Views from the contract that back list pages: `admin_orders`, `admin_vendors`, `admin_menu_items`, `admin_runner_fleet`, `admin_customers`, `admin_users_roles`, `admin_payments`, `admin_payouts`, `admin_refunds`, `admin_wallet_recon`, `admin_referrals`, `admin_notifications`, `admin_audit_log`, `admin_settings_with_pending`, `admin_settings_history_view`. All `with (security_invoker = true)`. Where the contract is unsure of a column, pick the sane thing and write it in the contract.
- Tables: `categories`, `announcements`, `admin_settings_pending` with RLS (admin write via `has_role`; reads as specified).
- Realtime: `alter publication supabase_realtime add table orders, order_events, runner_offers, dispatch_events, runner_status;` (guard with a DO block that checks `pg_publication_tables`).
- Enum: propose `cancelled_by_admin` on `order_status` and `order_event_type`. Postgres cannot use a new enum value in the same transaction it was added, so add it in its **own** migration file (`…000000_enum_cancelled_by_admin.sql`) that runs before batch 1. Decide, do it, note it in the contract.
  Push, `pnpm db:types`, typecheck (`pnpm --filter @errand/admin-web typecheck` — page agents' local types must match yours, so publish exact columns in the contract), commit, log `@main MERGE: Obi batch 1 (views + tables)`.

### Batch 2 — detail views + all RPCs (next 90 minutes)

`20260907000002_admin_rpcs.sql`: `admin_order_items`, `admin_order_timeline`, `admin_dispatch_attempts`, `admin_dispatch_offers`, `admin_runner_trips`, then every `admin_*` RPC in the contract, following the conventions block exactly (role check, `search_path`, audit row, jsonb return). Wallet-touching RPCs write `wallet_transactions` and let the existing balance trigger do its job (check there is one; if not, write it). `admin_grant_role`/`admin_revoke_role` must refuse to remove the caller's own admin role. `admin_update_setting` implements dual approval as specified. Push, types, typecheck, commit, log `@main MERGE: Obi batch 2 (RPCs)`.

### Batch 3 — rich seed (next 90 minutes)

Extend `scripts/seed-demo.mjs` (keep it deterministic with the seeded PRNG, keep `--reset` exact: delete in FK order, then demo users by `user_metadata.demo === true`). Targets in the contract's Obi section. Every order must have a coherent event trail, and delivered orders must have wallet movements that reconcile (vendor credit minus commission, runner credit, customer debit) — the wallet-recon page will show drift otherwise, and one or two wallets **should** have deliberate drift so that page has something to catch (do it via a direct `wallets.balance` nudge, documented in the script). Log `@all SEED RESET in 5 minutes` before running `--reset`; page agents' dev servers read the same database.

### Batch 4 — requests and functions

Work `06-REQUESTS.md` addressed to you in arrival order. Check `supabase functions list`; if `dispatch-order` is not deployed, deploy it. Do **not** add pg_net calls with secrets in the DB — the re-dispatch path is a server action calling the function with the env key (Amara's `lib/edge.ts`).

## Acceptance

Every contract item marked IMPLEMENTED with its migration name · `pnpm typecheck` green at the root after your type regen · seed runs clean from `--reset` in one go and the dashboard, every list page, and wallet-recon show data · a note in your report on every place you deviated from the contract and why.
