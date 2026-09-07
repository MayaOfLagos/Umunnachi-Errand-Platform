-- Vendor build batch 1 (fix): order parties and money under RLS.
-- ============================================================================
-- vendor_orders_queue / vendor_order_detail are security_invoker, so their
-- joins run under the caller's RLS. profiles.profiles_self_read hides the
-- customer's row from the vendor, which turned the inner join into an empty
-- queue (smoke test: 0 of 23 rows). Rather than widen profiles' RLS, two
-- gated security-definer helpers return only what a party to the order may
-- see, and the views use them:
--
--   order_party(order_id, user_id) → display_name, phone, vehicle, plate
--   order_payment_summary(order_id) → paid_with, payment_status, refunded_kobo
--
-- Both refuse (return no row) unless the caller is the order's customer, its
-- runner, its vendor's owner, or an admin. They are reusable by the customer
-- and runner apps for the same reason.
--
-- Also: the vendor_* views received anon SELECT from Supabase's default
-- privileges; anon has no business there.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Helpers
-- ----------------------------------------------------------------------------

create or replace function public.order__caller_is_party(_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    public.has_role(auth.uid(), 'admin')
    or exists (
      select 1
      from public.orders o
      left join public.vendors v on v.id = o.vendor_id
      where o.id = _order_id
        and (o.customer_id = auth.uid() or o.runner_id = auth.uid() or v.owner_id = auth.uid())
    )
  );
$$;

revoke all on function public.order__caller_is_party(uuid) from public, anon, authenticated;
grant execute on function public.order__caller_is_party(uuid) to service_role;

