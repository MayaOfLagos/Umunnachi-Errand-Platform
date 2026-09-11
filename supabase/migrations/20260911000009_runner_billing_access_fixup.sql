-- Money build: two access defects in 20260911000004, found by role-switch probe.
-- ============================================================================
-- Both were invisible to every test I ran before pushing, for the same reason:
-- the Management API connects as a superuser, so `revoke` does nothing to it and
-- `has_role(auth.uid(), 'admin')` reads `auth.uid() is null` and takes the
-- internal branch. A migration proved correct that way is proved correct for
-- exactly one caller, and it is the caller nobody in production ever is.
--
-- Uche found them with a grant probe; the coordinator confirmed both. Neither is
-- a data leak — both are the safe failure, a lockout — but between them they
-- make the runner plan screen and the admin's view of a rider's billing
-- unbuildable, and Kelechi is waiting on them.
--
--   1. `runner__whose` locked every admin out. It resolved the CALLER as a rider
--      before it looked at whether the caller was an admin naming somebody, so
--      `runner__resolve()` raised `no_runner` first and the admin branch below
--      was unreachable for any admin who is not also a rider — which is all of
--      them. `runner_entitlements`, `runner_has_feature` and `runner_plan_state`
--      therefore answered `no_runner` to every admin in the system.
--
--   2. `runner_billing_state` was unreadable by anyone who is not a superuser.
--      It is a `security_invoker` view over `runner__billing_state(uuid)`, which
--      `000004` revokes from `authenticated` — and a Postgres view does not
--      launder function EXECUTE. Obiora proved that on both view kinds and wrote
--      it up in `08-FINDINGS.md`; this is its third instance in this build, after
--      his `admin_settlement_recon` and Uche's two.
--
-- The fix for (2) is Obiora's settled shape, with one difference that matters.
-- His wrapper is admin-only, because `admin_settlement_recon` is an admin
-- surface. This view is not: a rider reads their own row through it. So the
-- function the view calls has to be **self-or-admin**, and it has to enforce that
-- itself rather than leaning on the view's `where` — a `where` clause protects
-- the view, not a direct call to the function, and anything granted to
-- `authenticated` will be called directly sooner or later.
--
-- `runner_billing_resolve` is already exactly that function: `security definer`,
-- granted to `authenticated`, and filtered to the caller's own row or to
-- everything for an admin. So the view simply reads through it instead of
-- through the internal, and `runner__billing_state` stays revoked.
--
-- WHAT IS NOT DONE HERE, deliberately: `runner__billing_state` is not granted to
-- `authenticated`. It has no guard of its own, so a rider holding EXECUTE on it
-- could read any other rider's rate, cap, plan, period and the admin's override
-- note. The lockout is the symptom; the grant is not the cure.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. runner__whose — answer the admin question before the rider question
-- ----------------------------------------------------------------------------
-- The three answers, in the order they have to be asked:
--
--   a named rider + (no JWT | service role | admin)  -> that rider
--   a named rider + a signed-in rider                -> that rider if it is
--                                                       themselves, else forbidden
--   no named rider                                   -> the caller, or
--                                                       runner_id_required when
--                                                       there is no caller
--
-- The guarantee `000004` was reaching for is unchanged and is asserted in
-- `scripts/qa/runner-billing-access.sql`: a non-admin naming somebody else still
-- gets `forbidden`, not a row.

create or replace function public.runner__whose(_runner_id uuid default null)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_jwt_role text;
  v_id       uuid;
begin
  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;

  if _runner_id is not null then
    -- An internal context (cron, settlement, a migration), the service role, or
    -- an admin may name any rider. Asked FIRST, because runner__resolve() raises
    -- for an admin who is not a rider and that raise is what hid this branch.
    if v_uid is null or v_jwt_role = 'service_role' or public.has_role(v_uid, 'admin') then
      if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
        raise exception 'no_runner' using errcode = 'P0001';
      end if;
      return _runner_id;
    end if;

    -- A signed-in rider may name only themselves. runner__resolve() raises
    -- `no_runner` for a signed-in non-rider, which is the right answer for them.
    v_id := public.runner__resolve();
    if _runner_id <> v_id then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    return v_id;
  end if;

  if v_uid is null then
    raise exception 'runner_id_required' using errcode = 'P0001',
      detail = 'There is no signed-in rider to resolve, so the rider must be named.';
  end if;
  return public.runner__resolve();
end;
$$;

comment on function public.runner__whose(uuid) is
  'Whose rider a call is about: the caller, or -- for an admin, the service role or an internal context with no JWT -- whoever the argument names. A signed-in rider naming anybody else gets forbidden. Corrected in 20260911000009: the original resolved the caller first, so an admin who was not also a rider never reached the admin branch.';

revoke all on function public.runner__whose(uuid) from public, anon, authenticated;
grant execute on function public.runner__whose(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 2. runner_billing_state — read through the guarded resolver, not the internal
-- ----------------------------------------------------------------------------
-- Dropped rather than replaced: `create or replace view` cannot change a column
-- list, and the rebuilt view derives `rate_from_plan` instead of selecting it.
-- Every column it had, it still has, in the same order and with the same types —
-- nothing downstream has to change, and nothing downstream reads it yet anyway
-- (the admin console goes through Uche's `admin__runner_billing_state`).

drop view if exists public.runner_billing_state;

create view public.runner_billing_state
with (security_invoker = true) as
  select
    s.*,
    -- was a column on runner__billing_state; kept so the view's shape does not
    -- move, derived because runner_billing_resolve returns only the 37 columns
    -- contract §4 freezes.
    (s.fee_source = 'plan') as rate_from_plan
  from public.runners r
  cross join lateral public.runner_billing_resolve(r.user_id) s;

comment on view public.runner_billing_state is
  'Every rider''s resolved billing state that the caller is allowed to see: their own row for a rider, all of them for an admin. Reads through runner_billing_resolve rather than runner__billing_state because a view does not launder function EXECUTE (08-FINDINGS, Obiora) and the internal must stay unreachable from a browser -- it has no guard of its own, so EXECUTE on it is a licence to read anybody''s rate and override note.';

revoke all on public.runner_billing_state from public, anon;
grant select on public.runner_billing_state to authenticated, service_role;

-- The filtering is `runner_billing_resolve`'s, and it is the same guard whether
-- it is reached through this view or called directly. The view no longer carries
-- a `where` of its own: one place to be wrong is better than two that must agree.
