-- Revenue separates the money kept out of refunds from everything else.
-- ============================================================================
-- Owner-answers build, R1, the reporting half.
--
-- `admin_platform_earnings_daily` has one column per `ledger_source` so the
-- levers are separable, and `refund_deduction` (20260919000020) is a new lever:
-- it is Errand income, taken out of money that was on its way back to a
-- customer. Without its own column it would still be inside `earnings_kobo` --
-- the total sums every source -- but it would be invisible in the breakdown,
-- which is the one number an owner would actually want to look at before
-- deciding whether the fee is worth charging.
--
-- Zero on every day today, because the setting ships at 0.
--
-- The same pattern as 20260915000007 (referral) and 20260916000013
-- (cancellation_retained): read the live definition, assert the anchor occurs
-- exactly once, append the column, and check it landed.
-- ============================================================================

do $view$
declare
  v_def text;
  v_new text;
begin
  select pg_get_viewdef(c.oid, true) into v_def
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'admin_platform_earnings_daily';

  if v_def is null then raise exception 'admin_platform_earnings_daily not found'; end if;

  if (select count(*) from regexp_matches(v_def, 'AS cancellation_retained_kobo', 'g')) <> 1 then
    raise exception 'admin_platform_earnings_daily does not end its select list where this migration expects';
  end if;

  v_new := replace(v_def,
    'AS cancellation_retained_kobo',
    'AS cancellation_retained_kobo,' || E'\n' ||
    '    COALESCE(sum(pl.kobo) FILTER (WHERE pl.source = ''refund_deduction''::ledger_source), 0::numeric)::bigint AS refund_deduction_kobo');

  if v_new = v_def then raise exception 'the view edit produced no change'; end if;

  execute 'create or replace view public.admin_platform_earnings_daily with (security_invoker = true) as ' || v_new;
end $view$;

comment on view public.admin_platform_earnings_daily is
  '90 days of Errand''s earnings, zero-filled, one column per ledger_source so the levers are separable. gmv_kobo is the customer''s money for the same day and is NOT part of earnings_kobo — it is there so the take rate is answerable per day, not so the two can be added. referral_kobo is negative: a referral reward is money paid out. cancellation_retained_kobo is what cancelled orders kept of the customer''s payment; who should receive it is an open owner decision (four-sides plan A-B1). refund_deduction_kobo is the fee Errand keeps out of a refund (refunds.deduction_kobo, owner answer F5) and is zero until an admin sets one.';

revoke all on public.admin_platform_earnings_daily from public, anon;
grant select on public.admin_platform_earnings_daily to authenticated, service_role;

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'admin_platform_earnings_daily'
                    and column_name = 'refund_deduction_kobo') then
    raise exception 'refund_deduction_kobo did not land on admin_platform_earnings_daily';
  end if;
  raise notice 'R1: revenue separates refund_deduction_kobo';
end;
$$;
