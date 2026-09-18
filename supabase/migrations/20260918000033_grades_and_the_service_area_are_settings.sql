-- Admin-control build, P5 and P6 (audit S5, S6, DB-Ri1, DB-Ri2, DB-Ri3, DB-O4,
-- defect 15).
--
-- 1. Rider grades. The scores a rider needs for silver, gold and platinum were
--    the literals 50, 70 and 85 inside runner_score_recompute, so the one thing
--    a rider is asked to work towards could not be changed without a developer.
--    They become score.grade_thresholds. score.platinum_min_trips was already
--    read by that function ("when an operator has added the key") but no
--    migration ever created the row and admin cannot create one, so it was
--    unsettable — it is seeded here at 50, the number the function fell back to.
--    score.fast_decline_seconds (5) is the window in which a decline with a
--    reason is a decision rather than neglect (design 5.4).
--
--    runner_score_state now returns the thresholds with the rest of the rider's
--    score, so the rider app can say what the next grade needs instead of
--    repeating the numbers in code.
--
-- 2. The service area. address__service_radius_m returned a literal 10 km — how
--    far from a village Errand delivers, and how far a village's surge reaches.
--    It now reads service.radius_km, and quote_order_pricing's own copy of the
--    same 10 000 m calls the function (quote_errand_pricing already did).
--
-- Every default is today's value, so nothing moves until an admin moves it.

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

-- ---------------------------------------------------------------------------
-- 1. Rider grades.
-- ---------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('score.grade_thresholds', '{"silver": 50, "gold": 70, "platinum": 85}'::jsonb,
   'The 0-100 score a rider needs for each grade. Trips are asked for as well: silver and gold need score.min_trips_for_grade trips in the window, platinum needs score.platinum_min_trips. Grades buy reach in dispatch and nothing else; money cannot buy them (ADR-004).',
   false, false),
  ('score.platinum_min_trips', '50'::jsonb,
   'Trips inside the score window a rider needs for platinum, and the volume full marks for activity are measured against. Stops one perfect week minting a platinum rider.',
   false, false),
  ('score.fast_decline_seconds', '5'::jsonb,
   'A decline with a reason inside this many seconds is a decision, not neglect: it is left out of the rider''s acceptance rate entirely. A slower decline, or one with no reason, counts against them. 0 means every decline counts.',
   false, false)
on conflict (key) do nothing;

create or replace function public.score__grade_thresholds()
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$
  select public.score__setting_json('score.grade_thresholds',
           '{"silver": 50, "gold": 70, "platinum": 85}'::jsonb);
$$;

comment on function public.score__grade_thresholds() is
  'The score each grade needs, from score.grade_thresholds. Read by runner_score_recompute and reported by runner_score_state.';

revoke all on function public.score__grade_thresholds() from public, anon, authenticated;
grant execute on function public.score__grade_thresholds() to service_role;

