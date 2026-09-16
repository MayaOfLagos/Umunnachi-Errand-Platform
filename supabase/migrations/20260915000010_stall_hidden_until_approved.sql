-- A stall is hidden until it is approved (fix-first build, F1 + F2)
-- ============================================================================
-- Lifecycle agent. docs/fix-first-build/01-CONTRACT.md F1 and F2;
-- docs/glovo-lessons/02-vendor-onboarding-plan.md "Fix first" F1 and F2.
--
-- Before this file
--   * admin_create_vendor inserted `open` unless told otherwise, so every stall
--     ops created was public with KYC not started. Its owner could not accept
--     (entitlements lock `orders` with reason `onboarding`) and five minutes
--     later orders_auto_decline_stale cancelled and refunded the customer.
--   * admin_set_vendor_status opened any stall.
--   * vendor_set_open refused only `suspended` and `pending_review`, so a stall
--     moved to `closed` before approval could be opened by its owner -- the same
--     trap by a second door. The plan does not name this path; see the report.
--   * admin_review_kyc('approved') set is_verified and nothing else, told the
--     owner "Everything on Errand is now unlocked", and left the stall at
--     pending_review, where vendor_set_open refuses.
--
-- After it
--   1. vendor__set_attendance(_vendor_id, _open, _source, _note) is the one
--      writer of vendor_attendance_events: the status write, the attendance row
--      and the vendor audit row, extracted unchanged from vendor_set_open.
--      Internal, service_role only.
--   2. vendor_set_open calls it, and refuses to OPEN a stall whose KYC is not
--      approved and which is not grandfathered by is_verified: `kyc_not_approved`.
--      Closing is never refused.
--   3. admin_create_vendor defaults to pending_review and refuses an explicit
--      `open`: a stall being created has no approved KYC.
--   4. admin_set_vendor_status refuses `open` with `kyc_not_approved` unless
--      vendor_kyc.status = 'approved' or vendors.is_verified (the second clause
--      covers the stalls grandfathered by 20260908000004's pre-KYC backfill).
--      closed, suspended and pending_review stay unconditional, so ops can always
--      take a stall off the shelf.
--   5. admin_review_kyc gains `_keep_hidden boolean default false`; the
--      three-argument signature is dropped (a new parameter is an overload, not
--      a replacement). On approval a stall at pending_review moves to `closed`
--      through vendor__set_attendance with source `admin` -- closed, never open:
--      the owner performs the act of opening. With _keep_hidden it stays at
--      pending_review. open, closed and suspended are never touched. The
--      notification says what is true for the stall's real status.
--   6. Backfill (brief decision 1): the stalls that are open without approved
--      KYC move to `closed` through vendor__set_attendance. Exactly Ikenna Gas &
--      Household and Uche Suya Spot are expected; any other stall stops the
--      migration rather than being moved.
--
-- No audit row is written for a refusal. A row written before a `raise` rolls
-- back with it; the refusal is the raise.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The one writer of attendance
-- ----------------------------------------------------------------------------

create or replace function public.vendor__set_attendance(
  _vendor_id uuid,
  _open      boolean,
  _source    text,
  _note      text
)
returns public.vendor_attendance_events
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_event public.vendor_attendance_events%rowtype;
  v_note  text := nullif(trim(coalesce(_note, '')), '');
begin
  if _vendor_id is null or _open is null then
    raise exception 'attendance_args_required' using errcode = 'P0001';
  end if;
  if _source is null or _source not in ('vendor', 'admin', 'system') then
    raise exception 'bad_attendance_source' using errcode = 'P0001', detail = coalesce(_source, '');
  end if;

  update public.vendors
     set status = case when _open then 'open'::public.vendor_status else 'closed'::public.vendor_status end
   where id = _vendor_id;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  insert into public.vendor_attendance_events (vendor_id, actor_id, action, note, source)
  values (_vendor_id, auth.uid(), case when _open then 'open' else 'close' end, v_note, _source)
  returning * into v_event;

  perform public.vendor__audit(_vendor_id, case when _open then 'stall.opened' else 'stall.closed' end, 'vendor', _vendor_id,
                               jsonb_build_object('note', v_note, 'source', _source, 'attendance_id', v_event.id));
  return v_event;
end;
$$;

comment on function public.vendor__set_attendance(uuid, boolean, text, text) is
  'Internal. The one writer of vendor_attendance_events: sets vendors.status to open or closed, writes the attendance row (actor auth.uid(), the given source and note) and the stall.opened / stall.closed vendor audit row. Callers authorise and check state first: vendor_set_open (owner or admin) and admin_review_kyc (approval moves pending_review to closed). service_role only.';

revoke all on function public.vendor__set_attendance(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.vendor__set_attendance(uuid, boolean, text, text) to service_role;

comment on table public.vendor_attendance_events is
  'Stall opened / closed, by whom, from where. Written by vendor__set_attendance only, which vendor_set_open and admin_review_kyc call.';

-- ----------------------------------------------------------------------------
-- 2. vendor_set_open: the owner opens, and only an approved stall opens
-- ----------------------------------------------------------------------------

create or replace function public.vendor_set_open(_vendor_id uuid, _open boolean, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.vendor__resolve(_vendor_id);
  v_vendor  public.vendors%rowtype;
  v_kyc     public.kyc_status;
  v_source  text;
  v_event   public.vendor_attendance_events%rowtype;
  v_actor   text;
begin
  if _open is null then raise exception 'open_required' using errcode = 'P0001'; end if;

  select * into v_vendor from public.vendors where id = v_id for update;
  if v_vendor.status = 'suspended'      then raise exception 'vendor_suspended' using errcode = 'P0001', detail = coalesce(v_vendor.suspended_reason, ''); end if;
  if v_vendor.status = 'pending_review' then raise exception 'vendor_pending_review' using errcode = 'P0001'; end if;

  if (v_vendor.status = 'open') = _open then
    return jsonb_build_object('vendor_id', v_id, 'status', v_vendor.status, 'is_open', _open, 'changed', false, 'event', null);
  end if;

  -- Opening needs approval, the same rule admin_set_vendor_status applies.
  -- Closing never does.
  if _open then
    select k.status into v_kyc from public.vendor_kyc k where k.vendor_id = v_id;
    if coalesce(v_kyc, 'not_started') <> 'approved' and not coalesce(v_vendor.is_verified, false) then
      raise exception 'kyc_not_approved' using errcode = 'P0001',
        detail = coalesce(v_kyc, 'not_started')::text,
        hint   = 'The stall can open once Errand approves its Know Your Vendor details.';
    end if;
  end if;

  v_source := case when v_vendor.owner_id = auth.uid() then 'vendor' else 'admin' end;
  v_event  := public.vendor__set_attendance(v_id, _open, v_source, _note);

  select display_name into v_actor from public.profiles where id = auth.uid();
  return jsonb_build_object(
    'vendor_id', v_id,
    'status', case when _open then 'open' else 'closed' end,
    'is_open', _open,
    'changed', true,
    'event', jsonb_build_object('id', v_event.id, 'action', v_event.action, 'note', v_event.note, 'source', v_event.source,
                                'actor_id', v_event.actor_id, 'actor_name', v_actor, 'created_at', v_event.created_at));
end;
$$;

revoke all on function public.vendor_set_open(uuid, boolean, text) from public, anon;
grant execute on function public.vendor_set_open(uuid, boolean, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. admin_create_vendor: hidden by default
-- ----------------------------------------------------------------------------

create or replace function public.admin_create_vendor(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid;
  v_slug   text;
  v_base   text;
  v_n      int := 1;
  v_owner  uuid := (_payload ->> 'owner_id')::uuid;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if coalesce(_payload ->> 'name', '') = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
  if v_owner is null or not exists (select 1 from public.profiles where id = v_owner) then
    raise exception 'owner_not_found' using errcode = 'P0001';
  end if;
  if _payload ->> 'category' is null then raise exception 'category_required' using errcode = 'P0001'; end if;
  if _payload ->> 'lat' is null or _payload ->> 'lng' is null then raise exception 'location_required' using errcode = 'P0001'; end if;

  -- A stall being created has no approved KYC, so it cannot be created open.
  if _payload ->> 'status' = 'open' then
    raise exception 'kyc_not_approved' using errcode = 'P0001', detail = 'not_started',
      hint = 'A new stall starts hidden (pending review). Approve its KYC first; approval moves it to closed and its owner opens it.';
  end if;

  v_base := public.admin__slugify(_payload ->> 'name');
  if v_base = '' then v_base := 'vendor'; end if;
  v_slug := v_base;
  while exists (select 1 from public.vendors where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n::text;
  end loop;

  insert into public.vendors
    (owner_id, name, slug, tagline, category, market_id, village_id, location, phone, status,
     opens_at, closes_at, min_order_kobo)
  values
    (v_owner,
     _payload ->> 'name',
     v_slug,
     _payload ->> 'tagline',
     (_payload ->> 'category')::public.vendor_category,
     (_payload ->> 'market_id')::uuid,
     (_payload ->> 'village_id')::uuid,
     ST_SetSRID(ST_MakePoint((_payload ->> 'lng')::float8, (_payload ->> 'lat')::float8), 4326)::geography,
     _payload ->> 'phone',
     coalesce((_payload ->> 'status')::public.vendor_status, 'pending_review'),
     (_payload ->> 'opens_at')::time,
     (_payload ->> 'closes_at')::time,
     coalesce((_payload ->> 'min_order_kobo')::bigint, 100000))
  returning id into v_id;

  insert into public.user_roles (user_id, role) values (v_owner, 'vendor_owner') on conflict do nothing;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = v_id;
  perform public.admin__audit('vendor_created', 'vendor', v_id, null, v_row);
  return v_row;
end;
$$;

revoke all on function public.admin_create_vendor(jsonb) from public, anon;
grant execute on function public.admin_create_vendor(jsonb) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. admin_set_vendor_status: opening needs approval
-- ----------------------------------------------------------------------------

create or replace function public.admin_set_vendor_status(_vendor_id uuid, _status public.vendor_status, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before   jsonb;
  v_row      jsonb;
  v_kyc      public.kyc_status;
  v_verified boolean;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_vendors x where x.id = _vendor_id;
  if v_before is null then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  -- Opening needs approved KYC, or the grandfathered is_verified flag. closed,
  -- suspended and pending_review are unconditional. No audit row is written for
  -- the refusal: it would roll back with the raise. The refusal is the raise.
  if _status = 'open' then
    select v.is_verified, k.status
      into v_verified, v_kyc
      from public.vendors v
      left join public.vendor_kyc k on k.vendor_id = v.id
     where v.id = _vendor_id
       for update of v;
    if coalesce(v_kyc, 'not_started') <> 'approved' and not coalesce(v_verified, false) then
      raise exception 'kyc_not_approved' using errcode = 'P0001',
        detail = coalesce(v_kyc, 'not_started')::text,
        hint   = 'Approve the stall''s KYC on its KYC tab first. Closing or suspending a stall needs no approval.';
    end if;
  end if;

  update public.vendors
     set status = _status,
         suspended_reason = case when _status = 'suspended' then _reason else null end
   where id = _vendor_id;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = _vendor_id;
  perform public.admin__audit('vendor_status_changed', 'vendor', _vendor_id, v_before,
                              v_row || jsonb_build_object('status', _status, 'reason', _reason));
  return v_row;
end;
$$;

comment on function public.admin_set_vendor_status(uuid, public.vendor_status, text) is
  'Admin. Moves a stall to any status. `open` raises kyc_not_approved (detail = the KYC status) unless vendor_kyc.status = approved or vendors.is_verified; closed, suspended and pending_review are unconditional. The refusal writes no audit row, because a row written before a raise rolls back with it.';

revoke all on function public.admin_set_vendor_status(uuid, public.vendor_status, text) from public, anon;
grant execute on function public.admin_set_vendor_status(uuid, public.vendor_status, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. admin_review_kyc: approval moves a hidden stall to closed
-- ----------------------------------------------------------------------------

drop function if exists public.admin_review_kyc(uuid, text, text);

create function public.admin_review_kyc(
  _vendor_id   uuid,
  _decision    text,
  _note        text    default null,
  _keep_hidden boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor public.vendors%rowtype;
  v_before jsonb;
  v_row    jsonb;
  v_status public.kyc_status;
  v_note   text := nullif(trim(coalesce(_note, '')), '');
  v_hidden boolean := coalesce(_keep_hidden, false);
  v_stall  public.vendor_status;
  v_body   text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _decision is null or _decision not in ('approved', 'rejected', 'changes_requested') then raise exception 'bad_decision' using errcode = 'P0001'; end if;
  if _decision <> 'approved' and v_note is null then raise exception 'note_required' using errcode = 'P0001'; end if;

  select * into v_vendor from public.vendors where id = _vendor_id for update;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  insert into public.vendor_kyc (vendor_id) values (_vendor_id) on conflict (vendor_id) do nothing;
  select to_jsonb(x) into v_before from public.admin_kyc_queue x where x.vendor_id = _vendor_id;
  select k.status into v_status from public.vendor_kyc k where k.vendor_id = _vendor_id for update;
  if v_status = 'not_started' then raise exception 'kyc_not_submitted' using errcode = 'P0001'; end if;

  update public.vendor_kyc
     set status = _decision::public.kyc_status,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         review_note = v_note
   where vendor_id = _vendor_id;

  update public.vendors
     set is_verified = (_decision = 'approved'),
         verified_at = case when _decision = 'approved' then now() end
   where id = _vendor_id;

  -- Approval moves a hidden stall to closed, never open, so the owner performs
  -- the act of opening and the attendance event has a real actor. A stall that
  -- is already open, closed or suspended is left exactly where it is.
  v_stall := v_vendor.status;
  if _decision = 'approved' and v_vendor.status = 'pending_review' and not v_hidden then
    perform public.vendor__set_attendance(_vendor_id, false, 'admin',
      'KYC approved: moved from pending review to closed, ready for the owner to open.');
    v_stall := 'closed';
  end if;

  v_body := case
    when _decision <> 'approved' then coalesce(v_note, 'Open Onboarding to see what to change.')
    when v_stall = 'closed' then
      v_vendor.name || ' is approved. Open your stall from the Errand app when you are ready to take orders.'
    when v_stall = 'open' then
      v_vendor.name || ' is approved, and your stall is open to customers.'
    when v_stall = 'pending_review' then
      v_vendor.name || ' is approved. Errand has not made your stall visible to customers yet; you can open it once it has.'
    else
      v_vendor.name || ' is approved, but your stall is suspended. Talk to Errand support to have it reinstated.'
  end;

  perform public.vendor__notify(v_vendor.owner_id,
    case _decision when 'approved' then 'kyc_approved' when 'rejected' then 'kyc_rejected' else 'kyc_changes_requested' end,
    case _decision when 'approved' then 'Your stall is verified' when 'rejected' then 'Verification was not approved' else 'Verification needs a change' end,
    v_body,
    null, jsonb_build_object('decision', _decision, 'stall_status', v_stall), true);

  perform public.vendor__audit(_vendor_id, 'kyc.' || _decision, 'vendor', _vendor_id,
                               jsonb_build_object('note', v_note, 'previous_status', v_status,
                                                  'stall_status_before', v_vendor.status, 'stall_status_after', v_stall,
                                                  'keep_hidden', v_hidden));

  select to_jsonb(x) into v_row from public.admin_kyc_queue x where x.vendor_id = _vendor_id;
  perform public.admin__audit('kyc_reviewed', 'vendor', _vendor_id, v_before,
                              v_row || jsonb_build_object('decision', _decision, 'note', _note, 'keep_hidden', v_hidden,
                                                          'stall_status_before', v_vendor.status, 'stall_status_after', v_stall));
  return v_row;
end;
$$;

comment on function public.admin_review_kyc(uuid, text, text, boolean) is
  'Admin. Approve, reject or request changes on a stall''s KYC (a note is required unless approving; not_started raises kyc_not_submitted). Sets vendors.is_verified. On approval a stall at pending_review moves to closed through vendor__set_attendance (source admin) unless _keep_hidden; open, closed and suspended stalls are never moved. Notifies the owner with a sentence true for the stall''s real status, audits both logs, returns the admin_kyc_queue row.';

revoke all on function public.admin_review_kyc(uuid, text, text, boolean) from public, anon;
grant execute on function public.admin_review_kyc(uuid, text, text, boolean) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. Backfill: the stalls that are open without approval (brief decision 1)
-- ----------------------------------------------------------------------------
-- Moved to `closed`, not `pending_review`: both have taken orders, so they stay
-- browsable with their history and their owners reopen them the normal way once
-- KYC is approved. The predicate is the one admin_set_vendor_status now refuses
-- to open. Any stall other than the two the brief names stops the migration.

do $backfill$
declare
  r            record;
  v_expected   constant text[] := array['Ikenna Gas & Household', 'Uche Suya Spot'];
  v_found      text[] := '{}';
  v_unexpected text[] := '{}';
  v_moved      int := 0;
begin
  -- Pass one decides nothing and moves nothing. It only asks whether the live
  -- database still looks like the brief. A stall nobody decided on stops the
  -- migration here, with its name, rather than being quietly closed.
  for r in
    select v.id, v.name, coalesce(k.status, 'not_started')::text as kyc
      from public.vendors v
      left join public.vendor_kyc k on k.vendor_id = v.id
     where v.status = 'open'
       and coalesce(k.status, 'not_started') <> 'approved'
       and not coalesce(v.is_verified, false)
     order by v.name
  loop
    v_found := v_found || r.name;
    if not (r.name = any (v_expected)) then
      v_unexpected := v_unexpected || format('%s (%s, KYC %s)', r.name, r.id, r.kyc);
    end if;
  end loop;

  if array_length(v_unexpected, 1) is not null then
    raise exception
      'F1 backfill stopped. These stalls are open without approved KYC and are not the ones the brief decided: %. Expected only %. Decide each one by hand and write the decision into the brief before running this migration.',
      array_to_string(v_unexpected, '; '), array_to_string(v_expected, ', ')
      using errcode = 'P0001';
  end if;

  -- Pass two moves exactly the stalls pass one accepted.
  for r in
    select v.id, v.name, coalesce(k.status, 'not_started')::text as kyc
      from public.vendors v
      left join public.vendor_kyc k on k.vendor_id = v.id
     where v.status = 'open'
       and coalesce(k.status, 'not_started') <> 'approved'
       and not coalesce(v.is_verified, false)
     order by v.name
  loop
    perform public.vendor__set_attendance(r.id, false, 'admin',
      'Fix-first build F1 (20260915000010): this stall was open before its KYC was approved. Closed until KYC is approved; the owner reopens it then.');
    v_moved := v_moved + 1;
    raise notice 'F1 backfill: % (%) moved open -> closed, KYC %', r.name, r.id, r.kyc;
  end loop;

  raise notice 'F1 backfill: % stall(s) moved (%), expected %',
    v_moved, coalesce(array_to_string(v_found, ', '), 'none'), array_to_string(v_expected, ', ');

  -- Fewer than the two the brief names is not an error: a freshly seeded
  -- database creates them `closed` (scripts/seed-demo.mjs), so the backfill is a
  -- no-op there. More than two, or a different name, was stopped above.
  if v_moved <> array_length(v_expected, 1) then
    raise notice 'F1 backfill: this database did not hold all % of the stalls the brief named; that is expected on a freshly seeded database.',
      array_length(v_expected, 1);
  end if;

  if exists (
    select 1
      from public.vendors v
      left join public.vendor_kyc k on k.vendor_id = v.id
     where v.status = 'open'
       and coalesce(k.status, 'not_started') <> 'approved'
       and not coalesce(v.is_verified, false)
  ) then
    raise exception 'F1 backfill did not clear every open stall without approved KYC' using errcode = 'P0001';
  end if;
end
$backfill$;
