-- Admin-control P3 and P4: the order settings do what they say.
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260918000032_orders_settings_that_do_what_they_say.sql \
--     scripts/qa/ac-p3-orders.test.sql
--
-- Writes settings and order rows as the QA admin, a stall owner and a rider,
-- and rolls all of it back. Never run outside `migration-dry-run.mjs`.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

create temp table p3_out (n int, check_name text, ok boolean, detail text) on commit drop;
grant select, insert on p3_out to authenticated, anon;

create temp table p3_fx (k text primary key, id uuid) on commit drop;
grant select on p3_fx to authenticated, anon;
insert into p3_fx values
  ('admin', (select u.id from auth.users u where u.email = 'qa-admin@errand.test')),
  -- a customer with at least one order in progress, and one with none
  ('busy_customer', (select o.customer_id from public.orders o
                      where o.status in ('vendor_pending','vendor_accepted','preparing','ready_for_pickup',
                                         'runner_offered','runner_accepted','picked_up','en_route')
                      group by o.customer_id order by count(*) desc limit 1)),
  ('idle_customer', (select p.id from public.profiles p
                      join public.user_roles ur on ur.user_id = p.id and ur.role = 'customer'
                     where not exists (select 1 from public.orders o where o.customer_id = p.id
                                        and o.status in ('vendor_pending','vendor_accepted','preparing','ready_for_pickup',
                                                         'runner_offered','runner_accepted','picked_up','en_route'))
                     order by p.created_at limit 1)),
  ('order', (select o.id from public.orders o where o.status = 'delivered' and o.vendor_id is not null
              order by o.placed_at desc limit 1));
insert into p3_fx values
  ('vendor', (select o.vendor_id from public.orders o where o.id = (select id from p3_fx where k = 'order'))),
  ('vendor_owner', (select v.owner_id from public.vendors v
                     where v.id = (select o.vendor_id from public.orders o where o.id = (select id from p3_fx where k = 'order')))),
  ('rider', (select o.runner_id from public.orders o where o.runner_id is not null
              and o.status in ('runner_accepted','picked_up','en_route') limit 1));

insert into p3_out select 0, 'fixtures present', bool_and(id is not null), string_agg(k || '=' || coalesce(id::text, 'NULL'), ' ') from p3_fx;

-- ---------------------------------------------------------------------------
-- A. The active-order limit.
-- ---------------------------------------------------------------------------

insert into p3_out select 1, 'the row ships empty: no limit', public.order__active_limit() is null,
  coalesce((select value::text from public.admin_settings where key = 'orders.max_active_per_customer'), 'missing');

