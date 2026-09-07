-- Vendor build batch 1: attendance, vendor audit log, preferences/store,
-- notifications read state, the vendor order RPCs and views, the market-day
-- function, and the stale-order auto-decline cron.
-- ============================================================================
-- Contract: docs/vendor-build/02-CONTRACT.md. Conventions: views are
-- security_invoker with an explicit owner-or-admin filter; RPCs are security
-- definer with search_path = public, extensions, resolve the caller's vendor
-- first (vendor__resolve), raise `forbidden` (42501) otherwise, write one
-- vendor_audit_log row per state change, and return jsonb. Internal helpers
-- are prefixed vendor__ and are not callable through PostgREST.
--
-- Feature gating: vendor_has_feature / vendor__feature_reason are STUBS here
-- (always allowed); batch 2 (…000002_vendor_kyc_billing.sql) replaces them
-- with the real entitlement rules. vendor__require_feature already raises
-- `feature_locked` with detail = reason, hint = feature key, so callers can
-- be written against the final error shape now.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Extensions and settings
-- ----------------------------------------------------------------------------

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

insert into public.admin_settings (key, value, description, is_public) values
  ('market.eke_epoch_date', '"2026-01-01"'::jsonb,
   'A calendar date that fell on Eke. market_day() counts the four-day Igbo week (Eke, Orie, Afọ, Nkwọ) from here. Correct this once and every app agrees.', true),
  ('orders.auto_decline_enabled', 'true'::jsonb,
   'When true the every-minute cron declines vendor_pending orders older than orders.vendor_accept_timeout_minutes (full refund, customer notified).', false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 1. Column additions
-- ----------------------------------------------------------------------------

alter table public.vendors
  add column if not exists preferences  jsonb not null default '{}'::jsonb,
  add column if not exists logo_path    text,
  add column if not exists display_name text;

comment on column public.vendors.preferences is
  'Vendor personalisation: { accent, theme, logo_path, shop_display_name, compact_tables }. Written only by vendor_update_preferences.';
comment on column public.vendors.logo_path is 'Object path inside the vendor-media bucket (<vendor_id>/…). Mirrors preferences.logo_path.';
comment on column public.vendors.display_name is 'Shop name shown in the vendor app header. Mirrors preferences.shop_display_name.';

alter table public.notification_log
  add column if not exists read_at timestamptz;

create index if not exists notification_log_unread_idx
  on public.notification_log (user_id, created_at desc)
  where channel = 'in_app' and read_at is null;

-- ----------------------------------------------------------------------------
-- 2. New tables
-- ----------------------------------------------------------------------------

create table if not exists public.vendor_audit_log (
  id          uuid primary key default gen_random_uuid(),
  vendor_id   uuid not null references public.vendors(id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null,
  entity_type text,
  entity_id   uuid,
  meta        jsonb not null default '{}'::jsonb,
  ip          inet,
  user_agent  text,
  created_at  timestamptz not null default now()
);

comment on table public.vendor_audit_log is
  'Everything that happened to a vendor account: stall open/close, logins, edits, order actions, admin overrides. actor_id null = system (cron).';

create index if not exists vendor_audit_log_vendor_idx on public.vendor_audit_log (vendor_id, created_at desc);
create index if not exists vendor_audit_log_action_idx on public.vendor_audit_log (vendor_id, action, created_at desc);

alter table public.vendor_audit_log enable row level security;

drop policy if exists vendor_audit_log_owner_read on public.vendor_audit_log;
create policy vendor_audit_log_owner_read on public.vendor_audit_log
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_audit_log_admin_read on public.vendor_audit_log;
create policy vendor_audit_log_admin_read on public.vendor_audit_log
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_audit_log from anon;
revoke insert, update, delete, truncate on public.vendor_audit_log from authenticated;
grant select on public.vendor_audit_log to authenticated;
grant all on public.vendor_audit_log to service_role;

create table if not exists public.vendor_attendance_events (
  id         uuid primary key default gen_random_uuid(),
  vendor_id  uuid not null references public.vendors(id) on delete cascade,
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null check (action in ('open', 'close')),
  note       text,
  source     text not null default 'vendor' check (source in ('vendor', 'admin', 'system')),
  created_at timestamptz not null default now()
);

comment on table public.vendor_attendance_events is 'Stall opened / closed, by whom, from where. Written by vendor_set_open only.';

create index if not exists vendor_attendance_events_vendor_idx on public.vendor_attendance_events (vendor_id, created_at desc);

alter table public.vendor_attendance_events enable row level security;

drop policy if exists vendor_attendance_owner_read on public.vendor_attendance_events;
create policy vendor_attendance_owner_read on public.vendor_attendance_events
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_attendance_admin_read on public.vendor_attendance_events;
create policy vendor_attendance_admin_read on public.vendor_attendance_events
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_attendance_events from anon;
revoke insert, update, delete, truncate on public.vendor_attendance_events from authenticated;
grant select on public.vendor_attendance_events to authenticated;
grant all on public.vendor_attendance_events to service_role;

-- ----------------------------------------------------------------------------
-- 3. Market day
-- ----------------------------------------------------------------------------
-- The Igbo week is four days: Eke → Orie → Afọ → Nkwọ. There is no global
-- anchor, so the anchor is a setting (market.eke_epoch_date, default
-- 2026-01-01 = Eke). Formula, for any app that computes it locally:
--   idx = ((days_between(epoch, lagos_date) % 4) + 4) % 4
--   ['Eke','Orie','Afọ','Nkwọ'][idx]

create or replace function public.market_day(_date date default null)
returns text
language sql
stable
set search_path = public
as $$
  select (array['Eke', 'Orie', 'Afọ', 'Nkwọ'])[
    ((((coalesce(_date, (now() at time zone 'Africa/Lagos')::date)
        - coalesce((select (s.value #>> '{}')::date from public.admin_settings s where s.key = 'market.eke_epoch_date'),
                   date '2026-01-01')) % 4) + 4) % 4) + 1
  ];
$$;

comment on function public.market_day(date) is
  'Igbo market day (Eke/Orie/Afọ/Nkwọ) for a date (default: today in Africa/Lagos), counted from admin_settings.market.eke_epoch_date.';

revoke all on function public.market_day(date) from public;
grant execute on function public.market_day(date) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Internal helpers (vendor__*: execute revoked from anon/authenticated)
-- ----------------------------------------------------------------------------

-- The caller's vendor. With an explicit id: must be the owner (or an admin —
-- admins may act on any vendor; the audit row carries their actor_id).
-- Without: the caller's own vendor (oldest, one owner = one vendor for now).
create or replace function public.vendor__resolve(_vendor_id uuid default null)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then raise exception 'forbidden' using errcode = '42501'; end if;

  if _vendor_id is not null then
    select v.id into v_id
    from public.vendors v
    where v.id = _vendor_id
      and (v.owner_id = v_uid or public.has_role(v_uid, 'admin'));
    if v_id is null then raise exception 'forbidden' using errcode = '42501'; end if;
    return v_id;
  end if;

  select v.id into v_id
  from public.vendors v
  where v.owner_id = v_uid
  order by v.created_at
  limit 1;
  if v_id is null then raise exception 'no_vendor' using errcode = 'P0001'; end if;
  return v_id;
end;
$$;

-- One vendor_audit_log row. ip / user_agent come from _meta.ip / _meta.user_agent
-- when the server action passes them, else from the PostgREST request headers.
create or replace function public.vendor__audit(
  _vendor_id   uuid,
  _action      text,
  _entity_type text default null,
  _entity_id   uuid default null,
  _meta        jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id   uuid;
  v_hdr  jsonb;
  v_ip   inet;
  v_ua   text;
  v_meta jsonb := coalesce(_meta, '{}'::jsonb);
begin
  begin
    v_hdr := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_hdr := null;
  end;
  begin
    v_ip := nullif(trim(coalesce(nullif(v_meta ->> 'ip', ''),
                                 split_part(v_hdr ->> 'x-forwarded-for', ',', 1),
                                 v_hdr ->> 'cf-connecting-ip')), '')::inet;
  exception when others then
    v_ip := null;
  end;
  v_ua := coalesce(v_meta ->> 'user_agent', v_hdr ->> 'user-agent');

  insert into public.vendor_audit_log (vendor_id, actor_id, action, entity_type, entity_id, meta, ip, user_agent)
  values (_vendor_id, auth.uid(), _action, _entity_type, _entity_id, (v_meta - 'ip') - 'user_agent', v_ip, left(v_ua, 512))
  returning id into v_id;
  return v_id;
end;
$$;

-- In-app notification (+ optional pending push row for the push worker).
-- Kinds used so far: order_placed, order_accepted, order_declined, order_ready,
-- order_auto_declined, order_cancelled, payout_paid, payout_failed,
-- kyc_approved, kyc_changes_requested, kyc_rejected, subscription_*.
create or replace function public.vendor__notify(
  _user_id  uuid,
  _kind     text,
  _title    text,
  _body     text,
  _order_id uuid default null,
  _extra    jsonb default '{}'::jsonb,
  _push     boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id      uuid;
  v_payload jsonb := jsonb_build_object('kind', _kind, 'title', _title, 'body', _body) || coalesce(_extra, '{}'::jsonb);
begin
  if _user_id is null then return null; end if;

  insert into public.notification_log (user_id, channel, template_key, payload, provider, status, related_order_id, sent_at)
  values (_user_id, 'in_app', _kind, v_payload, null, 'sent', _order_id, now())
  returning id into v_id;

  if _push then
    insert into public.notification_log (user_id, channel, template_key, payload, provider, status, related_order_id)
    values (_user_id, 'push', _kind, v_payload, 'web_push', 'pending', _order_id);
  end if;
  return v_id;
end;
$$;

-- Feature gate STUBS (batch 2 replaces both with the entitlement rules).
create or replace function public.vendor_has_feature(_vendor_id uuid, _feature text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select true;
$$;

create or replace function public.vendor__feature_reason(_vendor_id uuid, _feature text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select null::text;
$$;

-- Raises feature_locked. PostgREST surfaces it as
-- { code: 'P0001', message: 'feature_locked', details: <reason>, hint: <feature> }.
create or replace function public.vendor__require_feature(_vendor_id uuid, _feature text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce(public.vendor_has_feature(_vendor_id, _feature), false) then
    raise exception 'feature_locked'
      using errcode = 'P0001',
            detail  = coalesce(public.vendor__feature_reason(_vendor_id, _feature), 'locked'),
            hint    = _feature;
  end if;
end;
$$;

create or replace function public.vendor__pickup_code()
returns text
language sql
volatile
as $$
  select lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
$$;

-- ----------------------------------------------------------------------------
-- 5. Views
-- ----------------------------------------------------------------------------

-- The owner's store, with lat/lng and names, as the settings pages read it.
create or replace view public.vendor_store
with (security_invoker = true) as
  select
    v.id,
    v.owner_id,
    op.display_name                         as owner_name,
    op.phone                                as owner_phone,
    v.name,
    v.slug,
    v.tagline,
    v.category,
    v.market_id,
    m.name                                  as market_name,
    v.village_id,
    vil.name                                as village_name,
    ST_Y(v.location::geometry)              as lat,
    ST_X(v.location::geometry)              as lng,
    v.phone,
    v.status,
    (v.status = 'open')                     as is_open,
    v.suspended_reason,
    v.opens_at,
    v.closes_at,
    v.min_order_kobo,
    v.logo_url,
    v.cover_url,
    v.logo_path,
    v.display_name,
    v.preferences,
    v.is_verified,
    v.verified_at,
    v.is_featured,
    v.rating_avg,
    v.ratings_count,
    v.created_at,
    v.updated_at
  from public.vendors v
  join public.profiles op       on op.id = v.owner_id
  left join public.markets m    on m.id = v.market_id
  left join public.villages vil on vil.id = v.village_id
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

grant select on public.vendor_store to authenticated, service_role;

-- The owner's order queue: everything the list needs without a second query.
create or replace view public.vendor_orders_queue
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
    coalesce(rf.refunded_kobo, 0)::bigint   as refunded_kobo,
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
    rn.vehicle_type                         as runner_vehicle,
    rn.plate_number                         as runner_plate,
    (o.status not in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as is_active,
    iss.issue,
    (iss.issue is not null)                 as has_issue,
    le.type                                 as last_event_type,
    le.created_at                           as last_event_at
  from public.orders o
  join public.vendors v         on v.id = o.vendor_id
  join public.profiles c        on c.id = o.customer_id
  left join public.profiles r   on r.id = o.runner_id
  left join public.runners rn   on rn.user_id = o.runner_id
  left join public.villages vil on vil.id = o.delivery_village_id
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
    select sum(t.amount_kobo) as refunded_kobo
    from public.wallet_transactions t
    where t.related_order_id = o.id and t.type = 'refund' and t.status = 'completed'
  ) rf on true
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

grant select on public.vendor_orders_queue to authenticated, service_role;

-- One order with items, timeline, runner and money, for the detail page.
create or replace view public.vendor_order_detail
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
    case
      when sp.has_spend            then 'wallet'
      when pi.provider is not null then pi.provider::text
      else 'unknown'
    end                                     as paid_with,
    pi.status                               as payment_status,
    coalesce(items.items, '[]'::jsonb)      as items,
    coalesce(ev.events, '[]'::jsonb)        as events,
    rt.stars                                as rating_stars,
    rt.comment                              as rating_comment,
    rt.tags                                 as rating_tags
  from public.vendor_orders_queue q
  join public.orders o on o.id = q.id
  left join lateral (
    select p.provider, p.status
    from public.payment_intents p
    where p.order_id = o.id
    order by p.created_at desc
    limit 1
  ) pi on true
  left join lateral (
    select exists (
      select 1 from public.wallet_transactions t
      where t.related_order_id = o.id and t.type = 'spend'
    ) as has_spend
  ) sp on true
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
             'id', e.id, 'type', e.type, 'actor_id', e.actor_id, 'actor_name', p.display_name,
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
    left join public.profiles p on p.id = e.actor_id
    where e.order_id = o.id
  ) ev on true
  left join lateral (
    select x.stars, x.comment, x.tags from public.ratings x
    where x.order_id = o.id and x.rated_vendor_id = o.vendor_id
    order by x.created_at desc limit 1
  ) rt on true;

grant select on public.vendor_order_detail to authenticated, service_role;

-- One row per vendor: the Today dashboard. Days are Africa/Lagos.
create or replace view public.vendor_dashboard_today
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    v.name                                  as vendor_name,
    v.display_name,
    v.logo_path,
    v.logo_url,
    v.status,
    (v.status = 'open')                     as is_open,
    public.market_day()                     as market_day,
    d.today                                 as market_date,
    coalesce(t.orders_today, 0)::int        as orders_today,
    coalesce(t.revenue_today_kobo, 0)::bigint   as revenue_today_kobo,
    coalesce(t.sales_today_kobo, 0)::bigint     as sales_today_kobo,
    coalesce(t.delivered_today, 0)::int     as delivered_today,
    coalesce(t.cancelled_today, 0)::int     as cancelled_today,
    coalesce(t.orders_yesterday, 0)::int    as orders_yesterday,
    coalesce(t.revenue_yesterday_kobo, 0)::bigint as revenue_yesterday_kobo,
    coalesce(t.orders_7d, 0)::int           as orders_7d,
    coalesce(t.revenue_7d_kobo, 0)::bigint  as revenue_7d_kobo,
    coalesce(a.pending_count, 0)::int       as pending_count,
    coalesce(a.accepted_count, 0)::int      as accepted_count,
    coalesce(a.preparing_count, 0)::int     as preparing_count,
    coalesce(a.ready_count, 0)::int         as ready_count,
    coalesce(a.delivering_count, 0)::int    as delivering_count,
    coalesce(a.disputed_count, 0)::int      as disputed_count,
    coalesce(a.active_count, 0)::int        as active_count,
    a.oldest_pending_at,
    acc.avg_accept_seconds_7d,
    v.rating_avg,
    v.ratings_count                         as rating_count,
    coalesce(inv.low_stock_count, 0)::int   as low_stock_count,
    coalesce(inv.out_of_stock_count, 0)::int as out_of_stock_count,
    coalesce(mn.unavailable_count, 0)::int  as unavailable_menu_count,
    coalesce(w.balance_kobo, 0)::bigint     as wallet_balance_kobo,
    coalesce(nu.n, 0)::int                  as unread_notifications,
    att.last_attendance,
    att.opened_today_at
  from public.vendors v
  cross join lateral (select (now() at time zone 'Africa/Lagos')::date as today) d
  left join lateral (
    select
      count(*) filter (where (o.placed_at at time zone 'Africa/Lagos')::date = d.today
                         and o.status not in ('created', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as orders_today,
      sum(o.subtotal_kobo) filter (where o.status = 'delivered' and (o.delivered_at at time zone 'Africa/Lagos')::date = d.today) as revenue_today_kobo,
      sum(o.subtotal_kobo) filter (where (o.placed_at at time zone 'Africa/Lagos')::date = d.today
                                     and o.status not in ('created', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as sales_today_kobo,
      count(*) filter (where o.status = 'delivered' and (o.delivered_at at time zone 'Africa/Lagos')::date = d.today) as delivered_today,
      count(*) filter (where o.status in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
                         and (o.cancelled_at at time zone 'Africa/Lagos')::date = d.today) as cancelled_today,
      count(*) filter (where (o.placed_at at time zone 'Africa/Lagos')::date = d.today - 1
                         and o.status not in ('created', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as orders_yesterday,
      sum(o.subtotal_kobo) filter (where o.status = 'delivered' and (o.delivered_at at time zone 'Africa/Lagos')::date = d.today - 1) as revenue_yesterday_kobo,
      count(*) filter (where o.placed_at >= now() - interval '7 days'
                         and o.status not in ('created', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')) as orders_7d,
      sum(o.subtotal_kobo) filter (where o.status = 'delivered' and o.delivered_at >= now() - interval '7 days') as revenue_7d_kobo
    from public.orders o where o.vendor_id = v.id
  ) t on true
  left join lateral (
    select
      count(*) filter (where o.status = 'vendor_pending')                                          as pending_count,
      count(*) filter (where o.status = 'vendor_accepted')                                         as accepted_count,
      count(*) filter (where o.status = 'preparing')                                               as preparing_count,
      count(*) filter (where o.status in ('ready_for_pickup', 'runner_offered', 'runner_accepted')) as ready_count,
      count(*) filter (where o.status in ('picked_up', 'en_route'))                                as delivering_count,
      count(*) filter (where o.status = 'disputed')                                                as disputed_count,
      count(*)                                                                                      as active_count,
      min(o.placed_at) filter (where o.status = 'vendor_pending')                                  as oldest_pending_at
    from public.orders o
    where o.vendor_id = v.id
      and o.status not in ('created', 'delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  ) a on true
  left join lateral (
    select round(avg(extract(epoch from (e.created_at - o.placed_at))))::int as avg_accept_seconds_7d
    from public.orders o
    join public.order_events e on e.order_id = o.id and e.type = 'vendor_accepted'
    where o.vendor_id = v.id and o.placed_at >= now() - interval '7 days'
  ) acc on true
  left join lateral (
    select count(*) filter (where i.stock_qty <= i.low_stock_threshold) as low_stock_count,
           count(*) filter (where i.stock_qty = 0)                      as out_of_stock_count
    from public.inventory_items i where i.vendor_id = v.id
  ) inv on true
  left join lateral (
    select count(*) filter (where not m.is_available) as unavailable_count
    from public.menu_items m where m.vendor_id = v.id
  ) mn on true
  left join public.wallets w on w.user_id = v.owner_id
  left join lateral (
    select count(*) as n from public.notification_log n
    where n.user_id = v.owner_id and n.channel = 'in_app' and n.read_at is null
  ) nu on true
  left join lateral (
    select
      (select jsonb_build_object('id', e.id, 'action', e.action, 'note', e.note, 'source', e.source,
                                 'actor_id', e.actor_id, 'actor_name', p.display_name, 'created_at', e.created_at)
       from public.vendor_attendance_events e
       left join public.profiles p on p.id = e.actor_id
       where e.vendor_id = v.id
       order by e.created_at desc limit 1) as last_attendance,
      (select max(e.created_at) from public.vendor_attendance_events e
       where e.vendor_id = v.id and e.action = 'open'
         and (e.created_at at time zone 'Africa/Lagos')::date = d.today) as opened_today_at
  ) att on true
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

grant select on public.vendor_dashboard_today to authenticated, service_role;

-- Seven days incl. today, zero-filled, oldest first, per vendor (dashboard chart).
create or replace view public.vendor_revenue_last_7_days
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    dd.day::date                            as day,
    public.market_day(dd.day::date)         as market_day,
    count(o.id) filter (where (o.placed_at at time zone 'Africa/Lagos')::date = dd.day::date
                          and o.status not in ('created', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner'))::int as orders,
    count(o.id) filter (where o.status = 'delivered' and (o.delivered_at at time zone 'Africa/Lagos')::date = dd.day::date)::int as delivered,
    coalesce(sum(o.subtotal_kobo) filter (where o.status = 'delivered' and (o.delivered_at at time zone 'Africa/Lagos')::date = dd.day::date), 0)::bigint as revenue_kobo
  from public.vendors v
  cross join generate_series(
         ((now() at time zone 'Africa/Lagos')::date - 6)::timestamp,
         ((now() at time zone 'Africa/Lagos')::date)::timestamp,
         interval '1 day') as dd(day)
  left join public.orders o
    on o.vendor_id = v.id
   and o.placed_at >= (dd.day::date)::timestamp at time zone 'Africa/Lagos' - interval '1 day'
   and o.placed_at <  (dd.day::date + 2)::timestamp at time zone 'Africa/Lagos'
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin')
  group by v.id, dd.day
  order by v.id, dd.day;

grant select on public.vendor_revenue_last_7_days to authenticated, service_role;

-- The bell: in-app notifications for the signed-in user.
create or replace view public.vendor_notifications
with (security_invoker = true) as
  select
    n.id,
    n.user_id,
    coalesce(n.payload ->> 'title', n.template_key)  as title,
    n.payload ->> 'body'                             as body,
    coalesce(n.payload ->> 'kind', n.template_key)   as kind,
    n.template_key,
    n.payload,
    n.related_order_id                               as order_id,
    o.ref                                            as order_ref,
    n.read_at,
    (n.read_at is null)                              as is_unread,
    n.created_at
  from public.notification_log n
  left join public.orders o on o.id = n.related_order_id
  where n.channel = 'in_app' and n.user_id = (select auth.uid());

grant select on public.vendor_notifications to authenticated, service_role;

-- The admin's Logs tab (owners see their own rows through the same view).
create or replace view public.admin_vendor_audit_log
with (security_invoker = true) as
  select
    a.id,
    a.vendor_id,
    v.name                                  as vendor_name,
    a.actor_id,
    p.display_name                          as actor_name,
    p.phone                                 as actor_phone,
    case
      when a.actor_id is null                   then 'system'
      when a.actor_id = v.owner_id              then 'owner'
      when public.has_role(a.actor_id, 'admin') then 'admin'
      else 'user'
    end                                     as actor_role,
    a.action,
    a.entity_type,
    a.entity_id,
    a.meta,
    host(a.ip)                              as ip,
    a.user_agent,
    a.created_at
  from public.vendor_audit_log a
  join public.vendors v       on v.id = a.vendor_id
  left join public.profiles p on p.id = a.actor_id;

grant select on public.admin_vendor_audit_log to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RPCs — attendance, audit, preferences, store, notifications
-- ----------------------------------------------------------------------------

create or replace function public.vendor_set_open(_vendor_id uuid, _open boolean, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.vendor__resolve(_vendor_id);
  v_vendor  public.vendors%rowtype;
  v_source  text;
  v_event   public.vendor_attendance_events%rowtype;
  v_actor   text;
begin
  if _open is null then raise exception 'open_required' using errcode = 'P0001'; end if;

  select * into v_vendor from public.vendors where id = v_id for update;
  if v_vendor.status = 'suspended'      then raise exception 'vendor_suspended' using errcode = 'P0001', detail = coalesce(v_vendor.suspended_reason, ''); end if;
  if v_vendor.status = 'pending_review' then raise exception 'vendor_pending_review' using errcode = 'P0001'; end if;

  if (v_vendor.status = 'open') = _open then
    return jsonb_build_object('vendor_id', v_id, 'status', v_vendor.status, 'is_open', _open, 'changed', false, 'event', null);
  end if;

  v_source := case when v_vendor.owner_id = auth.uid() then 'vendor' else 'admin' end;

  update public.vendors set status = case when _open then 'open'::public.vendor_status else 'closed'::public.vendor_status end
   where id = v_id;

  insert into public.vendor_attendance_events (vendor_id, actor_id, action, note, source)
  values (v_id, auth.uid(), case when _open then 'open' else 'close' end, nullif(trim(_note), ''), v_source)
  returning * into v_event;

  perform public.vendor__audit(v_id, case when _open then 'stall.opened' else 'stall.closed' end, 'vendor', v_id,
                               jsonb_build_object('note', nullif(trim(_note), ''), 'source', v_source, 'attendance_id', v_event.id));

  select display_name into v_actor from public.profiles where id = auth.uid();
  return jsonb_build_object(
    'vendor_id', v_id,
    'status', case when _open then 'open' else 'closed' end,
    'is_open', _open,
    'changed', true,
    'event', jsonb_build_object('id', v_event.id, 'action', v_event.action, 'note', v_event.note, 'source', v_event.source,
                                'actor_id', v_event.actor_id, 'actor_name', v_actor, 'created_at', v_event.created_at));
end;
$$;

-- Client-originated audit events (login, logout, …). Whitelisted actions only.
create or replace function public.vendor_log_event(_action text, _meta jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid := public.vendor__resolve(null);
begin
  if _action is null or _action not in (
    'auth.login', 'auth.logout', 'auth.otp_requested',
    'preferences.updated', 'profile.updated',
    'security.phone_change_requested', 'security.phone_changed', 'security.sessions_revoked',
    'app.installed', 'notifications.subscribed', 'notifications.unsubscribed'
  ) then
    raise exception 'action_not_allowed' using errcode = 'P0001', detail = coalesce(_action, '');
  end if;
  perform public.vendor__audit(v_id, _action, 'vendor', v_id, coalesce(_meta, '{}'::jsonb));
end;
$$;

-- Personalisation. Keys: accent, theme, logo_path, shop_display_name,
-- compact_tables. A JSON null removes the key. Everything except `theme` is
-- gated by the `branding` feature.
create or replace function public.vendor_update_preferences(_prefs jsonb, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.vendor__resolve(_vendor_id);
  v_before  jsonb;
  v_after   jsonb;
  v_key     text;
  v_val     jsonb;
  v_needs_branding boolean := false;
begin
  if _prefs is null or jsonb_typeof(_prefs) <> 'object' then raise exception 'prefs_required' using errcode = 'P0001'; end if;

  for v_key, v_val in select * from jsonb_each(_prefs) loop
    case v_key
      when 'accent' then
        if jsonb_typeof(v_val) <> 'null' and (v_val #>> '{}') not in ('indigo', 'palm', 'ugu', 'ocha', 'uhie') then
          raise exception 'invalid_accent' using errcode = 'P0001', detail = v_val #>> '{}';
        end if;
      when 'theme' then
        if jsonb_typeof(v_val) <> 'null' and (v_val #>> '{}') not in ('light', 'dark', 'system') then
          raise exception 'invalid_theme' using errcode = 'P0001', detail = v_val #>> '{}';
        end if;
      when 'logo_path' then
        if jsonb_typeof(v_val) not in ('null', 'string') then raise exception 'invalid_logo_path' using errcode = 'P0001'; end if;
        if jsonb_typeof(v_val) = 'string' and (v_val #>> '{}') !~ ('^' || v_id::text || '/[^/].{0,200}$') then
          raise exception 'invalid_logo_path' using errcode = 'P0001', detail = 'must be <vendor_id>/<file> inside vendor-media';
        end if;
      when 'shop_display_name' then
        if jsonb_typeof(v_val) not in ('null', 'string') then raise exception 'invalid_display_name' using errcode = 'P0001'; end if;
        if jsonb_typeof(v_val) = 'string' and length(trim(v_val #>> '{}')) not between 1 and 40 then
          raise exception 'invalid_display_name' using errcode = 'P0001', detail = '1 to 40 characters';
        end if;
      when 'compact_tables' then
        if jsonb_typeof(v_val) not in ('null', 'boolean') then raise exception 'invalid_compact_tables' using errcode = 'P0001'; end if;
      else
        raise exception 'invalid_preference_key' using errcode = 'P0001', detail = v_key;
    end case;
    if v_key <> 'theme' then v_needs_branding := true; end if;
  end loop;

  if v_needs_branding then perform public.vendor__require_feature(v_id, 'branding'); end if;

  select preferences into v_before from public.vendors where id = v_id for update;
  v_after := jsonb_strip_nulls(coalesce(v_before, '{}'::jsonb) || _prefs);

  update public.vendors
     set preferences  = v_after,
         logo_path    = case when _prefs ? 'logo_path'         then v_after ->> 'logo_path'         else logo_path end,
         display_name = case when _prefs ? 'shop_display_name' then nullif(trim(v_after ->> 'shop_display_name'), '') else display_name end
   where id = v_id;

  perform public.vendor__audit(v_id, 'preferences.updated', 'vendor', v_id,
                               jsonb_build_object('before', v_before, 'after', v_after, 'changed', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(_prefs) k)));

  return (select jsonb_build_object('vendor_id', v.id, 'preferences', v.preferences, 'logo_path', v.logo_path, 'display_name', v.display_name)
          from public.vendors v where v.id = v_id);
end;
$$;

-- Store basics. Payload keys: name, tagline, category, market_id, village_id,
-- lat + lng, phone, opens_at, closes_at, min_order_kobo. Returns vendor_store.
create or replace function public.vendor_update_store(_payload jsonb, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.vendor__resolve(_vendor_id);
  v_before jsonb;
  v_row    jsonb;
  v_name   text;
begin
  if _payload is null or jsonb_typeof(_payload) <> 'object' then raise exception 'payload_required' using errcode = 'P0001'; end if;

  if _payload ? 'name' then
    v_name := trim(coalesce(_payload ->> 'name', ''));
    if length(v_name) not between 2 and 80 then raise exception 'invalid_name' using errcode = 'P0001', detail = '2 to 80 characters'; end if;
  end if;
  if _payload ? 'tagline' and length(coalesce(_payload ->> 'tagline', '')) > 120 then
    raise exception 'invalid_tagline' using errcode = 'P0001', detail = 'up to 120 characters';
  end if;
  if _payload ? 'category' and (_payload ->> 'category') not in ('food', 'groceries', 'pharmacy', 'other') then
    raise exception 'invalid_category' using errcode = 'P0001';
  end if;
  if _payload ? 'market_id' and (_payload ->> 'market_id') is not null
     and not exists (select 1 from public.markets m where m.id = (_payload ->> 'market_id')::uuid) then
    raise exception 'market_not_found' using errcode = 'P0001';
  end if;
  if _payload ? 'village_id' and (_payload ->> 'village_id') is not null
     and not exists (select 1 from public.villages x where x.id = (_payload ->> 'village_id')::uuid) then
    raise exception 'village_not_found' using errcode = 'P0001';
  end if;
  if (_payload ? 'lat') <> (_payload ? 'lng') then raise exception 'location_incomplete' using errcode = 'P0001'; end if;
  if _payload ? 'lat' and ((_payload ->> 'lat')::float8 not between -90 and 90 or (_payload ->> 'lng')::float8 not between -180 and 180) then
    raise exception 'invalid_location' using errcode = 'P0001';
  end if;
  if _payload ? 'phone' and (_payload ->> 'phone') is not null and (_payload ->> 'phone') !~ '^\+?[0-9]{7,15}$' then
    raise exception 'invalid_phone' using errcode = 'P0001';
  end if;
  if _payload ? 'min_order_kobo' and coalesce((_payload ->> 'min_order_kobo')::bigint, 0) < 0 then
    raise exception 'invalid_min_order' using errcode = 'P0001';
  end if;

  select to_jsonb(x) into v_before from public.vendor_store x where x.id = v_id;

  update public.vendors v
     set name           = case when _payload ? 'name'           then v_name                                             else v.name end,
         tagline        = case when _payload ? 'tagline'        then nullif(trim(_payload ->> 'tagline'), '')          else v.tagline end,
         category       = case when _payload ? 'category'       then (_payload ->> 'category')::public.vendor_category else v.category end,
         market_id      = case when _payload ? 'market_id'      then (_payload ->> 'market_id')::uuid                  else v.market_id end,
         village_id     = case when _payload ? 'village_id'     then (_payload ->> 'village_id')::uuid                 else v.village_id end,
         phone          = case when _payload ? 'phone'          then nullif(trim(_payload ->> 'phone'), '')            else v.phone end,
         opens_at       = case when _payload ? 'opens_at'       then (_payload ->> 'opens_at')::time                   else v.opens_at end,
         closes_at      = case when _payload ? 'closes_at'      then (_payload ->> 'closes_at')::time                  else v.closes_at end,
         min_order_kobo = case when _payload ? 'min_order_kobo' then (_payload ->> 'min_order_kobo')::bigint           else v.min_order_kobo end,
         location       = case when _payload ? 'lat'
                               then ST_SetSRID(ST_MakePoint((_payload ->> 'lng')::float8, (_payload ->> 'lat')::float8), 4326)::geography
                               else v.location end
   where v.id = v_id;

  select to_jsonb(x) into v_row from public.vendor_store x where x.id = v_id;
  perform public.vendor__audit(v_id, 'store.updated', 'vendor', v_id,
                               jsonb_build_object('before', v_before, 'after', v_row,
                                                  'changed', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(_payload) k)));
  return v_row;
end;
$$;

-- Mark in-app notifications read; null = all unread. Returns the count.
create or replace function public.vendor_mark_notifications_read(_ids uuid[] default null)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_n int;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.notification_log n
     set read_at = now()
   where n.user_id = auth.uid()
     and n.channel = 'in_app'
     and n.read_at is null
     and (_ids is null or n.id = any (_ids));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPCs — orders
-- ----------------------------------------------------------------------------

create or replace function public.vendor__queue_row(_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select to_jsonb(x) from public.vendor_orders_queue x where x.id = _order_id;
$$;

-- Locks the order row, checks the caller owns its vendor, returns the vendor id.
create or replace function public.vendor__lock_order(_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor uuid;
begin
  select o.vendor_id into v_vendor from public.orders o where o.id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_vendor is null then raise exception 'forbidden' using errcode = '42501'; end if;
  return public.vendor__resolve(v_vendor);
end;
$$;

create or replace function public.vendor_respond_to_order(_order_id uuid, _action text, _reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor_id uuid;
  v_order     public.orders%rowtype;
  v_vendor    public.vendors%rowtype;
  v_paid      boolean;
  v_refund    bigint := 0;
  v_reason    text := nullif(trim(coalesce(_reason, '')), '');
  v_row       jsonb;
begin
  if _action not in ('accept', 'decline') then raise exception 'bad_action' using errcode = 'P0001'; end if;

  v_vendor_id := public.vendor__lock_order(_order_id);
  select * into v_order from public.orders where id = _order_id;
  if v_order.status <> 'vendor_pending' then
    raise exception 'wrong_state' using errcode = 'P0001', detail = v_order.status::text;
  end if;
  select * into v_vendor from public.vendors where id = v_vendor_id;

  if _action = 'accept' then
    update public.orders set status = 'vendor_accepted', accepted_at = now() where id = _order_id;

    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'vendor_accepted', auth.uid(), jsonb_build_object('vendor_id', v_vendor_id));

    perform public.vendor__notify(v_order.customer_id, 'order_accepted',
      v_vendor.name || ' accepted your order',
      'Order ' || v_order.ref || ' is being prepared.',
      _order_id, jsonb_build_object('order_ref', v_order.ref), true);

    perform public.vendor__audit(v_vendor_id, 'order.accepted', 'order', _order_id,
                                 jsonb_build_object('order_ref', v_order.ref, 'total_kobo', v_order.total_kobo));
  else
    if v_reason is null then raise exception 'reason_required' using errcode = 'P0001'; end if;

    v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
           or exists (select 1 from public.payment_intents p where p.order_id = _order_id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

    update public.orders
       set status = 'cancelled_by_vendor', cancelled_at = now(), cancel_reason = v_reason
     where id = _order_id;

    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'vendor_declined', auth.uid(), jsonb_build_object('reason', v_reason)),
           (_order_id, 'cancelled_by_vendor', auth.uid(), jsonb_build_object('reason', v_reason));

    if v_paid and v_order.total_kobo > 0 then
      v_refund := v_order.total_kobo;
      perform public.admin__refund_to_wallet(_order_id, v_refund, 'Vendor declined — ' || v_reason, jsonb_build_object('kind', 'vendor_decline', 'pct', 100));
    end if;

    perform public.vendor__notify(v_order.customer_id, 'order_declined',
      v_vendor.name || ' could not take your order',
      'Order ' || v_order.ref || ': ' || v_reason || case when v_refund > 0 then '. Your wallet has been refunded in full.' else '.' end,
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'reason', v_reason, 'refund_kobo', v_refund), true);

    perform public.vendor__audit(v_vendor_id, 'order.declined', 'order', _order_id,
                                 jsonb_build_object('order_ref', v_order.ref, 'reason', v_reason, 'refund_kobo', v_refund));
  end if;

  v_row := public.vendor__queue_row(_order_id);
  return v_row;
end;
$$;

create or replace function public.vendor_advance_order(_order_id uuid, _to public.order_status)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor_id uuid;
  v_order     public.orders%rowtype;
  v_vendor    public.vendors%rowtype;
  v_code      text;
begin
  if _to not in ('preparing', 'ready_for_pickup') then raise exception 'bad_target' using errcode = 'P0001'; end if;

  v_vendor_id := public.vendor__lock_order(_order_id);
  select * into v_order from public.orders where id = _order_id;
  select * into v_vendor from public.vendors where id = v_vendor_id;

  if _to = 'preparing' then
    if v_order.status <> 'vendor_accepted' then raise exception 'wrong_state' using errcode = 'P0001', detail = v_order.status::text; end if;
    update public.orders set status = 'preparing' where id = _order_id;
    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'preparing_started', auth.uid(), '{}'::jsonb);
    perform public.vendor__audit(v_vendor_id, 'order.preparing', 'order', _order_id, jsonb_build_object('order_ref', v_order.ref));
  else
    if v_order.status not in ('vendor_accepted', 'preparing') then raise exception 'wrong_state' using errcode = 'P0001', detail = v_order.status::text; end if;
    v_code := coalesce(v_order.pickup_code, public.vendor__pickup_code());
    update public.orders
       set status = 'ready_for_pickup', ready_at = now(), pickup_code = v_code
     where id = _order_id;
    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'ready_for_pickup', auth.uid(), jsonb_build_object('pickup_code', v_code));
    perform public.vendor__notify(v_order.customer_id, 'order_ready',
      'Your order is ready',
      'Order ' || v_order.ref || ' is packed at ' || v_vendor.name || ' and waiting for a runner.',
      _order_id, jsonb_build_object('order_ref', v_order.ref), true);
    perform public.vendor__audit(v_vendor_id, 'order.ready', 'order', _order_id, jsonb_build_object('order_ref', v_order.ref));
  end if;

  return public.vendor__queue_row(_order_id);
end;
$$;

create or replace function public.vendor_report_issue(_order_id uuid, _note text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor_id uuid;
  v_order     public.orders%rowtype;
  v_note      text := nullif(trim(coalesce(_note, '')), '');
begin
  if v_note is null then raise exception 'note_required' using errcode = 'P0001'; end if;

  v_vendor_id := public.vendor__lock_order(_order_id);
  select * into v_order from public.orders where id = _order_id;
  if v_order.status in ('created', 'disputed', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner') then
    raise exception 'wrong_state' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  update public.orders set status = 'disputed' where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'disputed', auth.uid(),
          jsonb_build_object('by', 'vendor', 'note', v_note, 'previous_status', v_order.status));

  perform public.vendor__audit(v_vendor_id, 'order.issue_reported', 'order', _order_id,
                               jsonb_build_object('order_ref', v_order.ref, 'note', v_note, 'previous_status', v_order.status));

  return public.vendor__queue_row(_order_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Cron: auto-decline vendor_pending orders past the accept timeout
-- ----------------------------------------------------------------------------

create or replace function public.orders_auto_decline_stale()
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_enabled boolean;
  v_timeout int;
  v_order   public.orders%rowtype;
  v_vendor  public.vendors%rowtype;
  v_paid    boolean;
  v_n       int := 0;
  v_reason  constant text := 'Vendor did not accept in time';
begin
  select coalesce((s.value)::boolean, true) into v_enabled from public.admin_settings s where s.key = 'orders.auto_decline_enabled';
  if v_enabled is false then return 0; end if;
  select coalesce((s.value #>> '{}')::int, 5) into v_timeout from public.admin_settings s where s.key = 'orders.vendor_accept_timeout_minutes';
  v_timeout := coalesce(v_timeout, 5);

  for v_order in
    select * from public.orders o
    where o.status = 'vendor_pending'
      and o.vendor_id is not null
      and o.placed_at < now() - make_interval(mins => v_timeout)
    order by o.placed_at
    for update skip locked
  loop
    select * into v_vendor from public.vendors where id = v_order.vendor_id;

    v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = v_order.id and t.type = 'spend' and t.status = 'completed')
           or exists (select 1 from public.payment_intents p where p.order_id = v_order.id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

    update public.orders
       set status = 'cancelled_by_vendor', cancelled_at = now(), cancel_reason = v_reason
     where id = v_order.id;

    insert into public.order_events (order_id, type, actor_id, payload)
    values (v_order.id, 'vendor_declined', null, jsonb_build_object('auto', true, 'reason', v_reason, 'timeout_minutes', v_timeout)),
           (v_order.id, 'cancelled_by_vendor', null, jsonb_build_object('auto', true, 'reason', v_reason));

    if v_paid and v_order.total_kobo > 0 then
      perform public.admin__refund_to_wallet(v_order.id, v_order.total_kobo, v_reason, jsonb_build_object('kind', 'auto_decline', 'pct', 100));
    end if;

    perform public.vendor__notify(v_order.customer_id, 'order_declined',
      coalesce(v_vendor.name, 'The vendor') || ' did not respond in time',
      'Order ' || v_order.ref || ' was cancelled' || case when v_paid and v_order.total_kobo > 0 then ' and refunded to your wallet.' else '.' end,
      v_order.id, jsonb_build_object('order_ref', v_order.ref, 'auto', true), true);

    perform public.vendor__notify(v_vendor.owner_id, 'order_auto_declined',
      'Order ' || v_order.ref || ' was auto-declined',
      'You did not respond within ' || v_timeout::text || ' minutes, so the customer was refunded. Open the stall only when you can accept orders.',
      v_order.id, jsonb_build_object('order_ref', v_order.ref), false);

    perform public.vendor__audit(v_order.vendor_id, 'order.auto_declined', 'order', v_order.id,
                                 jsonb_build_object('order_ref', v_order.ref, 'timeout_minutes', v_timeout, 'refund_kobo', case when v_paid then v_order.total_kobo else 0 end));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.orders_auto_decline_stale() from public, anon, authenticated;
grant execute on function public.orders_auto_decline_stale() to service_role;

select cron.schedule('orders-auto-decline-stale', '* * * * *', $$select public.orders_auto_decline_stale();$$);

-- ----------------------------------------------------------------------------
-- 9. Grants: vendor_* callable by authenticated; vendor__* helpers by nobody
--    through the API.
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'vendor\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'vendor\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 10. Realtime: the bell and the stall control update live
-- ----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['notification_log', 'vendor_attendance_events', 'vendors']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
