-- Proves view-execute-privileges.sql actually detects the defect class.
-- ============================================================================
-- A check that returns no rows might be passing or might be broken, and the
-- two look identical. This plants the exact defect -- an internal function
-- revoked from `authenticated`, wrapped in a security_invoker view that IS
-- granted to `authenticated` -- inside a transaction, asserts the query finds
-- it, and rolls back.
--
--   npx supabase db query --linked --file scripts/qa/view-execute-privileges.selftest.sql
--
-- Expected: exactly one row, zz_probe_view / zz__probe_internal.
-- No rows means the checker is broken, not that the schema is clean.
-- ============================================================================

begin;
create function public.zz__probe_internal(_x uuid) returns int language sql stable as $$ select 1 $$;
revoke all on function public.zz__probe_internal(uuid) from public, anon, authenticated;
create view public.zz_probe_view with (security_invoker = true) as
  select public.zz__probe_internal('00000000-0000-0000-0000-000000000000'::uuid) as v;
grant select on public.zz_probe_view to authenticated;

select v.relname as view_name, p.proname as unreachable_function
from pg_depend d
join pg_rewrite r on r.oid = d.objid
join pg_class v on v.oid = r.ev_class and v.relkind in ('v','m')
join pg_namespace vn on vn.oid = v.relnamespace and vn.nspname = 'public'
join pg_proc p on p.oid = d.refobjid and d.refclassid = 'pg_proc'::regclass
join pg_namespace pn on pn.oid = p.pronamespace and pn.nspname = 'public'
where has_table_privilege('authenticated', v.oid, 'SELECT')
  and not has_function_privilege('authenticated', p.oid, 'EXECUTE');
rollback;