do $t$
declare
  v_admin uuid := (select id from p3_fx where k = 'admin');
  v_busy  uuid := (select id from p3_fx where k = 'busy_customer');
  v_idle  uuid := (select id from p3_fx where k = 'idle_customer');
  v_err   text;
  v_n     int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  select count(*) into v_n from public.orders o where o.customer_id = v_busy
   and o.status in ('vendor_pending','vendor_accepted','preparing','ready_for_pickup',
                    'runner_offered','runner_accepted','picked_up','en_route');

  -- No limit: nobody is refused.
  begin
    perform public.order__enforce_active_limit(v_busy, true);
    v_err := 'allowed';
  exception when others then v_err := sqlerrm;
  end;
  insert into p3_out values (2, 'no limit: a customer with orders in flight is allowed', v_err = 'allowed',
    v_n || ' in flight, ' || v_err);

  -- An admin sets 1.
  perform public.admin_update_setting('orders.max_active_per_customer', '1'::jsonb, 'qa');
  begin
    perform public.order__enforce_active_limit(v_busy, true);
    v_err := 'allowed';
  exception when others then v_err := sqlerrm;
  end;
  insert into p3_out values (3, 'limit 1: a customer with one in flight is refused', v_err = 'too_many_active_orders',
    v_n || ' in flight, ' || v_err);

  begin
    perform public.order__enforce_active_limit(v_idle, true);
    v_err := 'allowed';
  exception when others then v_err := sqlerrm;
  end;
  insert into p3_out values (4, 'limit 1: a customer with none in flight is allowed', v_err = 'allowed', v_err);

  -- An unpaid checkout does not count.
  insert into public.orders (type, status, customer_id, vendor_id, dropoff_location, dropoff_address_line1,
                             subtotal_kobo, delivery_fee_kobo, service_fee_kobo, total_kobo)
  select 'vendor_order', 'created', v_idle, o.vendor_id, o.dropoff_location, 'QA active-limit probe', 0, 0, 0, 0
  from public.orders o where o.id = (select id from p3_fx where k = 'order');
  begin
    perform public.order__enforce_active_limit(v_idle, true);
    v_err := 'allowed';
  exception when others then v_err := sqlerrm;
  end;
  insert into p3_out values (5, 'limit 1: an unpaid checkout does not count against it', v_err = 'allowed', v_err);

  -- An admin 0 is honoured.
  perform public.admin_update_setting('orders.max_active_per_customer', '0'::jsonb, 'qa');
  begin
    perform public.order__enforce_active_limit(v_idle, true);
    v_err := 'allowed';
  exception when others then v_err := sqlerrm;
  end;
  insert into p3_out values (6, 'limit 0 is honoured: nobody may place an order', v_err = 'too_many_active_orders', v_err);

  -- Back to empty.
  perform public.admin_update_setting('orders.max_active_per_customer', 'null'::jsonb, 'qa');
  begin
    perform public.order__enforce_active_limit(v_busy, true);
    v_err := 'allowed';
  exception when others then v_err := sqlerrm;
  end;
  insert into p3_out values (7, 'empty again: no limit', v_err = 'allowed' and public.order__active_limit() is null, v_err);

  -- place_order and order__prepare both carry the check.
  insert into p3_out
  select 8, 'place_order and order__prepare both enforce it', count(*) = 2,
         string_agg(p.proname, ', ')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('place_order', 'order__prepare')
    and pg_get_functiondef(p.oid) like '%order__enforce_active_limit%';

  perform set_config('request.jwt.claims', '', true);
end
$t$;

-- ---------------------------------------------------------------------------
-- B. The ops thresholds, as the admin and as the stall.
-- ---------------------------------------------------------------------------

do $t$
declare
  v_admin uuid := (select id from p3_fx where k = 'admin');
  v_order uuid := (select id from p3_fx where k = 'order');
  v_issue text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- Ready for pickup for 11 minutes: stuck at 10, not stuck at 30.
  update public.orders set status = 'ready_for_pickup', ready_at = now() - interval '11 minutes',
                           updated_at = now(), runner_id = null
   where id = v_order;
  select issue into v_issue from public.admin_orders where id = v_order;
  insert into p3_out values (9, 'admin: ready 11 minutes is a stuck dispatch at 10', v_issue = 'stuck_dispatch', coalesce(v_issue, 'none'));

  perform public.admin_update_setting('orders.ready_pickup_timeout_minutes', '30'::jsonb, 'qa');
  select issue into v_issue from public.admin_orders where id = v_order;
  insert into p3_out values (10, 'admin: the same order is not stuck at 30', v_issue is distinct from 'stuck_dispatch', coalesce(v_issue, 'none'));
  perform public.admin_update_setting('orders.ready_pickup_timeout_minutes', '10'::jsonb, 'qa');

  -- Untouched for three hours: stale at 2, not at 4. `set_updated_at` is a
  -- before-update trigger, so the only way to have an old updated_at is to put
  -- the write through with triggers off -- inside this transaction, which rolls
  -- back.
  update public.orders set status = 'vendor_accepted', ready_at = null, placed_at = now() - interval '3 hours'
   where id = v_order;
  set local session_replication_role = replica;
  update public.orders set updated_at = now() - interval '3 hours' where id = v_order;
  set local session_replication_role = origin;
  select issue into v_issue from public.admin_orders where id = v_order;
  insert into p3_out values (11, 'admin: three hours without a change is stale at 2 hours', v_issue = 'stale', coalesce(v_issue, 'none'));

  perform public.admin_update_setting('orders.stale_hours', '4'::jsonb, 'qa');
  select issue into v_issue from public.admin_orders where id = v_order;
  insert into p3_out values (12, 'admin: not stale at 4 hours', v_issue is distinct from 'stale', coalesce(v_issue, 'none'));
  perform public.admin_update_setting('orders.stale_hours', '2'::jsonb, 'qa');

  -- The stall's queue: accept soon, then the warning switched off.
  update public.orders set status = 'vendor_pending', placed_at = now() - interval '3 minutes 30 seconds'
   where id = v_order;
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from p3_fx where k = 'vendor_owner'), 'role', 'authenticated')::text, true);
  select issue into v_issue from public.vendor_orders_queue where id = v_order;
  insert into p3_out values (13, 'stall: 3.5 minutes into a 5-minute deadline reads accept_soon', v_issue = 'accept_soon', coalesce(v_issue, 'none'));

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform public.admin_update_setting('orders.accept_warning_minutes', '0'::jsonb, 'qa');
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from p3_fx where k = 'vendor_owner'), 'role', 'authenticated')::text, true);
  select issue into v_issue from public.vendor_orders_queue where id = v_order;
  insert into p3_out values (14, 'stall: a warning of 0 is honoured — no accept_soon', v_issue is distinct from 'accept_soon', coalesce(v_issue, 'none'));

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform public.admin_update_setting('orders.accept_warning_minutes', '2'::jsonb, 'qa');
  perform set_config('request.jwt.claims', '', true);
