-- Prelude for scripts/qa/dispatch-adr004.sql on today's data.
--
--   node scripts/qa/migration-dry-run.mjs scripts/qa/ac-adr004-prelude.sql \
--     [migration.sql] scripts/qa/dispatch-adr004.sql
--
-- dispatch-adr004.sql puts every rider online at an exact distance. Since the
-- cash build, a rider holding more cash than runner.max_debt_kobo cannot go
-- online (runner_status__guard_debt_ceiling), and two seeded riders do, so the
-- fixture setup raises debt_ceiling before a single assertion runs. This lifts
-- the ceiling inside the dry run's transaction, which rolls it back.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

update public.admin_settings set value = '1000000000000'::jsonb where key = 'runner.max_debt_kobo';
