-- One night window, and a dead weather flag removed (fix-first build, Q19)
-- ============================================================================
-- Lifecycle agent. docs/fix-first-build/01-CONTRACT.md Q19;
-- docs/glovo-lessons/01-four-sides-plan.md Q19.
--
-- Night. Three settings described the night window and two of them disagreed.
-- The pricing engine reads exactly one pair: `hours.night_surge_start` and
-- `hours.night_surge_end`, in `hours.timezone`, wrapping midnight
-- (pricing__night_multiplier, 20260911000002:159-171). Meanwhile
-- `hours.platform_close` was still seeded (20260905000010:147) as "Above this,
-- night surge kicks in" -- 23:00, an hour after the surge the engine actually
-- applies from 22:00 -- and `hours.platform_open` as "Below this, no orders",
-- which nothing enforces: no function, view, policy or app reads either key.
-- This file makes the descriptions say that. It does not relabel the platform
-- hours as a refusal (the plan's guard rail): nothing refuses an order outside
-- them, and implementing that refusal is not this build.
--
-- Rain. `features.rain_multiplier_active` was superseded by
-- `pricing.rain_active` in 20260911000002 and never drove anything. Before this
-- file was written every app, script, migration, live function, view, policy
-- and cron job was searched for it (see the fix-first report). Its only
-- readers were the admin settings registry that labels it "superseded", a QA
-- script that prints its description, and the one-time seed in 20260911000002
-- that copied its value into `pricing.rain_active`. So it goes from all three
-- places together -- the admin_settings row, the feature_flags mirror and the
-- key-meta.ts entry (same commit) -- with an audit_log row. It is not on the
-- dual-approval list and had no pending proposal. The do-block below repeats
-- the search against the live catalogue and refuses to delete if a function or
-- view has started reading the key since.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The night window: one definition, and descriptions that say which
-- ----------------------------------------------------------------------------

update public.admin_settings
   set description = 'Start of the one night window (local time, hours.timezone). While the clock is between this and hours.night_surge_end, wrapping midnight, the pricing engine multiplies the delivery fee by pricing.night_multiplier. This pair is the only definition of night.',
       updated_at = now()
 where key = 'hours.night_surge_start';

update public.admin_settings
   set description = 'End of the one night window (local time, hours.timezone). See hours.night_surge_start.',
       updated_at = now()
 where key = 'hours.night_surge_end';

update public.admin_settings
   set description = 'The hour the platform says it opens. For display only, and not enforced: nothing refuses an order before this time. Night pricing is set by hours.night_surge_start/end, not by this.',
       updated_at = now()
 where key = 'hours.platform_open';

update public.admin_settings
   set description = 'The hour the platform says it closes. For display only, and not enforced: nothing refuses an order after this time, and it does not start night pricing -- hours.night_surge_start does.',
       updated_at = now()
 where key = 'hours.platform_close';

do $$
begin
  if exists (select 1 from public.admin_settings
              where key in ('hours.platform_open', 'hours.platform_close')
                and description ilike '%surge kicks in%') then
    raise exception 'Q19: a platform-hours description still claims to start the night surge';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. The rain flag nothing reads
-- ----------------------------------------------------------------------------

do $$
declare
  v_readers text[];
begin
  select array_agg(name order by name) into v_readers
    from (
      select 'function ' || n.nspname || '.' || p.proname as name
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname not in ('pg_catalog', 'information_schema')
         and p.prokind = 'f'
         and pg_get_functiondef(p.oid) ilike '%rain_multiplier_active%'
      union all
      select 'view ' || schemaname || '.' || viewname from pg_views
       where definition ilike '%rain_multiplier_active%'
      union all
      select 'matview ' || schemaname || '.' || matviewname from pg_matviews
       where definition ilike '%rain_multiplier_active%'
      union all
      select 'cron ' || jobname from cron.job where command ilike '%rain_multiplier_active%'
    ) r;

  if v_readers is not null then
    raise exception 'Q19 stopped: features.rain_multiplier_active is read by %. Leave it and write a finding.',
      array_to_string(v_readers, ', ') using errcode = 'P0001';
  end if;
end $$;

insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
select
  null, 'setting_removed', 'setting', null,
  jsonb_build_object(
    'key', 'features.rain_multiplier_active',
    'admin_settings', (select to_jsonb(s) from public.admin_settings s where s.key = 'features.rain_multiplier_active'),
    'feature_flags',  (select to_jsonb(f) from public.feature_flags  f where f.key = 'features.rain_multiplier_active')),
  jsonb_build_object(
    'migration', '20260915000015', 'build', 'fix-first', 'item', 'Q19',
    'why', 'superseded by pricing.rain_active in 20260911000002; no app, function, view, policy or cron job reads it',
    'replacement', 'pricing.rain_active');

delete from public.feature_flags  where key = 'features.rain_multiplier_active';
delete from public.admin_settings where key = 'features.rain_multiplier_active';

do $$
begin
  if exists (select 1 from public.admin_settings where key = 'features.rain_multiplier_active')
     or exists (select 1 from public.feature_flags where key = 'features.rain_multiplier_active') then
    raise exception 'Q19: features.rain_multiplier_active is still present';
  end if;
  if not exists (select 1 from public.admin_settings where key = 'pricing.rain_active') then
    raise exception 'Q19: pricing.rain_active is missing -- the flag this removal relies on';
  end if;
end $$;
