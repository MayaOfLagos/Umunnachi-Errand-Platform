-- Every cancellation stage has its own row, and a missing one refunds the food.
-- ============================================================================
-- Admin-control build, DB-1, item K4 (audit G.2 S3, B DB-M1, defect 18).
--
-- `cancellation.refund_pct` is the share of the FOOD refunded to the customer
-- at each stage an order can be cancelled from (owner decision D-A,
-- 2026-09-17). It had rows for six stages. `order__cancel_split` quietly
-- mapped the other three onto them -- runner_offered and runner_accepted read
-- the ready_for_pickup row, en_route read picked_up -- so the admin editor
-- could not show or change them, and a stage missing from the table refunded
-- NONE of the food (`coalesce(..., 0)`).
--
-- 1. The three stages get their own rows, each set to what it reads TODAY:
--    runner_offered and runner_accepted = the live ready_for_pickup value,
--    en_route = the live picked_up value (20, 20, 0 on the live project). A key
--    already present is left alone, so re-running changes nothing and an
--    admin's value is never overwritten. The description says what the numbers
--    mean now.
-- 2. `order__cancel_split` reads the stage's own row, with no mapping. A stage
--    that has no number in the table refunds the food in FULL (100): a missing
--    row must never take a customer's money. Decimals are rounded, not an
--    error; the result is clamped to 0..100 as before. An admin's override
--    (`admin_cancel_order`'s `_refund_pct`) still wins. A delivered order under
--    dispute (rule `already_settled`) is not a stage in the table: with no
--    override it refunds nothing, exactly as before -- the admin names the
--    refund there.
--
-- Nothing else in the split changes; the previews keep their shape (the
-- `refund_pct` they report is the row read). One edit, extracted from the live
-- body and asserted to occur exactly once, so an unexpected body aborts this.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The three rows, with today's mapping
-- ----------------------------------------------------------------------------
update public.admin_settings s
   set value = s.value
             || case when s.value ? 'runner_offered' then '{}'::jsonb
                     else jsonb_build_object('runner_offered', coalesce(s.value -> 'ready_for_pickup', to_jsonb(100))) end
             || case when s.value ? 'runner_accepted' then '{}'::jsonb
                     else jsonb_build_object('runner_accepted', coalesce(s.value -> 'ready_for_pickup', to_jsonb(100))) end
             || case when s.value ? 'en_route' then '{}'::jsonb
                     else jsonb_build_object('en_route', coalesce(s.value -> 'picked_up', to_jsonb(100))) end,
       description =
         'The share of the FOOD refunded to the customer when a paid order is cancelled, in percent, by the '
         || 'stage it was at: created, vendor_pending, vendor_accepted, preparing, ready_for_pickup, '
         || 'runner_offered, runner_accepted, picked_up, en_route. The stall keeps the rest of the food; the '
         || 'delivery and service fees follow the cancellation rule (all back before a rider accepts; the '
         || 'rider''s trip and Errand''s service kept after). Before the stall accepts, everything paid comes '
         || 'back whatever the number. A stage missing from this table refunds the food in full. An admin '
         || 'cancelling an order may type a different percentage for that one order.'
 where s.key = 'cancellation.refund_pct'
   and jsonb_typeof(s.value) = 'object';

do $rows$
declare
  v jsonb;
begin
  select value into v from public.admin_settings where key = 'cancellation.refund_pct';
  if v is null or not (v ? 'runner_offered' and v ? 'runner_accepted' and v ? 'en_route') then
    raise exception 'cancellation.refund_pct did not get its three stages: %', coalesce(v::text, 'no row');
  end if;
end $rows$;

-- ----------------------------------------------------------------------------
-- 2. order__cancel_split reads each stage's own row; missing = the food back
-- ----------------------------------------------------------------------------
do $edit$
declare
  v_src text;
  v_new text;
  v_old text := $o$  v_key := case v_split
             when 'runner_offered'  then 'ready_for_pickup'
             when 'runner_accepted' then 'ready_for_pickup'
             when 'en_route'        then 'picked_up'
             else v_split
           end;
  select s.value into v_policy from public.admin_settings s where s.key = 'cancellation.refund_pct';
  v_g := greatest(0, least(100, coalesce(v_override, (v_policy ->> v_key)::int, 0)));$o$;
  v_rep text := $n$  -- Admin-control K4 (20260918000012): every stage reads its own row in
  -- cancellation.refund_pct; there is no mapping any more. A stage with no
  -- number there refunds the food in FULL -- a missing row must never take a
  -- customer's money. The admin's override wins. A delivered order under
  -- dispute (already_settled) is not a stage in the table: with no override
  -- it refunds nothing, as before; the admin names that refund.
  v_key := v_split;
  select s.value into v_policy from public.admin_settings s where s.key = 'cancellation.refund_pct';
  v_g := case
           when v_override is not null then v_override
           when v_settled then 0
           when jsonb_typeof(v_policy -> v_key) = 'number'
             then greatest(0, least(100, round((v_policy ->> v_key)::numeric)))::int
           else 100
         end;$n$;
begin
  select replace(pg_get_functiondef(p.oid), chr(13), '') into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'order__cancel_split';
  if v_src is null then
    raise exception 'order__cancel_split not found';
  end if;
  if (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'order__cancel_split: the stage mapping is not where this migration expects it';
  end if;
  v_new := replace(v_src, v_old, v_rep);
  execute v_new;
end $edit$;

revoke all on function public.order__cancel_split(uuid, text, int) from public, anon, authenticated;
grant execute on function public.order__cancel_split(uuid, text, int) to service_role;

do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'order__cancel_split'
                    and p.prosrc like '%v_key := v_split;%' and p.prosrc not like '%then ''ready_for_pickup''%') then
    raise exception 'the per-stage read did not land in order__cancel_split';
  end if;

  for r in
    select o.id from public.orders o
     where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    v_seen := v_seen + 1;
  end loop;
  raise notice 'every cancellation stage has its own row: % delivered, cancelled or failed order(s) balance', v_seen;
end $sanity$;
