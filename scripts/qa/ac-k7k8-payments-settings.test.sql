-- Admin-control build, DB-1, K7 and K8: the two payment settings exist with
-- today's values, the right visibility, and a description.
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260918000010_payments_settings_the_admin_owns.sql \
--     scripts/qa/ac-k7k8-payments-settings.test.sql
-- Read-only after the migration. Each line ends PASS or FAIL.

select 'K7 payments.fallback_email_domain' as step,
       format('value %s, public %s, dual %s, described %s', s.value, s.is_public, s.requires_dual_approval,
              length(coalesce(s.description, '')) > 40)
       || case when s.value = '"errand.ng"'::jsonb and not s.is_public and not s.requires_dual_approval
                    and length(coalesce(s.description, '')) > 40
               then ' — PASS' else ' — FAIL' end as detail
  from public.admin_settings s where s.key = 'payments.fallback_email_domain'
union all
select 'K8 payments.topup_presets_kobo',
       format('value %s, public %s, described %s', s.value, s.is_public, length(coalesce(s.description, '')) > 40)
       || case when s.value = '[100000, 200000, 500000, 1000000]'::jsonb and s.is_public
                    and length(coalesce(s.description, '')) > 40
               then ' — PASS' else ' — FAIL' end
  from public.admin_settings s where s.key = 'payments.topup_presets_kobo'
union all
-- The public copy the customer app reads (admin_settings_public) carries K8 and not K7.
select 'public view',
       format('topup presets visible %s, fallback domain visible %s',
              exists (select 1 from public.admin_settings_public p where p.key = 'payments.topup_presets_kobo'),
              exists (select 1 from public.admin_settings_public p where p.key = 'payments.fallback_email_domain'))
       || case when exists (select 1 from public.admin_settings_public p where p.key = 'payments.topup_presets_kobo')
                    and not exists (select 1 from public.admin_settings_public p where p.key = 'payments.fallback_email_domain')
               then ' — PASS' else ' — FAIL' end;
