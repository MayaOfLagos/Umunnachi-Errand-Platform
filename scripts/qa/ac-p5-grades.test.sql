-- Admin-control P5 and P6: grades and the service area are settings.
--
--   node scripts/qa/migration-dry-run.mjs \
--     scripts/qa/ac-p5-grades-before.sql \
--     supabase/migrations/20260918000033_grades_and_the_service_area_are_settings.sql \
--     scripts/qa/ac-p5-grades.test.sql
--
-- Recomputes scores and moves settings as the QA admin; all of it rolls back.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

create temp table p5_out (n int, check_name text, ok boolean, detail text) on commit drop;
grant select, insert on p5_out to authenticated;

create temp table p5_fx (k text primary key, id uuid) on commit drop;
grant select on p5_fx to authenticated;
insert into p5_fx values
  ('admin', (select u.id from auth.users u where u.email = 'qa-admin@errand.test')),
  -- a rider whose acceptance rate has fast declines in it
  ('fast_rider', (select f.runner_id from public.runner_offers f
                   where f.status = 'declined' and f.decline_reason is not null
                     and coalesce(f.responded_within_ms, 999999) <= 5000
                     and f.offered_at > now() - interval '30 days'
                   group by f.runner_id order by count(*) desc limit 1)),
  ('graded_rider', (select r.user_id from public.runners r
                     where coalesce(r.trips_count, 0) >= 20 and r.grade <> 'platinum'
                     order by r.score nulls last limit 1));

insert into p5_out select 0, 'fixtures present', bool_and(id is not null),
  string_agg(k || '=' || coalesce(id::text, 'NULL'), ' ') from p5_fx;

-- ---------------------------------------------------------------------------
-- A. Nothing moved.
-- ---------------------------------------------------------------------------

insert into p5_out
select 1, 'the thresholds ship as 50 / 70 / 85',
       public.score__grade_thresholds() = '{"silver": 50, "gold": 70, "platinum": 85}'::jsonb,
       public.score__grade_thresholds()::text;

insert into p5_out
select 2, 'every rider''s score and grade are unchanged',
       count(*) filter (where b.res is distinct from public.runner_score_recompute(b.runner_id)) = 0,
       count(*) || ' riders'
from p5_before b;

insert into p5_out
select 3, 'the three rows exist, private, with today''s values',
       count(*) = 3 and bool_and(not is_public),
       string_agg(key || '=' || value::text, ' ' order by key)
from public.admin_settings
where key in ('score.grade_thresholds', 'score.platinum_min_trips', 'score.fast_decline_seconds');

-- ---------------------------------------------------------------------------
-- B. An admin moves them.
-- ---------------------------------------------------------------------------

