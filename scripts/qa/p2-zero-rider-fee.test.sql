-- P2 (fix-second build): a zero rider fee is a real value.
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000021_a_zero_rider_fee_is_a_fee.sql \
--     scripts/qa/p2-zero-rider-fee.test.sql
--
-- Writes to an order and rolls it back. Never run outside
-- `migration-dry-run.mjs`, which supplies the `begin`, the `rollback` and
-- `qa.dry_run`.
--
-- On one real delivered order: a positive rider fee resolves to itself, a zero
-- resolves to zero (it used to resolve to the delivery fee), and the NULL fallback
-- is unreachable (the column is NOT NULL). The whole-platform balance check is
-- `scripts/qa/settlement-still-balances.sql`, run after this migration.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

create temp table p2_results (check_name text, ok boolean, detail text) on commit drop;

do $t$
declare
  v_id   uuid;
  v_ref  text;
  v_del  bigint;
  v_fee  bigint;
  v_got  bigint;
begin
  select o.id, o.ref, o.delivery_fee_kobo, o.runner_fee_kobo into v_id, v_ref, v_del, v_fee
  from public.orders o
  where o.status = 'delivered' and o.delivery_fee_kobo > 0 and o.runner_fee_kobo > 0
  order by o.created_at desc limit 1;

  v_got := public.settle__resolve_runner_fee(v_id);
  insert into p2_results values ('positive fee resolves to itself', v_got = v_fee,
    format('%s: runner_fee %s delivery_fee %s -> %s', v_ref, v_fee, v_del, v_got));

  update public.orders set runner_fee_kobo = 0 where id = v_id;
  v_got := public.settle__resolve_runner_fee(v_id);
  insert into p2_results values ('zero fee resolves to zero', v_got = 0,
    format('%s: runner_fee 0 delivery_fee %s -> %s', v_ref, v_del, v_got));

  -- `orders.runner_fee_kobo` is NOT NULL, so the delivery-fee fallback is
  -- unreachable for a stored order; the column constraint is asserted instead.
  insert into p2_results
  select 'runner_fee_kobo is not null (fallback unreachable)', c.is_nullable = 'NO', 'is_nullable=' || c.is_nullable
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'orders' and c.column_name = 'runner_fee_kobo';
end
$t$;

select check_name, ok, detail from p2_results order by check_name;
