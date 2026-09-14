-- A customer can say the order was wrong, with a photo.
-- ============================================================================
-- Care build, contract §4 and the `disputes.window_hours` half of §6.
--
-- `admin_mark_disputed` and `admin_resolve_dispute` have existed since
-- `20260907000002`, and a rider has been able to open a dispute from their side
-- since `runner_report_problem`. The customer -- the only party who can see
-- that the food is cold, the change is short or the bag is missing an item --
-- had no way to say so. This is that way.
--
-- THE BUCKET IS NEW. Contract §4 names `order-media` and says the runner's
-- proof photos live there; they do not. There are four buckets -- `vendor-media`,
-- `vendor-kyc`, `runner-media`, `runner-kyc` -- and delivery proof goes to
-- `runner-media` under `<runner_id>/`, owned by the rider. A dispute photo
-- cannot live there: the folder rule is "the first segment is your own user
-- id", the customer is not the rider, and widening `runner_owns_folder` to let
-- customers write into a rider's folder would be a far worse change than one
-- new bucket. So `order-media` is created here, private, with the path shape
-- the contract asks for.
--
-- THE FOLDER RULE, IN THE SAME SHAPE AS THE RIDER'S. `runner_owns_folder`
-- reads the first path segment as a uuid and compares it to `auth.uid()`.
-- `order__owns_dispute_folder` reads `disputes/<order_id>/...` and asks whether
-- the caller is that order's customer. Same trick, same failure mode
-- (a malformed path is `false`, never an error), same `security definer`
-- so the policy can see `public.orders` without the caller needing to.
--
-- NO MONEY MOVES, AND NEITHER CHECK RUNS. `admin_resolve_dispute` is where
-- money moves and it is untouched. `order__price_check` would assert a price
-- nothing changed; `order_settlement_check` would answer `{"skipped": true}`,
-- because the order's status is `disputed` by the time it could be called, and
-- calling it before the update would block a customer from complaining about an
-- order whose settlement was already wrong -- which is precisely the order most
-- worth complaining about.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. How long a customer has (contract §6)
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('disputes.window_hours', '48'::jsonb,
   'How many hours after delivery a customer may still open a dispute', true)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. The bucket and who may write into it
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-media', 'order-media', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.order__owns_dispute_folder(_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_parts text[] := storage.foldername(_name);
  v_order uuid;
begin
  if auth.uid() is null then return false; end if;
  if v_parts is null or array_length(v_parts, 1) < 2 then return false; end if;
  if v_parts[1] <> 'disputes' then return false; end if;
  begin
    v_order := v_parts[2]::uuid;
  exception when others then
    return false;
  end;
  return exists (select 1 from public.orders o
                  where o.id = v_order and o.customer_id = auth.uid());
end;
$fn$;

comment on function public.order__owns_dispute_folder(text) is
  'True when `_name` is `disputes/<order_id>/...` for an order the caller is the customer of. The storage policy for dispute photos on the order-media bucket; same shape as runner_owns_folder, and a malformed path is false rather than an error.';

