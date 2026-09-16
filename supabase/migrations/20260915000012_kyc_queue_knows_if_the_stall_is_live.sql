-- The KYC queue can see whether the stall is live (fix-first build, F3)
-- ============================================================================
-- Lifecycle agent. docs/fix-first-build/01-CONTRACT.md F3;
-- docs/glovo-lessons/02-vendor-onboarding-plan.md "Fix first" F3.
--
-- `admin_kyc_queue` has carried `v.status as vendor_status` since
-- 20260908000004:842, but the union the review screen actually reads
-- (`admin_runner_kyc_queue`, 20260909000004:553) dropped it, and
-- apps/admin-web/src/app/(admin)/kyc/_lib/queries.ts reads only that union. So
-- the reviewer who had just approved a stall could not see that it was still
-- dark, and could not see the F1 case either -- a stall live to customers with
-- its KYC never approved.
--
-- One column, added at the end of both branches so `create or replace view`
-- accepts it: the vendor's own status in the vendor branch, and an explicitly
-- typed null in the runner branch (a bare null will not type-check against the
-- enum on the other side of the union). Read-only. If a "make it live" action is
-- ever put on one of these rows it must call admin_set_vendor_status, never
-- update public.vendors, or the audit trail stops.
-- ============================================================================

set local search_path = public, extensions;

create or replace view public.admin_runner_kyc_queue
with (security_invoker = true) as
  select
    'vendor'::text                          as subject,
    q.vendor_id                             as subject_id,
    q.vendor_name                           as subject_name,
    q.vendor_category::text                 as subject_detail,
    q.owner_id                              as person_id,
    q.owner_name                            as person_name,
    q.owner_phone                           as person_phone,
    q.status,
    q.submitted_at,
    q.waiting_hours,
    q.reviewed_by,
    q.reviewer_name,
    q.reviewed_at,
    q.review_note,
    q.answered_count,
    q.answered_required_count,
    q.required_count,
    q.requirements_count,
    q.is_verified,
    q.vendor_created_at                     as joined_at,
    q.updated_at,
    q.vendor_status
  from public.admin_kyc_queue q
  union all
  select
    'runner'::text                          as subject,
    r.user_id                               as subject_id,
    p.display_name                          as subject_name,
    r.vehicle_type::text                    as subject_detail,
    r.user_id                               as person_id,
    p.display_name                          as person_name,
    p.phone                                 as person_phone,
    coalesce(k.status, 'not_started'::public.kyc_status) as status,
    k.submitted_at,
    case when k.status = 'submitted' and k.submitted_at is not null
         then round(extract(epoch from (now() - k.submitted_at)) / 3600.0, 1) end as waiting_hours,
    k.reviewed_by,
    rp.display_name                         as reviewer_name,
    k.reviewed_at,
    k.review_note,
    coalesce(c.answered, 0)::int            as answered_count,
    coalesce(c.answered_required, 0)::int   as answered_required_count,
    coalesce(c.required_total, 0)::int      as required_count,
    coalesce(c.total, 0)::int               as requirements_count,
    (r.verified_at is not null)             as is_verified,
    r.created_at                            as joined_at,
    k.updated_at,
    null::public.vendor_status              as vendor_status
  from public.runners r
  join public.profiles p        on p.id = r.user_id
  left join public.runner_kyc k on k.runner_id = r.user_id
  left join public.profiles rp  on rp.id = k.reviewed_by
  left join lateral (
    select count(*) filter (where a.id is not null and (a.value is not null or a.file_path is not null)) as answered,
           count(*) filter (where q.required and a.id is not null and (a.value is not null or a.file_path is not null)) as answered_required,
           count(*) filter (where q.required) as required_total,
           count(*) as total
    from public.kyc_requirements q
    left join public.runner_kyc_answers a on a.runner_id = r.user_id and a.requirement_key = q.key
    where q.is_active and q.subject = 'runner'
  ) c on true
  where public.has_role((select auth.uid()), 'admin');

comment on view public.admin_runner_kyc_queue is
  'Vendor and runner Know-Your-X in one queue. Order by (status = ''submitted'') desc, submitted_at asc to put waiting work first. `vendor_status` is the stall''s own status (null for a runner), so the reviewer can see an approved stall that is still hidden and a live stall that was never verified.';

revoke all on public.admin_runner_kyc_queue from anon;
grant select on public.admin_runner_kyc_queue to authenticated, service_role;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'admin_runner_kyc_queue'
       and column_name = 'vendor_status'
  ) then
    raise exception 'admin_runner_kyc_queue is missing vendor_status';
  end if;
end $$;
