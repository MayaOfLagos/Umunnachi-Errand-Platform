-- Runner build batch 1: status, location, offers.
-- ============================================================================
-- Contract: docs/runner-build/03-CONTRACT.md §2 (runner_set_status,
-- runner_ping_location, runner_respond_to_offer) and §4 (runner_today,
-- runner_pending_offers, runner_active_delivery).
--
-- Conventions carried over from the vendor build (20260908000001..7) and not
-- reinvented here:
--   * views are `security_invoker` with an explicit self-or-admin filter;
--   * RPCs are `security definer`, `set search_path = public, extensions`,
--     resolve the caller's runner first (runner__resolve), raise `forbidden`
--     (42501) otherwise, write one runner_audit_log row per state change, and
--     return jsonb (the view row, so a server action can patch in place);
--   * internal helpers are prefixed `runner__` and are revoked from
--     authenticated — they are not callable through PostgREST.
--
-- The one deliberate exception to "every mutation audits" is
-- runner_ping_location: a location ping is telemetry, not a business change,
-- and auditing it would write a row every 20 seconds per online rider. Same
-- reasoning as vendor_mark_notifications_read.
--
-- Security fixes folded in (both are the runner-side twins of the vendor holes
-- closed in 20260908000003):
--   * `runners_self_update` let a rider PATCH their own rating_avg,
--     trips_count, verified_at and bank_account_number. Dropped — every
--     mutation is an RPC.
--   * `runner_status_self_all` let a rider PATCH themselves `online` (or
--     `on_delivery`, or out of `suspended`) with no checks at all, which is the
--     whole gate this migration exists to enforce. Reduced to a self SELECT.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Settings
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('runner.location_ping_seconds', '20'::jsonb,
   'How often an online runner pings runner_ping_location. The client honours this; the RPC also drops pings that arrive faster than runner.location_min_gap_seconds.', true),
  ('runner.location_min_gap_seconds', '5'::jsonb,
   'A ping closer than this to the previous one bumps last_seen_at but writes no runner_locations row. Protects a high-write partitioned table from a runaway client.', false),
  ('runner.require_verified_to_go_online', 'true'::jsonb,
   'When true a runner with no runners.verified_at cannot go online (raises runner_not_verified).', false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 1. Column additions
-- ----------------------------------------------------------------------------

alter table public.runners
  add column if not exists preferences jsonb not null default '{}'::jsonb;

comment on column public.runners.preferences is
  'Rider personalisation: { theme, language, auto_accept }. Written only by runner_update_preferences.';

alter table public.runner_status
  add column if not exists online_since timestamptz;

comment on column public.runner_status.online_since is
  'When the rider last went online (null while offline/suspended). Drives "Online since" on Today.';

alter table public.orders
  add column if not exists delivery_photo_path text;

comment on column public.orders.delivery_photo_path is
  'Object path inside the runner-media bucket (<runner_id>/<order_id>/…) of the proof-of-delivery photo. Written only by runner_confirm_delivery.';

comment on column public.orders.delivery_otp_hash is
  'bcrypt hash (extensions.crypt) of the 4-digit delivery OTP. Set for diaspora orders; runner_confirm_delivery requires a matching OTP whenever it is not null.';

-- ----------------------------------------------------------------------------
-- 2. runner_audit_log (mirrors vendor_audit_log)
-- ----------------------------------------------------------------------------

create table if not exists public.runner_audit_log (
  id          uuid primary key default gen_random_uuid(),
  runner_id   uuid not null references public.runners(user_id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null,
  entity_type text,
  entity_id   uuid,
  meta        jsonb not null default '{}'::jsonb,
  ip          inet,
  user_agent  text,
  created_at  timestamptz not null default now()
);

comment on table public.runner_audit_log is
  'Everything that happened to a runner account: online/offline, offers, pickups, deliveries, payouts, KYC, admin overrides. actor_id null = system (cron); an admin acting on a rider carries their own actor_id.';

create index if not exists runner_audit_log_runner_idx on public.runner_audit_log (runner_id, created_at desc);
create index if not exists runner_audit_log_action_idx on public.runner_audit_log (runner_id, action, created_at desc);

alter table public.runner_audit_log enable row level security;

drop policy if exists runner_audit_log_self_read on public.runner_audit_log;
create policy runner_audit_log_self_read on public.runner_audit_log
  for select to authenticated
  using (runner_id = (select auth.uid()));

drop policy if exists runner_audit_log_admin_read on public.runner_audit_log;
create policy runner_audit_log_admin_read on public.runner_audit_log
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_audit_log from anon;
revoke insert, update, delete, truncate on public.runner_audit_log from authenticated;
grant select on public.runner_audit_log to authenticated;
grant all on public.runner_audit_log to service_role;

-- ----------------------------------------------------------------------------
-- 3. RLS corrections on the existing runner tables
-- ----------------------------------------------------------------------------

-- A rider could not read their own location history (only admins could), which
-- silently emptied any invoker view that joined it.
drop policy if exists runner_locations_self_read on public.runner_locations;
create policy runner_locations_self_read on public.runner_locations
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Direct PATCH on runners / runner_status is gone; RPCs only.
drop policy if exists runners_self_update on public.runners;

drop policy if exists runner_status_self_all on public.runner_status;
drop policy if exists runner_status_self_read on public.runner_status;
create policy runner_status_self_read on public.runner_status
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Direct inserts into runner_locations are gone too: a rider could otherwise
-- post points anywhere they liked (including while offline) and pull dispatch
-- offers toward a market they are nowhere near. runner_ping_location is the
-- only writer, and it checks the rider is actually online.
drop policy if exists runner_locations_self_insert on public.runner_locations;

revoke insert, update, delete, truncate on public.runners from authenticated;
revoke insert, update, delete, truncate on public.runner_status from authenticated;
revoke insert, update, delete, truncate on public.runner_locations from authenticated;
revoke all on public.runners, public.runner_status, public.runner_locations from anon;
grant select on public.runners, public.runner_status, public.runner_locations to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Internal helpers (runner__*: execute revoked from anon/authenticated)
-- ----------------------------------------------------------------------------

-- The caller's runner id. `forbidden` when signed out, `no_runner` when the
-- caller has no runners row. Suspension is checked by the callers that care
-- (going online, answering an offer) rather than here, so a suspended rider can
-- still read their own wallet and history.
create or replace function public.runner__resolve()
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
  select r.user_id into v_id from public.runners r where r.user_id = v_uid;
  if v_id is null then raise exception 'no_runner' using errcode = 'P0001'; end if;
  return v_id;
end;
$$;

-- Raises runner_suspended (detail = reason) when the rider is suspended.
create or replace function public.runner__require_active(_runner_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_at     timestamptz;
  v_reason text;
begin
  select r.suspended_at, r.suspended_reason into v_at, v_reason
  from public.runners r where r.user_id = _runner_id;
  if v_at is not null then
    raise exception 'runner_suspended'
      using errcode = 'P0001', detail = coalesce(v_reason, 'Suspended by Errand support');
  end if;
end;
$$;

-- One runner_audit_log row. ip / user_agent come from _meta.ip /
-- _meta.user_agent when the server action passes them, else from the PostgREST
-- request headers (which, from a server action, are the Next server's).
create or replace function public.runner__audit(
  _runner_id   uuid,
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

  insert into public.runner_audit_log (runner_id, actor_id, action, entity_type, entity_id, meta, ip, user_agent)
  values (_runner_id, auth.uid(), _action, _entity_type, _entity_id, (v_meta - 'ip') - 'user_agent', v_ip, left(v_ua, 512))
  returning id into v_id;
  return v_id;
end;
$$;

-- In-app notification (+ optional pending push row for the push worker). Same
-- body as vendor__notify; kept separate so the runner slice never edits a
-- shipped vendor function.
create or replace function public.runner__notify(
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

-- True when the caller may see this order as a runner: they are on it, or they
-- hold a live offer for it. `order__caller_is_party` is NOT enough — it only
-- knows orders.runner_id, and an offer has not been accepted yet.
create or replace function public.runner__can_see_order(_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    public.has_role(auth.uid(), 'admin')
    or exists (select 1 from public.orders o where o.id = _order_id and o.runner_id = auth.uid())
    or exists (
      select 1 from public.runner_offers f
      where f.order_id = _order_id and f.runner_id = auth.uid()
        and f.status in ('pending', 'accepted')
    )
  );
$$;

-- ----------------------------------------------------------------------------
-- 5. Gated join helper
-- ----------------------------------------------------------------------------
-- Everything a rider needs to see about an order they hold or have been offered:
-- the stall, the customer, both ends of the ride, the money and the load. The
-- rider can read neither `profiles` (other than their own) nor a closed
-- vendor's row, so a security_invoker view that joined those tables directly
-- would come back with null names — the trap that emptied vendor_orders_queue
-- on the last build. This definer function returns a row only to a party, and
-- the views left join lateral it.
--
-- It deliberately does NOT return pickup_code or delivery_otp_hash: the rider
-- types those in from the vendor / customer, so handing them over would defeat
-- the confirmation entirely. `requires_otp` says whether one will be asked for.
-- Coordinates come back as plain floats, never hex EWKB.

create or replace function public.runner_order_brief(_order_id uuid)
returns table (
  order_id          uuid,
  ref               text,
  type              public.order_type,
  status            public.order_status,
  vendor_id         uuid,
  vendor_name       text,
  vendor_phone      text,
  pickup_name       text,
  pickup_address    text,
  pickup_lat        double precision,
  pickup_lng        double precision,
  customer_id       uuid,
  customer_name     text,
  customer_phone    text,
  dropoff_label     text,
  dropoff_address   text,
  dropoff_lat       double precision,
  dropoff_lng       double precision,
  village_id        uuid,
  village_name      text,
  items_count       int,
  units_count       int,
  items_summary     text,
  distance_meters   int,
  delivery_fee_kobo bigint,
  tip_kobo          bigint,
  total_kobo        bigint,
  earnings_kobo     bigint,
  notes_for_runner  text,
  requires_otp      boolean,
  placed_at         timestamptz,
  ready_at          timestamptz,
  accepted_at       timestamptz,
  picked_up_at      timestamptz,
  delivered_at      timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    o.id,
    o.ref,
    o.type,
    o.status,
    o.vendor_id,
    v.name,
    v.phone,
    coalesce(v.name, 'Pickup point')                                        as pickup_name,
    coalesce(nullif(concat_ws(', ', mk.name, pvil.name), ''), 'Umunnachi')  as pickup_address,
    ST_Y(o.pickup_location::geometry)                                       as pickup_lat,
    ST_X(o.pickup_location::geometry)                                       as pickup_lng,
    o.customer_id,
    c.display_name,
    c.phone,
    o.dropoff_label,
    concat_ws(', ', o.dropoff_address_line1, o.dropoff_address_line2)       as dropoff_address,
    ST_Y(o.dropoff_location::geometry)                                      as dropoff_lat,
    ST_X(o.dropoff_location::geometry)                                      as dropoff_lng,
    o.delivery_village_id,
    vil.name,
    coalesce(it.items_count, 0)::int,
    coalesce(it.units_count, 0)::int,
    coalesce(it.items_summary, ce.description),
    o.distance_meters,
    o.delivery_fee_kobo,
    o.tip_kobo,
    o.total_kobo,
    (o.delivery_fee_kobo + o.tip_kobo)::bigint                              as earnings_kobo,
    o.notes_for_runner,
    (o.delivery_otp_hash is not null)                                       as requires_otp,
    o.placed_at,
    o.ready_at,
    o.accepted_at,
    o.picked_up_at,
    o.delivered_at
  from public.orders o
  left join public.vendors v                on v.id = o.vendor_id
  left join public.markets mk               on mk.id = v.market_id
  left join public.villages pvil            on pvil.id = v.village_id
  left join public.profiles c               on c.id = o.customer_id
  left join public.villages vil             on vil.id = o.delivery_village_id
  left join public.custom_errand_details ce on ce.order_id = o.id
  left join lateral (
    select count(*)::int as items_count,
           sum(i.qty)::int as units_count,
           string_agg(i.qty::text || '× ' || i.name, ', ' order by i.created_at, i.id) as items_summary
    from public.order_items i where i.order_id = o.id
  ) it on true
  where o.id = _order_id
    and public.runner__can_see_order(_order_id);
$$;

comment on function public.runner_order_brief(uuid) is
  'Stall, customer, both ends of the ride, money and load for an order the caller is on or has been offered. Returns no row otherwise. Never returns pickup_code or the OTP hash.';

-- ----------------------------------------------------------------------------
-- 6. Views
-- ----------------------------------------------------------------------------

-- Today: the four answers a rider needs, in one row.
--   Am I online? · Is there a job? · What next? · What have I made today?
create or replace view public.runner_today
with (security_invoker = true) as
  select
    r.user_id                                     as runner_id,
    p.display_name                                as name,
    p.phone,
    r.vehicle_type,
    r.plate_number,
    coalesce(rs.status, 'offline'::public.runner_availability) as status,
    (coalesce(rs.status, 'offline') in ('online', 'on_delivery'))            as is_online,
    (coalesce(rs.status, 'offline') = 'on_delivery')                         as is_on_delivery,
    (r.suspended_at is not null)                  as is_suspended,
    r.suspended_at,
    r.suspended_reason,
    (r.verified_at is not null)                   as is_verified,
    r.verified_at,
    rs.online_since,
    case when rs.online_since is not null
         then greatest(0, extract(epoch from (now() - rs.online_since)))::int end as online_seconds,
    rs.last_seen_at,
    r.rating_avg,
    r.ratings_count,
    r.trips_count,
    r.preferences,
    coalesce(td.trips_today, 0)::int              as trips_today,
    coalesce(td.fees_today_kobo, 0)::bigint       as fees_today_kobo,
    coalesce(td.tips_today_kobo, 0)::bigint       as tips_today_kobo,
    coalesce(td.earnings_today_kobo, 0)::bigint   as earnings_today_kobo,
    coalesce(wk.trips_week, 0)::int               as trips_this_week,
    coalesce(wk.earnings_week_kobo, 0)::bigint    as earnings_this_week_kobo,
    coalesce(w.balance_kobo, 0)::bigint           as balance_kobo,
    ao.id                                         as active_order_id,
    ao.ref                                        as active_order_ref,
    ao.status                                     as active_order_status,
    coalesce(po.pending_offers, 0)::int           as pending_offers_count,
    po.next_offer_id,
    po.next_offer_expires_at,
    ST_Y(ll.location::geometry)                   as last_lat,
    ST_X(ll.location::geometry)                   as last_lng,
    ll.recorded_at                                as location_recorded_at,
    p.village_id,
    vil.name                                      as village_name,
    public.market_day()                           as market_day,
    r.created_at                                  as joined_at
  from public.runners r
  join public.profiles p            on p.id = r.user_id
  left join public.runner_status rs on rs.user_id = r.user_id
  left join public.wallets w        on w.user_id = r.user_id
  left join public.villages vil     on vil.id = p.village_id
  left join lateral (
    select o.id, o.ref, o.status
    from public.orders o
    where o.runner_id = r.user_id
      and o.status in ('runner_accepted', 'picked_up', 'en_route')
    order by o.accepted_at desc nulls last, o.placed_at desc
    limit 1
  ) ao on true
  left join lateral (
    select count(*)::int as trips_today,
           sum(o.delivery_fee_kobo)::bigint as fees_today_kobo,
           sum(o.tip_kobo)::bigint as tips_today_kobo,
           sum(o.delivery_fee_kobo + o.tip_kobo)::bigint as earnings_today_kobo
    from public.orders o
    where o.runner_id = r.user_id and o.status = 'delivered'
      and (o.delivered_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
  ) td on true
  left join lateral (
    select count(*)::int as trips_week,
           sum(o.delivery_fee_kobo + o.tip_kobo)::bigint as earnings_week_kobo
    from public.orders o
    where o.runner_id = r.user_id and o.status = 'delivered'
      and o.delivered_at >= date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'
  ) wk on true
  left join lateral (
    select count(*)::int as pending_offers,
           (array_agg(f.id order by f.expires_at))[1] as next_offer_id,
           min(f.expires_at) as next_offer_expires_at
    from public.runner_offers f
    where f.runner_id = r.user_id and f.status = 'pending' and f.expires_at > now()
  ) po on true
  left join lateral (
    select l.location, l.recorded_at
    from public.runner_locations l
    where l.user_id = r.user_id
    order by l.recorded_at desc
    limit 1
  ) ll on true
  where r.user_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

comment on view public.runner_today is
  'One row per runner: online state, today''s and this week''s earnings, rating, wallet balance, the live order if any and the next pending offer. A rider sees exactly their own row; an admin sees the fleet.';

revoke all on public.runner_today from anon;
grant select on public.runner_today to authenticated, service_role;

-- Unexpired pending offers for the caller, with the ride and the fee.
create or replace view public.runner_pending_offers
with (security_invoker = true) as
  select
    f.id,
    f.order_id,
    f.runner_id,
    f.status,
    f.offered_at,
    f.expires_at,
    greatest(0, extract(epoch from (f.expires_at - now())))::int as seconds_left,
    f.distance_meters                             as offer_distance_meters,
    f.attempt_number,
    f.radius_km,
    b.ref                                         as order_ref,
    b.type                                        as order_type,
    b.status                                      as order_status,
    b.vendor_id,
    b.pickup_name,
    b.pickup_address,
    b.pickup_lat,
    b.pickup_lng,
    b.dropoff_label,
    b.dropoff_address,
    b.dropoff_lat,
    b.dropoff_lng,
    b.village_name,
    b.items_count,
    b.units_count,
    b.items_summary,
    b.distance_meters                             as trip_distance_meters,
    b.delivery_fee_kobo,
    b.tip_kobo,
    b.earnings_kobo,
    b.notes_for_runner,
    b.placed_at,
    b.ready_at
  from public.runner_offers f
  left join lateral public.runner_order_brief(f.order_id) b on true
  where f.status = 'pending'
    and f.expires_at > now()
    and (f.runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

comment on view public.runner_pending_offers is
  'Live offers the caller may still answer, newest first by expiry. seconds_left is server-side truth; the countdown ring should re-sync to it rather than drift on the client.';

revoke all on public.runner_pending_offers from anon;
grant select on public.runner_pending_offers to authenticated, service_role;

-- The one live delivery, as the step machine reads it.
create or replace view public.runner_active_delivery
with (security_invoker = true) as
  select
    o.id                                          as order_id,
    o.runner_id,
    b.ref,
    b.type                                        as order_type,
    o.status,
    case
      when o.status = 'runner_accepted'           then 'to_pickup'
      else 'to_dropoff'
    end                                           as step,
    b.vendor_id,
    b.vendor_name,
    b.vendor_phone,
    b.pickup_name,
    b.pickup_address,
    b.pickup_lat,
    b.pickup_lng,
    b.customer_id,
    b.customer_name,
    b.customer_phone,
    b.dropoff_label,
    b.dropoff_address,
    b.dropoff_lat,
    b.dropoff_lng,
    b.village_name,
    b.items_count,
    b.units_count,
    b.items_summary,
    b.distance_meters,
    b.delivery_fee_kobo,
    b.tip_kobo,
    b.earnings_kobo,
    b.total_kobo,
    b.notes_for_runner,
    b.requires_otp,
    o.eta_minutes,
    b.placed_at,
    b.ready_at,
    b.accepted_at,
    b.picked_up_at,
    greatest(0, extract(epoch from (now() - coalesce(o.accepted_at, o.placed_at))))::int as elapsed_seconds
  from public.orders o
  left join lateral public.runner_order_brief(o.id) b on true
  where o.status in ('runner_accepted', 'picked_up', 'en_route')
    and o.runner_id is not null
    and (o.runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

comment on view public.runner_active_delivery is
  'The live order for the caller, if any. step is to_pickup (ride to the stall, then confirm the pickup code) or to_dropoff (ride to the customer, then confirm the OTP + photo). pickup_code and the OTP hash are deliberately absent — the rider types those in.';

revoke all on public.runner_active_delivery from anon;
grant select on public.runner_active_delivery to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. Row helpers for the RPC return values
-- ----------------------------------------------------------------------------

create or replace function public.runner__today_row(_runner_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select to_jsonb(x) from public.runner_today x where x.runner_id = _runner_id;
$$;

create or replace function public.runner__active_row(_runner_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select to_jsonb(x) from public.runner_active_delivery x where x.runner_id = _runner_id limit 1;
$$;

-- The order the runner is currently committed to, if any.
create or replace function public.runner__active_order(_runner_id uuid)
returns public.orders
language sql
stable
security definer
set search_path = public
as $$
  select o.* from public.orders o
  where o.runner_id = _runner_id
    and o.status in ('runner_accepted', 'picked_up', 'en_route')
  order by o.accepted_at desc nulls last, o.placed_at desc
  limit 1;
$$;

-- ----------------------------------------------------------------------------
-- 8. RPCs
-- ----------------------------------------------------------------------------

-- Go online / offline. Refuses `offline` while a delivery is assigned, because
-- a rider who vanishes mid-job leaves an order nobody is carrying.
create or replace function public.runner_set_status(_status text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id       uuid := public.runner__resolve();
  v_current  public.runner_availability;
  v_order    public.orders%rowtype;
  v_verified timestamptz;
  v_require  boolean;
  v_next     public.runner_availability;
begin
  if _status not in ('online', 'offline') then
    raise exception 'bad_status' using errcode = 'P0001', detail = coalesce(_status, '');
  end if;

  perform public.runner__require_active(v_id);

  insert into public.runner_status (user_id, status, last_seen_at)
  values (v_id, 'offline', now())
  on conflict (user_id) do nothing;

  select rs.status into v_current from public.runner_status rs where rs.user_id = v_id for update;
  v_order := public.runner__active_order(v_id);

  if _status = 'online' then
    select coalesce((s.value)::boolean, true) into v_require
    from public.admin_settings s where s.key = 'runner.require_verified_to_go_online';
    if coalesce(v_require, true) then
      select r.verified_at into v_verified from public.runners r where r.user_id = v_id;
      if v_verified is null then
        raise exception 'runner_not_verified' using errcode = 'P0001',
          detail = 'Errand support has not verified this rider yet';
      end if;
    end if;
    -- A rider mid-delivery stays on_delivery; the flag that matters is "reachable".
    v_next := case when v_order.id is not null then 'on_delivery'::public.runner_availability
                   else 'online'::public.runner_availability end;
  else
    if v_order.id is not null then
      raise exception 'active_order' using errcode = 'P0001', detail = v_order.ref;
    end if;
    v_next := 'offline'::public.runner_availability;
  end if;

  update public.runner_status
     set status       = v_next,
         last_seen_at = now(),
         online_since = case
           when v_next = 'offline' then null
           when online_since is null then now()
           else online_since
         end
   where user_id = v_id;

  if v_current is distinct from v_next then
    perform public.runner__audit(v_id, case when _status = 'online' then 'shift.online' else 'shift.offline' end,
                                 'runner', v_id,
                                 jsonb_build_object('from', v_current, 'to', v_next));
  end if;

  return public.runner__today_row(v_id);
end;
$$;

comment on function public.runner_set_status(text) is
  'Go online or offline. Codes: bad_status, no_runner, runner_suspended (detail = reason), runner_not_verified, active_order (detail = order ref). Returns the runner_today row.';

-- A location ping. Telemetry, so no audit row and no notification — see the
-- header note. Pings closer together than runner.location_min_gap_seconds bump
-- last_seen_at and are not stored.
create or replace function public.runner_ping_location(
  _lat      double precision,
  _lng      double precision,
  _heading  real default null,
  _speed    real default null,
  _accuracy real default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.runner__resolve();
  v_status  public.runner_availability;
  v_gap     int;
  v_last    timestamptz;
  v_stored  boolean := false;
  v_now     timestamptz := now();
begin
  if _lat is null or _lng is null
     or _lat < -90 or _lat > 90 or _lng < -180 or _lng > 180
     or (_lat = 0 and _lng = 0) then
    raise exception 'invalid_location' using errcode = 'P0001', detail = 'lat/lng out of range';
  end if;
  if _accuracy is not null and _accuracy > 5000 then
    raise exception 'invalid_location' using errcode = 'P0001', detail = 'accuracy worse than 5 km';
  end if;

  select rs.status into v_status from public.runner_status rs where rs.user_id = v_id;
  if coalesce(v_status, 'offline') not in ('online', 'on_delivery') then
    raise exception 'not_online' using errcode = 'P0001', detail = coalesce(v_status::text, 'offline');
  end if;

  select coalesce((s.value #>> '{}')::int, 5) into v_gap
  from public.admin_settings s where s.key = 'runner.location_min_gap_seconds';
  v_gap := coalesce(v_gap, 5);

  select max(l.recorded_at) into v_last
  from public.runner_locations l
  where l.user_id = v_id and l.recorded_at > v_now - interval '10 minutes';

  if v_last is null or v_last <= v_now - make_interval(secs => v_gap) then
    insert into public.runner_locations (user_id, location, heading, speed, accuracy, recorded_at)
    values (v_id,
            ST_SetSRID(ST_MakePoint(_lng, _lat), 4326)::geography,
            _heading, _speed, _accuracy, v_now);
    v_stored := true;
  end if;

  update public.runner_status set last_seen_at = v_now where user_id = v_id;

  return jsonb_build_object(
    'runner_id', v_id,
    'stored', v_stored,
    'recorded_at', v_now,
    'lat', _lat,
    'lng', _lng,
    'next_ping_seconds', coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = 'runner.location_ping_seconds'), 20)
  );
end;
$$;

comment on function public.runner_ping_location(double precision, double precision, real, real, real) is
  'Store a location ping while online. Codes: no_runner, not_online (detail = current status), invalid_location. Deliberately writes no audit row — telemetry is not a business change.';

-- Accept or decline an offer. Accept is a single-winner UPDATE: the first
-- transaction to move the row out of `pending` wins, everyone else gets
-- offer_taken. Only then does the order move.
create or replace function public.runner_respond_to_offer(_offer_id uuid, _action text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.runner__resolve();
  v_offer   public.runner_offers%rowtype;
  v_order   public.orders%rowtype;
  v_active  public.orders%rowtype;
  v_vendor  public.vendors%rowtype;
  v_name    text;
  v_won     int;
begin
  if _action not in ('accept', 'decline') then
    raise exception 'bad_action' using errcode = 'P0001', detail = coalesce(_action, '');
  end if;

  select * into v_offer from public.runner_offers f
   where f.id = _offer_id and f.runner_id = v_id
   for update;
  if not found then raise exception 'offer_not_found' using errcode = 'P0001'; end if;

  if v_offer.status <> 'pending' then
    if v_offer.status = 'expired' then
      raise exception 'offer_expired' using errcode = 'P0001';
    end if;
    raise exception 'offer_taken' using errcode = 'P0001', detail = v_offer.status::text;
  end if;

  if v_offer.expires_at <= now() then
    update public.runner_offers set status = 'expired', responded_at = now() where id = _offer_id;
    raise exception 'offer_expired' using errcode = 'P0001';
  end if;

  if _action = 'decline' then
    update public.runner_offers set status = 'declined', responded_at = now() where id = _offer_id;
    perform public.runner__audit(v_id, 'offer.declined', 'offer', _offer_id,
      jsonb_build_object('order_id', v_offer.order_id, 'distance_meters', v_offer.distance_meters,
                         'attempt_number', v_offer.attempt_number,
                         'response_ms', (extract(epoch from (now() - v_offer.offered_at)) * 1000)::int));
    return jsonb_build_object('offer_id', _offer_id, 'order_id', v_offer.order_id, 'status', 'declined', 'active_delivery', null);
  end if;

  -- accept ------------------------------------------------------------------
  perform public.runner__require_active(v_id);

  v_active := public.runner__active_order(v_id);
  if v_active.id is not null then
    raise exception 'already_on_delivery' using errcode = 'P0001', detail = v_active.ref;
  end if;

  select * into v_order from public.orders o where o.id = v_offer.order_id for update;
  if not found then raise exception 'offer_not_found' using errcode = 'P0001'; end if;
  if v_order.runner_id is not null or v_order.status not in ('ready_for_pickup', 'runner_offered') then
    update public.runner_offers set status = 'expired', responded_at = now() where id = _offer_id;
    raise exception 'offer_taken' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  update public.runner_offers
     set status = 'accepted', responded_at = now()
   where id = _offer_id and status = 'pending';
  get diagnostics v_won = row_count;
  if v_won = 0 then raise exception 'offer_taken' using errcode = 'P0001'; end if;

  perform public.advance_order_to_runner_accepted(v_order.id, v_id);

  -- everyone else on this order loses their offer
  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = v_order.id and id <> _offer_id and status = 'pending';

  -- close the dispatch attempt that produced this offer, for the admin monitor
  update public.dispatch_events d
     set outcome = 'accepted', winner_runner_id = v_id
   where d.id = v_offer.dispatch_event_id and d.outcome not in ('accepted');

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  perform public.runner__notify(v_order.customer_id, 'runner_assigned',
    coalesce(v_name, 'A runner') || ' is on the way',
    'Order ' || v_order.ref || ' has a runner. They are riding to '
      || coalesce(v_vendor.name, 'the pickup point') || ' now.',
    v_order.id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);

  if v_vendor.owner_id is not null then
    perform public.runner__notify(v_vendor.owner_id, 'runner_assigned',
      'A runner is coming for ' || v_order.ref,
      coalesce(v_name, 'A runner') || ' accepted the job. Have the order packed and the pickup code ready.',
      v_order.id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);
  end if;

  perform public.runner__audit(v_id, 'offer.accepted', 'offer', _offer_id,
    jsonb_build_object('order_id', v_order.id, 'order_ref', v_order.ref,
                       'distance_meters', v_offer.distance_meters,
                       'attempt_number', v_offer.attempt_number,
                       'earnings_kobo', v_order.delivery_fee_kobo + v_order.tip_kobo,
                       'response_ms', (extract(epoch from (now() - v_offer.offered_at)) * 1000)::int));

  return jsonb_build_object(
    'offer_id', _offer_id,
    'order_id', v_order.id,
    'status', 'accepted',
    'active_delivery', public.runner__active_row(v_id)
  );
end;
$$;

comment on function public.runner_respond_to_offer(uuid, text) is
  'Accept or decline a live offer. Codes: bad_action, no_runner, runner_suspended, offer_not_found, offer_expired, offer_taken, already_on_delivery (detail = the order ref you are already carrying). On accept returns { offer_id, order_id, status, active_delivery } where active_delivery is the runner_active_delivery row.';

-- ----------------------------------------------------------------------------
-- 9. Grants and realtime
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'runner\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'runner\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;

-- The offer takeover and the delivery card must be pushed, not polled: a rider
-- on 3G polling every second is the fastest way to burn their data bundle.
do $$
declare
  t text;
begin
  foreach t in array array['runner_offers', 'runner_status', 'orders']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
