-- Admin-control P5: what every rider's score and grade are before the migration.
--
--   node scripts/qa/migration-dry-run.mjs \
--     scripts/qa/ac-p5-grades-before.sql \
--     supabase/migrations/20260918000033_grades_and_the_service_area_are_settings.sql \
--     scripts/qa/ac-p5-grades.test.sql
--
-- runner_score_recompute writes to `runners`; the dry run rolls it back.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This recomputes scores, which writes. Run it through scripts/qa/migration-dry-run.mjs.';
  end if;
end
$guard$;

create temp table p5_before (runner_id uuid primary key, res jsonb) on commit drop;
insert into p5_before select r.user_id, public.runner_score_recompute(r.user_id) from public.runners r;

create temp table p5_radius (m int) on commit drop;
insert into p5_radius select public.address__service_radius_m();