select pg_temp.ac_edit_fn('public.runner_score_recompute(uuid)'::regprocedure,
  array[
    E'  -- A decline this fast, with a reason, is a decision rather than neglect.\n  c_fast_decline_ms constant int := 5000;\n',
    E'  v_platinum_trips  int;\n',
    E'  v_platinum_trips  := public.score__setting_int(''score.platinum_min_trips'', 50);\n',
    E'        and not (f.status = ''declined''\n                 and f.decline_reason is not null\n                 and coalesce(f.responded_within_ms, 2147483647) <= c_fast_decline_ms)),\n',
    E'      where f.status = ''declined''\n        and f.decline_reason is not null\n        and coalesce(f.responded_within_ms, 2147483647) <= c_fast_decline_ms)\n',
    E'  v_grade := (case\n    when v_score >= 85 and v_trips >= v_platinum_trips then ''platinum''\n    when v_score >= 70 and v_trips >= v_min_trips      then ''gold''\n    when v_score >= 50 and v_trips >= v_min_trips      then ''silver''\n    else ''bronze''\n  end)::public.runner_grade;\n',
    E'    when ''gold''     then jsonb_build_object(''grade'', ''platinum'', ''score_needed'', 85, ''trips_needed'', v_platinum_trips)\n    when ''silver''   then jsonb_build_object(''grade'', ''gold'',     ''score_needed'', 70, ''trips_needed'', v_min_trips)\n    else                 jsonb_build_object(''grade'', ''silver'',   ''score_needed'', 50, ''trips_needed'', v_min_trips)\n'
  ],
  array[
    E'  -- A decline this fast, with a reason, is a decision rather than neglect.\n  -- score.fast_decline_seconds (admin-control P5).\n  v_fast_decline_ms int;\n',
    E'  v_platinum_trips  int;\n  v_th              jsonb;\n  v_t_silver        numeric;\n  v_t_gold          numeric;\n  v_t_platinum      numeric;\n',
    E'  v_platinum_trips  := public.score__setting_int(''score.platinum_min_trips'', 50);\n'
    || E'  v_fast_decline_ms := greatest(0, public.score__setting_int(''score.fast_decline_seconds'', 5)) * 1000;\n'
    || E'  -- The score each grade asks for (admin-control P5).\n'
    || E'  v_th              := public.score__grade_thresholds();\n'
    || E'  v_t_silver        := coalesce((v_th ->> ''silver'')::numeric, 50);\n'
    || E'  v_t_gold          := coalesce((v_th ->> ''gold'')::numeric, 70);\n'
    || E'  v_t_platinum      := coalesce((v_th ->> ''platinum'')::numeric, 85);\n',
    E'        and not (f.status = ''declined''\n                 and f.decline_reason is not null\n                 and coalesce(f.responded_within_ms, 2147483647) <= v_fast_decline_ms)),\n',
    E'      where f.status = ''declined''\n        and f.decline_reason is not null\n        and coalesce(f.responded_within_ms, 2147483647) <= v_fast_decline_ms)\n',
    E'  v_grade := (case\n    when v_score >= v_t_platinum and v_trips >= v_platinum_trips then ''platinum''\n    when v_score >= v_t_gold     and v_trips >= v_min_trips      then ''gold''\n    when v_score >= v_t_silver   and v_trips >= v_min_trips      then ''silver''\n    else ''bronze''\n  end)::public.runner_grade;\n',
    E'    when ''gold''     then jsonb_build_object(''grade'', ''platinum'', ''score_needed'', v_t_platinum, ''trips_needed'', v_platinum_trips)\n    when ''silver''   then jsonb_build_object(''grade'', ''gold'',     ''score_needed'', v_t_gold,     ''trips_needed'', v_min_trips)\n    else                 jsonb_build_object(''grade'', ''silver'',   ''score_needed'', v_t_silver,   ''trips_needed'', v_min_trips)\n'
  ]);

select pg_temp.ac_edit_fn('public.runner_score_state(uuid)'::regprocedure,
  array[E'    ''first_online_at'',  v_r.first_online_at,\n'],
  array[E'    ''first_online_at'',  v_r.first_online_at,\n'
     || E'    -- What each grade asks for, so the rider app states the settings rather\n'
     || E'    -- than repeating them (admin-control P5).\n'
     || E'    ''thresholds'', jsonb_build_object(\n'
     || E'      ''scores'',           public.score__grade_thresholds(),\n'
     || E'      ''min_trips'',        v_min,\n'
     || E'      ''platinum_trips'',   public.score__setting_int(''score.platinum_min_trips'', 50),\n'
     || E'      ''window_days'',      public.score__setting_int(''score.window_days'', 30),\n'
     || E'      ''fast_decline_seconds'', public.score__setting_int(''score.fast_decline_seconds'', 5)),\n']);

-- ---------------------------------------------------------------------------
-- 2. The service area.
-- ---------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values ('service.radius_km', '10'::jsonb,
   'How far from a village Errand delivers, in kilometres. It decides which village an address belongs to, whether an address is inside the service area at all, and how far a village''s surge multiplier reaches. Lower it and addresses on the edge stop being deliverable.',
   true, false)
on conflict (key) do nothing;

create or replace function public.address__service_radius_m()
 returns integer
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select (public.pricing__setting_num('service.radius_km', 10) * 1000)::int;
$function$;

comment on function public.address__service_radius_m() is
  'The service radius in metres, from service.radius_km (10 km today). One definition, read by address__point, address__village, quote_order_pricing and quote_errand_pricing.';

select pg_temp.ac_edit_fn('public.quote_order_pricing(uuid, geography, bigint, uuid, timestamp with time zone)'::regprocedure,
  array[E'     where v.active and ST_DWithin(v.location, _dropoff, 10000)\n'],
  array[E'     where v.active and ST_DWithin(v.location, _dropoff, public.address__service_radius_m())\n']);
