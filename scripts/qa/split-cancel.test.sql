-- Cancel-split build, D1-D3: the brief's table, paid by both cancel paths.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260917000010_the_cancel_split_and_its_preview.sql \
--     supabase/migrations/20260917000011_every_cancel_pays_the_split.sql \
--     scripts/qa/split-cancel.test.sql
--
--   (after the push: node scripts/qa/migration-dry-run.mjs scripts/qa/split-cancel.test.sql)
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
-- Every order here is placed with `place_order` as a real customer (their uid in
-- `request.jwt.claims`), paid from their own wallet, and cancelled by
-- `customer_cancel_order` or `admin_cancel_order` as the real customer or admin.
-- The stage under test is reached by setting the order's status (and rider)
-- directly: the REST proof (`scripts/qa/cancel-split.mjs`) walks the real vendor
-- and rider RPCs instead. Access is probed under `set local role authenticated`.
-- Each line ends PASS or FAIL.
-- ============================================================================

do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists sc_results (n int generated always as identity, step text, detail text);
create temp table if not exists sc_ctx (k text primary key, v text);

create or replace function pg_temp.sc_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.sc_bal(_uid uuid) returns bigint language sql as $$
  select coalesce((select balance_kobo from public.wallets where user_id = _uid), 0)::bigint;
$$;

-- The money rows of one order, as one line.
create or replace function pg_temp.sc_rows(_order uuid) returns text language sql as $$
  select coalesce((select string_agg(t.type::text || t.direction || t.amount_kobo || ' ' || split_part(coalesce(t.idempotency_key, '-'), ':', 1),
                                     ', ' order by t.created_at, t.id)
                     from public.wallet_transactions t where t.related_order_id = _order), '')
      || ' | ' ||
         coalesce((select string_agg(pl.source::text || ' ' || pl.signed_kobo, ', ' order by pl.created_at)
                     from public.platform_ledger pl where pl.related_order_id = _order), '');
$$;

create or replace function pg_temp.sc_amt(_order uuid, _key text) returns bigint language sql as $$
  select coalesce((select sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end)
                     from public.wallet_transactions t
                    where t.related_order_id = _order and t.idempotency_key = _key || ':' || _order::text), 0)::bigint;
$$;

create or replace function pg_temp.sc_kept(_order uuid) returns bigint language sql as $$
  select coalesce((select sum(pl.signed_kobo) from public.platform_ledger pl
                    where pl.related_order_id = _order and pl.source = 'cancellation_retained'), 0)::bigint;
$$;

create or replace function pg_temp.sc_refunded(_order uuid) returns bigint language sql as $$
  select coalesce((select sum(t.amount_kobo) from public.wallet_transactions t
                    where t.related_order_id = _order and t.type = 'refund' and t.status = 'completed'), 0)::bigint;
$$;

create or replace function pg_temp.sc_balanced(_order uuid) returns boolean language plpgsql as $$
begin
  perform public.order_settlement_check(_order);
  return true;
exception when others then
  return false;
end $$;

create or replace function pg_temp.sc_place(_cust uuid, _vendor uuid, _method text, _tip bigint) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.sc_as(_cust);
  v := public.place_order(jsonb_build_object(
    'type', 'vendor_order', 'vendor_id', _vendor,
    'items', (select jsonb_agg(jsonb_build_object('menu_item_id', m.id, 'qty', 1))
                from (select id from public.menu_items where vendor_id = _vendor and is_available
                       order by price_kobo desc, id limit 2) m),
    'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
    'payment_method', _method, 'tip_kobo', _tip, 'idempotency_key', gen_random_uuid()::text));
  perform pg_temp.sc_as(null);
  return v;
end $$;

create or replace function pg_temp.sc_errand(_cust uuid, _tip bigint) returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.sc_as(_cust);
  v := public.place_order(jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'QA split: buy a crate of bottled water at the market and bring it to the gate.',
                                 'budget_kobo', 400000),
    'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
    'payment_method', 'wallet', 'tip_kobo', _tip, 'idempotency_key', gen_random_uuid()::text));
  perform pg_temp.sc_as(null);
  return v;
end $$;

-- A preview and the cancel agree when every amount matches.
create or replace function pg_temp.sc_same(_p jsonb, _c jsonb) returns boolean language sql as $$
  select (_p ->> 'refund_kobo')::bigint   = (_c ->> 'refund_kobo')::bigint
     and (_p ->> 'vendor_kobo')::bigint   = (_c ->> 'vendor_kobo')::bigint
     and (_p ->> 'runner_kobo')::bigint   = (_c ->> 'runner_kobo')::bigint
     and (_p ->> 'platform_kobo')::bigint = (_c ->> 'platform_kobo')::bigint
     and (_p ->> 'rule') = (_c ->> 'rule');