do $t$
declare
  v_admin uuid := (select id from p5_fx where k = 'admin');
  v_rid   uuid := (select id from p5_fx where k = 'graded_rider');
  v_fast  uuid := (select id from p5_fx where k = 'fast_rider');
  v_res   jsonb;
  v_was   jsonb := (select res from p5_before where runner_id = (select id from p5_fx where k = 'graded_rider'));
  v_ex0   int;
  v_ex5   int;
  v_den5  int;
  v_den0  int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- Lower every threshold: a rider with enough trips climbs.
  perform public.admin_update_setting('score.grade_thresholds', '{"silver": 1, "gold": 2, "platinum": 3}'::jsonb, 'qa');
  v_res := public.runner_score_recompute(v_rid);
  -- Platinum also asks for score.platinum_min_trips trips in the window, so a
  -- rider with fewer climbs to gold and no further: the trip floors still hold.
  insert into p5_out values (4, 'thresholds of 1/2/3 lift a qualified rider as far as the trip floors allow',
    v_res ->> 'grade' = case when (v_res ->> 'trips_in_window')::int >= 50 then 'platinum' else 'gold' end
    and v_res ->> 'grade' <> (v_was ->> 'grade'),
    format('was %s (score %s, trips in window %s) -> %s', v_was ->> 'grade', v_res ->> 'score',
           v_res ->> 'trips_in_window', v_res ->> 'grade'));

  -- Raise them out of reach: the same rider drops to bronze.
  perform public.admin_update_setting('score.grade_thresholds', '{"silver": 99, "gold": 100, "platinum": 100}'::jsonb, 'qa');
  v_res := public.runner_score_recompute(v_rid);
  insert into p5_out values (5, 'thresholds of 99/100/100 drop the same rider to bronze',
    v_res ->> 'grade' = 'bronze', format('score %s -> %s', v_res ->> 'score', v_res ->> 'grade'));

  perform public.admin_update_setting('score.grade_thresholds', '{"silver": 50, "gold": 70, "platinum": 85}'::jsonb, 'qa');
  v_res := public.runner_score_recompute(v_rid);
  insert into p5_out values (6, 'back to 50/70/85: the grade is what it was',
    v_res ->> 'grade' = (v_was ->> 'grade'), format('%s -> %s', v_was ->> 'grade', v_res ->> 'grade'));

  -- The fair-decline window.
  v_res  := public.runner_score_recompute(v_fast);
  v_ex5  := (v_res -> 'components' -> 'acceptance' ->> 'excluded_fast_declines')::int;
  v_den5 := (v_res -> 'components' -> 'acceptance' ->> 'denominator')::int;
  perform public.admin_update_setting('score.fast_decline_seconds', '0'::jsonb, 'qa');
  v_res  := public.runner_score_recompute(v_fast);
  v_ex0  := (v_res -> 'components' -> 'acceptance' ->> 'excluded_fast_declines')::int;
  v_den0 := (v_res -> 'components' -> 'acceptance' ->> 'denominator')::int;
  insert into p5_out values (7, 'fast_decline_seconds 0: every decline counts again',
    v_ex5 > 0 and v_ex0 = 0 and v_den0 = v_den5 + v_ex5,
    format('at 5s: %s excluded of %s offers; at 0s: %s excluded of %s', v_ex5, v_den5, v_ex0, v_den0));
  perform public.admin_update_setting('score.fast_decline_seconds', '5'::jsonb, 'qa');

  -- platinum_min_trips is settable at last (defect 15).
  perform public.admin_update_setting('score.platinum_min_trips', '5'::jsonb, 'qa');
  v_res := public.runner_score_recompute(v_fast);
  insert into p5_out values (8, 'score.platinum_min_trips can be set by an admin at last',
    (select value::int from public.admin_settings where key = 'score.platinum_min_trips') = 5
    and (v_res -> 'next_grade' ->> 'trips_needed') is not null,
    coalesce(v_res -> 'next_grade' ->> 'trips_needed', 'n/a'));
  perform public.admin_update_setting('score.platinum_min_trips', '50'::jsonb, 'qa');

  -- What the rider is told.
  perform set_config('request.jwt.claims', json_build_object('sub', v_rid, 'role', 'authenticated')::text, true);
  v_res := public.runner_score_state(v_rid);
  insert into p5_out values (9, 'the rider is told what each grade asks for',
    v_res -> 'thresholds' -> 'scores' = '{"silver": 50, "gold": 70, "platinum": 85}'::jsonb
    and (v_res -> 'thresholds' ->> 'platinum_trips')::int = 50
    and (v_res -> 'thresholds' ->> 'window_days')::int = 30,
    (v_res -> 'thresholds')::text);
  perform set_config('request.jwt.claims', '', true);
end
$t$;

-- ---------------------------------------------------------------------------
-- C. The service area.
-- ---------------------------------------------------------------------------

insert into p5_out
select 10, 'the radius is what it was, now from a setting',
       public.address__service_radius_m() = (select m from p5_radius) and public.address__service_radius_m() = 10000,
       public.address__service_radius_m() || ' m (was ' || (select m from p5_radius) || ')';

do $t$
declare
  v_admin uuid := (select id from p5_fx where k = 'admin');
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform public.admin_update_setting('service.radius_km', '1'::jsonb, 'qa');
  insert into p5_out values (11, 'an admin shrinking it to 1 km reaches the function',
    public.address__service_radius_m() = 1000, public.address__service_radius_m() || ' m');
  perform public.admin_update_setting('service.radius_km', '10'::jsonb, 'qa');
  perform set_config('request.jwt.claims', '', true);
end
$t$;

insert into p5_out
select 12, 'no 10 000 m literal is left in the two quote functions',
       count(*) = 0, coalesce(string_agg(proname, ', '), 'none')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('quote_order_pricing', 'quote_errand_pricing')
  and pg_get_functiondef(p.oid) like '%_dropoff, 10000)%';

insert into p5_out
select 13, 'service.radius_km is public and 10',
       is_public and value = '10'::jsonb, key || '=' || value::text || ' public=' || is_public::text
from public.admin_settings where key = 'service.radius_km';

select n, check_name, ok, detail from p5_out order by n;
