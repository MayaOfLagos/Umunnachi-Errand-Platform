-- Admin-control build, DB-1, K5 and K6: the admin cancels a bought errand and
-- repays the rider; a dispute resolved as cancelled pays through the split.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260918000013_the_admin_can_cancel_a_bought_errand_and_a_dispute_pays_the_split.sql \
--     scripts/qa/ac-k5k6-admin-money-powers.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
-- Orders are placed with `place_order` as a real customer, the rider records a
-- real spend with `runner_record_errand_spend` and reports a real problem with
-- `runner_report_problem`, and the admin cancels or resolves with their own
-- RPCs, each with their uid in the JWT claims. Each line ends PASS or FAIL.
-- ============================================================================

do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists k5_results (n int generated always as identity, step text, detail text);

create or replace function pg_temp.k5_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.k5_bal(_uid uuid) returns bigint language sql as $$
  select coalesce((select balance_kobo from public.wallets where user_id = _uid), 0)::bigint;
$$;

create or replace function pg_temp.k5_amt(_order uuid, _key text) returns bigint language sql as $$
  select coalesce((select sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end)
                     from public.wallet_transactions t
                    where t.related_order_id = _order and t.idempotency_key = _key || ':' || _order::text), 0)::bigint;
$$;

create or replace function pg_temp.k5_kept(_order uuid) returns bigint language sql as $$
  select coalesce((select sum(pl.signed_kobo) from public.platform_ledger pl
                    where pl.related_order_id = _order and pl.source = 'cancellation_retained'), 0)::bigint;
$$;

create or replace function pg_temp.k5_refunded(_order uuid) returns bigint language sql as $$
  select coalesce((select sum(t.amount_kobo) from public.wallet_transactions t
                    where t.related_order_id = _order and t.type = 'refund' and t.status = 'completed'), 0)::bigint;
$$;

create or replace function pg_temp.k5_rows(_order uuid) returns text language sql as $$
  select coalesce((select string_agg(t.type::text || t.direction || t.amount_kobo || ' ' || split_part(coalesce(t.idempotency_key, '-'), ':', 1),
                                     ', ' order by t.created_at, t.id)
                     from public.wallet_transactions t where t.related_order_id = _order), '')
      || ' | ' ||
         coalesce((select string_agg(pl.source::text || ' ' || pl.signed_kobo, ', ' order by pl.created_at)
                     from public.platform_ledger pl where pl.related_order_id = _order), '');
$$;

create or replace function pg_temp.k5_balanced(_order uuid) returns boolean language plpgsql as $$
begin
  perform public.order_settlement_check(_order);
  return true;
exception when others then
  return false;
end $$;

create or replace function pg_temp.k5_errand(_cust uuid, _tip bigint) returns uuid language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.k5_as(_cust);
  v := public.place_order(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'QA K5: buy a crate of bottled water at the market and bring it to the gate.',
                                 'budget_kobo', 400000),
    'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
    'payment_method', 'wallet', 'tip_kobo', _tip, 'idempotency_key', gen_random_uuid()::text));
  perform pg_temp.k5_as(null);
  return (v ->> 'order_id')::uuid;
end $$;

create or replace function pg_temp.k5_place(_cust uuid, _vendor uuid, _tip bigint) returns uuid language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.k5_as(_cust);
  v := public.place_order(jsonb_build_object(
    'type', 'vendor_order', 'vendor_id', _vendor,
    'items', (select jsonb_agg(jsonb_build_object('menu_item_id', m.id, 'qty', 1))
                from (select id from public.menu_items where vendor_id = _vendor and is_available
                       order by price_kobo desc, id limit 2) m),
    'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
    'payment_method', 'wallet', 'tip_kobo', _tip, 'idempotency_key', gen_random_uuid()::text));
  perform pg_temp.k5_as(null);
  return (v ->> 'order_id')::uuid;
end $$;

