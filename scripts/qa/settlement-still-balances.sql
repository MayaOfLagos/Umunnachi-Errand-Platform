-- Does every delivered order still balance? (Nneka, checkout build)
--
--   npx supabase db query --linked -f scripts/qa/settlement-still-balances.sql
--
-- Every slice in this build has "order_settlement_check still passes on every
-- delivered order" in its definition of done, so this exists to stop six people
-- writing the same query six times -- and, more to the point, writing it the
-- wrong way.
--
-- The wrong way looks like this and is very tempting:
--
--   select count(*) filter (where (public.order_settlement_check(o.id) ->> 'ok')::boolean)
--     from public.orders o where o.status = 'delivered';
--
-- `order_settlement_check` RAISES `settlement_imbalance` on failure and returns
-- a jsonb with no `ok` key at all, so `->> 'ok'` is null for every row and that
-- query reports "0 passing" -- which reads as every settled order on the
-- platform being broken. Call it and catch, which is what this does.
--
-- Read-only: it calls a `stable`-in-effect checker and writes nothing.

do $$
declare
  r        record;
  v_checked int := 0;
  v_failed  int := 0;
  v_first   text;
begin
  for r in select o.id, o.ref from public.orders o where o.status = 'delivered' loop
    begin
      perform public.order_settlement_check(r.id);
      v_checked := v_checked + 1;
    exception when others then
      v_failed := v_failed + 1;
      if v_first is null then v_first := format('%s: %s / %s', r.ref, sqlerrm, coalesce(sqlstate,'')); end if;
    end;
  end loop;
  raise notice 'checked % delivered orders, % failed', v_checked, v_failed;
  create temporary table _sc (checked int, failed int, first_failure text) on commit drop;
  insert into _sc values (v_checked, v_failed, v_first);
end $$;
select checked, failed, coalesce(first_failure, '(none)') as first_failure from _sc;
