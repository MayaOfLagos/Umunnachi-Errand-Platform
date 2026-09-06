-- Admin console batch 2: every admin_* RPC.
-- ============================================================================
-- Conventions (docs/agents/02-CONTRACT.md): security definer · first statement
-- is the admin role check · search_path = public, extensions · one audit_log
-- row per state change (actor_id = auth.uid()) · returns the affected admin_*
-- view row as jsonb (or void where nothing sensible to return) · errors are
-- `raise exception '<snake_case_code>' using errcode = 'P0001'` so server
-- actions can map them to plain-English toasts.
--
-- Helpers prefixed admin__ are internal: execute is revoked from anon and
-- authenticated so PostgREST cannot call them directly.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Internal helpers
-- ----------------------------------------------------------------------------

create or replace function public.admin__audit(
  _action      text,
  _entity_type text,
  _entity_id   uuid,
  _before      jsonb,
  _after       jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
  values (auth.uid(), _action, _entity_type, _entity_id, _before, _after)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin__slugify(_text text)
returns text
language sql
immutable
as $$
  select trim(both '-' from regexp_replace(lower(coalesce(_text, '')), '[^a-z0-9]+', '-', 'g'));
$$;

-- Credit a refund to the order's customer wallet. Links the latest captured /
-- settled / partially_refunded intent, moves it to refunded / partially_refunded,
-- writes a payment_events row and an order_events 'refunded' row. Returns the
-- wallet_transactions row. The wallet trigger updates the balance.
create or replace function public.admin__refund_to_wallet(
  _order_id    uuid,
  _amount_kobo bigint,
  _reason      text,
  _extra       jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order     public.orders%rowtype;
  v_intent    public.payment_intents%rowtype;
  v_tx        public.wallet_transactions%rowtype;
  v_already   bigint;
  v_new_status public.payment_intent_status;
begin
  select * into v_order from public.orders where id = _order_id;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if _amount_kobo is null or _amount_kobo <= 0 then
    raise exception 'refund_amount_invalid' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed';

  select * into v_intent
  from public.payment_intents
  where order_id = _order_id and status in ('captured', 'settled', 'partially_refunded', 'authorized')
  order by created_at desc
  limit 1;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
     related_intent_id, note, actor_id, idempotency_key)
  values
    (v_order.customer_id, 'refund', '+', 'completed', _amount_kobo, 0, _order_id,
     v_intent.id, _reason, auth.uid(), 'admin-refund:' || gen_random_uuid()::text)
  returning * into v_tx;

  if v_intent.id is not null then
    v_new_status := case when v_already + _amount_kobo >= v_order.total_kobo then 'refunded' else 'partially_refunded' end;
    update public.payment_intents
       set status = v_new_status, refunded_at = now()
     where id = v_intent.id;
    insert into public.payment_events (intent_id, type, from_status, to_status, raw_payload)
    values (v_intent.id, 'refund_issued', v_intent.status, v_new_status,
            jsonb_build_object('amount_kobo', _amount_kobo, 'reason', _reason, 'actor_id', auth.uid()));
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'refunded', auth.uid(),
          jsonb_build_object('amount_kobo', _amount_kobo, 'reason', _reason, 'tx_id', v_tx.id) || coalesce(_extra, '{}'::jsonb));

  return to_jsonb(v_tx);
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Orders & dispatch (Okoro)
-- ----------------------------------------------------------------------------

create or replace function public.admin_cancel_order(
  _order_id   uuid,
  _reason     text,
  _refund_pct int default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order        public.orders%rowtype;
  v_before       jsonb;
  v_policy       jsonb;
  v_key          text;
  v_pct          int;
  v_refund_kobo  bigint := 0;
  v_paid         boolean;
  v_row          jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner') then
    raise exception 'order_not_cancellable' using errcode = 'P0001';
  end if;
  v_before := to_jsonb(v_order);

  -- refund policy by pre-cancel stage
  select value into v_policy from public.admin_settings where key = 'cancellation.refund_pct';
  v_key := case v_order.status::text
             when 'runner_offered'  then 'ready_for_pickup'
             when 'runner_accepted' then 'ready_for_pickup'
             when 'en_route'        then 'picked_up'
             else v_order.status::text
           end;
  v_pct := coalesce(_refund_pct, (v_policy ->> v_key)::int, 0);
  v_pct := greatest(0, least(100, v_pct));

  v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
         or exists (select 1 from public.payment_intents p where p.order_id = _order_id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

  update public.orders
     set status = 'cancelled_by_admin',
         cancelled_at = now(),
         cancel_reason = _reason
   where id = _order_id;

  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  if v_order.runner_id is not null then
    update public.runner_status rs
       set status = 'online', last_seen_at = now()
     where rs.user_id = v_order.runner_id and rs.status = 'on_delivery'
       and not exists (select 1 from public.orders o where o.runner_id = v_order.runner_id and o.id <> _order_id
                       and o.status in ('runner_accepted', 'picked_up', 'en_route'));
  end if;

  if v_pct > 0 and v_paid then
    v_refund_kobo := round(v_order.total_kobo * v_pct / 100.0)::bigint;
    if v_refund_kobo > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund_kobo, _reason, jsonb_build_object('pct', v_pct));
    end if;
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'cancelled_by_admin', auth.uid(),
          jsonb_build_object('reason', _reason, 'refund_kobo', v_refund_kobo, 'refund_pct', v_pct, 'previous_status', v_order.status));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('order_cancelled', 'order', _order_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_mark_disputed(_order_id uuid, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order  public.orders%rowtype;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status = 'disputed' then raise exception 'already_disputed' using errcode = 'P0001'; end if;

  update public.orders set status = 'disputed' where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'disputed', auth.uid(),
          jsonb_build_object('reason', _reason, 'previous_status', v_order.status));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('order_disputed', 'order', _order_id, to_jsonb(v_order), v_row);
  return v_row;
end;
$$;

create or replace function public.admin_resolve_dispute(
  _order_id    uuid,
  _outcome     text,
  _resolution  text,
  _refund_kobo bigint default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order     public.orders%rowtype;
  v_already   bigint;
  v_refund    bigint := 0;
  v_row       jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status <> 'disputed' then raise exception 'not_disputed' using errcode = 'P0001'; end if;
  if _outcome not in ('delivered', 'cancelled') then raise exception 'bad_outcome' using errcode = 'P0001'; end if;

  if _outcome = 'delivered' then
    update public.orders
       set status = 'delivered', delivered_at = coalesce(delivered_at, now())
     where id = _order_id;
  else
    update public.orders
       set status = 'cancelled_by_admin', cancelled_at = coalesce(cancelled_at, now()), cancel_reason = _resolution
     where id = _order_id;
  end if;

  if coalesce(_refund_kobo, 0) > 0 then
    select coalesce(sum(amount_kobo), 0) into v_already
    from public.wallet_transactions
    where related_order_id = _order_id and type = 'refund' and status = 'completed';
    v_refund := least(_refund_kobo, greatest(v_order.total_kobo - v_already, 0));
    if v_refund > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund, _resolution, jsonb_build_object('kind', 'dispute'));
    end if;
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'note_added', auth.uid(),
          jsonb_build_object('kind', 'dispute_resolved', 'outcome', _outcome, 'resolution', _resolution, 'refund_kobo', v_refund));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('dispute_resolved', 'order', _order_id, to_jsonb(v_order), v_row);
  return v_row;
