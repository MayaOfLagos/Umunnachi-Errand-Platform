-- Admin-control build, P3 and P4 (audit M6, S4, defects 2, 3, 5, 6, 7, 14).
--
-- Settings that exist must do what their label says.
--
-- 1. orders.max_active_per_customer said "Active orders per customer" and was
--    enforced nowhere. It is now enforced at placement — in place_order, which
--    takes a per-customer advisory lock so two checkouts cannot race past it,
--    and in order__prepare, so the checkout preview (customer_price_cart)
--    refuses before any money moves. The row held 3; it is set to null here,
--    which means no limit, so nothing changes for any customer until an admin
--    sets a number. A limit of 0 set by an admin is honoured (no order may be
--    placed). Unpaid checkouts (status `created`) and orders in dispute are not
--    counted: an abandoned card checkout must not lock a customer out, and a
--    dispute is about an order already delivered.
--
-- 2. orders.ready_pickup_timeout_minutes said "Escalate to admin if no pickup
--    after this many minutes" and was read by nobody, while the stuck-dispatch
--    flag in admin_orders and vendor_orders_queue used a literal 10 minutes. It
--    now drives that flag, and the row moves from 30 to 10 — today's behaviour
--    (F56). Ops will see exactly what they saw yesterday until they change it.
--
-- 3. orders.stale_hours (2) and orders.accept_warning_minutes (2), the two
--    remaining literals in those views, become settings (S4).
--
-- 4. runner.delivery_photo_required is exposed on runner_active_delivery, so the
--    rider app can stop demanding a photo the server would not ask for
--    (defect 14, A-Ri1). The view is security_invoker, so the rider reads
--    admin_settings through RLS: the key becomes public. The fallback matches
--    runner_confirm_delivery's exactly — a missing row means a photo is required.
--
-- 5. Keys nothing reads are relabelled "Not in use yet" rather than deleted: an
--    admin screen lists them, and a row that disappears is worse than one that
--    says what it does. recs.*, dispatch.parallel_offers, hours.platform_*,
--    features.fuel_category, features.parcels_category, brand.name,
--    brand.tagline (defects 4, 5, 6, 7).

create or replace function pg_temp.ac_edit_fn(_fn regprocedure, _old text[], _new text[])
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
      raise exception 'ac_edit_fn %: anchor % occurs % times, expected once: %', _fn, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'ac_edit_fn %: no change', _fn; end if;
  execute v_out;
end;
$$;

