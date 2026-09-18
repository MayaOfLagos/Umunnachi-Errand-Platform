-- Admin-control build, P1 (audit M4, D.2, D.3, DB-C1, DB-O2, F55; decision 4:
-- plans are admin-defined, featured listing among it).
--
-- WHAT CHANGES
--
-- 1. Featured. A customer sees a stall as featured when the admin starred it
--    (vendors.is_featured, unchanged) OR the stall holds the `featured_listing`
--    feature — from its plan, from an admin grant (vendor_feature_overrides), or
--    because it is billing-exempt. customer_vendors.is_featured now carries
--    that effective value; the customer app already reads that column and
--    already uses it only to break a tie inside a distance band
--    (ranking.ts, fix-second A6), so ADR-004 holds: featured never outranks a
--    nearer stall.
--
--    A customer cannot call vendor_has_feature (it resolves the caller as the
--    owner or an admin) and vendor_billing_resolve filters its rows by caller,
--    so the state is split: vendor__billing_state is the old body with no
--    caller filter (internal), vendor_billing_resolve is that plus the same
--    filter (every caller sees exactly what it saw before), and
--    vendor__feature_on answers one key for one stall without the eleven-key
--    loop (vendor__entitlements costs ~5 ms a stall; the catalogue cannot pay
--    that per row). vendor_featured_listing_on is the one piece a customer may
--    execute: a boolean the catalogue already shows as a pill.
--
-- 2. Runner priority dispatch. The dispatch tie-break used to come from the
--    plan's dispatch_boost alone, ignoring the feature list and the per-rider
--    overrides. Now priority_dispatch drives it: with the feature off (not in
--    the plan, lapsed, or withdrawn for one rider) the boost is 0; with it on,
--    the boost is the plan's dispatch_boost, and an admin's per-rider grant
--    gives at least `dispatch.granted_boost` (new, default 1). Runner Plus
--    carried boost 1 without the feature; it gains `priority_dispatch` here so
--    no rider's rank changes (every runner plan with a boost above 0 that
--    lacked the feature gets it).
--
-- 3. The boost ceiling. It was the literal 2 in four places. It is now derived
--    from dispatch.grade_points: one less than the smallest gap between two
--    grades (9 with today's 0/10/20/30), and never more than 999, one less than
--    the weight of a distance band. A plan can therefore buy a tie-break inside
--    a band and a grade and never lift a rider past a better-graded or nearer
--    one (ADR-004). No plan boost changes today (1 and 2 stay 1 and 2). The
--    table CHECK becomes `>= 0`: the ceiling moves with a setting, so it is
--    enforced where the setting is read (admin_upsert_plan on write, and a
--    clamp in dispatch__plan_boost and at the call site on read).
--
-- 4. Feature keys come from the settings with no literal fallback.
--
-- 5. Features nothing reads are not sellable (F55). billing__features_not_in_use
--    names them — vendor priority_dispatch, runner surge_access — as a code fact
--    (a feature exists only when code enforces it; remove a key from that list
--    in the migration that gives it a reader). A plan may keep one it already
--    carries (vendor Pro carries priority_dispatch, Runner Pro carries
--    surge_access — owner call whether to untick them) but no plan may start
--    carrying one, and no admin may grant one to a stall or rider.
--    admin_billing_features gives the admin app the list with `in_use`, for the
--    plan editor and the per-stall and per-rider switches (Admin-Apps U5).
--
-- 6. The vendor feature list and the two vendor lock lists become public, so
--    the vendor app can say what a plan includes and what locks (PWA-Apps W4).
--
-- Large existing functions are edited by extracting the live definition and
-- replacing anchors that must occur exactly once, never by retyping them.

-- ---------------------------------------------------------------------------
-- Helpers for this migration's session only.
-- ---------------------------------------------------------------------------

create or replace function pg_temp.ac_edit_fn(_fn regprocedure, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src text;
  v_out text;
  i     int;
  n     int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_functiondef(_fn), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'ac_edit_fn %: anchor % occurs % times, expected once: %', _fn, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'ac_edit_fn %: no change', _fn; end if;
  execute v_out;
end;
$$;

create or replace function pg_temp.ac_edit_view(_view regclass, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src  text;
  v_out  text;
  v_opts text;
  i      int;
  n      int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_viewdef(_view, true), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'ac_edit_view %: anchor % occurs % times, expected once: %', _view, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'ac_edit_view %: no change', _view; end if;
  select array_to_string(c.reloptions, ', ') into v_opts from pg_class c where c.oid = _view;
  execute format('create or replace view %s%s as %s', _view,
                 case when v_opts is not null then ' with (' || v_opts || ')' else '' end, v_out);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Feature keys: the settings, no literal fallback.
-- ---------------------------------------------------------------------------

create or replace function public.billing__feature_keys(_audience text default 'vendor'::text)
 returns text[]
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  -- The settings rows are the only list. They are read-only in admin
  -- (admin__read_only_setting): a feature exists only when code enforces it.
  select public.billing__setting_array(
    case _audience
      when 'runner' then 'billing.runner_feature_keys'
      when 'all'    then 'billing.feature_keys'
      else               'billing.vendor_feature_keys'
    end,
    '{}'::text[]);
$function$;

-- ---------------------------------------------------------------------------
-- 5. Features nothing reads yet.
-- ---------------------------------------------------------------------------

create or replace function public.billing__features_not_in_use(_audience text default 'vendor'::text)
returns text[]
language sql
immutable
set search_path to 'public'
as $$
  -- A code fact, not a business setting: which plan features no function, view
  -- or app reads. Take a key out of this list in the same migration that gives
  -- it a reader.
  select case _audience
    when 'vendor' then array['priority_dispatch']::text[]
    when 'runner' then array['surge_access']::text[]
    else '{}'::text[]
  end;
$$;

comment on function public.billing__features_not_in_use(text) is
  'Plan features that nothing reads yet (vendor priority_dispatch, runner surge_access). No plan may start carrying one and no admin may grant one; a plan that already carries one keeps it until the admin unticks it.';

revoke all on function public.billing__features_not_in_use(text) from public, anon, authenticated;
grant execute on function public.billing__features_not_in_use(text) to service_role;

create or replace function public.admin_billing_features(_audience text default 'vendor'::text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _audience is null or _audience not in ('vendor', 'runner') then
    raise exception 'invalid_audience' using errcode = 'P0001', detail = coalesce(_audience, '');
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'key',         t.k,
             'in_use',      not (t.k = any (public.billing__features_not_in_use(_audience))),
             'never_gated', _audience = 'runner' and t.k = any (public.runner__never_gated()),
             'plans',       coalesce((select jsonb_agg(p.code order by p.sort_order, p.code)
                                        from public.subscription_plans p
                                       where p.audience::text = _audience and t.k = any (p.features)), '[]'::jsonb)
           ) order by t.ord), '[]'::jsonb)
    from unnest(public.billing__feature_keys(_audience)) with ordinality as t(k, ord));
