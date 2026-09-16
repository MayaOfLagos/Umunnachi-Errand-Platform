-- One writer of vendors.is_verified (fix-first build, F9)
-- ============================================================================
-- Lifecycle agent. docs/fix-first-build/01-CONTRACT.md F9;
-- docs/glovo-lessons/02-vendor-onboarding-plan.md "Fix first" F9.
--
-- Before this file there were two writers of `vendors.is_verified`.
-- `admin_review_kyc` is the documented one: it needs a submitted vendor_kyc row,
-- records the reviewer, the time and the note, notifies the owner and audits
-- both logs. `admin_verify_vendor` (20260907000002:535) was the other: a single
-- menu click, no KYC row, no reviewer, no note. And `is_verified` is
-- customer-facing -- it is in the anon column allowlist (20260912000013:49),
-- selected into the catalogue read (20260912000002:113) and drawn as a Verified
-- badge on the stall page -- so that one click put a trust badge in front of
-- customers with nothing at all underneath it.
--
-- After it there is one writer. Trust is granted on the vendor's KYC tab
-- through admin_review_kyc, and withdrawn through admin_review_kyc with
-- `changes_requested` or `rejected` (where the note is already mandatory) or
-- admin_set_vendor_status('suspended', reason), which records a reason and
-- audits. The entitlement resolver is untouched: it already reads
-- vendor_kyc.status (20260908000004:557), not this flag, and the vendors-list
-- filter keeps working because is_verified is still written -- by one function.
--
-- The admin UI loses the Verify/Unverify item in the same commit, or admin
-- stops typechecking after `pnpm db:types`.
-- ============================================================================

set local search_path = public, extensions;

drop function if exists public.admin_verify_vendor(uuid, boolean);

do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'admin_verify_vendor'
  ) then
    raise exception 'admin_verify_vendor still exists';
  end if;
end $$;

comment on column public.vendors.is_verified is
  'Customer-facing trust badge. Written by admin_review_kyc and nothing else (F9, 20260915000011): granted on an approved KYC review, withdrawn by changes_requested or rejected. To take a stall off the shelf without touching trust, use admin_set_vendor_status(''suspended'', reason).';

insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
values (
  null,
  'function_dropped',
  'function',
  null,
  jsonb_build_object('name', 'admin_verify_vendor(uuid, boolean)',
                     'why', 'second writer of vendors.is_verified with no KYC row, reviewer or note'),
  jsonb_build_object('migration', '20260915000011', 'build', 'fix-first', 'item', 'F9',
                     'replacement', 'admin_review_kyc for trust; admin_set_vendor_status(''suspended'', reason) to take a stall off the shelf')
);
