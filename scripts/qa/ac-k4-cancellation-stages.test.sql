-- Admin-control build, DB-1, K4: every cancellation stage has its own row, and a
-- stage missing from cancellation.refund_pct refunds the food in full.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260918000012_every_cancellation_stage_has_its_own_row.sql \
--     scripts/qa/ac-k4-cancellation-stages.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
-- Orders are placed with `place_order` as a real customer and cancelled with
-- `customer_cancel_order` / `admin_cancel_order` as the real customer or admin.
-- Each new row is set to a value no old mapping could produce (35, 45, 10), so a
-- pass cannot come from the ready_for_pickup / picked_up rows. Each line ends
-- PASS or FAIL.
-- ============================================================================

do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists k4_results (n int generated always as identity, step text, detail text);

create or replace function pg_temp.k4_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.k4_balanced(_order uuid) returns boolean language plpgsql as $$
begin
  perform public.order_settlement_check(_order);
  return true;
exception when others then
  return false;
end $$;

create or replace function pg_temp.k4_amt(_order uuid, _key text) returns bigint language sql as $$
  select coalesce((select sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end)
                     from public.wallet_transactions t
                    where t.related_order_id = _order and t.idempotency_key = _key || ':' || _order::text), 0)::bigint;
$$;

create or replace function pg_temp.k4_place(_cust uuid, _vendor uuid, _tip bigint) returns uuid
language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.k4_as(_cust);
  v := public.place_order(jsonb_build_object(
    'type', 'vendor_order', 'vendor_id', _vendor,
    'items', (select jsonb_agg(jsonb_build_object('menu_item_id', m.id, 'qty', 1))
                from (select id from public.menu_items where vendor_id = _vendor and is_available
                       order by price_kobo desc, id limit 2) m),
    'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
    'payment_method', 'wallet', 'tip_kobo', _tip, 'idempotency_key', gen_random_uuid()::text));
  perform pg_temp.k4_as(null);
  return (v ->> 'order_id')::uuid;
end $$;

create or replace function pg_temp.k4_pct(_stage text, _value jsonb) returns void language sql as $$
  update public.admin_settings
     set value = case when _value is null then value - _stage else jsonb_set(value, array[_stage], _value) end
   where key = 'cancellation.refund_pct';
$$;

insert into k4_results(step, detail)
select '1 · the three stages have rows with today''s mapping; described',
       format('%s; description mentions runner_accepted %s, "in full" %s', s.value,
              s.description like '%runner_accepted%', s.description like '%refunds the food in full%')
       || case when (s.value ->> 'runner_offered')::numeric = (s.value ->> 'ready_for_pickup')::numeric
                and (s.value ->> 'runner_accepted')::numeric = (s.value ->> 'ready_for_pickup')::numeric
                and (s.value ->> 'en_route')::numeric = (s.value ->> 'picked_up')::numeric
                and (s.value ->> 'runner_offered')::int = 20 and (s.value ->> 'runner_accepted')::int = 20
                and (s.value ->> 'en_route')::int = 0
                and s.description like '%refunds the food in full%' and s.is_public
               then ' — PASS' else ' — FAIL' end
  from public.admin_settings s where s.key = 'cancellation.refund_pct';