-- Name / phone (and vehicle for runners) of a user on an order, for the
-- order's other parties. Admin actors are also resolvable (their notes show
-- a name). Returns no row when the caller is not on the order.
create or replace function public.order_party(_order_id uuid, _user_id uuid)
returns table (
  user_id      uuid,
  display_name text,
  phone        text,
  vehicle_type public.vehicle_type,
  plate_number text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name, p.phone, r.vehicle_type, r.plate_number
  from public.profiles p
  left join public.runners r on r.user_id = p.id
  where p.id = _user_id
    and public.order__caller_is_party(_order_id)
    and (
      exists (select 1 from public.orders o where o.id = _order_id and (o.customer_id = p.id or o.runner_id = p.id))
      or exists (select 1 from public.orders o join public.vendors v on v.id = o.vendor_id where o.id = _order_id and v.owner_id = p.id)
      or public.has_role(p.id, 'admin')
    );
$$;

revoke all on function public.order_party(uuid, uuid) from public, anon;
grant execute on function public.order_party(uuid, uuid) to authenticated, service_role;

-- How the order was paid and what has been refunded, for the order's parties.
create or replace function public.order_payment_summary(_order_id uuid)
returns table (
  paid_with      text,
  payment_status public.payment_intent_status,
  refunded_kobo  bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when exists (select 1 from public.wallet_transactions t where t.related_order_id = _order_id and t.type = 'spend') then 'wallet'
      when pi.provider is not null then pi.provider::text
      else 'unknown'
    end,
    pi.status,
    coalesce((select sum(t.amount_kobo) from public.wallet_transactions t
              where t.related_order_id = _order_id and t.type = 'refund' and t.status = 'completed'), 0)::bigint
  from (select 1) as one
  left join lateral (
    select p.provider, p.status
    from public.payment_intents p
    where p.order_id = _order_id
    order by p.created_at desc
    limit 1
  ) pi on true
  where public.order__caller_is_party(_order_id);
$$;

revoke all on function public.order_payment_summary(uuid) from public, anon;
grant execute on function public.order_payment_summary(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Views, rebuilt on the helpers (same columns as 20260908000001)
-- ----------------------------------------------------------------------------

drop view if exists public.vendor_order_detail;
drop view if exists public.vendor_orders_queue;

create view public.vendor_orders_queue
with (security_invoker = true) as
  select
    o.id,
    o.ref,
    o.vendor_id,
    o.type,
    o.status,
    case
      when o.status = 'vendor_pending'                                             then 'new'
      when o.status in ('vendor_accepted', 'preparing')                            then 'preparing'
      when o.status in ('ready_for_pickup', 'runner_offered', 'runner_accepted')   then 'ready'
      when o.status in ('picked_up', 'en_route')                                   then 'delivering'
      when o.status = 'delivered'                                                  then 'delivered'
      when o.status = 'disputed'                                                   then 'disputed'
      else 'cancelled'
    end                                     as stage,
    o.currency,
    o.customer_id,
    c.display_name                          as customer_name,
    c.phone                                 as customer_phone,
    coalesce(co.n, 0)::int                  as customer_orders_count,
    coalesce(it.items_count, 0)::int        as items_count,
    coalesce(it.units_count, 0)::int        as units_count,
    it.items_summary,
    o.subtotal_kobo,
    o.delivery_fee_kobo,
    o.service_fee_kobo,
    o.tip_kobo,
    o.total_kobo,
    coalesce(pm.refunded_kobo, 0)::bigint   as refunded_kobo,
    o.notes_for_vendor,
    o.dropoff_label,
    concat_ws(', ', o.dropoff_address_line1, o.dropoff_address_line2) as dropoff_address,
    o.delivery_village_id                   as village_id,
    vil.name                                as village_name,
    o.distance_meters,
    o.eta_minutes,
    o.placed_at,
    o.accepted_at,
    o.ready_at,
    o.picked_up_at,
    o.delivered_at,
    o.cancelled_at,
    o.cancel_reason,
    o.updated_at,
    greatest(0, extract(epoch from (now() - o.placed_at)))::int as age_seconds,
    (o.placed_at + make_interval(mins => cfg.accept_timeout_min)) as accept_deadline_at,
    case when o.status = 'vendor_pending'
         then extract(epoch from ((o.placed_at + make_interval(mins => cfg.accept_timeout_min)) - now()))::int end as accept_seconds_left,
    case when o.status in ('ready_for_pickup', 'runner_offered', 'runner_accepted') then o.pickup_code end as pickup_code,
    o.runner_id,
    r.display_name                          as runner_name,
    r.phone                                 as runner_phone,
    r.vehicle_type                          as runner_vehicle,
    r.plate_number                          as runner_plate,
    (o.status not in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as is_active,
    iss.issue,
    (iss.issue is not null)                 as has_issue,
    le.type                                 as last_event_type,
    le.created_at                           as last_event_at
  from public.orders o
  join public.vendors v         on v.id = o.vendor_id
  left join public.villages vil on vil.id = o.delivery_village_id
  left join lateral public.order_party(o.id, o.customer_id) c on true
  left join lateral public.order_party(o.id, o.runner_id)   r on true
  left join lateral public.order_payment_summary(o.id)      pm on true
  cross join lateral (
    select coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = 'orders.vendor_accept_timeout_minutes'), 5) as accept_timeout_min
  ) cfg
  left join lateral (
    select count(*)                       as items_count,
           sum(i.qty)                     as units_count,
           string_agg(i.qty::text || '× ' || i.name, ', ' order by i.created_at, i.id) as items_summary
    from public.order_items i where i.order_id = o.id
  ) it on true
  left join lateral (
    select count(*) as n from public.orders x
    where x.customer_id = o.customer_id and x.vendor_id = o.vendor_id and x.status = 'delivered'
  ) co on true
  left join lateral (
    select e.type, e.created_at
    from public.order_events e
    where e.order_id = o.id
    order by e.created_at desc, e.id desc
    limit 1
  ) le on true
  cross join lateral (
    select case
      when o.status = 'disputed'         then 'disputed'
      when o.status = 'failed_no_runner' then 'no_runner'
      when o.status in ('ready_for_pickup', 'runner_offered')
       and coalesce(o.ready_at, o.updated_at) < now() - interval '10 minutes' then 'stuck_dispatch'
      when o.status = 'vendor_pending'
       and o.placed_at < now() - make_interval(mins => cfg.accept_timeout_min) then 'accept_overdue'
      when o.status = 'vendor_pending'
       and o.placed_at < now() - make_interval(mins => greatest(cfg.accept_timeout_min - 2, 1)) then 'accept_soon'
    end as issue
  ) iss
  where o.status <> 'created'
    and (v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_orders_queue from anon;
grant select on public.vendor_orders_queue to authenticated, service_role;

create view public.vendor_order_detail
with (security_invoker = true) as
  select
    q.*,
    o.notes_for_runner,
    o.dropoff_address_line1,
    o.dropoff_address_line2,
    ST_Y(o.pickup_location::geometry)       as pickup_lat,
    ST_X(o.pickup_location::geometry)       as pickup_lng,
    ST_Y(o.dropoff_location::geometry)      as dropoff_lat,
    ST_X(o.dropoff_location::geometry)      as dropoff_lng,
    coalesce(pm.paid_with, 'unknown')       as paid_with,
    pm.payment_status,
    coalesce(items.items, '[]'::jsonb)      as items,
    coalesce(ev.events, '[]'::jsonb)        as events,
    rt.stars                                as rating_stars,
    rt.comment                              as rating_comment,
    rt.tags                                 as rating_tags
  from public.vendor_orders_queue q
  join public.orders o on o.id = q.id
  left join lateral public.order_payment_summary(o.id) pm on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'name', i.name, 'qty', i.qty, 'unit', i.unit,
             'unit_price_kobo', i.unit_price_kobo, 'subtotal_kobo', i.subtotal_kobo,
             'notes', i.notes, 'source_type', i.source_type, 'source_id', i.source_id)
           order by i.created_at, i.id) as items
    from public.order_items i where i.order_id = o.id
  ) items on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
             'id', e.id, 'type', e.type, 'actor_id', e.actor_id, 'actor_name', ap.display_name,
             'actor_role', case
               when e.actor_id is null                   then 'system'
               when e.actor_id = o.customer_id           then 'customer'
               when e.actor_id = o.runner_id             then 'runner'
               when e.actor_id = v.owner_id              then 'vendor'
               when public.has_role(e.actor_id, 'admin') then 'admin'
               else 'user' end,
             'payload', e.payload, 'created_at', e.created_at)
           order by e.created_at, e.id) as events
    from public.order_events e
    join public.vendors v on v.id = o.vendor_id
    left join lateral public.order_party(o.id, e.actor_id) ap on true
    where e.order_id = o.id
  ) ev on true
  left join lateral (
    select x.stars, x.comment, x.tags from public.ratings x
    where x.order_id = o.id and x.rated_vendor_id = o.vendor_id
    order by x.created_at desc limit 1
  ) rt on true;

revoke all on public.vendor_order_detail from anon;
grant select on public.vendor_order_detail to authenticated, service_role;

-- vendor__queue_row was dropped with the view? No — functions survive; but
-- re-create it so its dependency is fresh.
create or replace function public.vendor__queue_row(_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select to_jsonb(x) from public.vendor_orders_queue x where x.id = _order_id;
$$;

revoke all on function public.vendor__queue_row(uuid) from public, anon, authenticated;
grant execute on function public.vendor__queue_row(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 3. No anon on the other vendor views either
-- ----------------------------------------------------------------------------

revoke all on public.vendor_store, public.vendor_dashboard_today, public.vendor_revenue_last_7_days,
              public.vendor_notifications, public.admin_vendor_audit_log
  from anon;
