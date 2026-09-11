-- Obiora — grant fixup for 20260911000001_money_foundation.sql
-- ============================================================================
-- DELIBERATELY NOT IN supabase/migrations/. Read 07-REQUESTS.md
-- "[Obiora -> supervisor] one-line grant fixup needs a home" before acting.
--
-- WHAT HAPPENED. 20260911000001 wrote:
--
--     revoke all on public.platform_ledger from public, anon, authenticated;
--     grant select on public.platform_ledger to authenticated;
--     grant select, delete on public.platform_ledger to service_role;
--
-- and its comment claims there is "no insert or update grant even for the
-- service role". That was wrong. Supabase ships
-- `alter default privileges in schema public grant all on tables to postgres,
-- anon, authenticated, service_role`, so the table was born with
-- service_role=arwdDxtm, and the revoke above never named service_role. The
-- additive `grant select, delete` changed nothing. Confirmed by probe: a
-- service-role POST to /rest/v1/platform_ledger returned 201.
--
-- Same root cause on settlement_recon_results, which was born with
-- anon=arwdDxtm. RLS (admin-only) meant anon could never read a row, but the
-- grant should not have been there.
--
-- STATUS. Already applied by hand to the linked project on 2026-09-11, so the
-- shared database is correct today and the probe now returns 403. This file
-- exists so a rebuilt environment gets the same result. Every statement is
-- idempotent, so replaying it is free.
--
-- HOW TO APPLY IT. Move this file to
--   supabase/migrations/20260911000009_money_foundation_grant_fixup.sql
-- and push — but ONLY once 20260911000008 has landed. Pushed earlier it takes
-- a version number above the rest of the build's queue and every later push
-- needs `--include-all`. That hazard is exactly why it is not sitting in
-- supabase/migrations/ waiting for somebody's `db push` to sweep it up.
-- ============================================================================

-- platform_ledger: admins read, the service role reads and may wipe demo data
-- for a reseed, and nothing anywhere may insert or update. Every row comes
-- from public.record_platform_ledger.
revoke all on public.platform_ledger from public, anon, authenticated, service_role;
grant select on public.platform_ledger to authenticated;
grant select, delete on public.platform_ledger to service_role;

-- settlement_recon_results: admins (through RLS) and the service role. anon
-- has no business here at all.
revoke all on public.settlement_recon_results from public, anon;
grant all on public.settlement_recon_results to authenticated, service_role;