$$;

do $sc$
declare
  v_admin   uuid;
  v_cust    uuid;
  v_other   uuid;
  v_vendor  uuid;
  v_owner   uuid;
  v_rider   uuid;
  v_p       jsonb;   -- placed
  v_pre     jsonb;   -- preview
  v_c       jsonb;   -- cancel result
  v_o       public.orders%rowtype;
  v_id      uuid;
  v_s bigint; v_d bigint; v_f bigint; v_t bigint; v_r bigint;
  v_food    bigint;
  v_paid    bigint;
  v_b_cust  bigint; v_b_stall bigint; v_b_rider bigint;
  v_ok      boolean;
  v_err     text;
  v_n       int;
  v_n2      int;
  v_rows    text;
  v_body    text;
  r         record;
begin
  -- ------------------------------------------------------------------------
  -- Who plays
  -- ------------------------------------------------------------------------
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' order by ur.user_id limit 1;
  select v.id, v.owner_id into v_vendor, v_owner
    from public.vendors v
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
  select ur.user_id into v_other from public.user_roles ur
   where ur.role = 'customer' and ur.user_id <> v_cust order by ur.user_id limit 1;
  select rn.user_id into v_rider from public.runners rn
   where rn.suspended_at is null and coalesce(rn.debt_kobo, 0) = 0 and rn.user_id <> v_owner
   order by rn.user_id limit 1;

  insert into sc_ctx values ('cust', v_cust::text), ('other', v_other::text), ('admin', v_admin::text);

  perform pg_temp.sc_as(v_admin);
  perform public.admin_adjust_wallet(v_cust, 20000000, 'QA split dry run float');
  perform pg_temp.sc_as(null);

  insert into sc_results(step, detail) values ('0 · cast',
    'customer ' || v_cust || ', stall ' || (select name from public.vendors where id = v_vendor) ||
    ', rider ' || v_rider || ', admin ' || v_admin);

  -- ------------------------------------------------------------------------
  -- 1. Row 1: vendor_pending -> everything back, nobody paid
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  v_paid := public.order__paid_kobo(v_id);
  perform pg_temp.sc_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('1 · row 1, vendor_pending, customer cancel',
    'rule ' || (v_c ->> 'rule') || ', refund ' || (v_c ->> 'refund_kobo') || ' of paid ' || v_paid ||
    '; rows ' || pg_temp.sc_rows(v_id) ||
    case when (v_c ->> 'rule') = 'not_started' and (v_c ->> 'refund_kobo')::bigint = v_paid
              and (v_c ->> 'refund_pct')::int = 100
              and pg_temp.sc_amt(v_id, 'cancel-vendor') = 0 and pg_temp.sc_amt(v_id, 'cancel-runner') = 0
              and pg_temp.sc_kept(v_id) = 0 and pg_temp.sc_balanced(v_id)
              and pg_temp.sc_same(v_pre, v_c) and (v_pre ->> 'allowed')::boolean
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 2. Row 2: preparing (g 50), with a checkout tip -> D + F + S x 50% + tip back
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 5000);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo; v_t := v_o.tip_kobo;
  v_food := round(v_s * 50 / 100.0)::bigint;
  v_paid := public.order__paid_kobo(v_id);
  v_b_cust := pg_temp.sc_bal(v_cust); v_b_stall := pg_temp.sc_bal(v_owner);
  perform pg_temp.sc_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(null);
  select payload ->> 'body' into v_body from public.notification_log
   where related_order_id = v_id and user_id = v_owner and channel = 'in_app' and template_key = 'order_cancelled';
  insert into sc_results(step, detail) values ('2 · row 2, preparing, tip ' || v_t || ', customer cancel',
    format('S %s D %s F %s T %s paid %s: refund %s (want %s), stall %s (want %s), rider %s, Errand %s; wallets customer +%s stall +%s; rows %s; told "%s"',
           v_s, v_d, v_f, v_t, v_paid, v_c ->> 'refund_kobo', v_d + v_f + v_food + v_t, v_c ->> 'vendor_kobo', v_s - v_food,
           v_c ->> 'runner_kobo', v_c ->> 'platform_kobo',
           pg_temp.sc_bal(v_cust) - v_b_cust, pg_temp.sc_bal(v_owner) - v_b_stall, pg_temp.sc_rows(v_id), v_body) ||
    case when (v_c ->> 'rule') = 'no_rider_accepted' and v_t = 5000
              and (v_c ->> 'refund_kobo')::bigint = v_d + v_f + v_food + v_t
              and (v_c ->> 'vendor_kobo')::bigint = v_s - v_food
              and (v_c ->> 'runner_kobo')::bigint = 0 and (v_c ->> 'platform_kobo')::bigint = 0
              and pg_temp.sc_amt(v_id, 'cancel-vendor') = v_s - v_food
              and pg_temp.sc_bal(v_owner) - v_b_stall = v_s - v_food
              and pg_temp.sc_bal(v_cust) - v_b_cust = v_d + v_f + v_food + v_t
              and pg_temp.sc_kept(v_id) = 0 and pg_temp.sc_balanced(v_id)
              and v_body like '%for the food you prepared%'
              and pg_temp.sc_same(v_pre, v_c)
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 3. Row 2: runner_offered (g 20, the ready_for_pickup key)
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_offered', accepted_at = now(), ready_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo;
  v_food := round(v_s * 20 / 100.0)::bigint;
  perform pg_temp.sc_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'too_slow');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('3 · row 2, runner_offered, customer cancel',
    format('refund %s (want D+F+S*20%% = %s), stall %s (want %s), pct %s; rows %s',
           v_c ->> 'refund_kobo', v_d + v_f + v_food, v_c ->> 'vendor_kobo', v_s - v_food, v_c ->> 'refund_pct', pg_temp.sc_rows(v_id)) ||
    case when (v_c ->> 'refund_pct')::int = 20 and (v_c ->> 'refund_kobo')::bigint = v_d + v_f + v_food
              and (v_c ->> 'vendor_kobo')::bigint = v_s - v_food and pg_temp.sc_kept(v_id) = 0
              and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 4. Row 3: runner_accepted, tip -> S x 20% + tip back; stall, rider R, Errand F + D - R
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 5000);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo; v_t := v_o.tip_kobo;
  v_r := least(v_o.runner_fee_kobo, v_d);
  v_food := round(v_s * 20 / 100.0)::bigint;
  v_b_cust := pg_temp.sc_bal(v_cust); v_b_stall := pg_temp.sc_bal(v_owner); v_b_rider := pg_temp.sc_bal(v_rider);
  perform pg_temp.sc_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  v_c := public.customer_cancel_order(v_id, 'too_slow');
  perform pg_temp.sc_as(null);
  select payload ->> 'body' into v_body from public.notification_log
   where related_order_id = v_id and user_id = v_rider and channel = 'in_app' and template_key = 'order_cancelled';
  insert into sc_results(step, detail) values ('4 · row 3, runner_accepted, tip ' || v_t || ', customer cancel',
    format('S %s D %s F %s R %s T %s: refund %s (want %s), stall %s (want %s), rider %s (want %s), Errand %s (want %s); wallets customer +%s stall +%s rider +%s; kept row %s; rows %s; rider told "%s"',
           v_s, v_d, v_f, v_r, v_t, v_c ->> 'refund_kobo', v_food + v_t, v_c ->> 'vendor_kobo', v_s - v_food,
           v_c ->> 'runner_kobo', v_r, v_c ->> 'platform_kobo', v_f + v_d - v_r,
           pg_temp.sc_bal(v_cust) - v_b_cust, pg_temp.sc_bal(v_owner) - v_b_stall, pg_temp.sc_bal(v_rider) - v_b_rider,
           pg_temp.sc_kept(v_id), pg_temp.sc_rows(v_id), v_body) ||
    case when (v_c ->> 'rule') = 'rider_accepted' and v_r > 0 and v_r <= v_d
              and (v_c ->> 'refund_kobo')::bigint = v_food + v_t
              and (v_c ->> 'vendor_kobo')::bigint = v_s - v_food
              and (v_c ->> 'runner_kobo')::bigint = v_r
              and (v_c ->> 'platform_kobo')::bigint = v_f + v_d - v_r
              and pg_temp.sc_bal(v_cust) - v_b_cust = v_food + v_t
              and pg_temp.sc_bal(v_owner) - v_b_stall = v_s - v_food
              and pg_temp.sc_bal(v_rider) - v_b_rider = v_r
              and pg_temp.sc_amt(v_id, 'cancel-runner') = v_r
              and pg_temp.sc_kept(v_id) = v_f + v_d - v_r
              and pg_temp.sc_balanced(v_id)
              and v_body like '%for the trip%'
              and pg_temp.sc_same(v_pre, v_c)
              -- no commission on either share: the only ledger row is Errand's own share
              and (select count(*) from public.platform_ledger pl where pl.related_order_id = v_id) = 1
         then ' — PASS' else ' — FAIL' end);
  insert into sc_ctx values ('row3_order', v_id::text);

  -- 5. Twice: a second cancel is refused and nothing moves; paying the shares again writes nothing
  v_n := (select count(*) from public.wallet_transactions where related_order_id = v_id)
       + (select count(*) from public.platform_ledger where related_order_id = v_id);
  perform pg_temp.sc_as(v_cust);
  begin
    perform public.customer_cancel_order(v_id, 'too_slow');
    v_err := 'it succeeded';
  exception when others then
    v_err := sqlerrm;
  end;
  perform pg_temp.sc_as(null);
  perform public.order__cancel_pay_shares(v_id, public.order__cancel_split(v_id, 'runner_accepted', null));
  perform public.order__record_retained(v_id);
  v_n2 := (select count(*) from public.wallet_transactions where related_order_id = v_id)
        + (select count(*) from public.platform_ledger where related_order_id = v_id);
  insert into sc_results(step, detail) values ('5 · the same order cancelled again; shares and kept row written again',
    v_err || ', rows ' || v_n || ' -> ' || v_n2 ||
    case when v_err = 'order_not_cancellable' and v_n = v_n2 then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 6. A rider who reported a problem gets nothing; the trip share goes back
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  perform pg_temp.sc_as(v_rider);
  perform public.runner_report_problem(v_id, 'QA split: the gate is locked and nobody answers');
  perform pg_temp.sc_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  perform pg_temp.sc_as(v_admin);
  v_c := public.admin_cancel_preview(v_id, null);
  perform public.admin_cancel_order(v_id, 'QA split: rider reported a problem', null);
  perform pg_temp.sc_as(null);
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo;
  v_r := least(v_o.runner_fee_kobo, v_d);
  v_food := round(v_s * 20 / 100.0)::bigint;
  insert into sc_results(step, detail) values ('6 · rider reported a problem (disputed), admin cancel',
    format('customer preview: allowed %s %s; admin preview rule %s from %s, problem %s; refund %s (want S*20%%+R = %s), stall %s, rider row %s, kept %s (want %s); rows %s',
           v_pre ->> 'allowed', v_pre ->> 'refusal', v_c ->> 'rule', v_c ->> 'split_stage', v_c ->> 'rider_reported_problem',
           pg_temp.sc_refunded(v_id), v_food + v_r, pg_temp.sc_amt(v_id, 'cancel-vendor'), pg_temp.sc_amt(v_id, 'cancel-runner'),
           pg_temp.sc_kept(v_id), v_f + v_d - v_r, pg_temp.sc_rows(v_id)) ||
    case when not (v_pre ->> 'allowed')::boolean and (v_pre ->> 'refusal') = 'order_not_cancellable'
              and (v_c ->> 'rule') = 'rider_accepted' and (v_c ->> 'rider_reported_problem')::boolean
              and pg_temp.sc_amt(v_id, 'cancel-runner') = 0
              and pg_temp.sc_refunded(v_id) = v_food + v_r
              and pg_temp.sc_amt(v_id, 'cancel-vendor') = v_s - v_food
              and pg_temp.sc_kept(v_id) = v_f + v_d - v_r
              and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 7. An earlier partial refund comes off the customer's refund first
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo;
  v_food := round(v_s * 50 / 100.0)::bigint;
  perform pg_temp.sc_as(v_admin);
  perform public.admin_issue_refund(v_id, 1000, 'QA split: goodwill before the cancel');
  perform pg_temp.sc_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('7 · 1,000 refunded before a cancel at preparing',
    format('cancel refund %s (want %s), stall %s (want %s), total refunded %s; rows %s',
           v_c ->> 'refund_kobo', v_d + v_f + v_food - 1000, v_c ->> 'vendor_kobo', v_s - v_food,
           pg_temp.sc_refunded(v_id), pg_temp.sc_rows(v_id)) ||
    case when (v_c ->> 'refund_kobo')::bigint = v_d + v_f + v_food - 1000
              and (v_c ->> 'vendor_kobo')::bigint = v_s - v_food
              and pg_temp.sc_kept(v_id) = 0 and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- 8. ... and when it is more than the customer's refund, Errand's share absorbs the rest
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo;
  v_r := least(v_o.runner_fee_kobo, v_d);
  v_food := round(v_s * 20 / 100.0)::bigint;
  perform pg_temp.sc_as(v_admin);
  perform public.admin_issue_refund(v_id, v_food + 700, 'QA split: goodwill larger than the cancel refund');
  perform pg_temp.sc_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('8 · an earlier refund 700 more than the cancel refund, at runner_accepted',
    format('refund %s (want 0), stall %s (want %s), rider %s (want %s), Errand %s (want %s); rows %s',
           v_c ->> 'refund_kobo', v_c ->> 'vendor_kobo', v_s - v_food, v_c ->> 'runner_kobo', v_r,
           v_c ->> 'platform_kobo', v_f + v_d - v_r - 700, pg_temp.sc_rows(v_id)) ||
    case when (v_c ->> 'refund_kobo')::bigint = 0 and (v_c ->> 'vendor_kobo')::bigint = v_s - v_food
              and (v_c ->> 'runner_kobo')::bigint = v_r and (v_c ->> 'platform_kobo')::bigint = v_f + v_d - v_r - 700
              and pg_temp.sc_kept(v_id) = v_f + v_d - v_r - 700 and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 9. admin_cancel_order: no override, override 100, override 0
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_s := v_o.subtotal_kobo; v_d := v_o.delivery_fee_kobo; v_f := v_o.service_fee_kobo;
  v_r := least(v_o.runner_fee_kobo, v_d);
  v_food := round(v_s * 20 / 100.0)::bigint;
  perform pg_temp.sc_as(v_admin);
  v_pre := public.admin_cancel_preview(v_id, null);
  perform public.admin_cancel_order(v_id, 'QA split: admin cancel, the policy', null);
  perform pg_temp.sc_as(null);
  select payload ->> 'body' into v_body from public.notification_log
   where related_order_id = v_id and user_id = v_cust and channel = 'in_app' and template_key = 'order_cancelled';
  insert into sc_results(step, detail) values ('9 · admin cancel at runner_accepted, no override',
    format('refund %s (want %s), stall %s, rider %s (want %s), kept %s (want %s); customer told "%s"; stall told %s, rider told %s',
           pg_temp.sc_refunded(v_id), v_food, pg_temp.sc_amt(v_id, 'cancel-vendor'), pg_temp.sc_amt(v_id, 'cancel-runner'), v_r,
           pg_temp.sc_kept(v_id), v_f + v_d - v_r, v_body,
           (select count(*) from public.notification_log where related_order_id = v_id and user_id = v_owner and channel = 'in_app'),
           (select count(*) from public.notification_log where related_order_id = v_id and user_id = v_rider and channel = 'in_app')) ||
    case when pg_temp.sc_refunded(v_id) = v_food and pg_temp.sc_amt(v_id, 'cancel-vendor') = v_s - v_food
              and pg_temp.sc_amt(v_id, 'cancel-runner') = v_r and pg_temp.sc_kept(v_id) = v_f + v_d - v_r
              and (v_pre ->> 'refund_kobo')::bigint = v_food and (v_pre ->> 'allowed')::boolean
              and v_body like '%is back in your Errand wallet%'
              and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_accepted', runner_id = v_rider, accepted_at = now(), ready_at = now() where id = v_id;
  v_paid := public.order__paid_kobo(v_id);
  perform pg_temp.sc_as(v_admin);
  perform public.admin_cancel_order(v_id, 'QA split: admin cancel, full refund', 100);
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('10 · admin cancel at runner_accepted, _refund_pct 100',
    'refunded ' || pg_temp.sc_refunded(v_id) || ' of paid ' || v_paid || '; rows ' || pg_temp.sc_rows(v_id) ||
    case when pg_temp.sc_refunded(v_id) = v_paid and pg_temp.sc_amt(v_id, 'cancel-vendor') = 0
              and pg_temp.sc_amt(v_id, 'cancel-runner') = 0 and pg_temp.sc_kept(v_id) = 0 and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  select * into v_o from public.orders where id = v_id;
  perform pg_temp.sc_as(v_admin);
  perform public.admin_cancel_order(v_id, 'QA split: admin cancel, no food refunded', 0);
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('11 · admin cancel at preparing, _refund_pct 0 replaces g',
    'refunded ' || pg_temp.sc_refunded(v_id) || ' (want D+F ' || (v_o.delivery_fee_kobo + v_o.service_fee_kobo) ||
    '), stall ' || pg_temp.sc_amt(v_id, 'cancel-vendor') || ' (want S ' || v_o.subtotal_kobo || ')' ||
    case when pg_temp.sc_refunded(v_id) = v_o.delivery_fee_kobo + v_o.service_fee_kobo
              and pg_temp.sc_amt(v_id, 'cancel-vendor') = v_o.subtotal_kobo and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 12-14. Custom errands: no stall, so the food share comes back
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_errand(v_cust, 0);
  v_id := (v_p ->> 'order_id')::uuid;
  v_paid := public.order__paid_kobo(v_id);
  perform pg_temp.sc_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('12 · errand at ' || (v_c ->> 'previous_status') || ', customer cancel',
    'refund ' || (v_c ->> 'refund_kobo') || ' of paid ' || v_paid || ', rule ' || (v_c ->> 'rule') || '; rows ' || pg_temp.sc_rows(v_id) ||
    case when (v_c ->> 'previous_status') = 'ready_for_pickup' and (v_c ->> 'refund_kobo')::bigint = v_paid
              and pg_temp.sc_kept(v_id) = 0 and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  v_p := pg_temp.sc_errand(v_cust, 3000);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_accepted', runner_id = v_rider where id = v_id;
  select * into v_o from public.orders where id = v_id;
  v_r := least(v_o.runner_fee_kobo, v_o.delivery_fee_kobo);
  perform pg_temp.sc_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('13 · errand at runner_accepted, tip 3,000, customer cancel',
    format('refund %s (want S+T = %s), rider %s (want %s), Errand %s (want %s), stall %s; rows %s',
           v_c ->> 'refund_kobo', v_o.subtotal_kobo + v_o.tip_kobo, v_c ->> 'runner_kobo', v_r,
           v_c ->> 'platform_kobo', v_o.service_fee_kobo + v_o.delivery_fee_kobo - v_r, v_c ->> 'vendor_kobo', pg_temp.sc_rows(v_id)) ||
    case when (v_c ->> 'refund_kobo')::bigint = v_o.subtotal_kobo + v_o.tip_kobo and v_o.subtotal_kobo = 400000
              and (v_c ->> 'runner_kobo')::bigint = v_r and (v_c ->> 'vendor_kobo')::bigint = 0
              and pg_temp.sc_kept(v_id) = v_o.service_fee_kobo + v_o.delivery_fee_kobo - v_r
              and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  v_p := pg_temp.sc_errand(v_cust, 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'runner_accepted', runner_id = v_rider where id = v_id;
  perform pg_temp.sc_as(v_rider);
  perform public.runner_record_errand_spend(v_id, 250000, v_rider::text || '/qa-split-receipt.png');
  perform pg_temp.sc_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  v_n := (select count(*) from public.wallet_transactions where related_order_id = v_id);
  begin
    perform public.customer_cancel_order(v_id, 'changed_mind');
    v_err := 'it succeeded';
  exception when others then
    v_err := sqlerrm;
  end;
  -- ADMIN-CONTROL BUILD K5 (20260918000013): the admin is no longer refused.
  -- The customer's refusal is unchanged (asserted above); the admin's preview
  -- now allows the cancel and shows the repayment it would make to the rider.
  -- This step only READS that preview, so the errand can still finish by
  -- delivery below; the cancel itself is proved in
  -- `scripts/qa/ac-k5k6-admin-money-powers.test.sql` and through REST in
  -- `scripts/qa/admin-control-db1.mjs k5`.
  perform pg_temp.sc_as(v_admin);
  v_c := public.admin_cancel_preview(v_id, null);
  v_body := 'preview allowed ' || (v_c ->> 'allowed') || ', repays the rider ' || (v_c ->> 'errand_spend_kobo');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('14 · errand with ₦2,500 spent: the customer refused, the admin may cancel and repay the rider (K5)',
    format('preview allowed %s refusal %s; customer %s; admin %s; status %s; wallet rows %s -> %s',
           v_pre ->> 'allowed', v_pre ->> 'refusal', v_err, v_body,
           (select status from public.orders where id = v_id), v_n,
           (select count(*) from public.wallet_transactions where related_order_id = v_id)) ||
    case when not (v_pre ->> 'allowed')::boolean and (v_pre ->> 'refusal') = 'errand_already_bought'
              and v_err = 'errand_already_bought'
              and (v_c ->> 'allowed')::boolean and (v_c ->> 'errand_spend_kobo')::bigint = 250000
              and (select status from public.orders where id = v_id) = 'runner_accepted'
              and (select count(*) from public.wallet_transactions where related_order_id = v_id) = v_n
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 15-16. Nothing paid through Errand: an unpaid card order and a cash order
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'card', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  perform pg_temp.sc_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'ordered_by_mistake');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('15 · unpaid card order at ' || (v_c ->> 'previous_status'),
    'rule ' || (v_c ->> 'rule') || ', rows [' || pg_temp.sc_rows(v_id) || ']' ||
    case when (v_c ->> 'rule') = 'nothing_paid'
              and (select count(*) from public.wallet_transactions where related_order_id = v_id) = 0
              and (select count(*) from public.platform_ledger where related_order_id = v_id) = 0
              and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- Cash is off on the live project (a two-admin setting); on for this rolled-back run only.
  update public.admin_settings set value = 'true'::jsonb where key = 'runner.cash_enabled';
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'cash', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  perform pg_temp.sc_as(v_cust);
  v_pre := public.customer_cancel_preview(v_id);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('16 · cash order at preparing',
    'rule ' || (v_c ->> 'rule') || ', preview refund ' || (v_pre ->> 'refund_kobo') || ', rows [' || pg_temp.sc_rows(v_id) || ']' ||
    case when (v_c ->> 'rule') = 'nothing_paid' and (v_pre ->> 'refund_kobo')::bigint = 0
              and (select count(*) from public.wallet_transactions where related_order_id = v_id) = 0
              and (select count(*) from public.platform_ledger where related_order_id = v_id) = 0
              and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);
  update public.admin_settings set value = 'false'::jsonb where key = 'runner.cash_enabled';

  -- ------------------------------------------------------------------------
  -- 17. A settled order under dispute: the split does not apply, the old rule does
  -- ------------------------------------------------------------------------
  select o.id into v_id from public.orders o
   where o.status = 'disputed' and public.order__was_settled(o.id)
     and public.order__refundable_kobo(o.id) > 0
   order by o.placed_at desc limit 1;
  if v_id is not null then
    select * into v_o from public.orders where id = v_id;
    v_n := (select count(*) from public.wallet_transactions where related_order_id = v_id and idempotency_key like 'cancel-%');
    perform pg_temp.sc_as(v_admin);
    v_pre := public.admin_cancel_preview(v_id, 10);
    perform public.admin_cancel_order(v_id, 'QA split: settled order, 10%', 10);
    perform pg_temp.sc_as(null);
    insert into sc_results(step, detail) values ('17 · admin cancel of settled disputed ' || v_o.ref || ' at 10%',
      format('rule %s, refund %s (want %s), cancel rows %s, kept %s', v_pre ->> 'rule', v_pre ->> 'refund_kobo',
             least(round(v_o.total_kobo * 10 / 100.0)::bigint, public.order__refundable_kobo(v_id) + (v_pre ->> 'refund_kobo')::bigint),
             (select count(*) from public.wallet_transactions where related_order_id = v_id and idempotency_key like 'cancel-%'),
             pg_temp.sc_kept(v_id)) ||
      case when (v_pre ->> 'rule') = 'already_settled'
                and (v_pre ->> 'refund_kobo')::bigint = round(v_o.total_kobo * 10 / 100.0)::bigint
                and (select count(*) from public.wallet_transactions where related_order_id = v_id and idempotency_key like 'cancel-%') = 0
                and pg_temp.sc_kept(v_id) = 0 and pg_temp.sc_balanced(v_id)
           then ' — PASS' else ' — FAIL' end);
  else
    insert into sc_results(step, detail) values ('17 · settled disputed order', 'no fixture — SKIPPED');
  end if;

  -- ------------------------------------------------------------------------
  -- 17b. Goodwill after a split cancel where Errand kept nothing (20260917000012)
  -- ------------------------------------------------------------------------
  v_p := pg_temp.sc_place(v_cust, v_vendor, 'wallet', 0);
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'preparing', accepted_at = now() where id = v_id;
  perform pg_temp.sc_as(v_cust);
  v_c := public.customer_cancel_order(v_id, 'changed_mind');
  perform pg_temp.sc_as(v_admin);
  begin
    perform public.admin_issue_refund(v_id, 1000, 'QA split: goodwill after a split cancel');
    perform public.admin_issue_refund(v_id, 1000, 'QA split: goodwill after a split cancel');
    v_err := 'ok';
  exception when others then
    v_err := sqlerrm;
  end;
  perform pg_temp.sc_as(null);
  insert into sc_results(step, detail) values ('17b · 1,000 goodwill twice after a cancel at preparing (Errand kept 0)',
    v_err || '; kept by the cancel ' || (v_c ->> 'platform_kobo') || '; rows ' || pg_temp.sc_rows(v_id) ||
    case when v_err = 'ok' and (v_c ->> 'platform_kobo')::bigint = 0
              and (select count(*) from public.wallet_transactions
                    where related_order_id = v_id and type = 'refund' and amount_kobo = 1000) = 1
              and (select count(*) from public.platform_ledger
                    where related_order_id = v_id and source = 'refund' and signed_kobo = -1000) = 1
              and pg_temp.sc_amt(v_id, 'cancel-vendor') = (v_c ->> 'vendor_kobo')::bigint
              and pg_temp.sc_balanced(v_id)
         then ' — PASS' else ' — FAIL' end);

  -- ------------------------------------------------------------------------
  -- 18. Every delivered, cancelled and failed order balances after all of it
  -- ------------------------------------------------------------------------
  v_n := 0; v_n2 := 0; v_err := null;
  for r in
    select o.id, o.ref from public.orders o
     where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    begin
      perform public.order_settlement_check(r.id);
      v_n := v_n + 1;
    exception when others then
      v_n2 := v_n2 + 1;
      if v_err is null then v_err := r.ref || ': ' || sqlerrm; end if;
    end;
  end loop;
  insert into sc_results(step, detail) values ('18 · order_settlement_check on every delivered, cancelled and failed order',
    'checked ' || v_n || ', failed ' || v_n2 || coalesce(' first ' || v_err, '') ||
    case when v_n2 = 0 and v_n > 0 then ' — PASS' else ' — FAIL' end);
end
$sc$;

-- ----------------------------------------------------------------------------
-- 19. Access, as the database role a signed-in person really has
-- ----------------------------------------------------------------------------
do $acc$
declare
  v_cust  uuid := (select v::uuid from sc_ctx where k = 'cust');
  v_other uuid := (select v::uuid from sc_ctx where k = 'other');
  v_order uuid := (select v::uuid from sc_ctx where k = 'row3_order');
  v_live  uuid;
  v_res   text := '';
  v_ok    boolean := true;
  v_err   text;
begin
  -- a live order of the customer's to preview
  select o.id into v_live from public.orders o
   where o.customer_id = v_cust and o.status = 'cancelled_by_customer' order by o.placed_at desc limit 1;

  perform pg_temp.sc_as(v_other);
  set local role authenticated;
  begin perform public.customer_cancel_preview(v_order); v_err := 'allowed';
  exception when others then v_err := sqlerrm; end;
  v_res := v_res || 'another customer previews: ' || v_err;
  v_ok := v_ok and v_err = 'not_your_order';

  begin perform public.order__cancel_split(v_order, 'runner_accepted', null); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; order__cancel_split: ' || v_err;
  v_ok := v_ok and v_err = '42501';

  begin perform public.order__cancel_pay_shares(v_order, '{}'::jsonb); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; order__cancel_pay_shares: ' || v_err;
  v_ok := v_ok and v_err = '42501';

  begin perform public.order__cancel_refusal(v_order, 'customer'); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; order__cancel_refusal: ' || v_err;
  v_ok := v_ok and v_err = '42501';

  begin perform public.admin_cancel_preview(v_order, null); v_err := 'allowed';
  exception when others then v_err := sqlerrm; end;
  v_res := v_res || '; admin_cancel_preview: ' || v_err;
  v_ok := v_ok and v_err = 'forbidden';
  reset role;

  perform pg_temp.sc_as(v_cust);
  set local role authenticated;
  begin v_err := public.customer_cancel_preview(v_order) ->> 'refusal';
  exception when others then v_err := sqlerrm; end;
  v_res := v_res || '; its own customer previews the cancelled order: refusal ' || coalesce(v_err, 'none');
  v_ok := v_ok and v_err = 'order_not_cancellable';
  reset role;

  perform pg_temp.sc_as(null);
  set local role anon;
  begin perform public.customer_cancel_preview(v_order); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; anon: ' || v_err;
  v_ok := v_ok and v_err = '42501';
  reset role;

  insert into sc_results(step, detail) values ('19 · access under set local role', v_res ||
    case when v_ok then ' — PASS' else ' — FAIL' end);
end
$acc$;

select n, step, detail from sc_results order by n;
