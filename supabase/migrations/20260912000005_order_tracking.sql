-- Order tracking — what the customer sees after they have paid (Somto)
-- ============================================================================
-- checkout-build §03-TASKS/somto.md. Three things live here:
--
--   1. Two party cards (`order_vendor_card`, `order_runner_card`). The customer
--      cannot read `profiles`, `runners` or a non-open `vendors` row — RLS on
--      all three is self-only or open-only — so a tracking page built on plain
--      joins renders a nameless rider and, on a suspended vendor, a nameless
--      shop. `order_party` (20260908000002) already solved exactly this for the
--      vendor app and says in its own header that it is reusable here; these
--      two follow its shape and its gate, and add the fields a customer needs
--      that a vendor did not (the rider's rating and trip count, the shop's
--      logo and slug).
--
--   2. Two views, `customer_orders` and `customer_order_detail`, both
--      `security_invoker` and both filtered to `customer_id = auth.uid()`.
--      They carry the money exactly as it was charged — subtotal, delivery,
--      service fee, tip, total — because a figure someone has to reach with a
--      calculator is a figure they stop believing.
--
--   3. Two mutations: `customer_rate_order` and `customer_tip_order`.
--
-- WHAT IS NOT HERE, DELIBERATELY
--
-- No new status transition. Everything from `vendor_pending` onward already
-- works and this slice only renders it. No polling helper either: `orders` and
-- `order_events` are both already in the `supabase_realtime` publication
-- (20260907000001 §13), and `orders_customer_read` / `order_events_visible`
-- scope a filtered subscription to the customer's own rows, so the page is
-- pushed rather than polled and costs a customer on 3G nothing to watch.
--
-- THE TIP, AND WHY IT MOVES THREE THINGS AT ONCE
--
-- `runner_confirm_delivery` credits the rider `orders.tip_kobo` at delivery and
-- `settle__components` then counts that wallet row against `orders.total_kobo`.
-- So a tip added afterwards that wrote only a `tips` row and a wallet credit
-- would make `order_settlement_check` raise `settlement_imbalance` on an order
-- that was correct a minute earlier. `customer_tip_order` therefore moves the
-- rider's wallet, `orders.tip_kobo` and `orders.total_kobo` by the same amount
-- in one transaction, debits the customer's wallet for it, and calls
-- `order__price_check` and `order_settlement_check` last — inside the
-- transaction, unwrapped. Both invariants hold afterwards by construction
-- rather than by luck.
--
-- The seed's convention is kept: all 72 `tips` rows equal their order's
-- `tip_kobo` exactly, so the row and the money stay one fact, not two.
--
-- 100% of a tip reaches the rider, and that is structural rather than a
-- promise. No `platform_ledger` row is written for it; `settle__runner_commission`
-- is handed a fee and cannot see `tip_kobo` at all (20260911000003:19); and
-- `runner__auto_apply_debt` exits on its first line for a `tip` row, so even a
-- rider who owes Errand money keeps the whole of it. The screen says so because
-- the database makes it true.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Settings
-- ----------------------------------------------------------------------------
-- Both public: the tip sheet needs them before it can draw itself, and a
-- hard-coded naira figure in a React component is a policy an operator cannot
-- reach. `orders.max_tip_kobo` is a fat-finger guard, not a rule about
-- generosity — ₦20,000 on a ₦3,000 plate of rice is a typo far more often than
-- it is a gift, and the RPC enforces it server-side regardless of the client.

insert into public.admin_settings (key, value, description, is_public) values
  ('orders.tip_presets_kobo', '[10000, 20000, 50000]'::jsonb,
   'The tip amounts offered on a delivered order, in kobo, lowest first. Ships as the three the rating mockup draws — ₦100, ₦200, ₦500. 100% of every tip reaches the rider; settlement cannot take a cut of one. A customer can always type their own amount instead.',
   true),
  ('orders.max_tip_kobo', '2000000'::jsonb,
   'The largest tip a customer can add to one order, in kobo. A fat-finger guard rather than a limit on generosity: ₦20,000 on a ₦3,000 order is a mistyped amount far more often than a gift. Enforced by customer_tip_order, not only by the form.',
   true)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. The party cards
-- ----------------------------------------------------------------------------
-- Same gate as `order_party`: `order__caller_is_party` returns nothing unless
-- the caller is the order's customer, its rider, its vendor's owner or an
-- admin. Anybody else gets no row rather than an error, which is the right
-- answer to "tell me about an order that is not yours".