create or replace function pg_temp.ac_edit_view(_view regclass, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src  text;
  v_out  text;
  v_opts text;
  i      int;
  n      int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_viewdef(_view, true), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'ac_edit_view %: anchor % occurs % times, expected once: %', _view, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'ac_edit_view %: no change', _view; end if;
  select array_to_string(c.reloptions, ', ') into v_opts from pg_class c where c.oid = _view;
  execute format('create or replace view %s%s as %s', _view,
                 case when v_opts is not null then ' with (' || v_opts || ')' else '' end, v_out);
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. The active-order limit.
-- ---------------------------------------------------------------------------

create or replace function public.order__active_limit()
returns integer
language sql
stable security definer
set search_path to 'public'
as $$
  -- Null means no limit, which is how it ships. Only a number counts: an empty
  -- value, a missing row or anything else is "no limit", and an admin's 0 is a
  -- real 0 (no order may be placed at all).
  select (s.value #>> '{}')::int
  from public.admin_settings s
  where s.key = 'orders.max_active_per_customer' and jsonb_typeof(s.value) = 'number';
$$;

comment on function public.order__active_limit() is
  'The most orders one customer may have in progress at once, from orders.max_active_per_customer. Null = no limit (today''s behaviour).';

revoke all on function public.order__active_limit() from public, anon, authenticated;
grant execute on function public.order__active_limit() to service_role;

create or replace function public.order__enforce_active_limit(_customer_id uuid, _lock boolean default false)
returns void
language plpgsql
volatile security definer
set search_path to 'public'
as $$
declare
  v_limit  int := public.order__active_limit();
  v_active int;
begin
  if v_limit is null then return; end if;

  -- place_order passes true: the lock makes two checkouts by the same customer
  -- queue rather than both counting the same free slot. The preview passes
  -- false, because a preview takes no locks.
  if _lock then
    perform pg_advisory_xact_lock(hashtextextended('orders.active_limit:' || _customer_id::text, 0));
  end if;

  select count(*) into v_active
  from public.orders o
  where o.customer_id = _customer_id
    and o.status in ('vendor_pending', 'vendor_accepted', 'preparing', 'ready_for_pickup',
                     'runner_offered', 'runner_accepted', 'picked_up', 'en_route');

  if v_active >= v_limit then
    raise exception 'too_many_active_orders' using errcode = 'P0001',
      detail = v_active::text || ' of ' || v_limit::text,
      hint   = case when v_limit = 0
                    then 'New orders are paused: orders.max_active_per_customer is 0.'
                    else 'orders.max_active_per_customer is ' || v_limit::text
                         || '. Wait for an order to arrive, or cancel one, before placing another.' end;
  end if;
end;
$$;

comment on function public.order__enforce_active_limit(uuid, boolean) is
  'Raises too_many_active_orders when a customer already has orders.max_active_per_customer orders in progress. In-progress means paid and not finished: `created` (unpaid) and `disputed` do not count. No limit is set today.';

revoke all on function public.order__enforce_active_limit(uuid, boolean) from public, anon, authenticated;
grant execute on function public.order__enforce_active_limit(uuid, boolean) to service_role;

select pg_temp.ac_edit_fn('public.place_order(jsonb)'::regprocedure,
  array[E'  -- 2. validate and price, writing nothing yet --------------------------------\n'],
  array[E'  -- 1b. how many orders this customer already has in flight (admin-control P3).\n'
     || E'  -- After the replay check, so a retry of an order already placed is never\n'
     || E'  -- refused, and with the lock, so two checkouts cannot both take the last slot.\n'
     || E'  perform public.order__enforce_active_limit(v_uid, true);\n'
     || E'\n'
     || E'  -- 2. validate and price, writing nothing yet --------------------------------\n']);

select pg_temp.ac_edit_fn('public.order__prepare(uuid, jsonb)'::regprocedure,
  array[E'  -- 2. type ------------------------------------------------------------------\n'],
  array[E'  -- 1b. the active-order limit, so the checkout preview refuses before the\n'
     || E'  -- customer pays rather than at the Pay button (admin-control P3). No lock:\n'
     || E'  -- place_order takes that.\n'
     || E'  perform public.order__enforce_active_limit(_customer_id, false);\n'
     || E'\n'
     || E'  -- 2. type ------------------------------------------------------------------\n']);

update public.admin_settings
   set value = 'null'::jsonb,
       description = 'The most orders one customer may have in progress at once. Empty means no limit, which is how it ships and what the platform did before this key was wired: the row held 3 and nothing read it, so setting a number here would have changed behaviour nobody asked for. Counted from paid orders that have not finished; an unpaid checkout and an order in dispute do not count. 0 pauses new orders for everybody.'
 where key = 'orders.max_active_per_customer';

-- ---------------------------------------------------------------------------
-- 2 + 3. The ops thresholds in the two order views.
-- ---------------------------------------------------------------------------

update public.admin_settings
   set value = '10'::jsonb,
       description = 'How long an order may sit ready for pickup, or offered to riders, before ops and the stall see it flagged as a stuck dispatch. Ten minutes is what the two order views did with a literal before this key was wired.'
 where key = 'orders.ready_pickup_timeout_minutes';

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('orders.stale_hours', '2'::jsonb,
   'How long an unfinished order may go without any change before ops see it flagged as stale, in hours. Admin only.',
   false, false),
  ('orders.accept_warning_minutes', '2'::jsonb,
   'How long before the accept deadline a stall''s order starts showing "accept soon". 0 turns the warning off, leaving only the overdue flag.',
   true, false)
on conflict (key) do nothing;

select pg_temp.ac_edit_view('public.admin_orders'::regclass,
  array[
    E'     CROSS JOIN LATERAL ( SELECT COALESCE(( SELECT (s.value #>> ''{}''::text[])::integer AS int4\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.vendor_accept_timeout_minutes''::text), 5) AS accept_timeout_min) cfg\n',
    E'COALESCE(o.ready_at, o.updated_at) < (now() - ''00:10:00''::interval)',
    E'o.updated_at < (now() - ''02:00:00''::interval)'
  ],
  array[
    E'     CROSS JOIN LATERAL ( SELECT COALESCE(( SELECT (s.value #>> ''{}''::text[])::integer AS int4\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.vendor_accept_timeout_minutes''::text), 5) AS accept_timeout_min,\n'
    || E'            COALESCE(( SELECT (s.value #>> ''{}''::text[])::integer AS int4\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.ready_pickup_timeout_minutes''::text), 10) AS stuck_dispatch_min,\n'
    || E'            COALESCE(( SELECT (s.value #>> ''{}''::text[])::numeric AS numeric\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.stale_hours''::text), 2) AS stale_hours) cfg\n',
    E'COALESCE(o.ready_at, o.updated_at) < (now() - make_interval(mins => cfg.stuck_dispatch_min))',
    E'o.updated_at < (now() - (cfg.stale_hours::double precision * ''01:00:00''::interval))'
  ]);

select pg_temp.ac_edit_view('public.vendor_orders_queue'::regclass,
  array[
    E'     CROSS JOIN LATERAL ( SELECT COALESCE(( SELECT (s.value #>> ''{}''::text[])::integer AS int4\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.vendor_accept_timeout_minutes''::text), 5) AS accept_timeout_min) cfg\n',
    E'COALESCE(o.ready_at, o.updated_at) < (now() - ''00:10:00''::interval)',
    E'GREATEST(cfg.accept_timeout_min - 2, 1)'
  ],
  array[
    E'     CROSS JOIN LATERAL ( SELECT COALESCE(( SELECT (s.value #>> ''{}''::text[])::integer AS int4\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.vendor_accept_timeout_minutes''::text), 5) AS accept_timeout_min,\n'
    || E'            COALESCE(( SELECT (s.value #>> ''{}''::text[])::integer AS int4\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.ready_pickup_timeout_minutes''::text), 10) AS stuck_dispatch_min,\n'
    || E'            COALESCE(( SELECT (s.value #>> ''{}''::text[])::integer AS int4\n                   FROM admin_settings s\n                  WHERE s.key = ''orders.accept_warning_minutes''::text), 2) AS accept_warning_min) cfg\n',
    E'COALESCE(o.ready_at, o.updated_at) < (now() - make_interval(mins => cfg.stuck_dispatch_min))',
    E'GREATEST(cfg.accept_timeout_min - cfg.accept_warning_min, 0)'
  ]);

-- ---------------------------------------------------------------------------
-- 4. The delivery photo, where the rider app can see it.
-- ---------------------------------------------------------------------------

update public.admin_settings
   set is_public = true,
       description = 'When on, a rider cannot confirm a delivery without a photo (runner_confirm_delivery refuses without one). Public because the rider app reads it through runner_active_delivery and must ask for exactly what the server will accept.'
 where key = 'runner.delivery_photo_required';

select pg_temp.ac_edit_view('public.runner_active_delivery'::regclass,
  array[E'    ce.description AS errand_description\n'],
  array[E'    ce.description AS errand_description,\n'
     || E'    COALESCE(( SELECT (s.value)::boolean AS bool\n'
     || E'           FROM admin_settings s\n'
     || E'          WHERE s.key = ''runner.delivery_photo_required''::text), true) AS delivery_photo_required\n']);

comment on view public.runner_active_delivery is
  'The delivery a rider is on, as the rider sees it. delivery_photo_required mirrors what runner_confirm_delivery will insist on, so the app asks for a photo when the server does and not otherwise.';

-- ---------------------------------------------------------------------------
-- 5. Keys nothing reads say so.
-- ---------------------------------------------------------------------------

update public.admin_settings s set description = v.d
from (values
  ('recs.weights',
   'Not in use yet. Weights for vendors_ranked_for_user, which nothing calls: the customer home screen ranks stalls in the app, nearest distance band first. Changing this changes nothing today.'),
  ('recs.refresh_interval_minutes',
   'Not in use yet. There is no recommendation cache to refresh; nothing reads this.'),
  ('dispatch.parallel_offers',
   'Not in use yet. Dispatch offers one rider at a time and nothing reads this switch; offering several at once is a build, not a setting.'),
  ('hours.platform_open',
   'Not in use yet. No screen shows it and nothing refuses an order before it. Night pricing is set by hours.night_surge_start, not by this.'),
  ('hours.platform_close',
   'Not in use yet. No screen shows it and nothing refuses an order after it. Night pricing is set by hours.night_surge_end, not by this.'),
  ('features.fuel_category',
   'Not in use yet. Fuel is not a category any app draws; turning this on shows nothing.'),
  ('features.parcels_category',
   'Not in use yet. Parcels are not a category any app draws; turning this on shows nothing.'),
  ('brand.name',
   'Not in use yet. Every app, SMS and receipt writes "Errand" directly; changing this changes nothing until that work is done.'),
  ('brand.tagline',
   'Not in use yet. No screen reads it.')
) as v(k, d)
where s.key = v.k;
