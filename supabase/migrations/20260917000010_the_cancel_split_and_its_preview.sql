-- The cancel split: one function computes who gets what, and the customer sees it first.
-- ============================================================================
-- Cancel-split build, D1 and D3. Owner decision 2026-09-17, "option A": when a
-- customer cancels a paid order, the money the customer does not get back goes
-- to whoever did the work -- the stall for food it prepared, the rider for a
-- trip they accepted, Errand for its service. `docs/cancel-split-build/00-BRIEF.md`.
--
-- This migration is READ-ONLY for money. It adds the arithmetic and the reads;
-- 20260917000011 makes `customer_cancel_order` and `admin_cancel_order` pay it.
--
-- THE RULE (the brief's table, exactly)
--
--   S = subtotal_kobo (the food, or an errand's goods budget)
--   D = delivery_fee_kobo      F = service_fee_kobo
--   R = least(runner_fee_kobo, delivery_fee_kobo)
--   g = cancellation.refund_pct for the stage: from now on, the share of the
--       FOOD refunded. S x g% is rounded once, to the kobo.
--
--   cancelled at                          customer     stall        rider  Errand
--   created, vendor_pending               everything   0            0      0
--   vendor_accepted, preparing,           D + F        S - S x g%   0      0
--     ready_for_pickup, runner_offered      + S x g%
--   runner_accepted (a rider accepted)    S x g%       S - S x g%   R      F + (D - R)
--
--   The stage keys are read as `customer_cancel_order` always read them:
--   runner_offered and runner_accepted use `ready_for_pickup`, en_route uses
--   `picked_up`; a missing key is 0.
--
-- WHAT THE TABLE DOES NOT SAY, DECIDED HERE (and in the report)
--
--   * "Everything paid" is `order__paid_kobo` (fix-second R3): wallet spend plus
--     captured naira card payments. Nothing paid (unpaid, cash) -> every share
--     is 0 and no money moves (rule `nothing_paid`).
--   * The shares always sum to what is left paid: paid - already refunded. The
--     customer's refund is the remainder, so a tip paid at checkout comes back
--     to the customer (the rider it was for never delivered), and an earlier
--     partial refund comes off the customer's refund first. If the refund would
--     go below zero, the rest comes off Errand's share, then the rider's, then
--     the stall's, each floored at zero: an earlier goodwill refund was Errand's
--     own decision, and no share is ever negative.
--   * Custom errands have no stall: S - S x g% goes back to the customer.
--   * A stall order whose stall has no owner cannot be credited: same as an
--     errand, the food share goes back to the customer.
--   * Admin-only stages. `admin_cancel_order` also reaches picked_up and
--     en_route: a rider accepted and is carrying, so the runner_accepted row,
--     with g from `picked_up`. And `disputed`: if the order was settled (a
--     customer dispute after delivery) the split does not apply -- the money
--     went where settlement sent it -- and the old rule stands (rule
--     `already_settled`: refund = total x override%, default 0, capped at what
--     is refundable). If it never settled (a rider reported a problem), the
--     stage is the one it was disputed from.
--   * A rider share is paid only when the order carries no `runner_report_problem`
--     event (an order_events row of type `disputed` with payload by = runner).
--     A rider who reported a problem gets nothing, and that trip share goes
--     back to the customer: a trip nobody completed is not the customer's cost,
--     and Errand does not profit from its rider's failure. Errand keeps its
--     F + (D - R) as in the row.
--   * `_override_pct` is `admin_cancel_order`'s `_refund_pct`, clamped to
--     0..100 as that function always clamped it. 100 is a full refund and
--     nobody is paid (rule `admin_full_refund`). Any other value replaces g.
--     On the first row everything comes back whatever g is.
--
-- WHAT IS ADDED
--
--   1. order__cancel_split(order, stage, override) -- internal, service_role only.
--      jsonb {order_id, ref, stage, split_stage, rule, refund_pct, is_errand,
--      rider_reported_problem, paid_kobo, already_refunded_kobo, refund_kobo,
--      vendor_kobo, runner_kobo, platform_kobo}. Asserts
--      refund + vendor + runner + platform = paid - already refunded (except
--      `already_settled`, where it asserts refund <= refundable) and that no
--      share is negative.
--   2. order__cancel_refusal(order, actor) -- internal. The one place that says
--      whether a customer or an admin may cancel an order now, and why not.
--      The cancel functions raise what it returns; the previews report it.
--      New refusal `errand_already_bought`: a custom errand whose rider has
--      recorded a spend above zero (the rider fronted that money and a cancel
--      repays nobody).
--   3. customer_cancel_preview(order) -- the order's own customer only. What
--      cancelling now would do, from the same function the cancel pays from.
--   4. admin_cancel_preview(order, refund_pct) -- admins only. The same for the
--      admin cancel dialog, which today recomputes total x pct in TypeScript.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The split
-- ----------------------------------------------------------------------------
create or replace function public.order__cancel_split(_order_id uuid, _stage text, _override_pct int default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_o          public.orders%rowtype;
  v_owner      uuid;
  v_override   int;
  v_stage      text;      -- the status the order is being cancelled from
  v_split      text;      -- the stage the table is read at (a disputed order: where it was disputed from)
  v_key        text;      -- that stage's key in cancellation.refund_pct
  v_policy     jsonb;
  v_g          int := 0;  -- share of the food refunded, percent
  v_rule       text;
  v_errand     boolean;
  v_has_stall  boolean;
  v_problem    boolean := false;
  v_settled    boolean;
  v_paid       bigint;
  v_already    bigint;
  v_avail      bigint;
  v_s          bigint;
  v_d          bigint;
  v_f          bigint;
  v_r          bigint;
  v_food_back  bigint := 0;
  v_refund     bigint := 0;
  v_vendor     bigint := 0;
  v_runner     bigint := 0;
  v_platform   bigint := 0;
  v_short      bigint;
  v_cut        bigint;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  v_stage := coalesce(_stage, v_o.status::text);
  if v_stage not in ('created', 'vendor_pending', 'vendor_accepted', 'preparing', 'ready_for_pickup',
                     'runner_offered', 'runner_accepted', 'picked_up', 'en_route', 'disputed') then
    raise exception 'order_not_cancellable' using errcode = 'P0001', detail = v_stage,
      hint = 'The cancel split is only defined for an order that is still live.';
  end if;

  v_override := case when _override_pct is null then null else greatest(0, least(100, _override_pct)) end;
  v_errand   := v_o.type = 'custom_errand';
  select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;
  v_has_stall := not v_errand and v_o.vendor_id is not null and v_owner is not null;
  v_settled  := public.order__was_settled(_order_id);

  v_paid := public.order__paid_kobo(_order_id);
  select coalesce(sum(t.amount_kobo), 0) into v_already
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.type = 'refund' and t.status = 'completed';
  v_avail := greatest(v_paid - v_already, 0);

  -- A disputed order that never settled is read at the stage it was disputed
  -- from (a rider reports a problem from runner_accepted, picked_up or en_route).
  v_split := v_stage;
  if v_stage = 'disputed' and not v_settled then
    select e.payload ->> 'previous_status' into v_split
      from public.order_events e
     where e.order_id = _order_id and e.type = 'disputed'
     order by e.created_at desc
     limit 1;
    if v_split is null or v_split not in ('vendor_accepted', 'preparing', 'ready_for_pickup',
                                         'runner_offered', 'runner_accepted', 'picked_up', 'en_route') then
      v_split := case when v_o.runner_id is not null then 'picked_up' else 'ready_for_pickup' end;
    end if;
  end if;

  v_key := case v_split
             when 'runner_offered'  then 'ready_for_pickup'
             when 'runner_accepted' then 'ready_for_pickup'
             when 'en_route'        then 'picked_up'
             else v_split
           end;
  select s.value into v_policy from public.admin_settings s where s.key = 'cancellation.refund_pct';
  v_g := greatest(0, least(100, coalesce(v_override, (v_policy ->> v_key)::int, 0)));

  v_s := greatest(coalesce(v_o.subtotal_kobo, 0), 0);
  v_d := greatest(coalesce(v_o.delivery_fee_kobo, 0), 0);
  v_f := greatest(coalesce(v_o.service_fee_kobo, 0), 0);
  v_r := greatest(least(coalesce(v_o.runner_fee_kobo, 0), v_d), 0);

  v_problem := exists (select 1 from public.order_events e
                        where e.order_id = _order_id and e.type = 'disputed'
                          and e.payload ->> 'by' = 'runner');

  if v_paid = 0 then
    -- Unpaid, or cash: nothing came in through Errand, so nothing moves.
    v_rule := 'nothing_paid';
    v_g := 0;

  elsif v_settled then
    -- Admin only (a customer cannot cancel a delivered or disputed order). The
    -- order went through delivery settlement: the stall, the rider and Errand
    -- were already paid from it. Unchanged from before this build.
    v_rule := 'already_settled';
    v_refund := least(round(coalesce(v_o.total_kobo, 0) * v_g / 100.0)::bigint, v_avail);

  elsif v_override = 100 then
    v_rule := 'admin_full_refund';
    v_g := 100;
    v_refund := v_avail;

  elsif v_split in ('created', 'vendor_pending') then
    v_rule := 'not_started';
    v_refund := v_avail;

  else
    -- The stall has accepted (or, for an errand, dispatch has it): the food it
    -- prepared is paid for, at the stage's share.
    v_food_back := round(v_s * v_g / 100.0)::bigint;
    if v_has_stall then
      v_vendor := v_s - v_food_back;
    end if;

    if v_split in ('vendor_accepted', 'preparing', 'ready_for_pickup', 'runner_offered') then
      v_rule := 'no_rider_accepted';
    else
      -- runner_accepted, picked_up, en_route: a rider accepted the trip.
      v_rule := 'rider_accepted';
      if v_o.runner_id is not null and not v_problem then
        v_runner := v_r;
      end if;
      v_platform := v_f + (v_d - v_r);
    end if;

    -- The customer gets back everything that is not somebody's share: the
    -- table's refund, plus a checkout tip, less an earlier partial refund.
    v_refund := v_avail - v_vendor - v_runner - v_platform;
    if v_refund < 0 then
      v_short := -v_refund;
      v_refund := 0;
      v_cut := least(v_platform, v_short); v_platform := v_platform - v_cut; v_short := v_short - v_cut;
      v_cut := least(v_runner,   v_short); v_runner   := v_runner   - v_cut; v_short := v_short - v_cut;
      v_cut := least(v_vendor,   v_short); v_vendor   := v_vendor   - v_cut; v_short := v_short - v_cut;
    end if;
  end if;

  -- The assertions. Integer kobo throughout; nothing negative; and every kobo
  -- left of the payment lands somewhere.
  if v_refund < 0 or v_vendor < 0 or v_runner < 0 or v_platform < 0 then
    raise exception 'cancel_split_negative' using errcode = 'P0001',
      detail = format('%s: refund %s, stall %s, rider %s, Errand %s', v_o.ref, v_refund, v_vendor, v_runner, v_platform);
  end if;
  if v_rule = 'already_settled' then
    if v_refund > v_avail then
      raise exception 'cancel_split_unbalanced' using errcode = 'P0001',
        detail = format('%s: refund %s > refundable %s', v_o.ref, v_refund, v_avail);
    end if;
  elsif v_refund + v_vendor + v_runner + v_platform <> v_avail then
    raise exception 'cancel_split_unbalanced' using errcode = 'P0001',
      detail = format('%s: refund %s + stall %s + rider %s + Errand %s <> paid %s - already refunded %s',
                      v_o.ref, v_refund, v_vendor, v_runner, v_platform, v_paid, v_already);
  end if;

  return jsonb_build_object(
    'order_id',               _order_id,
    'ref',                    v_o.ref,
    'stage',                  v_stage,
    'split_stage',            v_split,
    'rule',                   v_rule,
    'refund_pct',             v_g,
    'is_errand',              v_errand,
    'rider_reported_problem', v_problem,
    'paid_kobo',              v_paid,
    'already_refunded_kobo',  v_already,
    'refund_kobo',            v_refund,
    'vendor_kobo',            v_vendor,
    'runner_kobo',            v_runner,
    'platform_kobo',          v_platform
  );
end
$fn$;

comment on function public.order__cancel_split(uuid, text, int) is
  'Who gets what when a paid order is cancelled from _stage (owner decision 2026-09-17, option A; docs/cancel-split-build/00-BRIEF.md). jsonb {order_id, ref, stage, split_stage, rule, refund_pct, is_errand, rider_reported_problem, paid_kobo, already_refunded_kobo, refund_kobo, vendor_kobo, runner_kobo, platform_kobo}. Read-only, integer kobo, the food share rounded once; refund + stall + rider + Errand = paid through Errand - already refunded, asserted. _override_pct is admin_cancel_order''s _refund_pct: 100 = full refund, nobody paid; otherwise it replaces the stage''s food percentage. Internal.';

revoke all on function public.order__cancel_split(uuid, text, int) from public, anon, authenticated;
grant execute on function public.order__cancel_split(uuid, text, int) to service_role;

-- ----------------------------------------------------------------------------
-- 2. Who may cancel it now, and why not
-- ----------------------------------------------------------------------------
create or replace function public.order__cancel_refusal(_order_id uuid, _actor text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_o     public.orders%rowtype;
  v_spent bigint;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    return jsonb_build_object('code', 'order_not_found', 'detail', _order_id::text, 'hint', null);
  end if;

  if _actor = 'customer' then
    -- The rider has it. This is the one refusal a customer will actually meet,
    -- so it says what to do instead rather than just saying no.
    if v_o.status in ('picked_up', 'en_route') then
      return jsonb_build_object('code', 'order_not_cancellable', 'detail', v_o.status::text,
        'hint', 'Your rider already has it. If something is wrong when it arrives, open a dispute, or contact support.');
    end if;
    if v_o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor',
                      'cancelled_by_admin', 'failed_no_runner', 'disputed') then
      return jsonb_build_object('code', 'order_not_cancellable', 'detail', v_o.status::text,
        'hint', case v_o.status
                  when 'delivered' then 'This order has already arrived. If something was wrong with it, open a dispute.'
                  when 'disputed'  then 'This order is already under review.'
                  else 'This order is already closed.'
                end);
    end if;
  elsif _actor = 'admin' then
    if v_o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor',
                      'cancelled_by_admin', 'failed_no_runner') then
      return jsonb_build_object('code', 'order_not_cancellable', 'detail', v_o.status::text, 'hint', null);
    end if;
  else
    raise exception 'bad_actor' using errcode = 'P0001', detail = coalesce(_actor, 'null');
  end if;

  -- A custom errand whose rider has already bought the goods with their own
  -- money. A cancel would refund the customer the budget and repay the rider
  -- nothing, so neither the customer nor an admin can cancel it.
  if v_o.type = 'custom_errand' then
    select d.reimbursement_kobo into v_spent from public.custom_errand_details d where d.order_id = _order_id;
    if coalesce(v_spent, 0) > 0 then
      return jsonb_build_object('code', 'errand_already_bought', 'detail', v_o.ref,
        'hint', case _actor
                  when 'customer' then 'Your rider has already bought the goods with their own money, so this errand can no longer be cancelled. Contact support and we will sort it out with you.'
                  else 'The rider has already bought the goods with their own money (' || '₦' || to_char(v_spent / 100.0, 'FM999,999,990.00') || ' recorded). A cancel would refund the customer and repay the rider nothing, so it is refused: let the delivery finish, or settle it with the rider first.'
                end);
    end if;
  end if;

  return null;
end
$fn$;

comment on function public.order__cancel_refusal(uuid, text) is
  'Why a customer (_actor = customer) or an admin (_actor = admin) may not cancel this order now: jsonb {code, detail, hint}, or null when they may. The single rule behind customer_cancel_order, admin_cancel_order and both cancel previews (cancel-split build). Internal.';

revoke all on function public.order__cancel_refusal(uuid, text) from public, anon, authenticated;
grant execute on function public.order__cancel_refusal(uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- 3. The customer sees the amount before confirming
-- ----------------------------------------------------------------------------
create or replace function public.customer_cancel_preview(_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid     uuid := auth.uid();
  v_o       public.orders%rowtype;
  v_refusal jsonb;
  v_split   jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;
  if v_o.customer_id <> v_uid then
    raise exception 'not_your_order' using errcode = 'P0001',
      hint = 'This order belongs to somebody else.';
  end if;

  v_refusal := public.order__cancel_refusal(_order_id, 'customer');
  if v_refusal is not null then
    return jsonb_build_object(
      'order_id', _order_id, 'ref', v_o.ref, 'stage', v_o.status::text,
      'allowed', false, 'refusal', v_refusal ->> 'code', 'hint', v_refusal ->> 'hint',
      'rule', null, 'refund_pct', null, 'is_errand', v_o.type = 'custom_errand',
      'paid_kobo', null, 'already_refunded_kobo', null, 'refund_kobo', null,
      'vendor_kobo', null, 'runner_kobo', null, 'platform_kobo', null);
  end if;

  v_split := public.order__cancel_split(_order_id, v_o.status::text, null);
  return v_split
      || jsonb_build_object('stage', v_o.status::text, 'allowed', true, 'refusal', null, 'hint', null);
end
$fn$;

comment on function public.customer_cancel_preview(uuid) is
  'What cancelling this order now would do, for its own customer: order__cancel_split at the current stage (refund_kobo back to the customer, vendor_kobo to the stall, runner_kobo to the rider, platform_kobo kept by Errand) plus stage, allowed, and the refusal code and hint customer_cancel_order would raise. customer_cancel_order pays from the same function, so the drawer and the cancel cannot disagree. Cancel-split build D3.';

revoke all on function public.customer_cancel_preview(uuid) from public, anon;
grant execute on function public.customer_cancel_preview(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. The admin sees it too
-- ----------------------------------------------------------------------------
create or replace function public.admin_cancel_preview(_order_id uuid, _refund_pct int default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_o       public.orders%rowtype;
  v_refusal jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  v_refusal := public.order__cancel_refusal(_order_id, 'admin');
  if v_refusal is not null then
    return jsonb_build_object(
      'order_id', _order_id, 'ref', v_o.ref, 'stage', v_o.status::text,
      'allowed', false, 'refusal', v_refusal ->> 'code', 'hint', v_refusal ->> 'hint',
      'rule', null, 'refund_pct', null, 'is_errand', v_o.type = 'custom_errand',
      'paid_kobo', null, 'already_refunded_kobo', null, 'refund_kobo', null,
      'vendor_kobo', null, 'runner_kobo', null, 'platform_kobo', null);
  end if;

  return public.order__cancel_split(_order_id, v_o.status::text, _refund_pct)
      || jsonb_build_object('stage', v_o.status::text, 'allowed', true, 'refusal', null, 'hint', null);
end
$fn$;

comment on function public.admin_cancel_preview(uuid, int) is
  'What admin_cancel_order(_order_id, _reason, _refund_pct) would do now: the same shape as customer_cancel_preview, from the same split function. Admins only. Cancel-split build.';

revoke all on function public.admin_cancel_preview(uuid, int) from public, anon;
grant execute on function public.admin_cancel_preview(uuid, int) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. On the way past: the split on every live order balances, and nothing moved
-- ----------------------------------------------------------------------------
do $sanity$
declare
  r       record;
  v_s     jsonb;
  v_n     int := 0;
begin
  for r in
    select o.id, o.status::text as status from public.orders o
     where o.status in ('created', 'vendor_pending', 'vendor_accepted', 'preparing', 'ready_for_pickup',
                        'runner_offered', 'runner_accepted', 'picked_up', 'en_route', 'disputed')
  loop
    v_s := public.order__cancel_split(r.id, r.status, null);   -- raises unless it balances
    v_s := public.order__cancel_split(r.id, r.status, 100);
    if (v_s ->> 'rule') not in ('nothing_paid', 'already_settled')
       and (v_s ->> 'refund_kobo')::bigint <> (v_s ->> 'paid_kobo')::bigint - (v_s ->> 'already_refunded_kobo')::bigint then
      raise exception 'admin override 100 is not a full refund on %', r.id;
    end if;
    v_n := v_n + 1;
  end loop;

  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public'
                and p.proname in ('order__cancel_split', 'order__cancel_refusal')
                and has_function_privilege('authenticated', p.oid, 'execute')) then
    raise exception 'an internal cancel-split function is executable by authenticated';
  end if;

  raise notice 'cancel split: computed and balanced on % live order(s), twice each', v_n;
end $sanity$;