end;
$$;

comment on function public.admin_billing_features(text) is
  'Admin only. The feature keys one audience''s plans may list, in order, each with in_use (false = nothing reads it, so it cannot be ticked or granted), never_gated (runner basics) and the codes of the plans that list it.';

revoke all on function public.admin_billing_features(text) from public, anon;
grant execute on function public.admin_billing_features(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. Featured: the vendor billing state without a caller filter.
-- ---------------------------------------------------------------------------

do $mig$
declare
  v_src     text;
  v_new     text;
  v_returns text;
  v_filter  text := E'\n  where (auth.jwt() ->> ''role'') is distinct from ''anon''\n    and (auth.uid() is null or v.owner_id = auth.uid() or public.has_role(auth.uid(), ''admin''));';
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_functiondef('public.vendor_billing_resolve(uuid)'::regprocedure), E'\r', '');

  if (length(v_src) - length(replace(v_src, v_filter, ''))) / length(v_filter) <> 1
     or (length(v_src) - length(replace(v_src, 'FUNCTION public.vendor_billing_resolve(_vendor_id uuid)', '')))
        / length('FUNCTION public.vendor_billing_resolve(_vendor_id uuid)') <> 1
  then
    raise exception 'vendor_billing_resolve has changed since this migration was written; redo the split by hand';
  end if;

  -- The state: the same body, no caller filter.
  v_new := replace(v_src, v_filter, ';');
  v_new := replace(v_new, 'FUNCTION public.vendor_billing_resolve(_vendor_id uuid)',
                          'FUNCTION public.vendor__billing_state(_vendor_id uuid)');
  execute v_new;

  -- The resolver: the state, filtered exactly as before.
  v_returns := substring(v_src from '(RETURNS TABLE\([^)]*\))');
  if v_returns is null then raise exception 'vendor_billing_resolve: no RETURNS TABLE clause found'; end if;
  execute 'CREATE OR REPLACE FUNCTION public.vendor_billing_resolve(_vendor_id uuid)' || E'\n ' || v_returns || E'\n'
       || E' LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''public''\nAS $function$\n'
       || E'  -- The state is vendor__billing_state (admin-control P1); this is its caller filter,\n'
       || E'  -- unchanged: a signed-in owner sees their stall, an admin every stall, an internal\n'
       || E'  -- caller (no JWT) every stall, anon nothing.\n'
       || E'  select s.*\n'
       || E'  from public.vendor__billing_state(_vendor_id) s\n'
       || E'  where (auth.jwt() ->> ''role'') is distinct from ''anon''\n'
       || E'    and (auth.uid() is null\n'
       || E'         or exists (select 1 from public.vendors v where v.id = s.vendor_id and v.owner_id = auth.uid())\n'
       || E'         or public.has_role(auth.uid(), ''admin''));\n'
       || '$function$';