do $k5$
declare
  v_admin  uuid;
  v_cust   uuid;
  v_vendor uuid;
  v_owner  uuid;
  v_rider  uuid;
  v_id     uuid;
  v_o      public.orders%rowtype;
  v_pre    jsonb;
  v_pre_c  jsonb;
  v_dp     jsonb;
  v_c      jsonb;
  v_paid   bigint;
  v_s bigint; v_d bigint; v_f bigint; v_r bigint; v_t bigint;
  v_food   bigint;
  v_spend  bigint := 250000;
  v_b_cust bigint; v_b_rider bigint; v_b_stall bigint;
  v_err    text;
  v_res    text;
  v_body   text;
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
  perform pg_temp.k5_as(v_admin);
  perform public.admin_adjust_wallet(v_cust, 20000000, 'QA K5/K6 dry run float');
  perform pg_temp.k5_as(null);
  insert into k5_results(step, detail) values ('0 · cast',
    format('customer %s, stall %s, rider %s, admin %s', v_cust,
           (select name from public.vendors where id = v_vendor), v_rider, v_admin));

  -- ------------------------------------------------------------------------
  -- 1. K5: the customer is still refused, the admin is not
  -- ------------------------------------------------------------------------
  v_id := pg_temp.k5_errand(v_cust, 3000);
  update public.orders set status = 'runner_accepted', runner_id = v_rider where id = v_id;
  perform pg_temp.k5_as(v_rider);
  perform public.runner_record_errand_spend(v_id, v_spend, v_rider::text || '/qa-k5-receipt.png');
  perform pg_temp.k5_as(v_cust);
  v_pre_c := public.customer_cancel_preview(v_id);
  begin
    perform public.customer_cancel_order(v_id, 'changed_mind');
    v_err := 'it succeeded';
  exception when others then
    v_err := sqlerrm;
  end;
  perform pg_temp.k5_as(v_admin);
  v_pre := public.admin_cancel_preview(v_id, null);
  perform pg_temp.k5_as(null);
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo; v_t := v_o.tip_kobo;
  v_r := least(v_o.runner_fee_kobo, v_d);
  v_paid := public.order__paid_kobo(v_id);
  insert into k5_results(step, detail) values ('1 · an errand with ₦2,500 spent: the customer refused, the admin''s preview shows the repayment',
    format('customer preview: allowed %s refusal %s; customer cancel: %s; admin preview: allowed %s, rule %s, spend recorded %s repaid %s, refund %s (want paid %s - spend - R %s - Errand %s = %s), stall %s',
           v_pre_c ->> 'allowed', v_pre_c ->> 'refusal', v_err, v_pre ->> 'allowed', v_pre ->> 'rule',
           v_pre ->> 'errand_spend_recorded_kobo', v_pre ->> 'errand_spend_kobo', v_pre ->> 'refund_kobo',
           v_paid, v_r, v_f + v_d - v_r, v_paid - v_spend - v_r - (v_f + v_d - v_r), v_pre ->> 'vendor_kobo') ||
    case when not (v_pre_c ->> 'allowed')::boolean and (v_pre_c ->> 'refusal') = 'errand_already_bought'
              and v_err = 'errand_already_bought'
              and (v_pre ->> 'allowed')::boolean and (v_pre ->> 'refusal') is null
              and (v_pre ->> 'errand_spend_kobo')::bigint = v_spend
              and (v_pre ->> 'errand_spend_recorded_kobo')::bigint = v_spend
              and (v_pre ->> 'refund_kobo')::bigint = v_paid - v_spend - v_r - (v_f + v_d - v_r)
              and (v_pre ->> 'vendor_kobo')::bigint = 0
              and (v_pre ->> 'runner_kobo')::bigint = v_r
         then ' — PASS' else ' — FAIL' end);

  -- 2. ... and the cancel pays exactly that, in one transaction ---------------
  v_b_cust := pg_temp.k5_bal(v_cust); v_b_rider := pg_temp.k5_bal(v_rider);
  perform pg_temp.k5_as(v_admin);
  perform public.admin_cancel_order(v_id, 'QA K5: the customer changed their mind after the rider bought the goods', null);
  perform pg_temp.k5_as(null);
  select payload ->> 'body' into v_body from public.notification_log
   where related_order_id = v_id and user_id = v_rider and channel = 'in_app' and template_key = 'order_cancelled';
  insert into k5_results(step, detail) values ('2 · the admin cancels it: the rider is repaid the spend and paid for the trip, the customer gets the rest',
    format('repaid %s (want %s), trip %s (want %s), refund %s (want %s), kept %s (want %s), rider wallet +%s (want %s), customer wallet +%s; rows %s; rider told "%s"',
           pg_temp.k5_amt(v_id, 'cancel-errand-spend'), v_spend, pg_temp.k5_amt(v_id, 'cancel-runner'), v_r,
           pg_temp.k5_refunded(v_id), v_paid - v_spend - v_r - (v_f + v_d - v_r), pg_temp.k5_kept(v_id), v_f + v_d - v_r,
           pg_temp.k5_bal(v_rider) - v_b_rider, v_spend + v_r, pg_temp.k5_bal(v_cust) - v_b_cust,
           pg_temp.k5_rows(v_id), coalesce(v_body, 'nothing')) ||
    case when pg_temp.k5_amt(v_id, 'cancel-errand-spend') = v_spend
              and pg_temp.k5_amt(v_id, 'cancel-runner') = v_r
              and pg_temp.k5_refunded(v_id) = v_paid - v_spend - v_r - (v_f + v_d - v_r)
              and pg_temp.k5_kept(v_id) = v_f + v_d - v_r
              and pg_temp.k5_bal(v_rider) - v_b_rider = v_spend + v_r
              and pg_temp.k5_bal(v_cust) - v_b_cust = v_paid - v_spend - v_r - (v_f + v_d - v_r)
              and v_body like '%you spent on the goods is back in your wallet%'
              and pg_temp.k5_balanced(v_id)
              and (select status::text from public.orders where id = v_id) = 'cancelled_by_admin'
         then ' — PASS' else ' — FAIL' end);

  -- 3. Twice: a second cancel is refused and nothing moves --------------------
  perform pg_temp.k5_as(v_admin);
  begin
    perform public.admin_cancel_order(v_id, 'QA K5: again', null);
    v_err := 'it succeeded';
  exception when others then
    v_err := sqlerrm;
  end;
  perform pg_temp.k5_as(null);
  insert into k5_results(step, detail) values ('3 · cancelling it again is refused and writes nothing',
    v_err || ', repaid still ' || pg_temp.k5_amt(v_id, 'cancel-errand-spend') ||
    case when v_err = 'order_not_cancellable' and pg_temp.k5_amt(v_id, 'cancel-errand-spend') = v_spend
              and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 4. Goodwill after such a cancel is Errand's own money (the seam) ----------
  perform pg_temp.k5_as(v_admin);
  begin
    perform public.admin_issue_refund(v_id, 1000, 'QA K5: goodwill after a bought-errand cancel');
    v_err := 'ok';
  exception when others then
    v_err := sqlerrm;
  end;
  perform pg_temp.k5_as(null);
  insert into k5_results(step, detail) values ('4 · ₦10 goodwill after it: one wallet row, one −1,000 expense row, still balanced',
    v_err || '; rows ' || pg_temp.k5_rows(v_id) ||
    case when v_err = 'ok'
              and (select count(*) from public.platform_ledger where related_order_id = v_id and source = 'refund' and signed_kobo = -1000) = 1
              and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 5. A full refund on a bought errand still repays the rider first ----------
  v_id := pg_temp.k5_errand(v_cust, 0);
  update public.orders set status = 'picked_up', runner_id = v_rider where id = v_id;
  perform pg_temp.k5_as(v_rider);
  perform public.runner_record_errand_spend(v_id, v_spend, v_rider::text || '/qa-k5-receipt.png');
  perform pg_temp.k5_as(v_admin);
  perform public.admin_cancel_order(v_id, 'QA K5: full refund on a bought errand', 100);
  perform pg_temp.k5_as(null);
  v_paid := public.order__paid_kobo(v_id);
  insert into k5_results(step, detail) values ('5 · _refund_pct 100 on a bought errand: everything back except what the rider laid out',
    format('paid %s, repaid %s, refunded %s (want %s), kept %s; rows %s', v_paid, pg_temp.k5_amt(v_id, 'cancel-errand-spend'),
           pg_temp.k5_refunded(v_id), v_paid - v_spend, pg_temp.k5_kept(v_id), pg_temp.k5_rows(v_id)) ||
    case when pg_temp.k5_amt(v_id, 'cancel-errand-spend') = v_spend
              and pg_temp.k5_refunded(v_id) = v_paid - v_spend
              and pg_temp.k5_kept(v_id) = 0 and pg_temp.k5_amt(v_id, 'cancel-runner') = 0
              and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 6. An errand with no spend recorded is untouched by K5 --------------------
  v_id := pg_temp.k5_errand(v_cust, 0);
  update public.orders set status = 'runner_accepted', runner_id = v_rider where id = v_id;
  perform pg_temp.k5_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.k5_as(null);
  select * into v_o from public.orders where id = v_id;
  v_r := least(v_o.runner_fee_kobo, v_o.delivery_fee_kobo);
  insert into k5_results(step, detail) values ('6 · an errand the rider has not bought for: the customer still cancels it, nothing repaid',
    format('spend %s, refund %s (want S %s), rider %s (want %s)', v_c ->> 'errand_spend_kobo', v_c ->> 'refund_kobo',
           v_o.subtotal_kobo, v_c ->> 'runner_kobo', v_r) ||
    case when coalesce((v_c ->> 'errand_spend_kobo')::bigint, 0) = 0
              and (v_c ->> 'refund_kobo')::bigint = v_o.subtotal_kobo
              and (v_c ->> 'runner_kobo')::bigint = v_r
              and pg_temp.k5_amt(v_id, 'cancel-errand-spend') = 0
              and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 7. K6: a rider-reported dispute resolved as cancelled pays the stall
  -- ------------------------------------------------------------------------
  v_id := pg_temp.k5_place(v_cust, v_vendor, 0);
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  perform pg_temp.k5_as(v_rider);
  perform public.runner_report_problem(v_id, 'QA K6: the gate is locked and nobody answers');
  perform pg_temp.k5_as(v_admin);
  v_dp := public.admin_dispute_preview(v_id, 0);
  perform public.admin_resolve_dispute(v_id, 'cancelled', 'QA K6: nobody could deliver it', 0);
  perform pg_temp.k5_as(null);
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo;
  v_r := least(v_o.runner_fee_kobo, v_d);
  v_food := round(v_s * (v_dp ->> 'refund_pct')::int / 100.0)::bigint;
  select payload ->> 'body' into v_body from public.notification_log
   where related_order_id = v_id and user_id = v_owner and channel = 'in_app' and template_key = 'order_cancelled';
  insert into k5_results(step, detail) values ('7 · K6 a rider''s problem resolved as cancelled: the stall is paid for the food, as a cancel would',
    format('preview: allowed %s settled %s rule %s from %s pct %s stall %s; paid: stall %s (want %s), rider %s (want 0, they reported it), refund %s (want %s), kept %s (want %s); stall told "%s"; rows %s',
           v_dp ->> 'allowed', v_dp ->> 'settled', v_dp ->> 'rule', v_dp ->> 'split_stage', v_dp ->> 'refund_pct', v_dp ->> 'vendor_kobo',
           pg_temp.k5_amt(v_id, 'cancel-vendor'), v_s - v_food, pg_temp.k5_amt(v_id, 'cancel-runner'),
           pg_temp.k5_refunded(v_id), v_food + v_r, pg_temp.k5_kept(v_id), v_f + v_d - v_r,
           coalesce(v_body, 'nothing'), pg_temp.k5_rows(v_id)) ||
    case when (v_dp ->> 'allowed')::boolean and (v_dp ->> 'settled')::boolean = false
              and (v_dp ->> 'rule') = 'rider_accepted' and (v_dp ->> 'vendor_kobo')::bigint = v_s - v_food
              and pg_temp.k5_amt(v_id, 'cancel-vendor') = v_s - v_food
              and pg_temp.k5_amt(v_id, 'cancel-runner') = 0
              and pg_temp.k5_refunded(v_id) = v_food + v_r
              and pg_temp.k5_kept(v_id) = v_f + v_d - v_r
              and v_body like '%for the food you prepared%'
              and (select status::text from public.orders where id = v_id) = 'cancelled_by_admin'
              and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 8. K6: the admin's larger figure wins, out of Errand then the rider then the stall
  v_id := pg_temp.k5_place(v_cust, v_vendor, 0);
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  perform pg_temp.k5_as(v_admin);
  perform public.admin_mark_disputed(v_id, 'QA K6: the customer says the food never came');
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo;
  v_r := least(v_o.runner_fee_kobo, v_d);
  v_food := round(v_s * 20 / 100.0)::bigint;
  v_paid := public.order__paid_kobo(v_id);
  -- The split would refund S x 20%; ask for that plus Errand's whole share plus 1,000 of the rider's.
  v_dp := public.admin_dispute_preview(v_id, v_food + v_f + (v_d - v_r) + 1000);
  perform public.admin_resolve_dispute(v_id, 'cancelled', 'QA K6: the customer is owed more than the table says',
                                       v_food + v_f + (v_d - v_r) + 1000);
  perform pg_temp.k5_as(null);
  insert into k5_results(step, detail) values ('8 · K6 the admin''s larger figure wins: Errand''s share first, then the rider''s trip',
    format('preview refund %s source %s (Errand %s, rider %s); paid: refund %s (want %s), kept %s (want 0), rider %s (want %s), stall %s (want %s); rows %s',
           v_dp ->> 'refund_kobo', v_dp ->> 'refund_source', v_dp ->> 'platform_kobo', v_dp ->> 'runner_kobo',
           pg_temp.k5_refunded(v_id), v_food + v_f + (v_d - v_r) + 1000, pg_temp.k5_kept(v_id),
           pg_temp.k5_amt(v_id, 'cancel-runner'), v_r - 1000, pg_temp.k5_amt(v_id, 'cancel-vendor'), v_s - v_food,
           pg_temp.k5_rows(v_id)) ||
    case when (v_dp ->> 'refund_source') = 'admin'
              and (v_dp ->> 'refund_kobo')::bigint = v_food + v_f + (v_d - v_r) + 1000
              and (v_dp ->> 'platform_kobo')::bigint = 0
              and (v_dp ->> 'runner_kobo')::bigint = v_r - 1000
              and pg_temp.k5_refunded(v_id) = v_food + v_f + (v_d - v_r) + 1000
              and pg_temp.k5_kept(v_id) = 0
              and pg_temp.k5_amt(v_id, 'cancel-runner') = v_r - 1000
              and pg_temp.k5_amt(v_id, 'cancel-vendor') = v_s - v_food
              and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 9. K6: a smaller figure than the split's leaves the split alone -----------
  v_id := pg_temp.k5_place(v_cust, v_vendor, 0);
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  perform pg_temp.k5_as(v_admin);
  perform public.admin_mark_disputed(v_id, 'QA K6: the customer says the stall is not answering');
  select * into v_o from public.orders where id = v_id;
  v_food := round(v_o.subtotal_kobo * 50 / 100.0)::bigint;
  perform public.admin_resolve_dispute(v_id, 'cancelled', 'QA K6: a token refund', 100);
  perform pg_temp.k5_as(null);
  insert into k5_results(step, detail) values ('9 · K6 an admin figure smaller than the split''s refund changes nothing',
    format('refund %s (want D+F+S*50%% %s), stall %s (want %s), kept %s; rows %s', pg_temp.k5_refunded(v_id),
           v_o.delivery_fee_kobo + v_o.service_fee_kobo + v_food, pg_temp.k5_amt(v_id, 'cancel-vendor'),
           v_o.subtotal_kobo - v_food, pg_temp.k5_kept(v_id), pg_temp.k5_rows(v_id)) ||
    case when pg_temp.k5_refunded(v_id) = v_o.delivery_fee_kobo + v_o.service_fee_kobo + v_food
              and pg_temp.k5_amt(v_id, 'cancel-vendor') = v_o.subtotal_kobo - v_food
              and pg_temp.k5_kept(v_id) = 0 and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 10. K6: a settled order under dispute keeps the old rule ------------------
  select o.id into v_id from public.orders o
   where o.status = 'disputed' and public.order__was_settled(o.id)
     and public.order__refundable_kobo(o.id) > 1000
   order by o.placed_at desc limit 1;
  if v_id is not null then
    select * into v_o from public.orders where id = v_id;
    perform pg_temp.k5_as(v_admin);
    v_dp := public.admin_dispute_preview(v_id, 1000);
    perform public.admin_resolve_dispute(v_id, 'cancelled', 'QA K6: a settled order under dispute', 1000);
    perform pg_temp.k5_as(null);
    insert into k5_results(step, detail) values ('10 · K6 a settled order under dispute: the old rule, no shares, no kept row',
      format('%s: preview settled %s rule %s refund %s; paid refund %s, stall %s, rider %s, kept %s', v_o.ref,
             v_dp ->> 'settled', v_dp ->> 'rule', v_dp ->> 'refund_kobo',
             pg_temp.k5_refunded(v_id), pg_temp.k5_amt(v_id, 'cancel-vendor'), pg_temp.k5_amt(v_id, 'cancel-runner'),
             pg_temp.k5_kept(v_id)) ||
      case when (v_dp ->> 'settled')::boolean and (v_dp ->> 'rule') = 'already_settled'
                and (v_dp ->> 'can_resolve_delivered')::boolean
                and (v_dp ->> 'refund_kobo')::bigint = 1000
                and pg_temp.k5_amt(v_id, 'cancel-vendor') = 0 and pg_temp.k5_amt(v_id, 'cancel-runner') = 0
                and pg_temp.k5_kept(v_id) = 0 and pg_temp.k5_balanced(v_id)
           then ' — PASS' else ' — FAIL' end);
  else
    insert into k5_results(step, detail) values ('10 · a settled order under dispute', 'no fixture — SKIPPED');
  end if;

  -- 11. K6 on a bought errand: the rider gets their money back, not the trip ---
  v_id := pg_temp.k5_errand(v_cust, 0);
  update public.orders set status = 'picked_up', runner_id = v_rider where id = v_id;
  perform pg_temp.k5_as(v_rider);
  perform public.runner_record_errand_spend(v_id, v_spend, v_rider::text || '/qa-k5-receipt.png');
  perform public.runner_report_problem(v_id, 'QA K6: the customer will not answer the door');
  perform pg_temp.k5_as(v_admin);
  v_dp := public.admin_dispute_preview(v_id, 0);
  perform public.admin_resolve_dispute(v_id, 'cancelled', 'QA K6: errand with goods already bought', 0);
  perform pg_temp.k5_as(null);
  select * into v_o from public.orders where id = v_id;
  v_paid := public.order__paid_kobo(v_id);
  v_r := least(v_o.runner_fee_kobo, v_o.delivery_fee_kobo);
  insert into k5_results(step, detail) values ('11 · K6 on an errand the rider bought for and then reported: the spend comes back, the trip does not',
    format('preview spend %s trip %s; paid: repaid %s (want %s), trip %s (want 0), refund %s (want %s), kept %s (want %s); rows %s',
           v_dp ->> 'errand_spend_kobo', v_dp ->> 'runner_kobo', pg_temp.k5_amt(v_id, 'cancel-errand-spend'), v_spend,
           pg_temp.k5_amt(v_id, 'cancel-runner'), pg_temp.k5_refunded(v_id),
           v_paid - v_spend - (v_o.service_fee_kobo + v_o.delivery_fee_kobo - v_r),
           pg_temp.k5_kept(v_id), v_o.service_fee_kobo + v_o.delivery_fee_kobo - v_r, pg_temp.k5_rows(v_id)) ||
    case when (v_dp ->> 'errand_spend_kobo')::bigint = v_spend
              and pg_temp.k5_amt(v_id, 'cancel-errand-spend') = v_spend
              and pg_temp.k5_amt(v_id, 'cancel-runner') = 0
              and pg_temp.k5_refunded(v_id) = v_paid - v_spend - (v_o.service_fee_kobo + v_o.delivery_fee_kobo - v_r)
              and pg_temp.k5_kept(v_id) = v_o.service_fee_kobo + v_o.delivery_fee_kobo - v_r
              and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 12. A goodwill refund bigger than the customer's share cuts Errand, the
  --     rider and the stall before it touches what the rider laid out ---------
  v_id := pg_temp.k5_errand(v_cust, 0);
  update public.orders set status = 'runner_accepted', runner_id = v_rider where id = v_id;
  perform pg_temp.k5_as(v_rider);
  perform public.runner_record_errand_spend(v_id, 400000, v_rider::text || '/qa-k5-receipt.png');
  perform pg_temp.k5_as(v_admin);
  v_paid := public.order__paid_kobo(v_id);
  perform public.admin_issue_refund(v_id, v_paid - 400000, 'QA K5: goodwill before the cancel, everything but the goods');
  v_pre := public.admin_cancel_preview(v_id, null);
  perform public.admin_cancel_order(v_id, 'QA K5: cancel after a goodwill refund', null);
  perform pg_temp.k5_as(null);
  insert into k5_results(step, detail) values ('12 · a goodwill refund of everything but the goods, then the cancel: the rider still gets their outlay',
    format('paid %s, already refunded %s, preview spend %s refund %s Errand %s rider %s; repaid %s (want 400000), kept %s (want 0); rows %s',
           v_paid, v_paid - 400000, v_pre ->> 'errand_spend_kobo', v_pre ->> 'refund_kobo', v_pre ->> 'platform_kobo',
           v_pre ->> 'runner_kobo', pg_temp.k5_amt(v_id, 'cancel-errand-spend'), pg_temp.k5_kept(v_id), pg_temp.k5_rows(v_id)) ||
    case when (v_pre ->> 'errand_spend_kobo')::bigint = 400000
              and (v_pre ->> 'refund_kobo')::bigint = 0
              and (v_pre ->> 'platform_kobo')::bigint = 0 and (v_pre ->> 'runner_kobo')::bigint = 0
              and pg_temp.k5_amt(v_id, 'cancel-errand-spend') = 400000
              and pg_temp.k5_kept(v_id) = 0 and pg_temp.k5_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);
end
$k5$;

-- ----------------------------------------------------------------------------
-- 13. Access, as the database role a signed-in person really has
-- ----------------------------------------------------------------------------
do $acc$
declare
  v_cust  uuid;
  v_order uuid;
  v_err   text;
  v_res   text := '';
  v_ok    boolean := true;
begin
  select o.id, o.customer_id into v_order, v_cust from public.orders o
   where o.status = 'cancelled_by_admin' order by o.cancelled_at desc limit 1;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.order__cancel_split(v_order, 'runner_accepted', null, 1000); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := 'order__cancel_split as a customer: ' || v_err;
  v_ok := v_ok and v_err = '42501';

  begin perform public.order__cancel_pay_shares(v_order, '{}'::jsonb); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; order__cancel_pay_shares: ' || v_err;
  v_ok := v_ok and v_err = '42501';

  begin perform public.admin_dispute_preview(v_order, 0); v_err := 'allowed';
  exception when others then v_err := sqlerrm; end;
  v_res := v_res || '; admin_dispute_preview: ' || v_err;
  v_ok := v_ok and v_err = 'forbidden';

  begin perform public.order__record_retained(v_order, null); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; order__record_retained: ' || v_err;
  v_ok := v_ok and v_err = '42501';
  reset role;

  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  begin perform public.admin_dispute_preview(v_order, 0); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; anon: ' || v_err;
  v_ok := v_ok and v_err = '42501';
  reset role;

  insert into k5_results(step, detail) values ('13 · access under set local role', v_res ||
    case when v_ok then ' — PASS' else ' — FAIL' end);
end
$acc$;

select n, step, detail from k5_results order by n;
