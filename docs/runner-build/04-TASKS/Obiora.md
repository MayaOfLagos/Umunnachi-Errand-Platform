# Obiora — database, RPCs, views, seed

**Model: opus.** You are the foundation. Five people build on what you ship, so land things in the order below and announce each one in `06-LOG.md` the moment it is on your branch.

**You are the only writer** to `supabase/migrations/**`, `supabase/functions/**` and `scripts/seed-demo.mjs`. Nobody else touches the database.

Worktree: `C:\Users\DELL\errand_app-wt\obiora` · branch `runner/obiora` · port 3401

## Before you write anything

Read `20260908000001_vendor_foundation.sql` through `20260908000007_*.sql`. The vendor slice solved almost every problem you are about to hit — audited RPCs, raise codes, entitlements, payout reservation, KYC. **Mirror those patterns rather than inventing new ones.** Your migrations continue the sequence: `20260909000001_runner_foundation.sql` onwards.

Also read `docs/vendor-build/08-FINDINGS.md`. It is full of traps you would otherwise hit again.

## Order of work — announce each batch when it lands

**Batch 1 — status, location, offers.** This unblocks Ekene, who is the critical path.
`runner_set_status`, `runner_ping_location`, `runner_respond_to_offer`, and the views `runner_today`, `runner_pending_offers`, `runner_active_delivery`. Get this out first even if it means the rest waits.

**Batch 2 — the delivery loop.** `runner_confirm_pickup`, `runner_confirm_delivery`. This is the money path: delivery credits the runner's wallet (fee + tip) and the vendor's (total − commission), moves the order to `delivered`, writes `order_events`, and queues `notification_log` rows. It must be one transaction. Get the arithmetic right — reconcile a seeded wallet by hand before you call it done.

**Batch 3 — wallet and payouts.** `runner_wallet_summary`, `runner_wallet_ledger`, and the payout and bank-account RPCs. Mirror the vendor equivalents including the fund-reservation behaviour; Ifeanyi is waiting.

**Batch 4 — KYC and profile.** Add `subject` to `kyc_requirements` (default `'vendor'`, check `in ('vendor','runner')`), create `runner_kyc` and `runner_kyc_answers` mirroring the vendor tables, then `runner_save_kyc_answer`, `runner_submit_kyc`, `runner_update_profile`, `runner_update_preferences`, plus `admin_review_runner_kyc` and `admin_set_runner_status`. **Do not touch the shipped vendor KYC tables or RPCs.** Seed a sensible runner requirement set: NIN or voter card, rider's licence, vehicle photo, plate number, guarantor name and phone, bank acknowledgement, terms.

**Batch 5 — seed.** Per `03-CONTRACT.md` §5. This is not a footnote; the whole build is judged on whether every screen shows believable data.

## Things that will bite you

- **PostGIS lives in the `extensions` schema.** Any function touching geography needs `set search_path = public, extensions`.
- **`security_invoker` views over `profiles` come back empty** because of `profiles` RLS. Use a gated `security definer` helper for the join. This cost the last build hours.
- **Geography comes back as hex EWKB** over PostgREST. Return `lat`/`lng` as plain floats from your views; do not make the front end parse WKB.
- **Re-time the live offers as the literal last write of the seed**, with a cleanup pass. On the vendor build, demo orders were written first, aged past the accept window during the multi-minute run, and the auto-decline cron ate them before anyone could look.
- **`@supabase/supabase-js` ≥2.115 throws on Node 20**, which is what this machine runs. Seed scripts use plain `fetch` with the service-role key — follow the existing `scripts/seed-demo.mjs` pattern.
- **RLS policy cycles produce "infinite recursion".** If you see it, you have a policy referencing a table whose policy references back.
- Apply with `supabase db push --linked`, then `pnpm db:types`. Never `db reset` — this is the hosted project with the vendor demo data on it.

## Done means

Every RPC in `03-CONTRACT.md` §2–3 exists, is audited, and you have called it at least once and seen both the effect and the audit row. Every view returns real rows. The seed runs clean from scratch and the counts match §5. `pnpm -w typecheck` is 9/9 after `pnpm db:types`. Report at `docs/runner-build/reports/Obiora.md`.