end
$t$;

-- The stall reads the thresholds through RLS, so they must be public.
insert into p3_out
select 15, 'the keys a stall''s view reads are public', bool_and(is_public),
       string_agg(key || '=' || is_public::text, ' ')
from public.admin_settings
where key in ('orders.vendor_accept_timeout_minutes', 'orders.ready_pickup_timeout_minutes', 'orders.accept_warning_minutes', 'runner.delivery_photo_required');

-- ---------------------------------------------------------------------------
-- C. The delivery photo, as the rider.
-- ---------------------------------------------------------------------------

do $t$
declare
  v_admin uuid := (select id from p3_fx where k = 'admin');
  v_rider uuid := (select id from p3_fx where k = 'rider');
  v_req   boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_rider, 'role', 'authenticated')::text, true);
  select delivery_photo_required into v_req from public.runner_active_delivery where runner_id = v_rider limit 1;
  insert into p3_out values (16, 'rider: the delivery says a photo is required', v_req is true, coalesce(v_req::text, 'null'));

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform public.admin_update_setting('runner.delivery_photo_required', 'false'::jsonb, 'qa');
  perform set_config('request.jwt.claims', json_build_object('sub', v_rider, 'role', 'authenticated')::text, true);
  select delivery_photo_required into v_req from public.runner_active_delivery where runner_id = v_rider limit 1;
  insert into p3_out values (17, 'rider: switching the setting off reaches the rider', v_req is false, coalesce(v_req::text, 'null'));

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform public.admin_update_setting('runner.delivery_photo_required', 'true'::jsonb, 'qa');
  perform set_config('request.jwt.claims', '', true);
end
$t$;

-- ---------------------------------------------------------------------------
-- D. Nothing was deleted; the unread keys say so.
-- ---------------------------------------------------------------------------

insert into p3_out
select 18, 'every key with no reader is still there and labelled "Not in use yet"',
       count(*) = 9 and bool_and(description like 'Not in use yet%'),
       string_agg(key, ', ' order by key)
from public.admin_settings
where key in ('recs.weights', 'recs.refresh_interval_minutes', 'dispatch.parallel_offers',
              'hours.platform_open', 'hours.platform_close', 'features.fuel_category',
              'features.parcels_category', 'brand.name', 'brand.tagline');

select n, check_name, ok, detail from p3_out order by n;
