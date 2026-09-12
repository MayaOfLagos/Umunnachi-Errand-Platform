-- Which internal (double-underscore) functions can a browser actually call?
-- ============================================================================
-- Convention here: `foo__bar` means NOT FOR CLIENTS. That is a naming rule,
-- and a naming rule enforces nothing -- the grant does.
--
-- Two ways it goes wrong, both found by probing rather than reading:
--   1. `revoke ... from anon, authenticated` leaves Postgres's default PUBLIC
--      grant standing, so every signed-in user keeps EXECUTE. Found by Nneka
--      on her first role probe.
--   2. A view does not launder function EXECUTE, so a view over a correctly
--      revoked internal forces someone to open it back up. Bit this project
--      four times -- see view-execute-privileges.sql.
--
-- Neither is visible to `supabase db query`, which connects as a superuser
-- where every revoke is a no-op. This reads the CATALOGUE with an explicit
-- role instead, so it is correct from any connection.
--
--   npx supabase db query --linked --file scripts/qa/internal-function-grants.sql
--
-- Rows are not automatically failures. An admin- or self-gated `security
-- definer` wrapper is DELIBERATELY granted to `authenticated` -- that is the
-- sanctioned fix for the view/EXECUTE trap. Every row must either disappear
-- or be a wrapper that raises `forbidden` for the wrong caller. Anything
-- reachable by `anon` is a failure with no exceptions.
--
-- Known-good at 2026-09-12: admin__runner_billing_state,
-- admin__settlement_components, admin__setting_num -- all three guarded.
-- ============================================================================

select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as internal_function,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE')          as anon_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
where p.proname like '%\_\_%'
  and (has_function_privilege('authenticated', p.oid, 'EXECUTE')
       or has_function_privilege('anon', p.oid, 'EXECUTE'))
order by 1;
