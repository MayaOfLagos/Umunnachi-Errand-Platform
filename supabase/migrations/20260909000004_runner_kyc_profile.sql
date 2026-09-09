-- Runner build batch 4: Know-Your-Runner, profile, preferences, admin control.
-- ============================================================================
-- Contract: docs/runner-build/03-CONTRACT.md §2 (the KYC / profile RPCs), §3
-- (admin_review_runner_kyc, admin_set_runner_status) and §4
-- (admin_runner_directory, admin_runner_kyc_queue).
--
-- EXTEND, DO NOT REWRITE. `kyc_requirements` was already generic (no vendor_id),
-- so it gains `subject` ('vendor' | 'runner', default 'vendor') and the runner
-- side gets its own `runner_kyc` / `runner_kyc_answers` mirroring the vendor
-- tables. The shipped vendor KYC tables and RPCs are untouched — a polymorphic
-- rewrite of working, audited, money-adjacent code is not worth the risk.
--
-- The one unavoidable companion change: `vendor_kyc_progress`, `admin_kyc_queue`,
-- `admin_kyc_answers` and `vendor__kyc_summary` all CROSS JOIN every active
-- requirement. Adding seven runner requirements without teaching them the new
-- column would hand every vendor seven questions they cannot answer, and
-- `can_submit` would go false for all of them — every vendor locked out of
-- onboarding, quietly, the moment this migration ran. Each is re-created here
-- with `subject = 'vendor'` added to its filter and NOTHING else changed; the
-- diff is one predicate per object. `vendor_save_kyc_answer` gets the same
-- predicate on its requirement lookup so a vendor cannot answer a runner
-- question by key. Behaviour for vendors is identical to before this migration.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. kyc_requirements gains a subject
-- ----------------------------------------------------------------------------

alter table public.kyc_requirements
  add column if not exists subject text not null default 'vendor';

do $$ begin
  alter table public.kyc_requirements
    add constraint kyc_requirements_subject_check check (subject in ('vendor', 'runner'));
exception when duplicate_object then null; end $$;

comment on column public.kyc_requirements.subject is
  'Who this question is for: vendor or runner. Every reader must filter on it — the progress views cross-join the whole table.';

-- `key` is globally unique, so runner keys are prefixed to stay out of the
-- vendor namespace and to read unambiguously in an audit row.
create index if not exists kyc_requirements_subject_idx on public.kyc_requirements (subject, sort_order);

insert into public.kyc_requirements (key, label, help, type, options, required, sort_order, subject) values
  ('runner_id_document',   'Your ID (NIN slip or voter card)', 'A clear photo of your National ID slip or your voter card. Both sides if the details are on the back.', 'file',     null, true, 10, 'runner'),
  ('runner_licence',       'Rider''s licence',                 'A photo of your valid rider''s licence. We check the expiry date.',                                    'file',     null, true, 20, 'runner'),
  ('runner_vehicle_photo', 'Photo of your bike',               'The whole bike, taken in daylight, with the plate number readable.',                                   'file',     null, true, 30, 'runner'),
  ('runner_plate_number',  'Plate number',                     'Exactly as it appears on the plate, e.g. ANM-234-KJ. Leave blank only if you deliver on foot.',        'text',     null, true, 40, 'runner'),
  ('runner_guarantor_name','Guarantor''s full name',           'Someone in Umunnachi who will vouch for you — a family head, a landlord, or your union chairman.',      'text',     null, true, 50, 'runner'),
  ('runner_guarantor_phone','Guarantor''s phone number',       'We call this number once, to confirm they know you ride for Errand.',                                  'phone',    null, true, 60, 'runner'),
  ('runner_home_address',  'Where you stay',                   'Street, landmark and village.',                                                                        'textarea', null, true, 70, 'runner'),
  ('runner_bank_ack',      'Bank details',                     'I understand my earnings are paid to a bank account I verify myself in Wallet.',                        'checkbox', null, true, 80, 'runner'),
  ('runner_terms',         'Runner terms',                     'I accept the Errand runner terms, including the safety rules and the delivery-fee schedule.',           'checkbox', null, true, 90, 'runner')
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. runner_kyc / runner_kyc_answers
-- ----------------------------------------------------------------------------