end;
$$;

create or replace function public.admin_add_order_note(_order_id uuid, _note text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_event_id uuid;
  v_row      jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.orders where id = _order_id) then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if _note is null or length(trim(_note)) = 0 then raise exception 'note_required' using errcode = 'P0001'; end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'note_added', auth.uid(), jsonb_build_object('note', _note))
  returning id into v_event_id;

  select to_jsonb(x) into v_row from public.admin_order_timeline x where x.id = v_event_id;
  perform public.admin__audit('order_note_added', 'order', _order_id, null, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_redispatch_order(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order public.orders%rowtype;
  v_row   jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status not in ('ready_for_pickup', 'runner_offered', 'failed_no_runner') then
    raise exception 'wrong_state' using errcode = 'P0001';
  end if;

  update public.orders
     set status = 'ready_for_pickup',
         runner_id = null,
         cancelled_at = null,
         cancel_reason = null,
         ready_at = coalesce(ready_at, now())
   where id = _order_id;

  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'ready_for_pickup', auth.uid(),
          jsonb_build_object('redispatch', true, 'previous_status', v_order.status));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('order_redispatched', 'order', _order_id, to_jsonb(v_order), v_row);
  return v_row;
end;
$$;

create or replace function public.admin_reassign_runner(_order_id uuid, _runner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order   public.orders%rowtype;
  v_rstatus public.runner_availability;
  v_row     jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status not in ('ready_for_pickup', 'runner_offered', 'runner_accepted', 'failed_no_runner') then
    raise exception 'wrong_state' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;
  select rs.status into v_rstatus from public.runner_status rs where rs.user_id = _runner_id;
  if v_rstatus = 'suspended' or exists (select 1 from public.runners r where r.user_id = _runner_id and r.suspended_at is not null) then
    raise exception 'runner_suspended' using errcode = 'P0001';
  end if;

  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  insert into public.runner_offers (order_id, runner_id, status, attempt_number, radius_km, offered_at, responded_at, expires_at)
  values (_order_id, _runner_id, 'accepted', 0, 0, now(), now(), now())
  on conflict (order_id, runner_id) do update
    set status = 'accepted', responded_at = now();

  update public.orders
     set runner_id = _runner_id,
         status = 'runner_accepted',
         accepted_at = now(),
         cancelled_at = null,
         cancel_reason = null
   where id = _order_id;

  -- previous runner goes back online if nothing else is in progress
  if v_order.runner_id is not null and v_order.runner_id <> _runner_id then
    update public.runner_status rs
       set status = 'online', last_seen_at = now()
     where rs.user_id = v_order.runner_id and rs.status = 'on_delivery'
       and not exists (select 1 from public.orders o where o.runner_id = v_order.runner_id and o.id <> _order_id
                       and o.status in ('runner_accepted', 'picked_up', 'en_route'));
  end if;

  insert into public.runner_status (user_id, status, last_seen_at)
  values (_runner_id, 'on_delivery', now())
  on conflict (user_id) do update set status = 'on_delivery', last_seen_at = now();

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'runner_accepted', auth.uid(),
          jsonb_build_object('by_admin', true, 'runner_id', _runner_id, 'previous_runner_id', v_order.runner_id, 'previous_status', v_order.status));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('runner_reassigned', 'order', _order_id, to_jsonb(v_order), v_row);
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Commerce (Adaeze)
-- ----------------------------------------------------------------------------

create or replace function public.admin_create_vendor(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid;
  v_slug   text;
  v_base   text;
  v_n      int := 1;
  v_owner  uuid := (_payload ->> 'owner_id')::uuid;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if coalesce(_payload ->> 'name', '') = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
  if v_owner is null or not exists (select 1 from public.profiles where id = v_owner) then
    raise exception 'owner_not_found' using errcode = 'P0001';
  end if;
  if _payload ->> 'category' is null then raise exception 'category_required' using errcode = 'P0001'; end if;
  if _payload ->> 'lat' is null or _payload ->> 'lng' is null then raise exception 'location_required' using errcode = 'P0001'; end if;

  v_base := public.admin__slugify(_payload ->> 'name');
  if v_base = '' then v_base := 'vendor'; end if;
  v_slug := v_base;
  while exists (select 1 from public.vendors where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n::text;
  end loop;

  insert into public.vendors
    (owner_id, name, slug, tagline, category, market_id, village_id, location, phone, status,
     opens_at, closes_at, min_order_kobo)
  values
    (v_owner,
     _payload ->> 'name',
     v_slug,
     _payload ->> 'tagline',
     (_payload ->> 'category')::public.vendor_category,
     (_payload ->> 'market_id')::uuid,
     (_payload ->> 'village_id')::uuid,
     ST_SetSRID(ST_MakePoint((_payload ->> 'lng')::float8, (_payload ->> 'lat')::float8), 4326)::geography,
     _payload ->> 'phone',
     coalesce((_payload ->> 'status')::public.vendor_status, 'open'),
     (_payload ->> 'opens_at')::time,
     (_payload ->> 'closes_at')::time,
     coalesce((_payload ->> 'min_order_kobo')::bigint, 100000))
  returning id into v_id;

  insert into public.user_roles (user_id, role) values (v_owner, 'vendor_owner') on conflict do nothing;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = v_id;
  perform public.admin__audit('vendor_created', 'vendor', v_id, null, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_update_vendor(_vendor_id uuid, _payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_vendors x where x.id = _vendor_id;
  if v_before is null then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  update public.vendors v
     set name           = case when _payload ? 'name'           then _payload ->> 'name'                           else v.name end,
         tagline        = case when _payload ? 'tagline'        then _payload ->> 'tagline'                        else v.tagline end,
         category       = case when _payload ? 'category'       then (_payload ->> 'category')::public.vendor_category else v.category end,
         market_id      = case when _payload ? 'market_id'      then (_payload ->> 'market_id')::uuid              else v.market_id end,
         village_id     = case when _payload ? 'village_id'     then (_payload ->> 'village_id')::uuid             else v.village_id end,
         phone          = case when _payload ? 'phone'          then _payload ->> 'phone'                          else v.phone end,
         opens_at       = case when _payload ? 'opens_at'       then (_payload ->> 'opens_at')::time               else v.opens_at end,
         closes_at      = case when _payload ? 'closes_at'      then (_payload ->> 'closes_at')::time              else v.closes_at end,
         min_order_kobo = case when _payload ? 'min_order_kobo' then (_payload ->> 'min_order_kobo')::bigint       else v.min_order_kobo end,
         location       = case when _payload ? 'lat' and _payload ? 'lng'
                               then ST_SetSRID(ST_MakePoint((_payload ->> 'lng')::float8, (_payload ->> 'lat')::float8), 4326)::geography
                               else v.location end
   where v.id = _vendor_id;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = _vendor_id;
  perform public.admin__audit('vendor_updated', 'vendor', _vendor_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_vendor_status(_vendor_id uuid, _status public.vendor_status, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_vendors x where x.id = _vendor_id;
  if v_before is null then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  update public.vendors
     set status = _status,
         suspended_reason = case when _status = 'suspended' then _reason else null end
   where id = _vendor_id;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = _vendor_id;
  perform public.admin__audit('vendor_status_changed', 'vendor', _vendor_id, v_before,
                              v_row || jsonb_build_object('status', _status, 'reason', _reason));
  return v_row;
end;
$$;

create or replace function public.admin_verify_vendor(_vendor_id uuid, _verified boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_vendors x where x.id = _vendor_id;
  if v_before is null then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  update public.vendors
     set is_verified = _verified,
         verified_at = case when _verified then now() end
   where id = _vendor_id;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = _vendor_id;
  perform public.admin__audit(case when _verified then 'vendor_verified' else 'vendor_unverified' end, 'vendor', _vendor_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_feature_vendor(_vendor_id uuid, _featured boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_vendors x where x.id = _vendor_id;
  if v_before is null then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  update public.vendors set is_featured = _featured where id = _vendor_id;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = _vendor_id;
  perform public.admin__audit(case when _featured then 'vendor_featured' else 'vendor_unfeatured' end, 'vendor', _vendor_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_vendor_commission(_vendor_id uuid, _pct numeric)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _pct is not null and (_pct < 0 or _pct > 100) then raise exception 'commission_out_of_range' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_vendors x where x.id = _vendor_id;
  if v_before is null then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;

  update public.vendors set commission_pct = _pct where id = _vendor_id;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = _vendor_id;
  perform public.admin__audit('vendor_commission_set', 'vendor', _vendor_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_upsert_menu_item(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_kind    text := coalesce(_payload ->> 'kind', 'menu');
  v_id      uuid := (_payload ->> 'id')::uuid;
  v_before  jsonb;
  v_row     jsonb;
  v_old_qty int;
  v_new_qty int;
  v_created boolean := false;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_kind not in ('menu', 'inventory') then raise exception 'bad_kind' using errcode = 'P0001'; end if;

  if v_id is not null then
    select to_jsonb(x) into v_before from public.admin_menu_items x where x.id = v_id and x.kind = v_kind;
    if v_before is null then raise exception 'item_not_found' using errcode = 'P0001'; end if;
  else
    if coalesce(_payload ->> 'name', '') = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
    if (_payload ->> 'vendor_id') is null then raise exception 'vendor_required' using errcode = 'P0001'; end if;
    if (_payload ->> 'price_kobo') is null then raise exception 'price_required' using errcode = 'P0001'; end if;
  end if;

  if v_kind = 'menu' then
    if v_id is null then
      insert into public.menu_items
        (vendor_id, name, name_ig, description, section, price_kobo, image_url, is_available, is_popular, is_spicy, is_new, display_order)
      values
        ((_payload ->> 'vendor_id')::uuid,
         _payload ->> 'name',
         _payload ->> 'name_ig',
         _payload ->> 'description',
         coalesce((_payload ->> 'section')::public.menu_section, 'main'),
         (_payload ->> 'price_kobo')::bigint,
         _payload ->> 'image_url',
         coalesce((_payload ->> 'is_available')::boolean, true),
         coalesce((_payload ->> 'is_popular')::boolean, false),
         coalesce((_payload ->> 'is_spicy')::boolean, false),
         coalesce((_payload ->> 'is_new')::boolean, false),
         coalesce((_payload ->> 'display_order')::int, 0))
      returning id into v_id;
      v_created := true;
    else
      update public.menu_items m
         set vendor_id     = case when _payload ? 'vendor_id'     then (_payload ->> 'vendor_id')::uuid                 else m.vendor_id end,
             name          = case when _payload ? 'name'          then _payload ->> 'name'                             else m.name end,
             name_ig       = case when _payload ? 'name_ig'       then _payload ->> 'name_ig'                          else m.name_ig end,
             description   = case when _payload ? 'description'   then _payload ->> 'description'                      else m.description end,
             section       = case when _payload ? 'section'       then (_payload ->> 'section')::public.menu_section   else m.section end,
             price_kobo    = case when _payload ? 'price_kobo'    then (_payload ->> 'price_kobo')::bigint             else m.price_kobo end,
             image_url     = case when _payload ? 'image_url'     then _payload ->> 'image_url'                        else m.image_url end,
             is_available  = case when _payload ? 'is_available'  then (_payload ->> 'is_available')::boolean          else m.is_available end,
             is_popular    = case when _payload ? 'is_popular'    then (_payload ->> 'is_popular')::boolean            else m.is_popular end,
             is_spicy      = case when _payload ? 'is_spicy'      then (_payload ->> 'is_spicy')::boolean              else m.is_spicy end,
             is_new        = case when _payload ? 'is_new'        then (_payload ->> 'is_new')::boolean                else m.is_new end,
             display_order = case when _payload ? 'display_order' then (_payload ->> 'display_order')::int             else m.display_order end
       where m.id = v_id;
    end if;
  else
    if v_id is null then
      if (_payload ->> 'unit') is null then raise exception 'unit_required' using errcode = 'P0001'; end if;
      v_new_qty := coalesce((_payload ->> 'stock_qty')::int, 0);
      insert into public.inventory_items
        (vendor_id, name, name_ig, description, unit, price_kobo, stock_qty, low_stock_threshold, image_url, is_available, category_tag)
      values
        ((_payload ->> 'vendor_id')::uuid,
         _payload ->> 'name',
         _payload ->> 'name_ig',
         _payload ->> 'description',
         (_payload ->> 'unit')::public.inventory_unit,
         (_payload ->> 'price_kobo')::bigint,
         v_new_qty,
         coalesce((_payload ->> 'low_stock_threshold')::int, 5),
         _payload ->> 'image_url',
         coalesce((_payload ->> 'is_available')::boolean, v_new_qty > 0),
         _payload ->> 'category_tag')
      returning id into v_id;
      v_created := true;
      if v_new_qty > 0 then
        insert into public.inventory_events (item_id, type, qty_delta, qty_after, actor_id, note)
        values (v_id, 'restock', v_new_qty, v_new_qty, auth.uid(), 'admin create');
      end if;
    else
      select stock_qty into v_old_qty from public.inventory_items where id = v_id;
      update public.inventory_items i
         set vendor_id           = case when _payload ? 'vendor_id'           then (_payload ->> 'vendor_id')::uuid               else i.vendor_id end,
             name                = case when _payload ? 'name'                then _payload ->> 'name'                           else i.name end,
             name_ig             = case when _payload ? 'name_ig'             then _payload ->> 'name_ig'                        else i.name_ig end,
             description         = case when _payload ? 'description'         then _payload ->> 'description'                    else i.description end,
             unit                = case when _payload ? 'unit'                then (_payload ->> 'unit')::public.inventory_unit  else i.unit end,
             price_kobo          = case when _payload ? 'price_kobo'          then (_payload ->> 'price_kobo')::bigint           else i.price_kobo end,
             stock_qty           = case when _payload ? 'stock_qty'           then (_payload ->> 'stock_qty')::int               else i.stock_qty end,
             low_stock_threshold = case when _payload ? 'low_stock_threshold' then (_payload ->> 'low_stock_threshold')::int     else i.low_stock_threshold end,
             image_url           = case when _payload ? 'image_url'           then _payload ->> 'image_url'                      else i.image_url end,
             is_available        = case when _payload ? 'is_available'        then (_payload ->> 'is_available')::boolean        else i.is_available end,
             category_tag        = case when _payload ? 'category_tag'        then _payload ->> 'category_tag'                   else i.category_tag end
       where i.id = v_id
       returning stock_qty into v_new_qty;
      if _payload ? 'stock_qty' and v_new_qty is distinct from v_old_qty then
        insert into public.inventory_events (item_id, type, qty_delta, qty_after, actor_id, note)
        values (v_id, 'adjustment', v_new_qty - v_old_qty, v_new_qty, auth.uid(), 'admin edit');
      end if;
    end if;
  end if;

  select to_jsonb(x) into v_row from public.admin_menu_items x where x.id = v_id and x.kind = v_kind;
  perform public.admin__audit(case when v_created then 'menu_item_created' else 'menu_item_updated' end,
                              case when v_kind = 'menu' then 'menu_item' else 'inventory_item' end,
                              v_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_menu_item_availability(_kind text, _id uuid, _available boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _kind not in ('menu', 'inventory') then raise exception 'bad_kind' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_menu_items x where x.id = _id and x.kind = _kind;
  if v_before is null then raise exception 'item_not_found' using errcode = 'P0001'; end if;

  if _kind = 'menu' then
    update public.menu_items set is_available = _available where id = _id;
  else
    update public.inventory_items set is_available = _available where id = _id;
  end if;

  select to_jsonb(x) into v_row from public.admin_menu_items x where x.id = _id and x.kind = _kind;
  perform public.admin__audit('menu_item_availability_set',
                              case when _kind = 'menu' then 'menu_item' else 'inventory_item' end,
                              _id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_bulk_set_menu_availability(_items jsonb, _available boolean)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_n_menu int := 0;
  v_n_inv  int := 0;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _items is null or jsonb_typeof(_items) <> 'array' then raise exception 'items_required' using errcode = 'P0001'; end if;

  with ids as (
    select (e ->> 'id')::uuid as id, coalesce(e ->> 'kind', 'menu') as kind
    from jsonb_array_elements(_items) e
  ),
  upd as (
    update public.menu_items m set is_available = _available
    from ids where ids.kind = 'menu' and m.id = ids.id and m.is_available is distinct from _available
    returning m.id
  )
  select count(*) into v_n_menu from upd;

  with ids as (
    select (e ->> 'id')::uuid as id, coalesce(e ->> 'kind', 'menu') as kind
    from jsonb_array_elements(_items) e
  ),
  upd as (
    update public.inventory_items i set is_available = _available
    from ids where ids.kind = 'inventory' and i.id = ids.id and i.is_available is distinct from _available
    returning i.id
  )
  select count(*) into v_n_inv from upd;

  perform public.admin__audit('menu_items_bulk_availability', 'menu_item', null, null,
                              jsonb_build_object('items', _items, 'available', _available, 'changed', v_n_menu + v_n_inv));
  return v_n_menu + v_n_inv;
end;
$$;

create or replace function public.admin_delete_menu_item(_kind text, _id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _kind not in ('menu', 'inventory') then raise exception 'bad_kind' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_menu_items x where x.id = _id and x.kind = _kind;
  if v_before is null then raise exception 'item_not_found' using errcode = 'P0001'; end if;

  if _kind = 'menu' then
    delete from public.menu_items where id = _id;
  else
    delete from public.inventory_items where id = _id;
  end if;

  perform public.admin__audit('menu_item_deleted',
                              case when _kind = 'menu' then 'menu_item' else 'inventory_item' end,
                              _id, v_before, null);
end;
$$;

create or replace function public.admin_upsert_category(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := (_payload ->> 'id')::uuid;
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if v_id is null then
    if coalesce(_payload ->> 'name', '') = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
    insert into public.categories (slug, name, description, icon, sort_order, is_enabled, vendor_category)
    values (
      coalesce(nullif(_payload ->> 'slug', ''), public.admin__slugify(_payload ->> 'name')),
      _payload ->> 'name',
      _payload ->> 'description',
      _payload ->> 'icon',
      coalesce((_payload ->> 'sort_order')::int, (select coalesce(max(sort_order), 0) + 10 from public.categories)),
      coalesce((_payload ->> 'is_enabled')::boolean, true),
      (_payload ->> 'vendor_category')::public.vendor_category)
    returning id into v_id;
  else
    select to_jsonb(x) into v_before from public.admin_categories x where x.id = v_id;
    if v_before is null then raise exception 'category_not_found' using errcode = 'P0001'; end if;
    update public.categories c
       set slug            = case when _payload ? 'slug'            then _payload ->> 'slug'                                     else c.slug end,
           name            = case when _payload ? 'name'            then _payload ->> 'name'                                     else c.name end,
           description     = case when _payload ? 'description'     then _payload ->> 'description'                              else c.description end,
           icon            = case when _payload ? 'icon'            then _payload ->> 'icon'                                     else c.icon end,
           sort_order      = case when _payload ? 'sort_order'      then (_payload ->> 'sort_order')::int                        else c.sort_order end,
           is_enabled      = case when _payload ? 'is_enabled'      then (_payload ->> 'is_enabled')::boolean                    else c.is_enabled end,
           vendor_category = case when _payload ? 'vendor_category' then (_payload ->> 'vendor_category')::public.vendor_category else c.vendor_category end
     where c.id = v_id;
  end if;

  select to_jsonb(x) into v_row from public.admin_categories x where x.id = v_id;
  perform public.admin__audit(case when v_before is null then 'category_created' else 'category_updated' end, 'category', v_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_delete_category(_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_n      int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_categories x where x.id = _id;
  if v_before is null then raise exception 'category_not_found' using errcode = 'P0001'; end if;
  v_n := (v_before ->> 'vendors_count')::int;
  if v_n > 0 then
    raise exception 'Category is mapped to % vendors; reassign them first', v_n using errcode = '23503';
  end if;

  delete from public.categories where id = _id;
  perform public.admin__audit('category_deleted', 'category', _id, v_before, null);
end;
$$;

create or replace function public.admin_reorder_categories(_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _ids is null or cardinality(_ids) = 0 then raise exception 'ids_required' using errcode = 'P0001'; end if;

  update public.categories c
     set sort_order = (x.ord - 1) * 10
    from unnest(_ids) with ordinality as x(id, ord)
   where c.id = x.id;

  perform public.admin__audit('categories_reordered', 'category', null, null, jsonb_build_object('ids', to_jsonb(_ids)));
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Fulfillment & people (Emeka)
-- ----------------------------------------------------------------------------

create or replace function public.admin_set_runner_suspended(_user_id uuid, _suspended boolean, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_runner_fleet x where x.user_id = _user_id;
  if v_before is null then raise exception 'runner_not_found' using errcode = 'P0001'; end if;

  update public.runners
     set suspended_at     = case when _suspended then now() end,
         suspended_reason = case when _suspended then _reason end
   where user_id = _user_id;

  insert into public.runner_status (user_id, status, last_seen_at)
  values (_user_id, case when _suspended then 'suspended'::public.runner_availability else 'offline'::public.runner_availability end, now())
  on conflict (user_id) do update
    set status = case when _suspended then 'suspended'::public.runner_availability else 'offline'::public.runner_availability end,
        last_seen_at = now();

  if _suspended then
    update public.runner_offers set status = 'expired', responded_at = now()
     where runner_id = _user_id and status = 'pending';
  end if;

  select to_jsonb(x) into v_row from public.admin_runner_fleet x where x.user_id = _user_id;
  perform public.admin__audit(case when _suspended then 'runner_suspended' else 'runner_unsuspended' end, 'runner', _user_id,
                              v_before, v_row || jsonb_build_object('reason', _reason));
  return v_row;
end;
$$;

create or replace function public.admin_force_runner_offline(_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_runner_fleet x where x.user_id = _user_id;
  if v_before is null then raise exception 'runner_not_found' using errcode = 'P0001'; end if;
  if (v_before ->> 'is_suspended')::boolean then raise exception 'runner_suspended' using errcode = 'P0001'; end if;

  insert into public.runner_status (user_id, status, last_seen_at)
  values (_user_id, 'offline', now())
  on conflict (user_id) do update set status = 'offline', last_seen_at = now();

  update public.runner_offers set status = 'expired', responded_at = now()
   where runner_id = _user_id and status = 'pending';

  select to_jsonb(x) into v_row from public.admin_runner_fleet x where x.user_id = _user_id;
  perform public.admin__audit('runner_forced_offline', 'runner', _user_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_adjust_wallet(_user_id uuid, _amount_kobo bigint, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_tx     public.wallet_transactions%rowtype;
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _amount_kobo is null or _amount_kobo = 0 then raise exception 'amount_required' using errcode = 'P0001'; end if;
  if _reason is null or length(trim(_reason)) = 0 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = _user_id) then raise exception 'user_not_found' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_wallet_recon x where x.wallet_id = _user_id;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, note, actor_id, idempotency_key)
  values
    (_user_id, 'adjustment', case when _amount_kobo > 0 then '+' else '-' end, 'completed', abs(_amount_kobo), 0,
     _reason, auth.uid(), 'admin-adjust:' || gen_random_uuid()::text)
  returning * into v_tx;

  select to_jsonb(x) into v_row from public.admin_wallet_ledger x where x.id = v_tx.id;
  perform public.admin__audit('wallet_adjusted', 'wallet', _user_id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_set_user_banned(_user_id uuid, _banned boolean, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _banned and _user_id = auth.uid() then raise exception 'cannot_ban_self' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_users_roles x where x.user_id = _user_id;
  if v_before is null then raise exception 'user_not_found' using errcode = 'P0001'; end if;

  update public.profiles
     set banned_at     = case when _banned then now() end,
         banned_reason = case when _banned then _reason end
   where id = _user_id;

  if _banned then
    update public.runner_status set status = 'offline', last_seen_at = now()
     where user_id = _user_id and status in ('online', 'break');
    update public.runner_offers set status = 'expired', responded_at = now()
     where runner_id = _user_id and status = 'pending';
  end if;

  select to_jsonb(x) into v_row from public.admin_users_roles x where x.user_id = _user_id;
  perform public.admin__audit(case when _banned then 'user_banned' else 'user_unbanned' end, 'user', _user_id,
                              v_before, v_row || jsonb_build_object('reason', _reason));
  return v_row;
end;
$$;

create or replace function public.admin_grant_role(_user_id uuid, _role public.app_role)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_after  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = _user_id) then raise exception 'user_not_found' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_users_roles x where x.user_id = _user_id;

  insert into public.user_roles (user_id, role) values (_user_id, _role) on conflict do nothing;
  if _role = 'runner' then
    insert into public.runners (user_id) values (_user_id) on conflict do nothing;
    insert into public.runner_status (user_id, status) values (_user_id, 'offline') on conflict do nothing;
  end if;

  select to_jsonb(x) into v_after from public.admin_users_roles x where x.user_id = _user_id;
  perform public.admin__audit('role_granted', 'user', _user_id, v_before, v_after || jsonb_build_object('role', _role));
end;
$$;

create or replace function public.admin_revoke_role(_user_id uuid, _role public.app_role)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_after  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _role = 'admin' and _user_id = auth.uid() then raise exception 'cannot_revoke_own_admin' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.admin_users_roles x where x.user_id = _user_id;
  if v_before is null then raise exception 'user_not_found' using errcode = 'P0001'; end if;

  delete from public.user_roles where user_id = _user_id and role = _role;

  select to_jsonb(x) into v_after from public.admin_users_roles x where x.user_id = _user_id;
  perform public.admin__audit('role_revoked', 'user', _user_id, v_before, v_after || jsonb_build_object('role', _role));
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Money (Ngozi)
-- ----------------------------------------------------------------------------

create or replace function public.admin_approve_payout(_payout_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_payout public.payouts%rowtype;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_payout from public.payouts where id = _payout_id for update;
  if not found then raise exception 'payout_not_found' using errcode = 'P0001'; end if;
  if v_payout.status not in ('pending', 'failed') then raise exception 'wrong_state' using errcode = 'P0001'; end if;

  update public.payouts
     set status = 'processing', processed_at = now(), failure_reason = null
   where id = _payout_id;

  select to_jsonb(x) into v_row from public.admin_payouts x where x.id = _payout_id;
  perform public.admin__audit('payout.approved', 'payout', _payout_id, to_jsonb(v_payout), v_row);
  return v_row;
end;
$$;

create or replace function public.admin_approve_payouts(_payout_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id       uuid;
  v_approved int := 0;
  v_skipped  int := 0;
  v_ids      uuid[] := '{}';
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  foreach v_id in array coalesce(_payout_ids, '{}'::uuid[]) loop
    if exists (select 1 from public.payouts where id = v_id and status in ('pending', 'failed')) then
      perform public.admin_approve_payout(v_id);
      v_approved := v_approved + 1;
      v_ids := v_ids || v_id;
    else
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  return jsonb_build_object('approved', v_approved, 'skipped', v_skipped, 'ids', to_jsonb(v_ids));
end;
$$;

create or replace function public.admin_mark_payout(
  _payout_id    uuid,
  _status       public.payout_status,
  _external_ref text default null,
  _note         text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_payout public.payouts%rowtype;
  v_debit  public.wallet_transactions%rowtype;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_payout from public.payouts where id = _payout_id for update;
  if not found then raise exception 'payout_not_found' using errcode = 'P0001'; end if;
  if v_payout.status in ('paid', 'cancelled') then raise exception 'payout_terminal' using errcode = 'P0001'; end if;
  if _status = 'pending' then raise exception 'bad_status' using errcode = 'P0001'; end if;

  if _status = 'processing' then
    update public.payouts
       set status = 'processing',
           processed_at = coalesce(processed_at, now()),
           failure_reason = _note,
           external_ref = coalesce(_external_ref, external_ref)
     where id = _payout_id;
  elsif _status = 'paid' then
    update public.payouts
       set status = 'paid',
           paid_at = now(),
           processed_at = coalesce(processed_at, now()),
           failure_reason = null,
           external_ref = coalesce(_external_ref, external_ref)
     where id = _payout_id;
  else -- failed / cancelled: release the reserved funds
    update public.payouts
       set status = _status,
           failure_reason = _note,
           processed_at = coalesce(processed_at, now()),
           external_ref = coalesce(_external_ref, external_ref)
     where id = _payout_id;

    select * into v_debit from public.wallet_transactions
     where related_payout_id = _payout_id and direction = '-' and status <> 'reversed'
     order by created_at desc limit 1;
    if found then
      update public.wallet_transactions set status = 'reversed' where id = v_debit.id;
      insert into public.wallet_transactions
        (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
      values
        (v_debit.wallet_id, 'payout', '+', 'completed', v_debit.amount_kobo, 0, _payout_id, 'payout reversed', auth.uid(),
         'payout-reversal:' || v_debit.id::text);
    end if;
  end if;

  select to_jsonb(x) into v_row from public.admin_payouts x where x.id = _payout_id;
  perform public.admin__audit('payout.marked_' || _status::text, 'payout', _payout_id, to_jsonb(v_payout),
                              v_row || jsonb_build_object('note', _note));
  return v_row;
end;
$$;

create or replace function public.admin_issue_refund(_order_id uuid, _amount_kobo bigint, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order   public.orders%rowtype;
  v_already bigint;
  v_tx      jsonb;
  v_row     jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _amount_kobo is null or _amount_kobo <= 0 then raise exception 'amount_required' using errcode = 'P0001'; end if;
  if _reason is null or length(trim(_reason)) = 0 then raise exception 'reason_required' using errcode = 'P0001'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;

  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed';

  if _amount_kobo + v_already > v_order.total_kobo then
    raise exception 'Refund exceeds the remaining refundable amount'
      using errcode = 'P0001', detail = (v_order.total_kobo - v_already)::text;
  end if;

  v_tx := public.admin__refund_to_wallet(_order_id, _amount_kobo, _reason, jsonb_build_object('kind', 'manual'));

  select to_jsonb(x) into v_row from public.admin_refunds x where x.id = (v_tx ->> 'id')::uuid;
  perform public.admin__audit('refund.issued', 'order', _order_id, null, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_reconcile_wallet(_wallet_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rec  record;
  v_run  uuid;
  v_now  timestamptz := now();
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select x.wallet_id, x.balance_kobo, x.computed_kobo, x.drift_kobo
    into v_rec
  from public.admin_wallet_recon x where x.wallet_id = _wallet_id;
  if not found then raise exception 'wallet_not_found' using errcode = 'P0001'; end if;

  insert into public.wallet_recon_runs (ran_at, ran_by, scope, wallets_checked, wallets_with_drift, total_abs_drift_kobo)
  values (v_now, auth.uid(), 'wallet', 1, case when v_rec.drift_kobo <> 0 then 1 else 0 end, abs(v_rec.drift_kobo))
  returning id into v_run;

  insert into public.wallet_recon_results (run_id, wallet_id, balance_kobo, computed_kobo, drift_kobo, checked_at)
  values (v_run, _wallet_id, v_rec.balance_kobo, v_rec.computed_kobo, v_rec.drift_kobo, v_now);

  perform public.admin__audit('wallet.reconciled', 'wallet', _wallet_id, null,
                              jsonb_build_object('run_id', v_run, 'balance_kobo', v_rec.balance_kobo,
                                                 'computed_kobo', v_rec.computed_kobo, 'drift_kobo', v_rec.drift_kobo));

  return jsonb_build_object('wallet_id', _wallet_id, 'balance_kobo', v_rec.balance_kobo,
                            'computed_kobo', v_rec.computed_kobo, 'drift_kobo', v_rec.drift_kobo, 'checked_at', v_now);
end;
$$;

create or replace function public.admin_wallet_recon_run()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_run  uuid;
  v_now  timestamptz := now();
  v_out  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  insert into public.wallet_recon_runs (ran_at, ran_by, scope, wallets_checked, wallets_with_drift, total_abs_drift_kobo)
  select v_now, auth.uid(), 'all', count(*), count(*) filter (where x.has_drift), coalesce(sum(abs(x.drift_kobo)), 0)
  from public.admin_wallet_recon x
  returning id into v_run;

  insert into public.wallet_recon_results (run_id, wallet_id, balance_kobo, computed_kobo, drift_kobo, checked_at)
  select v_run, x.wallet_id, x.balance_kobo, x.computed_kobo, x.drift_kobo, v_now
  from public.admin_wallet_recon x;

  select jsonb_build_object('run_id', r.id, 'ran_at', r.ran_at, 'wallets_checked', r.wallets_checked,
                            'wallets_with_drift', r.wallets_with_drift, 'total_abs_drift_kobo', r.total_abs_drift_kobo)
    into v_out
  from public.wallet_recon_runs r where r.id = v_run;

  perform public.admin__audit('wallet_recon.run', 'wallet_recon_run', v_run, null, v_out);
  return v_out;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Growth & platform (Chidi)
-- ----------------------------------------------------------------------------

create or replace function public.admin_upsert_announcement(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id       uuid := (_payload ->> 'id')::uuid;
  v_audience public.app_role[];
  v_before   jsonb;
  v_row      jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if _payload ? 'audience' then
    select array_agg(t.x::public.app_role) into v_audience from jsonb_array_elements_text(_payload -> 'audience') as t(x);
    if v_audience is null or cardinality(v_audience) = 0 then
      raise exception 'Pick at least one audience' using errcode = 'P0001';
    end if;
  end if;
  if _payload ? 'title' and length(trim(coalesce(_payload ->> 'title', ''))) not between 1 and 120 then
    raise exception 'Title must be between 1 and 120 characters' using errcode = 'P0001';
  end if;
  if _payload ? 'body_md' and length(coalesce(_payload ->> 'body_md', '')) > 5000 then
    raise exception 'Body must be 5000 characters or fewer' using errcode = 'P0001';
  end if;

  if v_id is null then
    if not (_payload ? 'title') or not (_payload ? 'body_md') then
      raise exception 'Title and body are required' using errcode = 'P0001';
    end if;
    insert into public.announcements (title, body_md, audience, starts_at, ends_at, is_active, created_by, updated_by)
    values (
      trim(_payload ->> 'title'),
      _payload ->> 'body_md',
      coalesce(v_audience, '{customer}'::public.app_role[]),
      coalesce((_payload ->> 'starts_at')::timestamptz, now()),
      (_payload ->> 'ends_at')::timestamptz,
      coalesce((_payload ->> 'is_active')::boolean, true),
      auth.uid(), auth.uid())
    returning id into v_id;
  else
    select to_jsonb(x) into v_before from public.admin_announcements x where x.id = v_id;
    if v_before is null then raise exception 'Announcement not found' using errcode = 'P0001'; end if;
    update public.announcements a
       set title     = case when _payload ? 'title'     then trim(_payload ->> 'title')                 else a.title end,
           body_md   = case when _payload ? 'body_md'   then _payload ->> 'body_md'                     else a.body_md end,
           audience  = case when _payload ? 'audience'  then v_audience                                 else a.audience end,
           starts_at = case when _payload ? 'starts_at' then (_payload ->> 'starts_at')::timestamptz    else a.starts_at end,
           ends_at   = case when _payload ? 'ends_at'   then (_payload ->> 'ends_at')::timestamptz      else a.ends_at end,
           is_active = case when _payload ? 'is_active' then (_payload ->> 'is_active')::boolean        else a.is_active end,
           updated_by = auth.uid()
     where a.id = v_id;
  end if;

  select to_jsonb(x) into v_row from public.admin_announcements x where x.id = v_id;
  perform public.admin__audit(case when v_before is null then 'announcement_created' else 'announcement_updated' end,
                              'announcement', v_id, v_before, v_row);
  return v_row;
exception
  when check_violation then
    raise exception 'End time must be after the start time' using errcode = 'P0001';
end;
$$;

create or replace function public.admin_set_announcement_active(_id uuid, _active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_announcements x where x.id = _id;
  if v_before is null then raise exception 'Announcement not found' using errcode = 'P0001'; end if;

  update public.announcements set is_active = _active, updated_by = auth.uid() where id = _id;

  select to_jsonb(x) into v_row from public.admin_announcements x where x.id = _id;
  perform public.admin__audit(case when _active then 'announcement_activated' else 'announcement_deactivated' end,
                              'announcement', _id, v_before, v_row);
  return v_row;
end;
$$;

create or replace function public.admin_delete_announcement(_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_announcements x where x.id = _id;
  if v_before is null then raise exception 'Announcement not found' using errcode = 'P0001'; end if;

  delete from public.announcements where id = _id;
  perform public.admin__audit('announcement_deleted', 'announcement', _id, v_before, null);
end;
$$;

create or replace function public.admin_flag_referral(_id uuid, _flag text, _note text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _flag not in ('sequential_phone', 'same_phone', 'rapid_chain', 'invitee_cancelled_first_order',
                   'circular_referral', 'same_device', 'same_ip', 'self_referral', 'other') then
    raise exception 'unknown_flag' using errcode = 'P0001';
  end if;

  select to_jsonb(x) into v_before from public.admin_referrals x where x.id = _id;
  if v_before is null then raise exception 'referral_not_found' using errcode = 'P0001'; end if;

  update public.referrals r
     set fraud_signals = case when _flag = any (r.fraud_signals) then r.fraud_signals else r.fraud_signals || _flag end,
         status        = 'fraud_flagged',
         admin_note    = _note,
         flagged_by    = auth.uid(),
         flagged_at    = now()
   where r.id = _id;

  select to_jsonb(x) into v_row from public.admin_referrals x where x.id = _id;
  perform public.admin__audit('referral_flagged', 'referral', _id, v_before, v_row || jsonb_build_object('flag', _flag, 'note', _note));
  return v_row;
end;
$$;

create or replace function public.admin_clear_referral_flags(_id uuid, _note text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_referrals x where x.id = _id;
  if v_before is null then raise exception 'referral_not_found' using errcode = 'P0001'; end if;

  update public.referrals r
     set fraud_signals = '{}',
         status        = case when r.rewarded_at is not null then 'credited'::public.referral_status else 'pending'::public.referral_status end,
         admin_note    = _note
   where r.id = _id;

  select to_jsonb(x) into v_row from public.admin_referrals x where x.id = _id;
  perform public.admin__audit('referral_flags_cleared', 'referral', _id, v_before, v_row || jsonb_build_object('note', _note));
  return v_row;
end;
$$;

create or replace function public.admin_void_referral_reward(_id uuid, _reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ref    public.referrals%rowtype;
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_ref from public.referrals where id = _id for update;
  if not found then raise exception 'referral_not_found' using errcode = 'P0001'; end if;
  if v_ref.rewarded_at is not null then
    raise exception 'Reward was already paid on %. Adjust the wallet instead.', to_char(v_ref.rewarded_at, 'DD Mon YYYY')
      using errcode = 'P0001';
  end if;

  select to_jsonb(x) into v_before from public.admin_referrals x where x.id = _id;

  update public.referrals set status = 'ineligible', admin_note = _reason where id = _id;

  select to_jsonb(x) into v_row from public.admin_referrals x where x.id = _id;
  perform public.admin__audit('referral_reward_voided', 'referral', _id, v_before, v_row || jsonb_build_object('reason', _reason));
  return v_row;
end;
$$;

create or replace function public.admin_resend_notification(_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_src  public.notification_log%rowtype;
  v_new  uuid;
  v_row  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_src from public.notification_log where id = _id;
  if not found then raise exception 'notification_not_found' using errcode = 'P0001'; end if;

  insert into public.notification_log (user_id, channel, template_key, payload, destination, related_order_id, status)
  values (v_src.user_id, v_src.channel, v_src.template_key,
          coalesce(v_src.payload, '{}'::jsonb) || jsonb_build_object('resent_from', _id, 'resent_by', auth.uid()),
          v_src.destination, v_src.related_order_id, 'pending')
  returning id into v_new;

  select to_jsonb(x) into v_row from public.admin_notifications x where x.id = v_new;
  perform public.admin__audit('notification_resent', 'notification', v_new, jsonb_build_object('source_id', _id), v_row);
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Settings (Ifeoma)
-- ----------------------------------------------------------------------------

create or replace function public.admin_update_setting(_key text, _value jsonb, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_setting    public.admin_settings%rowtype;
  v_pending_id uuid;
  v_updated_at timestamptz;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _key ~* '(key|secret|token|password|smtp)' then raise exception 'secret_shaped_key' using errcode = 'P0001'; end if;
  if _value is null then raise exception 'value_required' using errcode = 'P0001'; end if;

  select * into v_setting from public.admin_settings where key = _key for update;
  if not found then raise exception 'setting_not_found' using errcode = 'P0001'; end if;

  if v_setting.value is not distinct from _value then
    return jsonb_build_object('status', 'unchanged', 'key', _key, 'value', v_setting.value);
  end if;

  if v_setting.requires_dual_approval then
    if exists (select 1 from public.admin_settings_pending where key = _key and status = 'pending') then
      raise exception 'pending_exists' using errcode = 'P0001';
    end if;
    insert into public.admin_settings_pending (key, current_value, proposed_value, note, proposed_by)
    values (_key, v_setting.value, _value, _note, auth.uid())
    returning id into v_pending_id;
    perform public.admin__audit('setting_change_proposed', 'admin_settings_pending', v_pending_id,
                                jsonb_build_object('key', _key, 'value', v_setting.value),
                                jsonb_build_object('key', _key, 'value', _value, 'note', _note));
    return jsonb_build_object('status', 'pending', 'pending_id', v_pending_id, 'key', _key,
                              'current_value', v_setting.value, 'proposed_value', _value);
  end if;

  update public.admin_settings
     set value = _value, updated_by = auth.uid()
   where key = _key
   returning updated_at into v_updated_at;

  perform public.admin__audit('setting_updated', 'admin_settings', null,
                              jsonb_build_object('key', _key, 'value', v_setting.value),
                              jsonb_build_object('key', _key, 'value', _value, 'note', _note));
  return jsonb_build_object('status', 'applied', 'key', _key, 'value', _value, 'updated_at', v_updated_at);
end;
$$;

create or replace function public.admin_approve_setting(_pending_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_p public.admin_settings_pending%rowtype;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_p from public.admin_settings_pending where id = _pending_id for update;
  if not found or v_p.status <> 'pending' then raise exception 'pending_not_found' using errcode = 'P0001'; end if;
  if v_p.proposed_by = auth.uid() then raise exception 'self_approval' using errcode = 'P0001'; end if;

  update public.admin_settings
     set value = v_p.proposed_value, updated_by = auth.uid()
   where key = v_p.key;

  update public.admin_settings_pending
     set status = 'approved', resolved_by = auth.uid(), resolved_at = now()
   where id = _pending_id;

  -- mirror feature flags so the rollout layer never diverges
  if v_p.key like 'features.%' and jsonb_typeof(v_p.proposed_value) = 'boolean' then
    insert into public.feature_flags (key, enabled, updated_by)
    values (v_p.key, (v_p.proposed_value)::boolean, auth.uid())
    on conflict (key) do update set enabled = excluded.enabled, updated_by = excluded.updated_by;
  end if;

  perform public.admin__audit('setting_change_approved', 'admin_settings_pending', _pending_id,
                              jsonb_build_object('key', v_p.key, 'value', v_p.current_value),
                              jsonb_build_object('key', v_p.key, 'value', v_p.proposed_value, 'proposed_by', v_p.proposed_by));
  return jsonb_build_object('status', 'applied', 'pending_id', _pending_id, 'key', v_p.key, 'value', v_p.proposed_value);
end;
$$;

create or replace function public.admin_reject_setting(_pending_id uuid, _note text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_p public.admin_settings_pending%rowtype;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_p from public.admin_settings_pending where id = _pending_id for update;
  if not found or v_p.status <> 'pending' then raise exception 'pending_not_found' using errcode = 'P0001'; end if;

  update public.admin_settings_pending
     set status = 'rejected', resolved_by = auth.uid(), resolved_at = now(), resolution_note = _note
   where id = _pending_id;

  perform public.admin__audit('setting_change_rejected', 'admin_settings_pending', _pending_id,
                              jsonb_build_object('key', v_p.key, 'value', v_p.proposed_value),
                              jsonb_build_object('key', v_p.key, 'note', _note));
  return jsonb_build_object('status', 'rejected', 'pending_id', _pending_id, 'key', v_p.key);
end;
$$;

create or replace function public.admin_set_feature_flag(_key text, _enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_result jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if _key not like 'features.%' or not exists (select 1 from public.admin_settings where key = _key) then
    raise exception 'not_a_feature_flag' using errcode = 'P0001';
  end if;

  v_result := public.admin_update_setting(_key, to_jsonb(_enabled), null);

  if v_result ->> 'status' in ('applied', 'unchanged') then
    insert into public.feature_flags (key, enabled, updated_by)
    values (_key, _enabled, auth.uid())
    on conflict (key) do update set enabled = excluded.enabled, updated_by = excluded.updated_by;
  end if;

  perform public.admin__audit('feature_flag_set', 'feature_flag', null,
                              jsonb_build_object('key', _key),
                              jsonb_build_object('key', _key, 'enabled', _enabled, 'status', v_result ->> 'status'));
  return v_result;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Grants: admin RPCs callable by authenticated only; internal helpers by
--    nobody through the API.
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'admin\_%'
      and p.proname not in ('admin_settings_public')   -- (view, not a function; defensive)
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'admin\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;
