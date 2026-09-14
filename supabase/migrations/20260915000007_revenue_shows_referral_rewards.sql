-- The revenue page gets a column for the lever this build added.
-- ============================================================================
-- `admin_platform_earnings_daily` has one column per `ledger_source` so the
-- levers are separable on a stacked chart. `20260915000004` added a tenth
-- source, and a view with nine columns cannot show it: referral rewards would
-- sit inside `earnings_kobo` -- correctly, they are money Errand paid out --
-- and be invisible in the breakdown that is supposed to explain that total.
--
-- `docs/money-build/08-FINDINGS.md` puts it exactly: "The revenue page now
-- lists every source including the empty ones, with 'Nothing yet' against them,
-- precisely so the next missing writer is visible on a screen instead of being
-- found by somebody totalling a different table." A source with a writer and no
-- column is the same failure with the halves swapped.
--
-- Extracted from the database and edited rather than retyped, with the anchor
-- asserted unique first. `create or replace view` can only append a column, and
-- appending is what this does. `security_invoker` is respecified because it is
-- what makes the `has_role` clause in the view answer about the CALLER.
--
-- `admin_platform_earnings_by_runner` deliberately gets nothing: its per-source
-- columns are the rider levers, and a referral reward belongs to a customer.
-- Its `net_kobo` would pick one up if a rider ever held a code, which is not
-- possible today (`20260915000005` mints only for customers).
-- ============================================================================

set local search_path = public, extensions;

do $mig$
declare
  v_def text;
  v_new text;
begin
  select pg_get_viewdef(c.oid, true) into v_def
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'admin_platform_earnings_daily';

  if v_def is null then raise exception 'admin_platform_earnings_daily not found'; end if;

  if (select count(*) from regexp_matches(v_def, 'AS adjustment_kobo', 'g')) <> 1 then
    raise exception 'admin_platform_earnings_daily does not end its select list where this migration expects';
  end if;

  v_new := replace(v_def,
    'AS adjustment_kobo',
    'AS adjustment_kobo,' || E'\n' ||
    '    COALESCE(sum(pl.kobo) FILTER (WHERE pl.source = ''referral''::ledger_source), 0::numeric)::bigint AS referral_kobo');

  if v_new = v_def then raise exception 'the view edit produced no change'; end if;

  execute 'create or replace view public.admin_platform_earnings_daily with (security_invoker = true) as ' || v_new;
end $mig$;

comment on view public.admin_platform_earnings_daily is
  '90 days of Errand''s earnings, zero-filled, one column per ledger_source so the levers are separable. gmv_kobo is the customer''s money for the same day and is NOT part of earnings_kobo — it is there so the take rate is answerable per day, not so the two can be added. referral_kobo is negative: a referral reward is money paid out.';

revoke all on public.admin_platform_earnings_daily from public, anon;
grant select on public.admin_platform_earnings_daily to authenticated, service_role;

do $sanity$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'admin_platform_earnings_daily'
       and column_name = 'referral_kobo'
  ) then
    raise exception 'referral_kobo did not land on admin_platform_earnings_daily';
  end if;

  -- Every ledger_source now has a column on the daily view. This is the
  -- assertion that would have caught the gap this migration closes.
  if exists (
    select e.enumlabel
      from pg_enum e join pg_type t on t.oid = e.enumtypid
     where t.typname = 'ledger_source'
       and not exists (
         select 1 from information_schema.columns c
          where c.table_schema = 'public'
            and c.table_name = 'admin_platform_earnings_daily'
            and c.column_name = e.enumlabel || '_kobo')
  ) then
    raise exception 'a ledger_source has no column on admin_platform_earnings_daily';
  end if;

  raise notice 'admin_platform_earnings_daily has a column for every ledger_source';
end $sanity$;