create table if not exists public.runner_kyc (
  runner_id    uuid primary key references public.runners(user_id) on delete cascade,
  status       public.kyc_status not null default 'not_started',
  submitted_at timestamptz,
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  review_note  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists runner_kyc_set_updated_at on public.runner_kyc;
create trigger runner_kyc_set_updated_at before update on public.runner_kyc
  for each row execute function public.set_updated_at();

create index if not exists runner_kyc_status_idx on public.runner_kyc (status, submitted_at);

alter table public.runner_kyc enable row level security;

drop policy if exists runner_kyc_owner_read on public.runner_kyc;
create policy runner_kyc_owner_read on public.runner_kyc
  for select to authenticated using (runner_id = (select auth.uid()));

drop policy if exists runner_kyc_admin_read on public.runner_kyc;
create policy runner_kyc_admin_read on public.runner_kyc
  for select to authenticated using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_kyc from anon;
revoke insert, update, delete, truncate on public.runner_kyc from authenticated;
grant select on public.runner_kyc to authenticated;
grant all on public.runner_kyc to service_role;

create table if not exists public.runner_kyc_answers (
  id              uuid primary key default gen_random_uuid(),
  runner_id       uuid not null references public.runners(user_id) on delete cascade,
  requirement_key text not null references public.kyc_requirements(key) on delete restrict on update cascade,
  value           jsonb,
  file_path       text,
  updated_at      timestamptz not null default now(),
  unique (runner_id, requirement_key)
);

comment on table public.runner_kyc_answers is
  'One answer per requirement. `value` is a raw jsonb scalar keyed by the requirement type (string / number / boolean); only `file` stores { name, size, mime } with the storage path in file_path.';

alter table public.runner_kyc_answers enable row level security;

drop policy if exists runner_kyc_answers_owner_read on public.runner_kyc_answers;
create policy runner_kyc_answers_owner_read on public.runner_kyc_answers
  for select to authenticated using (runner_id = (select auth.uid()));

drop policy if exists runner_kyc_answers_admin_read on public.runner_kyc_answers;
create policy runner_kyc_answers_admin_read on public.runner_kyc_answers
  for select to authenticated using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_kyc_answers from anon;
revoke insert, update, delete, truncate on public.runner_kyc_answers from authenticated;
grant select on public.runner_kyc_answers to authenticated;
grant all on public.runner_kyc_answers to service_role;

-- Riders onboarded by ops before Know-Your-Runner existed count as approved,
-- otherwise every one of them would be locked out of going online.
insert into public.runner_kyc (runner_id, status, submitted_at, reviewed_at, review_note)
select r.user_id,
       case when r.verified_at is not null then 'approved'::public.kyc_status else 'not_started'::public.kyc_status end,
       r.verified_at,
       r.verified_at,
       case when r.verified_at is not null then 'Approved before Know-Your-Runner existed (ops verification carried over).' end
from public.runners r
on conflict (runner_id) do nothing;

-- ----------------------------------------------------------------------------
-- 3. Storage: runner-kyc (private)
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('runner-kyc', 'runner-kyc', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "runner-kyc owner read" on storage.objects;
create policy "runner-kyc owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'runner-kyc' and public.runner_owns_folder(name));

drop policy if exists "runner-kyc owner insert" on storage.objects;
create policy "runner-kyc owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'runner-kyc' and public.runner_owns_folder(name));

drop policy if exists "runner-kyc owner update" on storage.objects;
create policy "runner-kyc owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'runner-kyc' and public.runner_owns_folder(name));

drop policy if exists "runner-kyc admin all" on storage.objects;
create policy "runner-kyc admin all" on storage.objects
  for all to authenticated
  using (bucket_id = 'runner-kyc' and public.has_role((select auth.uid()), 'admin'));

-- ----------------------------------------------------------------------------
-- 4. Vendor readers taught about `subject` — one predicate each, nothing else
-- ----------------------------------------------------------------------------

create or replace view public.vendor_kyc_progress
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    coalesce(k.status, 'not_started'::public.kyc_status) as kyc_status,
    k.submitted_at,
    k.reviewed_at,
    k.review_note,
    r.key,
    r.label,
    r.help,
    r.type,
    r.options,
    r.required,
    r.sort_order,
    a.value,
    a.file_path,
    (a.id is not null and (a.value is not null or a.file_path is not null)) as is_answered,
    a.updated_at                            as answered_at
  from public.vendors v
  left join public.vendor_kyc k on k.vendor_id = v.id
  cross join public.kyc_requirements r
  left join public.vendor_kyc_answers a on a.vendor_id = v.id and a.requirement_key = r.key
  where r.is_active
    and r.subject = 'vendor'
    and (v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'))
  order by v.id, r.sort_order, r.key;

revoke all on public.vendor_kyc_progress from anon;
grant select on public.vendor_kyc_progress to authenticated, service_role;

create or replace view public.admin_kyc_queue
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    v.name                                  as vendor_name,
    v.category                              as vendor_category,
    v.status                                as vendor_status,
    v.is_verified,
    v.owner_id,
    op.display_name                         as owner_name,
    op.phone                                as owner_phone,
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
    v.created_at                            as vendor_created_at,
    k.updated_at
  from public.vendors v
  join public.profiles op on op.id = v.owner_id
  left join public.vendor_kyc k on k.vendor_id = v.id
  left join public.profiles rp on rp.id = k.reviewed_by
  left join lateral (
    select count(*) filter (where a.id is not null and (a.value is not null or a.file_path is not null)) as answered,
           count(*) filter (where r.required and a.id is not null and (a.value is not null or a.file_path is not null)) as answered_required,
           count(*) filter (where r.required) as required_total,
           count(*) as total
    from public.kyc_requirements r
    left join public.vendor_kyc_answers a on a.vendor_id = v.id and a.requirement_key = r.key
    where r.is_active and r.subject = 'vendor'
  ) c on true
  where public.has_role((select auth.uid()), 'admin');

revoke all on public.admin_kyc_queue from anon;
grant select on public.admin_kyc_queue to authenticated, service_role;

create or replace view public.admin_kyc_answers
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    r.key                                   as requirement_key,
    r.label,
    r.help,
    r.type,
    r.options,
    r.required,
    r.sort_order,
    r.is_active,
    a.id                                    as answer_id,
    a.value,
    a.file_path,
    (a.id is not null and (a.value is not null or a.file_path is not null)) as is_answered,
    a.updated_at                            as answered_at
  from public.vendors v
  cross join public.kyc_requirements r
  left join public.vendor_kyc_answers a on a.vendor_id = v.id and a.requirement_key = r.key
  where r.subject = 'vendor'
    and (r.is_active or a.id is not null)
    and public.has_role((select auth.uid()), 'admin')
  order by v.id, r.sort_order, r.key;

revoke all on public.admin_kyc_answers from anon;
grant select on public.admin_kyc_answers to authenticated, service_role;

create or replace function public.vendor__kyc_summary(_vendor_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'vendor_id', _vendor_id,
    'status', coalesce((select k.status from public.vendor_kyc k where k.vendor_id = _vendor_id), 'not_started'),
    'submitted_at', (select k.submitted_at from public.vendor_kyc k where k.vendor_id = _vendor_id),
    'reviewed_at', (select k.reviewed_at from public.vendor_kyc k where k.vendor_id = _vendor_id),
    'review_note', (select k.review_note from public.vendor_kyc k where k.vendor_id = _vendor_id),
    'answered', (select count(*) from public.vendor_kyc_answers a join public.kyc_requirements r on r.key = a.requirement_key
                 where a.vendor_id = _vendor_id and r.is_active and r.subject = 'vendor' and (a.value is not null or a.file_path is not null)),
    'required', (select count(*) from public.kyc_requirements r where r.is_active and r.subject = 'vendor' and r.required),
    'missing', (select coalesce(jsonb_agg(r.key order by r.sort_order), '[]'::jsonb)
                from public.kyc_requirements r
                left join public.vendor_kyc_answers a on a.vendor_id = _vendor_id and a.requirement_key = r.key
                where r.is_active and r.subject = 'vendor' and r.required and (a.id is null or (a.value is null and a.file_path is null))),
    'can_submit', not exists (
                select 1 from public.kyc_requirements r
                left join public.vendor_kyc_answers a on a.vendor_id = _vendor_id and a.requirement_key = r.key
                where r.is_active and r.subject = 'vendor' and r.required and (a.id is null or (a.value is null and a.file_path is null)))
  );
$$;

-- A vendor may not answer a runner question by key.
create or replace function public.vendor_save_kyc_answer(_key text, _value jsonb default null, _file_path text default null, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.vendor__resolve(_vendor_id);
  v_req    public.kyc_requirements%rowtype;
  v_status public.kyc_status;
  v_text   text;
begin
  select * into v_req from public.kyc_requirements r where r.key = _key and r.is_active and r.subject = 'vendor';
  if not found then raise exception 'requirement_not_found' using errcode = 'P0001', detail = coalesce(_key, ''); end if;

  insert into public.vendor_kyc (vendor_id) values (v_id) on conflict (vendor_id) do nothing;
  select k.status into v_status from public.vendor_kyc k where k.vendor_id = v_id for update;
  if v_status = 'approved'  then raise exception 'kyc_approved_locked' using errcode = 'P0001'; end if;
  if v_status = 'submitted' then raise exception 'kyc_under_review' using errcode = 'P0001'; end if;

  v_text := case when _value is null or jsonb_typeof(_value) = 'null' then null else _value #>> '{}' end;
  case v_req.type
    when 'text', 'textarea' then
      if _value is not null and jsonb_typeof(_value) not in ('string', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'text expected'; end if;
      if v_text is not null and length(v_text) > (case when v_req.type = 'text' then 200 else 2000 end) then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'too long'; end if;
    when 'number' then
      if _value is not null and jsonb_typeof(_value) not in ('number', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'number expected'; end if;
    when 'phone' then
      if v_text is not null and v_text !~ '^\+?[0-9]{7,15}$' then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'phone expected'; end if;
    when 'date' then
      if v_text is not null then begin perform v_text::date; exception when others then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'date expected'; end; end if;
    when 'select' then
      if v_text is not null and not exists (select 1 from jsonb_array_elements(coalesce(v_req.options, '[]'::jsonb)) o where o ->> 'value' = v_text) then
        raise exception 'invalid_answer' using errcode = 'P0001', detail = 'not an option';
      end if;
    when 'checkbox' then
      if _value is not null and jsonb_typeof(_value) not in ('boolean', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'boolean expected'; end if;
      if v_req.required and _value is not null and jsonb_typeof(_value) = 'boolean' and not (_value)::boolean then
        raise exception 'invalid_answer' using errcode = 'P0001', detail = 'must be accepted';
      end if;
    when 'file' then
      if _file_path is not null and _file_path !~ ('^' || v_id::text || '/[^/].{0,250}$') then
        raise exception 'invalid_file_path' using errcode = 'P0001', detail = 'must be <vendor_id>/<file> inside vendor-kyc';
      end if;
    else null;
  end case;

  insert into public.vendor_kyc_answers (vendor_id, requirement_key, value, file_path, updated_at)
  values (v_id, _key, case when _value is null or jsonb_typeof(_value) = 'null' then null else _value end, _file_path, now())
  on conflict (vendor_id, requirement_key) do update
    set value = excluded.value, file_path = coalesce(excluded.file_path, case when v_req.type = 'file' then null else public.vendor_kyc_answers.file_path end), updated_at = now();

  if v_status in ('not_started', 'rejected') then
    update public.vendor_kyc set status = 'in_progress', review_note = null where vendor_id = v_id;
  end if;

  perform public.vendor__audit(v_id, 'kyc.answer_saved', 'kyc_requirement', v_req.id,
                               jsonb_build_object('key', _key, 'has_file', _file_path is not null));
  return public.vendor__kyc_summary(v_id);
end;
$$;

-- admin_upsert_kyc_requirement can now create runner questions too.
create or replace function public.admin_upsert_kyc_requirement(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key    text := coalesce(_payload ->> 'key', '');
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_key !~ '^[a-z][a-z0-9_]{1,60}$' then raise exception 'invalid_key' using errcode = 'P0001', detail = 'lowercase letters, digits, underscores'; end if;
  if _payload ? 'type' and (_payload ->> 'type') not in ('text', 'textarea', 'number', 'phone', 'date', 'select', 'file', 'checkbox') then
    raise exception 'invalid_type' using errcode = 'P0001';
  end if;
  if _payload ? 'subject' and (_payload ->> 'subject') not in ('vendor', 'runner') then
    raise exception 'invalid_subject' using errcode = 'P0001', detail = 'vendor or runner';
  end if;
  if _payload ? 'options' and _payload -> 'options' is not null and jsonb_typeof(_payload -> 'options') not in ('array', 'null') then
    raise exception 'invalid_options' using errcode = 'P0001', detail = 'array of {value,label}';
  end if;

  select to_jsonb(r) into v_before from public.kyc_requirements r where r.key = v_key;

  if v_before is null then
    if coalesce(_payload ->> 'label', '') = '' then raise exception 'label_required' using errcode = 'P0001'; end if;
    if not (_payload ? 'type') then raise exception 'type_required' using errcode = 'P0001'; end if;
    insert into public.kyc_requirements (key, label, help, type, options, required, sort_order, is_active, subject)
    values (v_key, _payload ->> 'label', _payload ->> 'help', _payload ->> 'type', _payload -> 'options',
            coalesce((_payload ->> 'required')::boolean, true),
            coalesce((_payload ->> 'sort_order')::int,
                     (select coalesce(max(sort_order), 0) + 10 from public.kyc_requirements x where x.subject = coalesce(_payload ->> 'subject', 'vendor'))),
            coalesce((_payload ->> 'is_active')::boolean, true),
            coalesce(_payload ->> 'subject', 'vendor'));
  else
    update public.kyc_requirements r
       set label      = case when _payload ? 'label'      then _payload ->> 'label'                  else r.label end,
           help       = case when _payload ? 'help'       then _payload ->> 'help'                   else r.help end,
           type       = case when _payload ? 'type'       then _payload ->> 'type'                   else r.type end,
           options    = case when _payload ? 'options'    then _payload -> 'options'                 else r.options end,
           required   = case when _payload ? 'required'   then (_payload ->> 'required')::boolean    else r.required end,
           sort_order = case when _payload ? 'sort_order' then (_payload ->> 'sort_order')::int      else r.sort_order end,
           is_active  = case when _payload ? 'is_active'  then (_payload ->> 'is_active')::boolean   else r.is_active end,
           subject    = case when _payload ? 'subject'    then _payload ->> 'subject'                else r.subject end
     where r.key = v_key;
  end if;

  select to_jsonb(r) into v_row from public.kyc_requirements r where r.key = v_key;
  perform public.admin__audit(case when v_before is null then 'kyc_requirement_created' else 'kyc_requirement_updated' end,
                              'kyc_requirement', (v_row ->> 'id')::uuid, v_before, v_row);
  return v_row;
end;
$$;

-- Deleting must also notice runner answers.
create or replace function public.admin_delete_kyc_requirement(_key text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  select to_jsonb(r) into v_before from public.kyc_requirements r where r.key = _key;
  if v_before is null then raise exception 'requirement_not_found' using errcode = 'P0001'; end if;
  if exists (select 1 from public.vendor_kyc_answers a where a.requirement_key = _key)
     or exists (select 1 from public.runner_kyc_answers a where a.requirement_key = _key) then
    raise exception 'requirement_in_use' using errcode = 'P0001', detail = 'someone has answered it — deactivate instead';
  end if;
  delete from public.kyc_requirements where key = _key;
  perform public.admin__audit('kyc_requirement_deleted', 'kyc_requirement', (v_before ->> 'id')::uuid, v_before, null);
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Runner KYC views
-- ----------------------------------------------------------------------------

create or replace view public.runner_kyc_progress
with (security_invoker = true) as
  select
    rn.user_id                              as runner_id,
    coalesce(k.status, 'not_started'::public.kyc_status) as kyc_status,
    k.submitted_at,
    k.reviewed_at,
    k.review_note,
    r.key,
    r.label,
    r.help,
    r.type,
    r.options,
    r.required,
    r.sort_order,
    a.value,
    a.file_path,
    (a.id is not null and (a.value is not null or a.file_path is not null)) as is_answered,
    a.updated_at                            as answered_at
  from public.runners rn
  left join public.runner_kyc k on k.runner_id = rn.user_id
  cross join public.kyc_requirements r
  left join public.runner_kyc_answers a on a.runner_id = rn.user_id and a.requirement_key = r.key
  where r.is_active
    and r.subject = 'runner'
    and (rn.user_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'))
  order by rn.user_id, r.sort_order, r.key;

comment on view public.runner_kyc_progress is
  'One row per active runner requirement for the caller, answered or not — the wizard can drive its steps straight off this with no empty-state special case.';

revoke all on public.runner_kyc_progress from anon;
grant select on public.runner_kyc_progress to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. Admin views
-- ----------------------------------------------------------------------------

create or replace view public.admin_runner_directory
with (security_invoker = true) as
  select
    r.user_id,
    p.display_name                          as name,
    p.phone,
    au.email,
    coalesce(rs.status, 'offline'::public.runner_availability) as status,
    (coalesce(rs.status, 'offline') in ('online', 'on_delivery')) as is_online,
    (r.suspended_at is not null)            as is_suspended,
    r.suspended_at,
    r.suspended_reason,
    (r.verified_at is not null)             as is_verified,
    r.verified_at,
    coalesce(k.status, 'not_started'::public.kyc_status) as kyc_status,
    k.submitted_at                          as kyc_submitted_at,
    k.reviewed_at                           as kyc_reviewed_at,
    k.review_note                           as kyc_review_note,
    r.vehicle_type,
    r.plate_number,
    r.rating_avg,
    r.ratings_count,
    r.trips_count,
    coalesce(td.trips_today, 0)::int        as trips_today,
    coalesce(td.earnings_today_kobo, 0)::bigint as earnings_today_kobo,
    coalesce(w.balance_kobo, 0)::bigint     as balance_kobo,
    coalesce(ba.accounts, 0)::int           as bank_accounts_count,
    coalesce(ba.verified_accounts, 0)::int  as verified_bank_accounts_count,
    ao.id                                   as active_order_id,
    ao.ref                                  as active_order_ref,
    ao.status                               as active_order_status,
    rs.last_seen_at,
    rs.online_since,
    ST_Y(ll.location::geometry)             as last_lat,
    ST_X(ll.location::geometry)             as last_lng,
    ll.recorded_at                          as location_recorded_at,
    p.village_id,
    vil.name                                as village_name,
    r.created_at                            as joined_at
  from public.runners r
  join public.profiles p             on p.id = r.user_id
  left join public.admin_auth_users() au on au.user_id = r.user_id
  left join public.runner_status rs  on rs.user_id = r.user_id
  left join public.runner_kyc k      on k.runner_id = r.user_id
  left join public.wallets w         on w.user_id = r.user_id
  left join public.villages vil      on vil.id = p.village_id
  left join lateral (
    select o.id, o.ref, o.status from public.orders o
    where o.runner_id = r.user_id and o.status in ('runner_accepted', 'picked_up', 'en_route')
    order by o.accepted_at desc nulls last, o.placed_at desc limit 1
  ) ao on true
  left join lateral (
    select count(*) as trips_today, sum(o.delivery_fee_kobo + o.tip_kobo) as earnings_today_kobo
    from public.orders o
    where o.runner_id = r.user_id and o.status = 'delivered'
      and (o.delivered_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
  ) td on true
  left join lateral (
    select count(*) as accounts, count(*) filter (where b.verified) as verified_accounts
    from public.runner_bank_accounts b where b.runner_id = r.user_id
  ) ba on true
  left join lateral (
    select l.location, l.recorded_at from public.runner_locations l
    where l.user_id = r.user_id order by l.recorded_at desc limit 1
  ) ll on true
  where public.has_role((select auth.uid()), 'admin');

comment on view public.admin_runner_directory is
  'Admin /runners list: who they are, whether they are online, KYC state, trips, rating, wallet and last known position. admin_runner_fleet is the older, narrower view — this one carries the KYC and money columns.';

revoke all on public.admin_runner_directory from anon;
grant select on public.admin_runner_directory to authenticated, service_role;

-- One review queue for both sides. `subject` says which, `subject_id` is the
-- vendor id or the runner user id, and waiting work sorts first.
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
    q.updated_at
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
    k.updated_at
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
  'Vendor and runner Know-Your-X in one queue. Order by (status = ''submitted'') desc, submitted_at asc to put waiting work first.';

revoke all on public.admin_runner_kyc_queue from anon;
grant select on public.admin_runner_kyc_queue to authenticated, service_role;

create or replace view public.admin_runner_kyc_answers
with (security_invoker = true) as
  select
    rn.user_id                              as runner_id,
    r.key                                   as requirement_key,
    r.label,
    r.help,
    r.type,
    r.options,
    r.required,
    r.sort_order,
    r.is_active,
    a.id                                    as answer_id,
    a.value,
    a.file_path,
    (a.id is not null and (a.value is not null or a.file_path is not null)) as is_answered,
    a.updated_at                            as answered_at
  from public.runners rn
  cross join public.kyc_requirements r
  left join public.runner_kyc_answers a on a.runner_id = rn.user_id and a.requirement_key = r.key
  where r.subject = 'runner'
    and (r.is_active or a.id is not null)
    and public.has_role((select auth.uid()), 'admin')
  order by rn.user_id, r.sort_order, r.key;

revoke all on public.admin_runner_kyc_answers from anon;
grant select on public.admin_runner_kyc_answers to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. Runner KYC RPCs
-- ----------------------------------------------------------------------------

create or replace function public.runner__kyc_summary(_runner_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'runner_id', _runner_id,
    'status', coalesce((select k.status from public.runner_kyc k where k.runner_id = _runner_id), 'not_started'),
    'submitted_at', (select k.submitted_at from public.runner_kyc k where k.runner_id = _runner_id),
    'reviewed_at', (select k.reviewed_at from public.runner_kyc k where k.runner_id = _runner_id),
    'review_note', (select k.review_note from public.runner_kyc k where k.runner_id = _runner_id),
    'answered', (select count(*) from public.runner_kyc_answers a join public.kyc_requirements r on r.key = a.requirement_key
                 where a.runner_id = _runner_id and r.is_active and r.subject = 'runner' and (a.value is not null or a.file_path is not null)),
    'required', (select count(*) from public.kyc_requirements r where r.is_active and r.subject = 'runner' and r.required),
    'missing', (select coalesce(jsonb_agg(r.key order by r.sort_order), '[]'::jsonb)
                from public.kyc_requirements r
                left join public.runner_kyc_answers a on a.runner_id = _runner_id and a.requirement_key = r.key
                where r.is_active and r.subject = 'runner' and r.required and (a.id is null or (a.value is null and a.file_path is null))),
    'can_submit', not exists (
                select 1 from public.kyc_requirements r
                left join public.runner_kyc_answers a on a.runner_id = _runner_id and a.requirement_key = r.key
                where r.is_active and r.subject = 'runner' and r.required and (a.id is null or (a.value is null and a.file_path is null)))
  );
$$;

create or replace function public.runner_save_kyc_answer(_key text, _value jsonb default null, _file_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.runner__resolve();
  v_req    public.kyc_requirements%rowtype;
  v_status public.kyc_status;
  v_text   text;
begin
  select * into v_req from public.kyc_requirements r where r.key = _key and r.is_active and r.subject = 'runner';
  if not found then raise exception 'requirement_not_found' using errcode = 'P0001', detail = coalesce(_key, ''); end if;

  insert into public.runner_kyc (runner_id) values (v_id) on conflict (runner_id) do nothing;
  select k.status into v_status from public.runner_kyc k where k.runner_id = v_id for update;
  if v_status = 'approved'  then raise exception 'kyc_approved_locked' using errcode = 'P0001'; end if;
  if v_status = 'submitted' then raise exception 'kyc_under_review' using errcode = 'P0001'; end if;

  v_text := case when _value is null or jsonb_typeof(_value) = 'null' then null else _value #>> '{}' end;
  case v_req.type
    when 'text', 'textarea' then
      if _value is not null and jsonb_typeof(_value) not in ('string', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'text expected'; end if;
      if v_text is not null and length(v_text) > (case when v_req.type = 'text' then 200 else 2000 end) then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'too long'; end if;
    when 'number' then
      if _value is not null and jsonb_typeof(_value) not in ('number', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'number expected'; end if;
    when 'phone' then
      if v_text is not null and v_text !~ '^\+?[0-9]{7,15}$' then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'phone expected'; end if;
    when 'date' then
      if v_text is not null then begin perform v_text::date; exception when others then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'date expected'; end; end if;
    when 'select' then
      if v_text is not null and not exists (select 1 from jsonb_array_elements(coalesce(v_req.options, '[]'::jsonb)) o where o ->> 'value' = v_text) then
        raise exception 'invalid_answer' using errcode = 'P0001', detail = 'not an option';
      end if;
    when 'checkbox' then
      if _value is not null and jsonb_typeof(_value) not in ('boolean', 'null') then raise exception 'invalid_answer' using errcode = 'P0001', detail = 'boolean expected'; end if;
      if v_req.required and _value is not null and jsonb_typeof(_value) = 'boolean' and not (_value)::boolean then
        raise exception 'invalid_answer' using errcode = 'P0001', detail = 'must be accepted';
      end if;
    when 'file' then
      -- Keep the bound under 255: Postgres rejects a bigger repetition count at
      -- run time, not when the function is created.
      if _file_path is not null and _file_path !~ ('^' || v_id::text || '/[^/].{0,250}$') then
        raise exception 'invalid_file_path' using errcode = 'P0001', detail = 'must be <runner_id>/<file> inside runner-kyc';
      end if;
    else null;
  end case;

  insert into public.runner_kyc_answers (runner_id, requirement_key, value, file_path, updated_at)
  values (v_id, _key, case when _value is null or jsonb_typeof(_value) = 'null' then null else _value end, _file_path, now())
  on conflict (runner_id, requirement_key) do update
    set value = excluded.value,
        file_path = coalesce(excluded.file_path, case when v_req.type = 'file' then null else public.runner_kyc_answers.file_path end),
        updated_at = now();

  if v_status in ('not_started', 'rejected') then
    update public.runner_kyc set status = 'in_progress', review_note = null where runner_id = v_id;
  end if;

  perform public.runner__audit(v_id, 'kyc.answer_saved', 'kyc_requirement', v_req.id,
    jsonb_build_object('key', _key, 'has_file', _file_path is not null));
  return public.runner__kyc_summary(v_id);
end;
$$;

comment on function public.runner_save_kyc_answer(text, jsonb, text) is
  'Save one Know-Your-Runner answer. Codes: requirement_not_found, kyc_approved_locked, kyc_under_review, invalid_answer (detail = why), invalid_file_path. File answers store { name, size, mime } in _value and the <runner_id>/… path in _file_path.';

create or replace function public.runner_submit_kyc()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.runner__resolve();
  v_status  public.kyc_status;
  v_summary jsonb;
  v_name    text;
begin
  insert into public.runner_kyc (runner_id) values (v_id) on conflict (runner_id) do nothing;
  select k.status into v_status from public.runner_kyc k where k.runner_id = v_id for update;
  if v_status = 'approved'  then raise exception 'kyc_approved_locked' using errcode = 'P0001'; end if;
  if v_status = 'submitted' then raise exception 'kyc_under_review' using errcode = 'P0001'; end if;

  v_summary := public.runner__kyc_summary(v_id);
  if not (v_summary ->> 'can_submit')::boolean then
    raise exception 'kyc_incomplete' using errcode = 'P0001', detail = (v_summary -> 'missing')::text;
  end if;

  update public.runner_kyc
     set status = 'submitted', submitted_at = now(), reviewed_by = null, reviewed_at = null, review_note = null
   where runner_id = v_id;

  select p.display_name into v_name from public.profiles p where p.id = v_id;
  perform public.runner__notify(v_id, 'kyc_submitted',
    'Your documents are with us',
    'We check new riders within a working day. You will get a message here the moment you are approved.',
    null, '{}'::jsonb, false);

  perform public.runner__audit(v_id, 'kyc.submitted', 'runner', v_id,
    jsonb_build_object('answered', v_summary -> 'answered', 'required', v_summary -> 'required'));
  return public.runner__kyc_summary(v_id);
end;
$$;

comment on function public.runner_submit_kyc() is
  'Send Know-Your-Runner for review. Codes: kyc_approved_locked, kyc_under_review, kyc_incomplete (detail = a JSON array of the missing requirement keys).';

-- ----------------------------------------------------------------------------
-- 8. Profile and preferences
-- ----------------------------------------------------------------------------

create or replace function public.runner_update_profile(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.runner__resolve();
  v_name    text;
  v_plate   text;
  -- array_append, not `||`: `text[] || 'literal'` resolves to anyarray||anyarray
  -- and fails at run time with 22P02 malformed array literal.
  v_changed text[] := array[]::text[];
begin
  if _payload is null or jsonb_typeof(_payload) <> 'object' then
    raise exception 'payload_required' using errcode = 'P0001';
  end if;

  -- profiles.phone mirrors auth.users.phone, which is the rider's login. Moving
  -- one without the other silently breaks sign-in, and only GoTrue can move the
  -- other, so this RPC refuses rather than half-doing it.
  if _payload ? 'phone' then
    raise exception 'phone_change_unsupported' using errcode = 'P0001',
      detail = 'change the number through the phone-change flow in Security, not here';
  end if;

  if _payload ? 'display_name' then
    v_name := trim(coalesce(_payload ->> 'display_name', ''));
    if length(v_name) not between 2 and 60 then
      raise exception 'invalid_display_name' using errcode = 'P0001', detail = '2 to 60 characters';
    end if;
    update public.profiles set display_name = v_name where id = v_id;
    v_changed := array_append(v_changed, 'display_name');
  end if;

  if _payload ? 'language' then
    if (_payload ->> 'language') not in ('en', 'ig') then
      raise exception 'invalid_language' using errcode = 'P0001', detail = 'en or ig';
    end if;
    update public.profiles set language = (_payload ->> 'language')::public.locale where id = v_id;
    v_changed := array_append(v_changed, 'language');
  end if;

  if _payload ? 'village_id' then
    if (_payload ->> 'village_id') is not null
       and not exists (select 1 from public.villages x where x.id = (_payload ->> 'village_id')::uuid) then
      raise exception 'village_not_found' using errcode = 'P0001';
    end if;
    update public.profiles set village_id = nullif(_payload ->> 'village_id', '')::uuid where id = v_id;
    v_changed := array_append(v_changed, 'village_id');
  end if;

  if _payload ? 'vehicle_type' then
    if (_payload ->> 'vehicle_type') not in ('motorcycle', 'bicycle', 'car', 'foot') then
      raise exception 'invalid_vehicle_type' using errcode = 'P0001', detail = 'motorcycle, bicycle, car or foot';
    end if;
    update public.runners set vehicle_type = (_payload ->> 'vehicle_type')::public.vehicle_type where user_id = v_id;
    v_changed := array_append(v_changed, 'vehicle_type');
  end if;

  if _payload ? 'plate_number' then
    v_plate := nullif(upper(trim(coalesce(_payload ->> 'plate_number', ''))), '');
    if v_plate is not null and v_plate !~ '^[A-Z0-9][A-Z0-9 -]{2,14}$' then
      raise exception 'invalid_plate_number' using errcode = 'P0001', detail = '3 to 15 letters, digits, spaces or dashes';
    end if;
    update public.runners set plate_number = v_plate where user_id = v_id;
    v_changed := array_append(v_changed, 'plate_number');
  end if;

  if array_length(v_changed, 1) is null then
    raise exception 'nothing_to_update' using errcode = 'P0001';
  end if;

  perform public.runner__audit(v_id, 'profile.updated', 'runner', v_id,
    jsonb_build_object('changed', to_jsonb(v_changed)));
  return public.runner__today_row(v_id);
end;
$$;

comment on function public.runner_update_profile(jsonb) is
  'Keys: display_name, language (en|ig), village_id, vehicle_type, plate_number. A `phone` key raises phone_change_unsupported — profiles.phone mirrors the login and only GoTrue may move it. Other codes: payload_required, invalid_display_name, invalid_language, village_not_found, invalid_vehicle_type, invalid_plate_number, nothing_to_update. Returns the runner_today row.';

create or replace function public.runner_update_preferences(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.runner__resolve();
  v_before jsonb;
  v_prefs  jsonb;
  v_key    text;
  v_value  jsonb;
begin
  if _payload is null or jsonb_typeof(_payload) <> 'object' then
    raise exception 'payload_required' using errcode = 'P0001';
  end if;

  select coalesce(r.preferences, '{}'::jsonb) into v_before from public.runners r where r.user_id = v_id;
  v_prefs := v_before;

  for v_key, v_value in select * from jsonb_each(_payload) loop
    case v_key
      when 'theme' then
        if jsonb_typeof(v_value) <> 'null' and (v_value #>> '{}') not in ('light', 'dark', 'system') then
          raise exception 'invalid_theme' using errcode = 'P0001', detail = 'light, dark or system';
        end if;
      when 'auto_accept' then
        -- Reserved. We do not build auto-accept in this round; the key exists so
        -- the preference survives when we do, and so nothing else claims it.
        if jsonb_typeof(v_value) not in ('boolean', 'null') then
          raise exception 'invalid_preference_value' using errcode = 'P0001', detail = 'auto_accept is a boolean';
        end if;
        if jsonb_typeof(v_value) = 'boolean' and (v_value)::boolean then
          raise exception 'not_available' using errcode = 'P0001', detail = 'auto-accept is not switched on yet';
        end if;
      when 'keep_screen_awake' then
        if jsonb_typeof(v_value) not in ('boolean', 'null') then
          raise exception 'invalid_preference_value' using errcode = 'P0001', detail = 'keep_screen_awake is a boolean';
        end if;
      when 'offer_sound' then
        if jsonb_typeof(v_value) not in ('boolean', 'null') then
          raise exception 'invalid_preference_value' using errcode = 'P0001', detail = 'offer_sound is a boolean';
        end if;
      else
        raise exception 'invalid_preference_key' using errcode = 'P0001', detail = v_key;
    end case;

    if jsonb_typeof(v_value) = 'null' then
      v_prefs := v_prefs - v_key;
    else
      v_prefs := v_prefs || jsonb_build_object(v_key, v_value);
    end if;
  end loop;

  update public.runners set preferences = v_prefs where user_id = v_id;

  perform public.runner__audit(v_id, 'preferences.updated', 'runner', v_id,
    jsonb_build_object('before', v_before, 'after', v_prefs,
                       'changed', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(_payload) k)));
  return v_prefs;
end;
$$;

comment on function public.runner_update_preferences(jsonb) is
  'Keys: theme (light|dark|system), offer_sound, keep_screen_awake, auto_accept (reserved — setting it true raises not_available). A JSON null removes a key. Codes: payload_required, invalid_theme, invalid_preference_key (detail = the key), invalid_preference_value, not_available. Returns the whole preferences object.';

-- ----------------------------------------------------------------------------
-- 9. Admin RPCs
-- ----------------------------------------------------------------------------

create or replace function public.admin_review_runner_kyc(_runner_id uuid, _decision text, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
  v_status public.kyc_status;
  v_name   text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _decision not in ('approved', 'rejected', 'changes_requested') then raise exception 'bad_decision' using errcode = 'P0001'; end if;
  if _decision <> 'approved' and nullif(trim(coalesce(_note, '')), '') is null then raise exception 'note_required' using errcode = 'P0001'; end if;

  select p.display_name into v_name from public.profiles p join public.runners r on r.user_id = p.id where p.id = _runner_id;
  if v_name is null then raise exception 'runner_not_found' using errcode = 'P0001'; end if;

  insert into public.runner_kyc (runner_id) values (_runner_id) on conflict (runner_id) do nothing;
  select to_jsonb(x) into v_before from public.admin_runner_kyc_queue x
   where x.subject = 'runner' and x.subject_id = _runner_id;
  select k.status into v_status from public.runner_kyc k where k.runner_id = _runner_id for update;
  if v_status = 'not_started' then raise exception 'kyc_not_submitted' using errcode = 'P0001'; end if;

  update public.runner_kyc
     set status      = _decision::public.kyc_status,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         review_note = nullif(trim(coalesce(_note, '')), '')
   where runner_id = _runner_id;

  update public.runners
     set verified_at = case when _decision = 'approved' then now() end,
         verified_by = case when _decision = 'approved' then auth.uid() end
   where user_id = _runner_id;

  -- A rider who is no longer verified must not stay online taking jobs.
  if _decision <> 'approved' then
    update public.runner_status
       set status = 'offline', online_since = null, last_seen_at = now()
     where user_id = _runner_id and status in ('online', 'on_delivery');
  end if;

  perform public.runner__notify(_runner_id,
    case _decision when 'approved' then 'kyc_approved' when 'rejected' then 'kyc_rejected' else 'kyc_changes_requested' end,
    case _decision when 'approved' then 'You are approved to ride'
                   when 'rejected' then 'We could not approve you'
                   else 'One more thing before you can ride' end,
    case _decision when 'approved' then 'Go online on the Today screen and you will start receiving jobs.'
                   else coalesce(nullif(trim(_note), ''), 'Open Account → Onboarding to see what to change.') end,
    null, jsonb_build_object('decision', _decision), true);

  perform public.runner__audit(_runner_id, 'kyc.' || _decision, 'runner', _runner_id,
    jsonb_build_object('note', nullif(trim(coalesce(_note, '')), ''), 'previous_status', v_status));

  select to_jsonb(x) into v_row from public.admin_runner_kyc_queue x
   where x.subject = 'runner' and x.subject_id = _runner_id;
  perform public.admin__audit('runner_kyc_reviewed', 'runner', _runner_id, v_before,
                              v_row || jsonb_build_object('decision', _decision, 'note', _note));
  return v_row;
end;
$$;

comment on function public.admin_review_runner_kyc(uuid, text, text) is
  'Approve / reject / request changes on Know-Your-Runner. Admin only. Approving stamps runners.verified_at (which is what runner_set_status checks); anything else clears it and forces the rider offline. Codes: forbidden, bad_decision, note_required, runner_not_found, kyc_not_submitted.';

create or replace function public.admin_set_runner_status(_runner_id uuid, _status text, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
  v_note   text := nullif(trim(coalesce(_note, '')), '');
  v_order  public.orders%rowtype;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _status not in ('active', 'suspended') then
    raise exception 'bad_status' using errcode = 'P0001', detail = 'active or suspended';
  end if;
  if _status = 'suspended' and v_note is null then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  select to_jsonb(x) into v_before from public.admin_runner_directory x where x.user_id = _runner_id;
  v_order := public.runner__active_order(_runner_id);

  update public.runners
     set suspended_at     = case when _status = 'suspended' then now() end,
         suspended_reason = case when _status = 'suspended' then v_note end
   where user_id = _runner_id;

  insert into public.runner_status (user_id, status, last_seen_at)
  values (_runner_id, case when _status = 'suspended' then 'suspended' else 'offline' end::public.runner_availability, now())
  on conflict (user_id) do update
    set status = case when _status = 'suspended' then 'suspended' else 'offline' end::public.runner_availability,
        online_since = null,
        last_seen_at = now();

  if _status = 'suspended' then
    update public.runner_offers set status = 'expired', responded_at = now()
     where runner_id = _runner_id and status = 'pending';
  end if;

  perform public.runner__notify(_runner_id,
    case when _status = 'suspended' then 'runner_suspended' else 'runner_reinstated' end,
    case when _status = 'suspended' then 'Your account is on hold' else 'You can ride again' end,
    case when _status = 'suspended' then coalesce(v_note, 'Errand support has paused your account.') || ' Call support if you think this is a mistake.'
         else coalesce(v_note, 'Your account is active again.') || ' Go online on Today to start receiving jobs.' end,
    null, jsonb_build_object('status', _status), true);

  perform public.runner__audit(_runner_id,
    case when _status = 'suspended' then 'account.suspended' else 'account.reinstated' end,
    'runner', _runner_id,
    jsonb_build_object('note', v_note, 'had_active_order', v_order.ref));

  select to_jsonb(x) into v_row from public.admin_runner_directory x where x.user_id = _runner_id;
  perform public.admin__audit(case when _status = 'suspended' then 'runner_suspended' else 'runner_reinstated' end,
                              'runner', _runner_id, v_before, v_row || jsonb_build_object('note', _note));
  return v_row || jsonb_build_object('had_active_order', to_jsonb(v_order.ref));
end;
$$;

comment on function public.admin_set_runner_status(uuid, text, text) is
  'Suspend or reinstate a runner. Admin only; suspending needs a reason and expires their pending offers. It does NOT take a live delivery off them — the returned had_active_order tells you to reassign it on /orders first. Codes: forbidden, bad_status, reason_required, runner_not_found.';

-- ----------------------------------------------------------------------------
-- 10. Grants
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'runner\_%' or p.proname like 'admin\_%runner\_%')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'runner\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;
