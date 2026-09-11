-- Obiora — corrections to 20260911000001_money_foundation.sql
-- ============================================================================
-- DELIBERATELY NOT IN supabase/migrations/. Read 07-REQUESTS.md
-- "[Obiora -> supervisor] corrections to 000001 need a home" before acting.
--
-- ALREADY APPLIED BY HAND to the linked project on 2026-09-11 and verified by
-- probe, so the shared database is correct today. This file exists so a rebuilt
-- environment gets the same result. Every statement is idempotent.
--
-- HOW TO APPLY IT. Move this file to
--   supabase/migrations/20260911000009_money_foundation_fixup.sql
-- and push — but ONLY once 20260911000008 has landed. Pushed earlier it takes a
-- version number above the rest of the build's queue and every later push needs
-- `--include-all`. That hazard is exactly why it is not sitting in
-- supabase/migrations/ waiting for somebody's `db push` to sweep it up.
--
-- ---------------------------------------------------------------------------
-- WHAT IT FIXES — two defects, one root cause and one wrong assumption.
--
-- 1. THE REVOKE NEVER NAMED service_role. 20260911000001 wrote
--
--      revoke all on public.platform_ledger from public, anon, authenticated;
--      grant select, delete on public.platform_ledger to service_role;
--
--    and its comment claims there is "no insert or update grant even for the
--    service role". That was wrong. Supabase ships `alter default privileges in
--    schema public grant all on tables to postgres, anon, authenticated,
--    service_role`, so the table was born with service_role=arwdDxtm and the
--    revoke above never touched it; the additive grant changed nothing. Probed:
--    a service-role POST to /rest/v1/platform_ledger returned 201. Same root
--    cause left anon with a grant on settlement_recon_results (harmless behind
--    RLS, but it should not have been there).
--
-- 2. A VIEW DOES NOT LAUNDER FUNCTION EXECUTE. admin_settlement_recon called
--    settle__components, which therefore had to be granted to `authenticated`
--    for an admin to read the view at all — and that made the breakdown
--    reachable by any party to an order, so a rider could read the vendor's net
--    on their own delivered trip out of a view named admin_*. Tested both ways:
--    revoking EXECUTE breaks the view for the admin too, on a security_invoker
--    view AND on a classic one. The fix is an admin-gated wrapper the invoker
--    may call, with the real function locked down behind it.
--
--    settle__components keeps its own party-or-admin guard, because settlement
--    itself calls it with the RIDER's auth.uid() — security definer changes the
--    database role, not the JWT.
-- ============================================================================

-- --- 1. grants ---------------------------------------------------------------

-- platform_ledger: admins read through RLS, the service role reads and may wipe
-- demo data for a reseed, and NOTHING may insert or update. Every row comes from
-- public.record_platform_ledger.
revoke all on public.platform_ledger from public, anon, authenticated, service_role;
grant select on public.platform_ledger to authenticated;
grant select, delete on public.platform_ledger to service_role;

-- settlement_recon_results: admins (through RLS) and the service role. anon has
-- no business here at all.
revoke all on public.settlement_recon_results from public, anon;
grant all on public.settlement_recon_results to authenticated, service_role;

-- --- 2. the admin-gated components wrapper -----------------------------------

create or replace function public.admin__settlement_components(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_jwt_role text;
  v_uid      uuid := auth.uid();
begin
  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;
  if not (v_uid is null or v_jwt_role = 'service_role' or public.has_role(v_uid, 'admin')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public.settle__components(_order_id);
end;
$fn$;

comment on function public.admin__settlement_components(uuid) is
  'Admin-gated wrapper over settle__components. Exists because a view does not launder function EXECUTE: admin_settlement_recon needs a function the invoker may call, and settle__components must stay unreachable from a browser.';

-- Same columns in the same order as 20260911000001 shipped, so `create or
-- replace view` is legal. Only the function call changes.
create or replace view public.admin_settlement_recon
with (security_invoker = true) as
  select
    o.id                                        as order_id,
    o.ref,
    o.type::text                                as order_type,
    o.vendor_id,
    o.runner_id,
    o.delivered_at,
    (c.j ->> 'total_kobo')::bigint              as total_kobo,
    (c.j ->> 'vendor_net_kobo')::bigint         as vendor_net_kobo,
    (c.j ->> 'runner_net_kobo')::bigint         as runner_net_kobo,
    (c.j ->> 'tip_kobo')::bigint                as tip_kobo,
    (c.j ->> 'platform_take_kobo')::bigint      as platform_take_kobo,
    (c.j ->> 'debt_recorded_kobo')::bigint      as debt_recorded_kobo,
    (c.j ->> 'goods_budget_kobo')::bigint       as goods_budget_kobo,
    (c.j ->> 'accounted_kobo')::bigint          as accounted_kobo,
    (c.j ->> 'drift_kobo')::bigint              as drift_kobo,
    (c.j ->> 'balanced')::boolean               as balanced,
    c.j                                         as components
  from public.orders o
  cross join lateral (select public.admin__settlement_components(o.id) as j) c
  where o.status = 'delivered';

revoke all on public.admin_settlement_recon from public, anon;
grant select on public.admin_settlement_recon to authenticated, service_role;

revoke all on function public.settle__components(uuid) from public, anon, authenticated;
grant execute on function public.settle__components(uuid) to service_role;

revoke all on function public.admin__settlement_components(uuid) from public, anon;
grant execute on function public.admin__settlement_components(uuid) to authenticated, service_role;