create or replace function public.order_vendor_card(_order_id uuid)
returns table (
  vendor_id     uuid,
  name          text,
  slug          text,
  category      public.vendor_category,
  logo_url      text,
  phone         text,
  rating_avg    numeric,
  ratings_count int,
  status        public.vendor_status
)
language sql
stable
security definer
set search_path = public
as $$
  select v.id, v.name, v.slug, v.category, v.logo_url, v.phone,
         v.rating_avg, v.ratings_count, v.status
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  where o.id = _order_id
    and public.order__caller_is_party(_order_id);
$$;

comment on function public.order_vendor_card(uuid) is
  'The shop on an order, for the order''s parties. Deliberately ignores vendors.status: vendors_public_read only exposes open stalls, so without this a customer''s own receipt from a shop that has since been suspended or closed loses its name. Returns no row when the caller is not a party.';

revoke all on function public.order_vendor_card(uuid) from public, anon;
grant execute on function public.order_vendor_card(uuid) to authenticated, service_role;

create or replace function public.order_runner_card(_order_id uuid)
returns table (
  user_id      uuid,
  display_name text,
  phone        text,
  vehicle_type public.vehicle_type,
  plate_number text,
  rating_avg   numeric,
  trips_count  int
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name, p.phone, r.vehicle_type, r.plate_number,
         r.rating_avg, r.trips_count
  from public.orders o
  join public.profiles p on p.id = o.runner_id
  left join public.runners r on r.user_id = p.id
  where o.id = _order_id
    and public.order__caller_is_party(_order_id);
$$;

comment on function public.order_runner_card(uuid) is
  'The rider on an order, for the order''s parties: what order_party returns plus the rating and trip count a customer is shown before they hand over their address. Returns no row when the caller is not a party, or before a rider is assigned.';

revoke all on function public.order_runner_card(uuid) from public, anon;
grant execute on function public.order_runner_card(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. customer_orders — the list
-- ----------------------------------------------------------------------------
-- `stage` collapses fourteen statuses into the seven things a customer can
-- usefully be told, and it is computed here rather than in TypeScript so the
-- list, the detail page and anything built on this later cannot disagree.
--
-- `created` is its own stage and is NOT called placed. It means the money has
-- not settled, the order is invisible to the vendor (vendor_orders_queue ends
-- `where o.status <> 'created'`), and presenting it as though a kitchen has it
-- would be a lie the customer finds out about when nothing arrives.

create or replace view public.customer_orders
with (security_invoker = true) as
  select
    o.id,
    o.ref,
    o.type,
    o.status,
    case
      when o.status = 'created'                                               then 'awaiting_payment'
      when o.status = 'vendor_pending'                                        then 'placed'
      when o.status in ('vendor_accepted', 'preparing')                       then 'preparing'
      when o.status in ('ready_for_pickup', 'runner_offered')                 then 'finding_rider'
      when o.status in ('runner_accepted', 'picked_up', 'en_route')           then 'delivering'
      when o.status = 'delivered'                                             then 'delivered'
      when o.status = 'disputed'                                              then 'disputed'
      when o.status = 'failed_no_runner'                                      then 'no_rider'
      else 'cancelled'
    end                                       as stage,
    o.currency,
    o.vendor_id,
    vc.name                                   as vendor_name,
    vc.slug                                   as vendor_slug,
    vc.category                               as vendor_category,
    vc.logo_url                               as vendor_logo_url,
    o.runner_id,
    coalesce(it.items_count, 0)::int          as items_count,
    coalesce(it.units_count, 0)::int          as units_count,
    it.items_summary,
    -- The money, exactly as charged. Five figures that add up in front of the
    -- customer; nothing derived in a component.
    o.subtotal_kobo,
    o.delivery_fee_kobo,
    o.service_fee_kobo,
    o.tip_kobo,
    o.total_kobo,
    coalesce(pm.refunded_kobo, 0)::bigint     as refunded_kobo,
    o.dropoff_label,
    concat_ws(', ', o.dropoff_address_line1, o.dropoff_address_line2) as dropoff_address,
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
    (o.status not in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor',
                      'cancelled_by_admin', 'failed_no_runner', 'disputed'))  as is_active,
    le.type                                   as last_event_type,
    le.created_at                             as last_event_at,
    mine.stars                                as my_runner_stars,
    (o.status = 'delivered' and o.runner_id is not null and mine.stars is null) as can_rate,
    (o.status = 'delivered' and o.runner_id is not null
       and coalesce(o.tip_kobo, 0) = 0 and tp.id is null)                     as can_tip
  from public.orders o
  left join lateral public.order_vendor_card(o.id)     vc on true
  left join lateral public.order_payment_summary(o.id) pm on true
  left join lateral (
    select count(*)               as items_count,
           sum(i.qty)             as units_count,
           string_agg(i.qty::text || '× ' || i.name, ', ' order by i.created_at, i.id) as items_summary
    from public.order_items i where i.order_id = o.id
  ) it on true
  left join lateral (
    select e.type, e.created_at
    from public.order_events e
    where e.order_id = o.id
    order by e.created_at desc, e.id desc
    limit 1
  ) le on true
  left join lateral (
    select r.stars from public.ratings r
    where r.order_id = o.id and r.rater_id = o.customer_id and r.rated_user_id = o.runner_id
    limit 1
  ) mine on true
  left join lateral (
    select t.id from public.tips t
    where t.order_id = o.id and t.from_user_id = o.customer_id
    limit 1
  ) tp on true
  where o.customer_id = (select auth.uid());

comment on view public.customer_orders is
  'The signed-in customer''s own orders, one row each, with the money exactly as charged and a `stage` that collapses fourteen statuses into the seven a customer can act on. security_invoker: orders_customer_read is what scopes it, the where clause only saves the planner the work.';

revoke all on public.customer_orders from anon;
grant select on public.customer_orders to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. customer_order_detail — the tracking page
-- ----------------------------------------------------------------------------
-- The timeline is built from `order_events`, not from timestamps on `orders`,
-- because the events are what actually happened and in what order.
--
-- Two event types are filtered out on purpose. `runner_offered` and
-- `runner_declined` are dispatch's internal conversation: a customer reading
-- "a rider declined your order" three times learns nothing they can act on and
-- something they will worry about, and the honest summary of all of it is the
-- single line the stage already gives them — we are finding you a rider.
-- Admin and the dispatch monitor see every one of them; `dispatch_events` is
-- where that belongs.
--
-- The payload is NOT passed through whole. It carries actor ids and, on
-- `ready_for_pickup`, the pickup code; only the two fields the page renders are
-- lifted out.

create or replace view public.customer_order_detail
with (security_invoker = true) as
  select
    q.*,
    o.notes_for_vendor,
    o.notes_for_runner,
    o.dropoff_address_line1,
    o.dropoff_address_line2,
    ST_Y(o.pickup_location::geometry)   as pickup_lat,
    ST_X(o.pickup_location::geometry)   as pickup_lng,
    ST_Y(o.dropoff_location::geometry)  as dropoff_lat,
    ST_X(o.dropoff_location::geometry)  as dropoff_lng,
    -- The code the vendor reads out to the rider at the counter. Shown only
    -- while it is live; it is meaningless before a rider exists and after the
    -- handover it is just a number from last week.
    case when o.status in ('ready_for_pickup', 'runner_offered', 'runner_accepted')
         then o.pickup_code end         as pickup_code,
    coalesce(pm.paid_with, 'unknown')   as paid_with,
    pm.payment_status,
    rc.display_name                     as runner_name,
    rc.phone                            as runner_phone,
    rc.vehicle_type                     as runner_vehicle,
    rc.plate_number                     as runner_plate,
    rc.rating_avg                       as runner_rating,
    rc.trips_count                      as runner_trips,
    ce.description                      as errand_description,
    ce.photo_urls                       as errand_photo_urls,
    ce.budget_kobo                      as errand_budget_kobo,
    ce.reimbursement_kobo               as errand_reimbursement_kobo,
    coalesce(items.items, '[]'::jsonb)  as items,
    coalesce(ev.events, '[]'::jsonb)    as events,
    mine.stars                          as rating_stars,
    mine.tags                           as rating_tags,
    mine.comment                        as rating_comment,
    mine.created_at                     as rated_at,
    tp.amount_kobo                      as tip_paid_kobo,
    tp.created_at                       as tipped_at
  from public.customer_orders q
  join public.orders o on o.id = q.id
  left join lateral public.order_payment_summary(o.id) pm on true
  left join lateral public.order_runner_card(o.id)     rc on true
  left join public.custom_errand_details ce on ce.order_id = o.id
  left join lateral (
    select jsonb_agg(jsonb_build_object(
             'id',              i.id,
             'name',            i.name,
             'qty',             i.qty,
             'unit',            i.unit,
             'unit_price_kobo', i.unit_price_kobo,
             'subtotal_kobo',   i.subtotal_kobo,
             'notes',           i.notes,
             'source_type',     i.source_type)
           order by i.created_at, i.id) as items
    from public.order_items i where i.order_id = o.id
  ) items on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
             'id',          e.id,
             'type',        e.type,
             'created_at',  e.created_at,
             'actor_role',  case
               when e.actor_id is null         then 'system'
               when e.actor_id = o.customer_id then 'customer'
               when e.actor_id = o.runner_id   then 'runner'
               else 'vendor' end,
             'eta_minutes', (e.payload ->> 'eta_minutes')::int,
             'reason',      e.payload ->> 'reason')
           order by e.created_at, e.id) as events
    from public.order_events e
    where e.order_id = o.id
      and e.type not in ('runner_offered', 'runner_declined')
  ) ev on true
  left join lateral (
    select r.stars, r.tags, r.comment, r.created_at from public.ratings r
    where r.order_id = o.id and r.rater_id = o.customer_id and r.rated_user_id = o.runner_id
    limit 1
  ) mine on true
  left join lateral (
    select t.amount_kobo, t.created_at from public.tips t
    where t.order_id = o.id and t.from_user_id = o.customer_id
    limit 1
  ) tp on true;