do $k4$
declare
  v_admin  uuid;
  v_cust   uuid;
  v_vendor uuid;
  v_owner  uuid;
  v_rider  uuid;
  v_id     uuid;
  v_o      public.orders%rowtype;
  v_c      jsonb;
  v_pre    jsonb;
  v_food   bigint;
  v_r      bigint;
  v_keys   text;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' order by ur.user_id limit 1;
  select v.id, v.owner_id into v_vendor, v_owner from public.vendors v
   where v.status = 'open' and v.owner_id is not null
     and (select count(*) from public.menu_items m where m.vendor_id = v.id and m.is_available) >= 2
   order by v.created_at limit 1;
  select ur.user_id into v_cust from public.user_roles ur
   where ur.role = 'customer'
     and not exists (select 1 from public.orders o where o.customer_id = ur.user_id
                      and o.status in ('created', 'vendor_pending', 'vendor_accepted', 'preparing',
                                       'ready_for_pickup', 'runner_offered', 'runner_accepted', 'picked_up', 'en_route'))
     and not exists (select 1 from public.user_roles x where x.user_id = ur.user_id and x.role <> 'customer')
   order by ur.user_id limit 1;
  select rn.user_id into v_rider from public.runners rn
   where rn.suspended_at is null and coalesce(rn.debt_kobo, 0) = 0 and rn.user_id <> v_owner
   order by rn.user_id limit 1;
  perform pg_temp.k4_as(v_admin);
  perform public.admin_adjust_wallet(v_cust, 20000000, 'QA K4 dry run float');
  perform pg_temp.k4_as(null);

  -- 2. runner_accepted reads its own row (35), not ready_for_pickup (20) ----------
  perform pg_temp.k4_pct('runner_accepted', '35');
  v_id := pg_temp.k4_place(v_cust, v_vendor, 5000);
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_food := round(v_o.subtotal_kobo * 35 / 100.0)::bigint;
  v_r := least(v_o.runner_fee_kobo, v_o.delivery_fee_kobo);
  perform pg_temp.k4_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  v_c := public.customer_cancel_order(v_id, 'too_slow');
  perform pg_temp.k4_as(null);
  insert into k4_results(step, detail) values ('2 · runner_accepted = 35 (ready_for_pickup still 20): customer cancel',
    format('pct %s, refund %s (want S*35%%+tip %s), stall %s (want %s), rider %s (want %s), preview pct %s',
           v_c ->> 'refund_pct', v_c ->> 'refund_kobo', v_food + v_o.tip_kobo, v_c ->> 'vendor_kobo', v_o.subtotal_kobo - v_food,
           v_c ->> 'runner_kobo', v_r, v_pre ->> 'refund_pct') ||
    case when (v_c ->> 'refund_pct')::int = 35 and (v_pre ->> 'refund_pct')::int = 35
              and (v_c ->> 'refund_kobo')::bigint = v_food + v_o.tip_kobo
              and (v_c ->> 'vendor_kobo')::bigint = v_o.subtotal_kobo - v_food
              and pg_temp.k4_amt(v_id, 'cancel-vendor') = v_o.subtotal_kobo - v_food
              and (v_c ->> 'runner_kobo')::bigint = v_r and pg_temp.k4_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 3. runner_offered reads its own row (45) -----------------------------------------
  perform pg_temp.k4_pct('runner_offered', '45');
  v_id := pg_temp.k4_place(v_cust, v_vendor, 0);
  update public.orders set status = 'runner_offered', accepted_at = now(), ready_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_food := round(v_o.subtotal_kobo * 45 / 100.0)::bigint;
  perform pg_temp.k4_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'too_slow');
  perform pg_temp.k4_as(null);
  insert into k4_results(step, detail) values ('3 · runner_offered = 45: customer cancel',
    format('pct %s, refund %s (want D+F+S*45%% %s), stall %s (want %s)', v_c ->> 'refund_pct', v_c ->> 'refund_kobo',
           v_o.delivery_fee_kobo + v_o.service_fee_kobo + v_food, v_c ->> 'vendor_kobo', v_o.subtotal_kobo - v_food) ||
    case when (v_c ->> 'refund_pct')::int = 45
              and (v_c ->> 'refund_kobo')::bigint = v_o.delivery_fee_kobo + v_o.service_fee_kobo + v_food
              and (v_c ->> 'vendor_kobo')::bigint = v_o.subtotal_kobo - v_food and pg_temp.k4_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 4. en_route reads its own row (10), as the admin ---------------------------------
  perform pg_temp.k4_pct('en_route', '10');
  v_id := pg_temp.k4_place(v_cust, v_vendor, 0);
  update public.orders set status = 'en_route', runner_id = v_rider, accepted_at = now(), ready_at = now(),
                           picked_up_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_food := round(v_o.subtotal_kobo * 10 / 100.0)::bigint;
  v_r := least(v_o.runner_fee_kobo, v_o.delivery_fee_kobo);
  perform pg_temp.k4_as(v_admin);
  v_pre := public.admin_cancel_preview(v_id, null);
  perform public.admin_cancel_order(v_id, 'QA K4: en_route reads its own row', null);
  perform pg_temp.k4_as(null);
  insert into k4_results(step, detail) values ('4 · en_route = 10 (picked_up still 0): admin cancel',
    format('preview pct %s rule %s, stall %s (want %s), rider %s (want %s)', v_pre ->> 'refund_pct', v_pre ->> 'rule',
           pg_temp.k4_amt(v_id, 'cancel-vendor'), v_o.subtotal_kobo - v_food, pg_temp.k4_amt(v_id, 'cancel-runner'), v_r) ||
    case when (v_pre ->> 'refund_pct')::int = 10 and (v_pre ->> 'rule') = 'rider_accepted'
              and pg_temp.k4_amt(v_id, 'cancel-vendor') = v_o.subtotal_kobo - v_food
              and pg_temp.k4_amt(v_id, 'cancel-runner') = v_r and pg_temp.k4_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 5. a stage missing from the table refunds the food in full (defect 18) ----------
  perform pg_temp.k4_pct('preparing', null);
  v_id := pg_temp.k4_place(v_cust, v_vendor, 0);
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  perform pg_temp.k4_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.k4_as(null);
  insert into k4_results(step, detail) values ('5 · preparing removed from the table: the food comes back in full',
    format('pct %s, refund %s of paid %s, stall %s, preview refund %s', v_c ->> 'refund_pct', v_c ->> 'refund_kobo',
           v_c ->> 'paid_kobo', v_c ->> 'vendor_kobo', v_pre ->> 'refund_kobo') ||
    case when (v_c ->> 'refund_pct')::int = 100 and (v_c ->> 'refund_kobo')::bigint = (v_c ->> 'paid_kobo')::bigint
              and (v_c ->> 'vendor_kobo')::bigint = 0 and pg_temp.k4_amt(v_id, 'cancel-vendor') = 0
              and (v_pre ->> 'refund_kobo')::bigint = (v_c ->> 'refund_kobo')::bigint and pg_temp.k4_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 6. a decimal is rounded, not an error; a value out of range is clamped ----------
  perform pg_temp.k4_pct('preparing', '50.4');
  perform pg_temp.k4_pct('vendor_accepted', '140');
  v_id := pg_temp.k4_place(v_cust, v_vendor, 0);
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  perform pg_temp.k4_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  perform pg_temp.k4_as(null);
  update public.orders set status = 'vendor_accepted' where id = v_id;
  perform pg_temp.k4_as(v_cust);
  v_c := public.customer_cancel_preview(v_id);
  perform pg_temp.k4_as(null);
  insert into k4_results(step, detail) values ('6 · preparing 50.4 reads 50; vendor_accepted 140 clamps to 100',
    format('preparing pct %s, vendor_accepted pct %s', v_pre ->> 'refund_pct', v_c ->> 'refund_pct') ||
    case when (v_pre ->> 'refund_pct')::int = 50 and (v_c ->> 'refund_pct')::int = 100
         then ' — PASS' else ' — FAIL' end);

  -- 7. a settled order under dispute: no stage row, no override -> nothing, as before
  select o.id into v_id from public.orders o
   where o.status = 'disputed' and public.order__was_settled(o.id)
   order by o.placed_at desc limit 1;
  if v_id is not null then
    perform pg_temp.k4_as(v_admin);
    v_pre := public.admin_cancel_preview(v_id, null);
    perform pg_temp.k4_as(null);
    insert into k4_results(step, detail) values ('7 · a settled disputed order, no override: already_settled refunds 0 (unchanged)',
      format('rule %s, pct %s, refund %s', v_pre ->> 'rule', v_pre ->> 'refund_pct', v_pre ->> 'refund_kobo') ||
      case when (v_pre ->> 'rule') = 'already_settled' and (v_pre ->> 'refund_pct')::int = 0
                and (v_pre ->> 'refund_kobo')::bigint = 0
           then ' — PASS' else ' — FAIL' end);
  else
    insert into k4_results(step, detail) values ('7 · a settled disputed order', 'no fixture — SKIPPED');
  end if;

  -- 8. the previews keep their shape -------------------------------------------------
  v_id := pg_temp.k4_place(v_cust, v_vendor, 0);
  perform pg_temp.k4_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  perform pg_temp.k4_as(null);
  select string_agg(k, ',' order by k collate "C") into v_keys from jsonb_object_keys(v_pre) k;
  insert into k4_results(step, detail) values ('8 · customer_cancel_preview keys unchanged', v_keys ||
    case when v_keys = 'allowed,already_refunded_kobo,hint,is_errand,order_id,paid_kobo,platform_kobo,ref,refund_kobo,refund_pct,refusal,rider_reported_problem,rule,runner_kobo,split_stage,stage,vendor_kobo'
         then ' — PASS' else ' — FAIL' end);
end
$k4$;

select n, step, detail from k4_results order by n;