revoke all on function public.order__owns_dispute_folder(text) from public, anon;
-- `authenticated` MUST keep execute: a storage RLS policy is evaluated as the
-- caller, so a revoke here would make every upload fail with a permission error
-- on the function rather than a clean policy refusal. The function is
-- self-gated -- it answers only about the caller's own orders and returns a
-- boolean -- which is the sanctioned shape for this
-- (`scripts/qa/internal-function-grants.sql`, "an admin- or self-gated
-- security definer wrapper is DELIBERATELY granted").
grant execute on function public.order__owns_dispute_folder(text) to authenticated, service_role;

drop policy if exists "order-media dispute insert" on storage.objects;
create policy "order-media dispute insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'order-media' and public.order__owns_dispute_folder(name));

drop policy if exists "order-media dispute read" on storage.objects;
create policy "order-media dispute read" on storage.objects
  for select to authenticated
  using (bucket_id = 'order-media' and public.order__owns_dispute_folder(name));

drop policy if exists "order-media admin all" on storage.objects;
create policy "order-media admin all" on storage.objects
  for all to authenticated
  using (bucket_id = 'order-media' and public.has_role((select auth.uid()), 'admin'))
  with check (bucket_id = 'order-media' and public.has_role((select auth.uid()), 'admin'));

-- ----------------------------------------------------------------------------
-- 3. customer_dispute_order (contract §4)
-- ----------------------------------------------------------------------------

create or replace function public.customer_dispute_order(
  _order_id   uuid,
  _reason     text,
  _details    text,
  _photo_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_uid     uuid := auth.uid();
  v_o       public.orders%rowtype;
  v_details text := trim(coalesce(_details, ''));
  v_photo   text := nullif(trim(coalesce(_photo_path, '')), '');
  v_hours   numeric;
  v_age     numeric;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if _reason is null or _reason not in ('not_received', 'wrong_items', 'missing_items',
                                        'damaged', 'overcharged', 'rider_conduct', 'other') then
    raise exception 'bad_reason' using errcode = 'P0001',
      detail = coalesce(_reason, 'null'),
      hint = 'Pick one of the reasons on the form.';
  end if;

  if length(v_details) < 10 then
    raise exception 'details_too_short' using errcode = 'P0001', detail = '10',
      hint = 'Tell us a little more -- at least ten characters -- so support can act on it.';
  end if;
  if length(v_details) > 1000 then
    raise exception 'details_too_long' using errcode = 'P0001', detail = '1000',
      hint = 'Keep it under a thousand characters. The essentials are enough.';
  end if;

  if v_photo is not null and v_photo not like 'disputes/' || _order_id::text || '/%' then
    raise exception 'bad_photo_path' using errcode = 'P0001', detail = v_photo,
      hint = 'The photo must be uploaded against this order.';
  end if;

  perform pg_advisory_xact_lock(hashtext('customer_dispute_order'), hashtext(_order_id::text));

  select * into v_o from public.orders where id = _order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;
  if v_o.customer_id <> v_uid then
    raise exception 'not_your_order' using errcode = 'P0001',
      hint = 'This order belongs to somebody else.';
  end if;

  -- Before the status check, not after: a second dispute arrives on an order
  -- whose status is already `disputed`, and `not_delivered` would be a
  -- confusing and technically true answer to it.
  if v_o.status = 'disputed'
     or exists (select 1 from public.order_events e
                 where e.order_id = _order_id and e.type = 'disputed') then
    raise exception 'already_disputed' using errcode = 'P0001',
      hint = 'This order is already with support. They will come back to you.';
  end if;

  if v_o.status <> 'delivered' then
    raise exception 'not_delivered' using errcode = 'P0001', detail = v_o.status::text,
      hint = 'You can raise a problem once the order has arrived. Before that, you can cancel it or contact support.';
  end if;

  v_hours := public.pricing__setting_num('disputes.window_hours', 48);
  v_age := extract(epoch from (now() - coalesce(v_o.delivered_at, v_o.updated_at, v_o.created_at))) / 3600.0;
  if v_age > v_hours then
    raise exception 'dispute_window_closed' using errcode = 'P0001',
      detail = v_hours::text,
      hint = 'Problems can be raised within ' || trim(to_char(v_hours, 'FM999990.9')) ||
             ' hours of delivery. Contact support if it is still unresolved.';
  end if;

  update public.orders set status = 'disputed' where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'disputed', v_uid,
          jsonb_build_object('reason', _reason, 'details', v_details,
                             'photo_path', v_photo, 'opened_by', 'customer',
                             'previous_status', v_o.status));

  perform public.order__audit('order.disputed', 'order', _order_id,
    jsonb_build_object('ref', v_o.ref, 'reason', _reason, 'details', v_details,
                       'photo_path', v_photo, 'opened_by', 'customer',
                       'previous_status', v_o.status,
                       'hours_after_delivery', round(v_age, 2)));

  -- Neutral on purpose. A dispute is a review, not an accusation, and the rider
  -- is often not the reason for it.
  if v_o.runner_id is not null then
    perform public.runner__notify(v_o.runner_id, 'order_disputed',
      'Order ' || v_o.ref || ' is under review',
      'Errand support is looking into this delivery. Nothing is needed from you yet.',
      _order_id, jsonb_build_object('order_ref', v_o.ref, 'by', 'customer'), false);
  end if;

  return jsonb_build_object(
    'order_id', _order_id,
    'ref',      v_o.ref,
    'status',   'disputed'
  );
end;
$fn$;

comment on function public.customer_dispute_order(uuid, text, text, text) is
  'Raise a problem with one of your own delivered orders, within `disputes.window_hours` of delivery, with a reason, 10-1000 characters of detail and an optional photo at disputes/<order_id>/<uuid>.jpg in the order-media bucket. Moves the order to `disputed` so it lands in the admin dispute queue; moves no money -- admin_resolve_dispute does that. Codes: not_authenticated, order_not_found, not_your_order, already_disputed, not_delivered, dispute_window_closed, bad_reason, details_too_short, details_too_long, bad_photo_path. Audits order.disputed.';

revoke all on function public.customer_dispute_order(uuid, text, text, text) from public, anon;
grant execute on function public.customer_dispute_order(uuid, text, text, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Prove the shape of the thing on the way past
-- ----------------------------------------------------------------------------
-- Access is proved as a real customer through the REST API in
-- `scripts/qa/care-check.mjs`; a superuser dry run cannot see a policy at all.
-- What can be asserted here is that the pieces exist and agree with each other.

do $sanity$
declare
  v_pol int;
begin
  if not exists (select 1 from storage.buckets where id = 'order-media') then
    raise exception 'order-media bucket missing';
  end if;

  select count(*) into v_pol from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname in ('order-media dispute insert', 'order-media dispute read', 'order-media admin all');
  if v_pol <> 3 then
    raise exception 'expected 3 order-media policies, found %', v_pol;
  end if;

  if public.pricing__setting_num('disputes.window_hours', -1) <= 0 then
    raise exception 'disputes.window_hours is not readable as a number';
  end if;

  raise notice 'order-media bucket, 3 policies, dispute window % hours',
    public.pricing__setting_num('disputes.window_hours', 48);
end $sanity$;