comment on view public.customer_order_detail is
  'One of the signed-in customer''s orders in full: the lines as they were snapshotted, the timeline from order_events (dispatch''s own offer/decline chatter filtered out), the rider once assigned, the shop, how it was paid and what the customer rated. Every row of customer_orders, plus these.';

revoke all on public.customer_order_detail from anon;
grant select on public.customer_order_detail to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. customer_rate_order
-- ----------------------------------------------------------------------------
-- `ratings` already has a self-insert policy, so this could have been a plain
-- insert from the browser. It is an RPC because the contract says every
-- mutation is an audited one (§5), because the runner and the vendor are rated
-- in one gesture and should therefore land in one transaction, and because a
-- client-side insert would let the rater name any `rated_user_id` they liked —
-- the policy checks who is writing, never who is being written about.
--
-- Insert only, never update. `ratings_refresh_aggregates` is an AFTER INSERT
-- trigger, so a rating changed by an update would move nobody's average and
-- `vendors.rating_avg` would quietly drift away from the rows underneath it.
-- A second attempt raises `already_rated`.

create or replace function public.customer_rate_order(
  _order_id      uuid,
  _runner_stars  int,
  _tags          text[] default '{}',
  _comment       text   default null,
  _vendor_stars  int    default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid     uuid := auth.uid();
  v_o       public.orders%rowtype;
  v_tags    text[] := coalesce(_tags, '{}');
  v_comment text   := nullif(btrim(coalesce(_comment, '')), '');
  v_runner  uuid;
  v_vendor  uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_o from public.orders where id = _order_id;
  if not found or v_o.customer_id <> v_uid then
    -- Not "forbidden": an order that is not yours is an order that, as far as
    -- you are concerned, does not exist.
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  if v_o.status <> 'delivered' then
    raise exception 'not_delivered' using errcode = 'P0001', detail = v_o.status::text,
      hint = 'An order can only be rated once it has arrived.';
  end if;

  if _runner_stars is null or _runner_stars not between 1 and 5 then
    raise exception 'bad_stars' using errcode = 'P0001', detail = coalesce(_runner_stars::text, 'null');
  end if;

  if _vendor_stars is not null and _vendor_stars not between 1 and 5 then
    raise exception 'bad_stars' using errcode = 'P0001', detail = _vendor_stars::text;
  end if;

  if array_length(v_tags, 1) > 8 then
    raise exception 'too_many_tags' using errcode = 'P0001';
  end if;

  if v_comment is not null and length(v_comment) > 1000 then
    raise exception 'comment_too_long' using errcode = 'P0001';
  end if;

  if v_o.runner_id is null then
    raise exception 'no_runner' using errcode = 'P0001',
      hint = 'Nobody delivered this order, so there is nobody to rate.';
  end if;

  if exists (select 1 from public.ratings r
              where r.order_id = _order_id and r.rater_id = v_uid) then
    raise exception 'already_rated' using errcode = 'P0001',
      hint = 'A rating moves a rider''s average the moment it lands, so it is written once.';
  end if;

  insert into public.ratings (order_id, rater_id, rated_user_id, stars, tags, comment)
  values (_order_id, v_uid, v_o.runner_id, _runner_stars, v_tags, v_comment)
  returning rated_user_id into v_runner;

  if _vendor_stars is not null and v_o.vendor_id is not null then
    insert into public.ratings (order_id, rater_id, rated_vendor_id, stars, tags, comment)
    values (_order_id, v_uid, v_o.vendor_id, _vendor_stars, '{}', null)
    returning rated_vendor_id into v_vendor;
  end if;

  perform public.order__audit('order.rated', 'order', _order_id,
    jsonb_build_object('ref', v_o.ref, 'runner_id', v_runner, 'runner_stars', _runner_stars,
                       'vendor_id', v_vendor, 'vendor_stars', _vendor_stars,
                       'tags', to_jsonb(v_tags), 'has_comment', v_comment is not null));

  if _runner_stars >= 4 then
    perform public.runner__notify(v_o.runner_id, 'rating_received',
      _runner_stars || ' stars on ' || v_o.ref,
      'Your customer rated this trip ' || _runner_stars || ' out of 5.',
      _order_id, jsonb_build_object('order_ref', v_o.ref, 'stars', _runner_stars), false);
  end if;

  return jsonb_build_object(
    'order_id',     _order_id,
    'ref',          v_o.ref,
    'runner_stars', _runner_stars,
    'vendor_stars', _vendor_stars,
    'tags',         to_jsonb(v_tags),
    'runner_rating_avg', (select r.rating_avg from public.runners r where r.user_id = v_o.runner_id)
  );
end;
$fn$;

comment on function public.customer_rate_order(uuid, int, text[], text, int) is
  'Rate the rider (and optionally the shop) on one of your own delivered orders. Resolves the customer from the JWT and never takes a customer id. Insert only — ratings_refresh_aggregates is an AFTER INSERT trigger, so an updatable rating would leave every average wrong. Codes: not_authenticated, order_not_found, not_delivered, bad_stars, too_many_tags, comment_too_long, no_runner, already_rated. Audits order.rated.';

revoke all on function public.customer_rate_order(uuid, int, text[], text, int) from public, anon;
grant execute on function public.customer_rate_order(uuid, int, text[], text, int) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. customer_tip_order
-- ----------------------------------------------------------------------------
-- Money, so: one transaction, integer kobo, an idempotency key on every row,
-- the actor resolved from the JWT, and both invariants checked last and
-- unwrapped. See the header for why the order's own totals move with the tip.
--
-- The customer's wallet is the only funding instrument that exists today —
-- Ekene owns top-up and the card path — so a customer whose balance is short
-- gets `insufficient_funds` from `apply_wallet_transaction` and the sheet sends
-- them to top up. That is the honest failure; charging a card from here would
-- be inventing a second payment path beside the one being built.

create or replace function public.customer_tip_order(
  _order_id    uuid,
  _amount_kobo bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid     uuid := auth.uid();
  v_o       public.orders%rowtype;
  v_amount  bigint := _amount_kobo;
  v_max     bigint;
  v_name    text;
  v_balance bigint;
  v_tip_id  uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Two simultaneous taps on Send must not become two tips. The unique index on
  -- tips (order_id, from_user_id) is the structural guarantee; the lock is what
  -- turns the loser of the race into a clean `already_tipped` instead of a
  -- 23505 the customer has no use for. Same two-mechanism shape as place_order.
  perform pg_advisory_xact_lock(hashtext('customer_tip_order'), hashtext(_order_id::text));

  select * into v_o from public.orders where id = _order_id for update;
  if not found or v_o.customer_id <> v_uid then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  if v_o.status <> 'delivered' then
    raise exception 'not_delivered' using errcode = 'P0001', detail = v_o.status::text,
      hint = 'A tip is added once the rider has actually delivered.';
  end if;

  if v_o.runner_id is null then
    raise exception 'no_runner' using errcode = 'P0001';
  end if;

  if coalesce(v_o.tip_kobo, 0) > 0
     or exists (select 1 from public.tips t
                 where t.order_id = _order_id and t.from_user_id = v_uid) then
    raise exception 'already_tipped' using errcode = 'P0001',
      detail = coalesce(v_o.tip_kobo, 0)::text,
      hint = 'This order already carries a tip. One per order.';
  end if;

  -- `pricing__setting_num` is the platform's total, type-safe reader for any
  -- admin_settings key; the prefix is misleading and Ifeoma has already said so
  -- in 06-FINDINGS.md. It falls back cleanly when the key is missing or has
  -- been edited into another jsonb type.
  v_max := public.pricing__setting_num('orders.max_tip_kobo', 2000000)::bigint;

  if v_amount is null or v_amount <= 0 or v_amount <> trunc(v_amount) or v_amount > v_max then
    raise exception 'tip_out_of_range' using errcode = 'P0001',
      detail = format('%s not in 1..%s kobo', coalesce(v_amount::text, 'null'), v_max);
  end if;

  select p.display_name into v_name from public.profiles p where p.id = v_uid;

  -- 1. the customer pays for it.
  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after,
     related_order_id, note, idempotency_key)
  values (v_uid, 'spend', '-', 'completed', v_amount, 0, _order_id,
          'Tip for your rider on ' || v_o.ref, 'customer-tip:' || _order_id::text);

  -- 2. all of it reaches the rider. No platform_ledger row, by design: a tip is
  --    not revenue and Errand takes nothing from one.
  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after,
     related_order_id, note, idempotency_key)
  values (v_o.runner_id, 'tip', '+', 'completed', v_amount, 0, _order_id,
          'Tip from ' || coalesce(v_name, 'your customer'), 'runner-tip:' || _order_id::text);

  -- 3. the record, and the order's own totals, which must move with it or
  --    order_settlement_check will (correctly) refuse the order afterwards.
  insert into public.tips (order_id, from_user_id, to_runner_id, amount_kobo)
  values (_order_id, v_uid, v_o.runner_id, v_amount)
  returning id into v_tip_id;

  update public.orders
     set tip_kobo   = coalesce(tip_kobo, 0) + v_amount,
         total_kobo = coalesce(total_kobo, 0) + v_amount
   where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'note_added', v_uid,
          jsonb_build_object('kind', 'tip', 'amount_kobo', v_amount));

  perform public.order__audit('order.tipped', 'order', _order_id,
    jsonb_build_object('ref', v_o.ref, 'tip_id', v_tip_id, 'amount_kobo', v_amount,
                       'runner_id', v_o.runner_id));

  perform public.runner__notify(v_o.runner_id, 'tip_received',
    'A tip on ' || v_o.ref,
    coalesce(v_name, 'Your customer') || ' added ₦'
      || to_char(v_amount / 100.0, 'FM999,999,990') || '. All of it is yours.',
    _order_id, jsonb_build_object('order_ref', v_o.ref, 'amount_kobo', v_amount), true);

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_uid;

  -- Last, inside the transaction, and not wrapped in a handler. If either
  -- refuses, every line above is discarded.
  perform public.order__price_check(_order_id);
  perform public.order_settlement_check(_order_id);

  return jsonb_build_object(
    'order_id',          _order_id,
    'ref',               v_o.ref,
    'tip_kobo',          v_amount,
    'order_tip_kobo',    coalesce(v_o.tip_kobo, 0) + v_amount,
    'order_total_kobo',  coalesce(v_o.total_kobo, 0) + v_amount,
    'wallet_balance_kobo', coalesce(v_balance, 0),
    'goes_to_rider_pct', 100
  );
end;
$fn$;

comment on function public.customer_tip_order(uuid, bigint) is
  'Add a tip to one of your own delivered orders, paid from your Errand wallet, 100% of it credited to the rider. Moves the rider''s wallet, orders.tip_kobo and orders.total_kobo together so order__price_check and order_settlement_check both still pass, and calls both last inside the transaction. Codes: not_authenticated, order_not_found, not_delivered, no_runner, already_tipped, tip_out_of_range, insufficient_funds. Audits order.tipped.';

revoke all on function public.customer_tip_order(uuid, bigint) from public, anon;
grant execute on function public.customer_tip_order(uuid, bigint) to authenticated, service_role;
