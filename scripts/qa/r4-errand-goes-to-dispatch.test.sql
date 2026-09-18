-- R4 — a paid custom errand goes straight to dispatch.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000015_a_paid_errand_goes_to_dispatch.sql \
--     scripts/qa/r4-errand-goes-to-dispatch.test.sql
--
-- Writes orders and money and rolls it all back. Never run outside
-- `migration-dry-run.mjs`. `place_order` runs with the customer's uid in
-- `request.jwt.claims`; grants are proven through REST, not here.
-- ============================================================================

-- Fix-second build P7: this file writes, so it refuses to run anywhere but
-- `scripts/qa/migration-dry-run.mjs`, which sets `qa.dry_run` inside the
-- transaction it rolls back. Run directly, this raises before anything else
-- and the implicit transaction writes nothing.
do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists r4_results (n int generated always as identity, step text, detail text);

do $r4$
declare
  v_cust    uuid := '0133a6ee-dafc-4d40-ba26-dd39f4a8e8cc';   -- Okezie Okonkwo
  v_admin   uuid;
  v_vendor  public.vendors%rowtype;
  v_res     jsonb;
  v_o       public.orders%rowtype;
  v_market  record;
  v_rider   uuid;
  v_n       int;
  v_ref     text;
  v_errand  jsonb;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;

  -- The customer can afford it, inside this transaction only.
  insert into public.wallet_transactions (wallet_id, type, direction, status, amount_kobo, balance_after, note, idempotency_key)
  values (v_cust, 'fund', '+', 'completed', 5000000, 0, 'R4 float', 'r4-test-float-' || gen_random_uuid());

  -- Other live orders of this customer must not trip orders.max_active_per_customer.
  update public.orders set status = 'cancelled_by_customer'
   where customer_id = v_cust
     and status in ('created', 'vendor_pending', 'vendor_accepted', 'preparing', 'ready_for_pickup', 'runner_offered', 'runner_accepted');

  v_errand := jsonb_build_object(
    'type', 'custom_errand',
    'errand', jsonb_build_object('description', 'R4: buy a crate of bottled water at Oye market', 'budget_kobo', 400000),
    'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
    'tip_kobo', 0);

  -- --------------------------------------------------------------------------
  -- 1. A wallet errand: ready_for_pickup, a pickup point, a pickup code
  -- --------------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  v_res := public.place_order(v_errand || jsonb_build_object('payment_method', 'wallet', 'idempotency_key', 'r4-wallet-' || gen_random_uuid()));
  perform set_config('request.jwt.claims', '', true);
  select * into v_o from public.orders where id = (v_res ->> 'order_id')::uuid;

  select m.id, m.name, m.location into v_market from public.markets m
   order by ST_Distance(m.location, v_o.dropoff_location) limit 1;

  insert into r4_results(step, detail) values
    ('1 · place_order(custom_errand, wallet) as the customer -> ' || v_o.ref,
     'status ' || v_o.status || ', ready_at ' || (v_o.ready_at is not null) || ', pickup_code ' || (v_o.pickup_code is not null) ||
     ', pickup at ' || coalesce(v_market.name, '-') || ' ' || coalesce(round(ST_Distance(v_o.pickup_location, v_market.location))::text, 'NULL') || ' m from it' ||
     ', paid ' || public.order__paid_kobo(v_o.id) || ' of ' || v_o.total_kobo ||
     ', events ' || (select string_agg(type::text, '>' order by created_at) from public.order_events where order_id = v_o.id) ||
     case when v_o.status = 'ready_for_pickup' and v_o.ready_at is not null and v_o.pickup_code ~ '^[0-9]{4}$'
               and v_o.pickup_location is not null and ST_Distance(v_o.pickup_location, v_market.location) < 1
               and public.order__paid_kobo(v_o.id) = v_o.total_kobo
               and exists (select 1 from public.order_events where order_id = v_o.id and type = 'ready_for_pickup')
          then ' — PASS' else ' — FAIL' end);

  -- 2. Dispatch can now find a rider for it
  select r.user_id into v_rider from public.runners r join public.runner_status rs on rs.user_id = r.user_id
   where coalesce(r.debt_kobo, 0) = 0 order by r.user_id limit 1;
  insert into public.runner_locations (user_id, location, heading, speed, accuracy, recorded_at)
  values (v_rider, v_o.pickup_location, 0, 0, 5, now());
  update public.runner_status set status = 'online', last_seen_at = now(), online_since = now() where user_id = v_rider;
  select count(*) into v_n from public.find_dispatch_candidates(v_o.id, 3000, 90, null, 5) c where c.user_id = v_rider;
  insert into r4_results(step, detail) values
    ('2 · find_dispatch_candidates on ' || v_o.ref || ' with a rider at the market',
     'rider found ' || v_n || case when v_n = 1 then ' — PASS' else ' — FAIL' end);

  -- The order the migration's fix makes possible: the rider can accept and
  -- collect it with the code.
  insert into public.runner_offers (order_id, runner_id, status, expires_at, distance_meters, attempt_number, radius_km)
  values (v_o.id, v_rider, 'pending', now() + interval '1 minute', 10, 1, 3);
  perform set_config('request.jwt.claims', json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  perform public.runner_respond_to_offer((select id from public.runner_offers where order_id = v_o.id and runner_id = v_rider), 'accept');
  perform public.runner_confirm_pickup(v_o.id, v_o.pickup_code);
  perform set_config('request.jwt.claims', '', true);
  insert into r4_results(step, detail) values
    ('2 · the rider accepts and collects ' || v_o.ref || ' with its code',
     'status ' || (select status::text from public.orders where id = v_o.id) ||
     case when (select status from public.orders where id = v_o.id) = 'en_route' then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 3. A card errand waits unpaid at `created`, then capture sends it to dispatch
  -- --------------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  v_res := public.place_order(v_errand || jsonb_build_object('payment_method', 'card', 'idempotency_key', 'r4-card-' || gen_random_uuid()));
  perform set_config('request.jwt.claims', '', true);
  select * into v_o from public.orders where id = (v_res ->> 'order_id')::uuid;
  v_ref := v_res #>> '{payment,reference}';
  insert into r4_results(step, detail) values
    ('3 · place_order(custom_errand, card) -> ' || v_o.ref,
     'status ' || v_o.status || ', pickup point ' || (v_o.pickup_location is not null) || ', pickup_code ' || (v_o.pickup_code is not null) ||
     case when v_o.status = 'created' and v_o.pickup_location is not null and v_o.pickup_code is null then ' — PASS' else ' — FAIL' end);

  v_res := public.payments_apply_paystack(v_ref, v_o.total_kobo, 'success', now(), '{"via": "r4-test"}'::jsonb);
  select * into v_o from public.orders where id = v_o.id;
  insert into r4_results(step, detail) values
    ('3 · payments_apply_paystack(success) on ' || v_o.ref,
     'order_moved ' || (v_res ->> 'order_moved') || ', order_status ' || (v_res ->> 'order_status') ||
     ', pickup_code ' || (v_o.pickup_code is not null) || ', paid ' || public.order__paid_kobo(v_o.id) ||
     ', payment event to_status ' || coalesce((select payload ->> 'to_status' from public.order_events
                                               where order_id = v_o.id and payload ->> 'event' = 'payment_captured'), '-') ||
     case when v_o.status = 'ready_for_pickup' and (v_res ->> 'order_moved')::boolean and v_o.pickup_code is not null
               and public.order__paid_kobo(v_o.id) = v_o.total_kobo
               and (select payload ->> 'to_status' from public.order_events
                     where order_id = v_o.id and payload ->> 'event' = 'payment_captured') = 'ready_for_pickup'
          then ' — PASS' else ' — FAIL' end);

  -- A replay of the capture changes nothing.
  v_n := (select count(*) from public.order_events where order_id = v_o.id);
  v_res := public.payments_apply_paystack(v_ref, v_o.total_kobo, 'success', now(), '{"via": "r4-test"}'::jsonb);
  insert into r4_results(step, detail) values
    ('3 · the same capture again',
     'already_captured ' || coalesce(v_res ->> 'already_captured', 'false') || ', events ' || v_n || '->' ||
     (select count(*) from public.order_events where order_id = v_o.id) ||
     case when (v_res ->> 'already_captured')::boolean and (select count(*) from public.order_events where order_id = v_o.id) = v_n
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 4. A stall order is untouched: still vendor_pending
  -- --------------------------------------------------------------------------
  select v.* into v_vendor from public.vendors v
   where v.status = 'open' and exists (select 1 from public.menu_items mi where mi.vendor_id = v.id and mi.is_available)
   order by v.name limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  v_res := public.place_order(jsonb_build_object(
    'type', 'vendor_order', 'vendor_id', v_vendor.id,
    'items', (select jsonb_agg(jsonb_build_object('menu_item_id', mi.id, 'qty', 1))
                from (select id from public.menu_items where vendor_id = v_vendor.id and is_available limit 1) mi),
    'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
    'payment_method', 'wallet', 'idempotency_key', 'r4-stall-' || gen_random_uuid()));
  perform set_config('request.jwt.claims', '', true);
  select * into v_o from public.orders where id = (v_res ->> 'order_id')::uuid;
  insert into r4_results(step, detail) values
    ('4 · place_order(vendor_order, wallet) at ' || v_vendor.name || ' -> ' || v_o.ref,
     'status ' || v_o.status || ', pickup is the stall ' || (ST_Distance(v_o.pickup_location, v_vendor.location) < 1) ||
     ', pickup_code ' || (v_o.pickup_code is not null) ||
     case when v_o.status = 'vendor_pending' and v_o.pickup_code is null and ST_Distance(v_o.pickup_location, v_vendor.location) < 1
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 5. admin_cancel_order on an unpaid card order expires its payment attempt
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders where ref = 'E14659';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);
  perform public.admin_cancel_order(v_o.id, 'R4 test', null);
  perform set_config('request.jwt.claims', '', true);
  insert into r4_results(step, detail) values
    ('5 · admin_cancel_order on unpaid ' || v_o.ref,
     'status ' || (select status::text from public.orders where id = v_o.id) ||
     ', intents ' || (select string_agg(status::text, ',') from public.payment_intents where order_id = v_o.id) ||
     ', refund rows ' || (select count(*) from public.wallet_transactions where related_order_id = v_o.id and type = 'refund') ||
     case when (select status from public.orders where id = v_o.id) = 'cancelled_by_admin'
               and not exists (select 1 from public.payment_intents where order_id = v_o.id and status in ('pending', 'processing'))
               and not exists (select 1 from public.wallet_transactions where related_order_id = v_o.id)
          then ' — PASS' else ' — FAIL' end);

  -- 6. The helper is internal
  insert into r4_results(step, detail) values
    ('6 · execute on order__errand_pickup',
     'authenticated=' || has_function_privilege('authenticated', 'public.order__errand_pickup(jsonb)', 'execute') ||
     ', anon=' || has_function_privilege('anon', 'public.order__errand_pickup(jsonb)', 'execute') ||
     case when not has_function_privilege('authenticated', 'public.order__errand_pickup(jsonb)', 'execute')
               and not has_function_privilege('anon', 'public.order__errand_pickup(jsonb)', 'execute')
          then ' — PASS' else ' — FAIL' end);
end $r4$;

select n, step, detail from r4_results order by n;
