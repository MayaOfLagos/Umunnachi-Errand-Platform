-- Does every cancelled and failed order still balance? (fix-second R2)
--
--   npx supabase db query --linked -f scripts/qa/settlement-cancelled-balances.sql
--
-- The sibling of `settlement-still-balances.sql`, which checks delivered orders
-- and is left exactly as it was so its output keeps the shape every report
-- quotes. Since 20260916000013 `order_settlement_check` also checks
-- cancelled_by_customer, cancelled_by_vendor, cancelled_by_admin and
-- failed_no_runner orders: what the customer paid through Errand must be
-- refunded to them or held on the platform ledger (`cancellation_retained`).
--
-- It RAISES on failure and returns no `ok` key, so it is called and caught, the
-- same way the delivered gate does it. Read-only.

do $$
declare
  r         record;
  v_checked int := 0;
  v_failed  int := 0;
  v_first   text;
begin
  for r in
    select o.id, o.ref from public.orders o
     where o.status in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    begin
      perform public.order_settlement_check(r.id);
      v_checked := v_checked + 1;
    exception when others then
      v_failed := v_failed + 1;
      if v_first is null then v_first := format('%s: %s / %s', r.ref, sqlerrm, coalesce(sqlstate, '')); end if;
    end;
  end loop;
  raise notice 'checked % cancelled or failed orders, % failed', v_checked, v_failed;
  create temporary table _scc (checked int, failed int, first_failure text) on commit drop;
  insert into _scc values (v_checked, v_failed, v_first);
end $$;
select checked, failed, coalesce(first_failure, '(none)') as first_failure,
       (select count(*) from public.platform_ledger where source = 'cancellation_retained') as kept_rows,
       (select coalesce(sum(signed_kobo), 0) from public.platform_ledger where source = 'cancellation_retained') as kept_kobo
  from _scc;
