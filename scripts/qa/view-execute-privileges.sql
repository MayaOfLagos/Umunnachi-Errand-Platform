-- A Postgres view does not launder function EXECUTE.
-- ============================================================================
-- This trap bit the money build FOUR times in one day — Obiora once, Uche
-- twice, Amaka once — and each time it shipped as "permission denied" for a
-- real user while every dry run stayed green.
--
-- Why it is invisible: a view granted to `authenticated` still executes the
-- functions in its definition as the CALLER on a security_invoker view, and
-- Obiora tested a classic view too and found the same. So a view built on a
-- `foo__internal()` that was correctly revoked from `authenticated` is
-- readable by nobody but a superuser. And `supabase db query --linked`
-- connects as a superuser, where every revoke is a no-op — so the dry run
-- that proves the arithmetic cannot see the lockout.
--
-- This check reads the catalogue rather than the caller, so it is correct even
-- from a superuser connection: `has_function_privilege` takes an explicit
-- role. Run it before any push that adds or changes a view.
--
--   npx supabase db query --linked --file scripts/qa/view-execute-privileges.sql
--
-- A row returned is a failure. No rows is a pass.
-- ============================================================================

with view_fn as (
  select distinct
    vc.relname                                   as view_name,
    vc.relkind                                   as view_kind,
    p.oid                                        as fn_oid,
    p.proname                                    as fn_name,
    pg_get_function_identity_arguments(p.oid)    as fn_args,
    p.prosecdef                                  as fn_is_definer
  from pg_depend      d
  join pg_rewrite     r  on r.oid  = d.objid
  join pg_class       vc on vc.oid = r.ev_class and vc.relkind in ('v', 'm')
  join pg_namespace   vn on vn.oid = vc.relnamespace and vn.nspname = 'public'
  join pg_proc        p  on p.oid  = d.refobjid and d.refclassid = 'pg_proc'::regclass
  join pg_namespace   pn on pn.oid = p.pronamespace and pn.nspname = 'public'
),
graded as (
  select
    v.*,
    coalesce((
      select bool_or(opt = 'security_invoker=true')
      from unnest(coalesce(vc.reloptions, '{}')) as opt
    ), false) as is_invoker,
    has_table_privilege('authenticated', vc.oid, 'SELECT')    as auth_can_select,
    has_function_privilege('authenticated', v.fn_oid, 'EXECUTE') as auth_can_execute,
    has_table_privilege('anon', vc.oid, 'SELECT')             as anon_can_select,
    has_function_privilege('anon', v.fn_oid, 'EXECUTE')       as anon_can_execute
  from view_fn v
  join pg_class vc on vc.relname = v.view_name
  join pg_namespace vn on vn.oid = vc.relnamespace and vn.nspname = 'public'
)
select
  view_name,
  case when is_invoker then 'security_invoker' else 'definer' end as view_kind,
  fn_name || '(' || fn_args || ')'                               as unreachable_function,
  case when fn_is_definer then 'security definer' else 'security invoker' end as function_kind,
  'authenticated may SELECT this view but may not EXECUTE this function, so every '
  || 'non-superuser read fails with permission denied'                       as problem
from graded
where auth_can_select
  and not auth_can_execute
order by view_name, fn_name;