end
$mig$;

comment on function public.vendor__billing_state(uuid) is
  'The vendor billing state for one stall with no caller filter (internal). vendor_billing_resolve is this plus its caller filter; vendor__feature_on reads it so a customer-facing read can ask about one feature.';

revoke all on function public.vendor__billing_state(uuid) from public, anon, authenticated;
grant execute on function public.vendor__billing_state(uuid) to service_role;

create or replace function public.vendor__feature_on(_vendor_id uuid, _feature text)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  st          record;
  v_keys      text[] := public.billing__feature_keys();
  v_kyc       public.kyc_status;
  v_ov        boolean;
  v_lock      text[];
  v_plan      text[];
begin
  -- One key of vendor__entitlements, answered without the other ten. The
  -- branches below are that function's, in its order; a QA assertion
  -- (scripts/qa/ac-p1-plans.test.sql) checks the two agree for every stall and
  -- every key. Change one, change both.
  if _feature is null or not (_feature = any (v_keys)) then return false; end if;

  select f.enabled into v_ov from public.vendor_feature_overrides f
   where f.vendor_id = _vendor_id and f.feature = _feature;
  if found then return coalesce(v_ov, false); end if;

  select k.status into v_kyc from public.vendor_kyc k where k.vendor_id = _vendor_id;
  if coalesce(v_kyc, 'not_started') <> 'approved' then return false; end if;

  select * into st from public.vendor__billing_state(_vendor_id);
  if st.vendor_id is null then return false; end if;
  if st.exempt then return true; end if;

  if st.mode = 'subscription' then
    v_lock := public.billing__setting_array('billing.locked_features_when_lapsed',
                array['branding', 'analytics', 'priority_dispatch', 'featured_listing']);
    v_plan := case when st.plan_id is not null then st.plan_features
                   else (select coalesce(array_agg(x), '{}') from unnest(v_keys) x where x <> all (v_lock)) end;
    if not (_feature = any (coalesce(v_plan, '{}'))) then return false; end if;
    if st.lapsed and _feature = any (v_lock) then return false; end if;
    return true;
  end if;

  v_lock := public.billing__setting_array('billing.locked_features_on_platform_pct',
              array['branding', 'analytics', 'priority_dispatch', 'featured_listing']);
  return not (_feature = any (v_lock));
