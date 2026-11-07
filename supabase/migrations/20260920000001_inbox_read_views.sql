-- Inbox read views: customer + runner mirrors of vendor_notifications, plus sender enrichment
-- ============================================================================
-- vendor_notifications (20260908000001) proved the pattern: security_invoker view
-- over notification_log filtered to channel='in_app' + auth.uid(). Customer and
-- runner had writers (vendor__notify/runner__notify call sites) but no readers.
--
-- This migration adds:
--   customer_notifications, runner_notifications (same 12 cols as vendor + sender_*),
--   customer_mark_notifications_read / runner_mark_notifications_read,
--   sender_* enrichment on vendor_notifications (additive, non-breaking).
--
-- Sender derivation (dumb + documented):
--   - payload->>'sender_kind' wins when present (writers can set extra later).
--   - else inferred from order join: vendor set -> 'vendor', runner set -> 'runner',
--     customer set -> 'customer', none -> 'system'.
--   - sender_name: vendor display_name/name, runner/customer display_name, else null.
--   - sender_logo_path: vendors.logo_path only (profiles has no avatar column).
-- Realtime: notification_log already in supabase_realtime (20260908000001 §10).
-- No publication change. Base-table RLS (self_read) covers views via invoker.

-- ----------------------------------------------------------------------------
-- customer_notifications
-- ----------------------------------------------------------------------------

create or replace view public.customer_notifications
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
    -- Sender: prefer explicit payload, else vendor > runner > system.
    coalesce(
      n.payload ->> 'sender_kind',
      case
        when v.id is not null then 'vendor'
        when rp.id is not null then 'runner'
        else 'system'
      end
    )                                                as sender_kind,
    coalesce(
      n.payload ->> 'sender_name',
      v.display_name, v.name, rp.display_name
    )                                                as sender_name,
    coalesce(n.payload ->> 'sender_logo_path', v.logo_path) as sender_logo_path,
    n.read_at,
    (n.read_at is null)                              as is_unread,
    n.created_at
  from public.notification_log n
  left join public.orders o   on o.id = n.related_order_id
  left join public.vendors v  on v.id = o.vendor_id
  left join public.profiles rp on rp.id = o.runner_id
  where n.channel = 'in_app' and n.user_id = (select auth.uid());

grant select on public.customer_notifications to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- runner_notifications
-- ----------------------------------------------------------------------------

create or replace view public.runner_notifications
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
    -- Sender: prefer explicit payload, else vendor > customer > system.
    coalesce(
      n.payload ->> 'sender_kind',
      case
        when v.id is not null then 'vendor'
        when cp.id is not null then 'customer'
        else 'system'
      end
    )                                                as sender_kind,
    coalesce(
      n.payload ->> 'sender_name',
      v.display_name, v.name, cp.display_name
    )                                                as sender_name,
    coalesce(n.payload ->> 'sender_logo_path', v.logo_path) as sender_logo_path,
    n.read_at,
    (n.read_at is null)                              as is_unread,
    n.created_at
  from public.notification_log n
  left join public.orders o    on o.id = n.related_order_id
  left join public.vendors v   on v.id = o.vendor_id
  left join public.profiles cp on cp.id = o.customer_id
  where n.channel = 'in_app' and n.user_id = (select auth.uid());

grant select on public.runner_notifications to authenticated, service_role;

drop view if exists public.vendor_notifications;

create view public.vendor_notifications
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
    -- Sender: prefer explicit payload, else customer > runner > system.
    coalesce(
      n.payload ->> 'sender_kind',
      case
        when cp.id is not null then 'customer'
        when rp.id is not null then 'runner'
        else 'system'
      end
    )                                                as sender_kind,
    coalesce(
      n.payload ->> 'sender_name',
      cp.display_name, rp.display_name
    )                                                as sender_name,
    coalesce(n.payload ->> 'sender_logo_path', v.logo_path) as sender_logo_path,
    n.read_at,
    (n.read_at is null)                              as is_unread,
    n.created_at
  from public.notification_log n
  left join public.orders o    on o.id = n.related_order_id
  left join public.vendors v   on v.id = o.vendor_id
  left join public.profiles cp on cp.id = o.customer_id
  left join public.profiles rp on rp.id = o.runner_id
  where n.channel = 'in_app' and n.user_id = (select auth.uid());

grant select on public.vendor_notifications to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Mark-read RPCs (line-for-line copies of vendor_mark_notifications_read body)
-- ----------------------------------------------------------------------------

create or replace function public.customer_mark_notifications_read(_ids uuid[] default null)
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

revoke all on function public.customer_mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.customer_mark_notifications_read(uuid[]) to authenticated, service_role;

create or replace function public.runner_mark_notifications_read(_ids uuid[] default null)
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

revoke all on function public.runner_mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.runner_mark_notifications_read(uuid[]) to authenticated, service_role;
