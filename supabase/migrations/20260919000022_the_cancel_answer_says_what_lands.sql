-- A customer's cancel says what actually lands in their wallet.
-- ============================================================================
-- Owner-answers build, R3, the half the previews do not cover.
--
-- `customer_cancel_preview` now carries `destination`, `deduction_kobo` and
-- `wallet_credit_kobo` (20260919000021), but `customer_cancel_order` -- the
-- answer the app gets after the customer confirms, and the one the drawer puts
-- a number in -- still returned only the gross `refund_kobo`. At a deduction of
-- 0 the two are the same number, which is exactly why this would have been a
-- quiet lie later rather than a visible one now.
--
-- `refund_kobo` keeps its meaning: the gross figure the split balances on, and
-- the one `cancel_split_mismatch` is asserted against. The new
-- `wallet_credit_kobo` is what the customer receives.
--
-- `admin_cancel_order` and `admin_resolve_dispute` are not touched: both return
-- a row of the `admin_orders` view rather than a money shape of their own, and
-- the admin dialogs read the preview for the breakdown.
-- ============================================================================

create or replace function pg_temp.oa_edit_fn(_fn regprocedure, _old text[], _new text[])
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
      raise exception 'oa_edit_fn %: anchor % occurs % times, expected once: %', _fn, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'oa_edit_fn %: no change', _fn; end if;
  execute v_out;
end;
$$;

select pg_temp.oa_edit_fn('public.customer_cancel_order(uuid, text)'::regprocedure,
  array[E'    ''platform_kobo'',   v_keep\n  );\n'],
  array[E'    ''platform_kobo'',   v_keep,\n'
     || E'    -- D1/R3: what actually reaches the wallet. refund_kobo above stays the\n'
     || E'    -- GROSS figure the split balances on and cancel_split_mismatch checks.\n'
     || E'    ''destination'',        public.refunds__destination(),\n'
     || E'    ''deduction_kobo'',     public.refund__deduction_for(v_refund),\n'
     || E'    ''wallet_credit_kobo'', v_refund - public.refund__deduction_for(v_refund)\n'
     || E'  );\n']);

do $$
declare
  v_src text := pg_get_functiondef('public.customer_cancel_order(uuid, text)'::regprocedure);
begin
  if v_src not like '%wallet_credit_kobo%' or v_src not like '%refunds__destination%' then
    raise exception 'customer_cancel_order did not take the new keys';
  end if;
  raise notice 'R3: customer_cancel_order now answers with destination, deduction and wallet credit';
end;
$$;