end;
$$;

comment on function public.vendor__feature_on(uuid, text) is
  'Internal. Whether one feature is on for one stall, exactly as vendor__entitlements resolves it (override, KYC, exempt, plan, lapse, commission-model lock), with no caller check.';

revoke all on function public.vendor__feature_on(uuid, text) from public, anon, authenticated;
grant execute on function public.vendor__feature_on(uuid, text) to service_role;

create or replace function public.vendor_featured_listing_on(_vendor_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select public.vendor__feature_on(_vendor_id, 'featured_listing');
$$;

comment on function public.vendor_featured_listing_on(uuid) is
  'Whether a stall holds the featured_listing feature (plan, admin grant, or exempt). Readable by anyone who can read the catalogue: customer_vendors ORs it with the admin star. Answers one boolean and nothing about the stall''s plan or rate.';

revoke all on function public.vendor_featured_listing_on(uuid) from public;
grant execute on function public.vendor_featured_listing_on(uuid) to anon, authenticated, service_role;

select pg_temp.ac_edit_view('public.customer_vendors'::regclass,
  array['    v.is_featured,'],
  array['        CASE' || E'\n' ||
        '            WHEN v.is_featured THEN true' || E'\n' ||
        '            ELSE vendor_featured_listing_on(v.id)' || E'\n' ||
        '        END AS is_featured,']);

comment on view public.customer_vendors is
  'The catalogue as a customer sees it. is_featured is the admin star OR the featured_listing feature (plan, grant or exempt); the customer app uses it only to break a tie inside a distance band (ADR-004).';

-- ---------------------------------------------------------------------------
-- 3. The boost ceiling, from the grade points.
-- ---------------------------------------------------------------------------

create or replace function public.dispatch__max_boost()
returns integer
language sql
stable security definer
set search_path to 'public'
as $$
  -- One less than the smallest gap between two grades' points, so a boost can
  -- break a tie between equals and never reach a better grade; and never more
  -- than 999, one less than the weight of a distance band in
  -- find_dispatch_candidates (width_bucket * 1000), so it never crosses a band.
  -- The grade points are read exactly as find_dispatch_candidates reads them.
  with gp as (
    select public.score__setting_json('dispatch.grade_points',
             '{"bronze":0,"silver":10,"gold":20,"platinum":30}'::jsonb) as j
  ),
  pts as (
    select coalesce((gp.j ->> g::text)::int, 0) as p
    from gp, unnest(enum_range(null::public.runner_grade)) g
  ),
  gaps as (
    select p - lag(p) over (order by p) as gap from pts
  )
  select least(999, greatest(0, coalesce(min(gap), 1) - 1))::int
  from gaps where gap is not null;
$$;

comment on function public.dispatch__max_boost() is
  'The largest dispatch boost a plan or grant may give: one less than the smallest gap between two grades in dispatch.grade_points (9 with 0/10/20/30), capped at 999 so it never crosses a distance band. ADR-004.';

revoke all on function public.dispatch__max_boost() from public, anon, authenticated;
grant execute on function public.dispatch__max_boost() to service_role;

create or replace function public.admin_dispatch_boost_ceiling()
returns integer
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  return public.dispatch__max_boost();
end;
$$;

comment on function public.admin_dispatch_boost_ceiling() is
  'Admin only. The largest dispatch boost a plan may carry today, derived from dispatch.grade_points. The plan editor''s upper bound.';

revoke all on function public.admin_dispatch_boost_ceiling() from public, anon;
grant execute on function public.admin_dispatch_boost_ceiling() to authenticated, service_role;

alter table public.subscription_plans drop constraint subscription_plans_dispatch_boost_check;
alter table public.subscription_plans add constraint subscription_plans_dispatch_boost_check check (dispatch_boost >= 0);

-- ---------------------------------------------------------------------------
-- 2. Runner priority dispatch drives the boost.
-- ---------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values ('dispatch.granted_boost', '1'::jsonb,
        'Priority dispatch granted to one rider by an admin: the tie-break it gives inside a distance band and a grade, when the rider''s own plan gives less. Never more than the plan boost ceiling (one less than the smallest gap between two grades in dispatch.grade_points). 0 makes a grant do nothing.',
        false, false)
on conflict (key) do nothing;

update public.admin_settings
   set description = 'Points a grade is worth in dispatch ranking. A plan''s dispatch boost can never exceed one less than the smallest gap between two grades here, so a paid plan never outranks a better-graded rider (ADR-004). Keep every value under 1000, the weight of one distance band, or grade would start to beat distance.'
 where key = 'dispatch.grade_points';

create or replace function public.runner__feature_on(_runner_id uuid, _feature text)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  st     record;
  v_ov   boolean;
  v_lock text[];
begin
  -- One key of runner__entitlements, answered without the other eight. Same
  -- branches, same order; a QA assertion (scripts/qa/ac-p1-plans.test.sql)
  -- checks the two agree for every rider and every key. Change one, change both.
  if _feature is null or not (_feature = any (public.billing__feature_keys('runner'))) then return false; end if;
  -- The floor, last and unconditional there, so first here.
  if _feature = any (public.runner__never_gated()) then return true; end if;

  select f.enabled into v_ov from public.runner_feature_overrides f
   where f.runner_id = _runner_id and f.feature = _feature;
  if found then return coalesce(v_ov, false); end if;

  select * into st from public.runner__billing_state(_runner_id);
  if st.runner_id is null then return false; end if;

  if st.plan_id is not null then
    if not (_feature = any (coalesce(st.plan_features, '{}'))) then return false; end if;
    if st.lapsed then
      v_lock := public.billing__setting_array('billing.runner_locked_features_when_lapsed',
                  array['analytics', 'instant_payout', 'priority_dispatch', 'surge_access']);
      if _feature = any (v_lock) then return false; end if;
    end if;
    return true;
  end if;

  v_lock := public.billing__setting_array('billing.runner_locked_features_on_platform_pct',
              array['analytics', 'instant_payout', 'priority_dispatch', 'surge_access']);
  return not (_feature = any (v_lock));
end;
$$;

comment on function public.runner__feature_on(uuid, text) is
  'Internal. Whether one feature is on for one rider, exactly as runner__entitlements resolves it (floor, override, plan, lapse, no-plan lock), without resolving the rest.';

revoke all on function public.runner__feature_on(uuid, text) from public, anon, authenticated;
grant execute on function public.runner__feature_on(uuid, text) to service_role;

create or replace function public.dispatch__plan_boost(_runner_id uuid)
 returns integer
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_plan  integer;
  v_grant boolean;
  v_boost integer;
begin
  -- The boost of the plan the rider holds right now (unchanged from before):
  -- a live subscription, else a plan an admin forced onto them.
  select coalesce((
    select pl.dispatch_boost
    from public.runner_subscriptions s
    join public.subscription_plans pl on pl.id = s.plan_id
    where s.runner_id = _runner_id
      and s.status in ('trialing', 'active', 'past_due')
      and (not s.cancel_at_period_end or s.current_period_end > now())
      and (pl.price_kobo = 0
           or s.current_period_end
              + make_interval(days => coalesce(public.billing__setting_text('billing.runner_grace_days', '3')::int, 3))
              > now())
    order by s.created_at desc
    limit 1
  ), (
    -- an admin who forces a plan onto a rider gives them the plan, tie-break included
    select pl.dispatch_boost
    from public.runner_billing_overrides o
    join public.subscription_plans pl on pl.id = o.plan_id
    where o.runner_id = _runner_id
  ), 0) into v_plan;

  select f.enabled into v_grant from public.runner_feature_overrides f
   where f.runner_id = _runner_id and f.feature = 'priority_dispatch';

  -- priority_dispatch decides whether there is a boost at all (admin-control
  -- P1). It is only worth resolving when something could give one.
  if coalesce(v_plan, 0) <= 0 and v_grant is null then
    return 0;
  end if;
  if not public.runner__feature_on(_runner_id, 'priority_dispatch') then
    return 0;
  end if;

  v_boost := greatest(coalesce(v_plan, 0),
                      case when v_grant then public.score__setting_int('dispatch.granted_boost', 1) else 0 end);

  -- Clamped here and again at the call site: this is the number that decides
  -- whether Errand is pay-to-play (ADR-004).
  return least(public.dispatch__max_boost(), greatest(0, v_boost));
end;
$function$;

update public.subscription_plans
   set features = features || array['priority_dispatch']
 where audience = 'runner'
   and dispatch_boost > 0
   and not ('priority_dispatch' = any (features));

select pg_temp.ac_edit_fn('public.find_dispatch_candidates(uuid, integer, integer, uuid[], integer)'::regprocedure,
  array[
    'public.score__setting_int(''score.min_trips_for_grade'', 20)    as min_trips',
    'least(2, greatest(0, coalesce(public.dispatch__plan_boost(r.user_id), 0))) as boost,'
  ],
  array[
    'public.score__setting_int(''score.min_trips_for_grade'', 20)    as min_trips,' || E'\n' ||
    '           -- The boost ceiling, derived from the grade points (admin-control P1).' || E'\n' ||
    '           public.dispatch__max_boost()                               as max_boost',
    'least(s.max_boost, greatest(0, coalesce(public.dispatch__plan_boost(r.user_id), 0))) as boost,'
  ]);

-- ---------------------------------------------------------------------------
-- 3 + 5. The plan editor: the derived ceiling, and no new unread feature.
-- ---------------------------------------------------------------------------

select pg_temp.ac_edit_fn('public.admin_upsert_plan(jsonb)'::regprocedure,
  array[
    E'  f          text;\n',
    E'    select coalesce(array_agg(x), ''{}'') into v_feats from jsonb_array_elements_text(_payload -> ''features'') x;\n',
    E'        raise exception ''unknown_feature'' using errcode = ''P0001'',\n          detail = f || '' is not a '' || v_audience::text || '' feature.'';\n      end if;\n',
    E'    if coalesce((_payload ->> ''dispatch_boost'')::int, 0) < 0 or coalesce((_payload ->> ''dispatch_boost'')::int, 0) > 2 then\n      raise exception ''dispatch_boost_out_of_range'' using errcode = ''P0001'',\n        detail = ''The dispatch boost is 0, 1 or 2. The gap between two grades is 10, and a plan must never be able to cross it (ADR-004): money buys rate and speed, performance buys reach.'';\n'
  ],
  array[
    E'  f          text;\n  v_had      text[];\n',
    E'    select coalesce(array_agg(x), ''{}'') into v_feats from jsonb_array_elements_text(_payload -> ''features'') x;\n'
    || E'    -- What the plan lists today: a feature nothing reads may stay on a plan\n'
    || E'    -- that already sells it, but no plan may start selling one (F55).\n'
    || E'    select p.features into v_had from public.subscription_plans p where p.id = v_id;\n',
    E'        raise exception ''unknown_feature'' using errcode = ''P0001'',\n          detail = f || '' is not a '' || v_audience::text || '' feature.'';\n      end if;\n'
    || E'      if f = any (public.billing__features_not_in_use(v_audience::text)) and not (f = any (coalesce(v_had, ''{}''))) then\n'
    || E'        raise exception ''feature_not_in_use'' using errcode = ''P0001'',\n'
    || E'          detail = f || '' does nothing yet: nothing in the platform reads it, so a plan cannot start selling it.'';\n'
    || E'      end if;\n',
    E'    if coalesce((_payload ->> ''dispatch_boost'')::int, 0) < 0 or coalesce((_payload ->> ''dispatch_boost'')::int, 0) > public.dispatch__max_boost() then\n'
    || E'      raise exception ''dispatch_boost_out_of_range'' using errcode = ''P0001'',\n'
    || E'        detail = format(''The dispatch boost is 0 to %s: one less than the smallest gap between two grades in dispatch.grade_points, so a plan can never lift a rider past a better-graded one (ADR-004): money buys rate and speed, performance buys reach.'', public.dispatch__max_boost());\n'
  ]);

-- ---------------------------------------------------------------------------
-- 5. No grant of a feature nothing reads.
-- ---------------------------------------------------------------------------

select pg_temp.ac_edit_fn('public.admin_set_vendor_feature(uuid, text, boolean, text)'::regprocedure,
  array[E'  if _feature is null or not (_feature = any (public.billing__feature_keys())) then raise exception ''unknown_feature'' using errcode = ''P0001'', detail = coalesce(_feature, ''''); end if;\n'],
  array[E'  if _feature is null or not (_feature = any (public.billing__feature_keys())) then raise exception ''unknown_feature'' using errcode = ''P0001'', detail = coalesce(_feature, ''''); end if;\n'
     || E'  if _enabled is true and _feature = any (public.billing__features_not_in_use(''vendor'')) then\n'
     || E'    raise exception ''feature_not_in_use'' using errcode = ''P0001'',\n'
     || E'      detail = _feature || '' does nothing yet: nothing in the platform reads it, so granting it would change nothing.'';\n'
     || E'  end if;\n']);

select pg_temp.ac_edit_fn('public.admin_set_runner_feature(uuid, text, boolean, text)'::regprocedure,
  array[E'    raise exception ''unknown_feature'' using errcode = ''P0001'', detail = coalesce(_feature, '''');\n  end if;\n'],
  array[E'    raise exception ''unknown_feature'' using errcode = ''P0001'', detail = coalesce(_feature, '''');\n  end if;\n'
     || E'  if _enabled is true and _feature = any (public.billing__features_not_in_use(''runner'')) then\n'
     || E'    raise exception ''feature_not_in_use'' using errcode = ''P0001'',\n'
     || E'      detail = _feature || '' does nothing yet: nothing in the platform reads it, so granting it would change nothing.'';\n'
     || E'  end if;\n']);

-- ---------------------------------------------------------------------------
-- 6. What the vendor app may read.
-- ---------------------------------------------------------------------------

update public.admin_settings
   set is_public = true,
       description = 'The features a stall''s plan can include. vendor__entitlements resolves exactly these. Read-only: a feature exists only when code enforces it, so this list changes with a migration. Public so the vendor app can say what each plan includes.'
 where key = 'billing.vendor_feature_keys';

update public.admin_settings
   set is_public = true,
       description = 'Features a stall loses when its subscription lapses (past due beyond grace, suspended, cancelled or expired). Public so the vendor app can say what a lapse locks.'
 where key = 'billing.locked_features_when_lapsed';

update public.admin_settings
   set is_public = true,
       description = 'Features a stall on the commission model does not get (it needs a plan for them). Public so the vendor app can say what a plan adds.'
 where key = 'billing.locked_features_on_platform_pct';

update public.admin_settings
   set description = 'Every feature key the platform knows about, across both audiences. Read-only: a feature exists only when code enforces it. Vendor and runner surfaces each read their own subset (billing.vendor_feature_keys / billing.runner_feature_keys).'
 where key = 'billing.feature_keys';

update public.admin_settings
   set description = 'The features a rider''s plan can include. Read-only: a feature exists only when code enforces it. There is no key for support, because support is never withheld from a rider.'
 where key = 'billing.runner_feature_keys';
