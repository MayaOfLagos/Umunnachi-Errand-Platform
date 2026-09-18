-- The admin's two money powers: cancelling a bought errand repays the rider,
-- and a dispute resolved as cancelled pays through the cancellation split.
-- ============================================================================
-- Admin-control build, DB-1, items K5 and K6. The owner's rule of 2026-09-18:
-- the admin has total control. Two things an admin could not do, and one thing
-- two admin buttons answered differently.
--
-- K5 -- THE ADMIN MAY CANCEL A CUSTOM ERRAND THE RIDER HAS ALREADY BOUGHT.
-- The cancel-split build refused it for everybody (`errand_already_bought`),
-- because a cancel would refund the customer the budget and repay the rider
-- nothing (supervisor, cancel-split 05-REQUESTS: the safe default, with this
-- item named as the follow-up). Now:
--   * the customer's refusal is UNCHANGED -- they still get
--     `errand_already_bought` and the hint pointing at support;
--   * the admin's is gone, and in one transaction the cancel repays the rider
--     the spend they recorded (capped at the errand's budget and at what the
--     customer actually paid), as an `earning` credit keyed
--     `cancel-errand-spend:<order_id>`, then runs the split on what is LEFT of
--     the payment, then `order__record_retained`, then
--     `order_settlement_check`.
-- The repayment comes out of the customer's own payment, like every other
-- share: Errand never pays a rider out of its own pocket on a cancel. It is
-- taken off first and cut last, so an earlier goodwill refund eats Errand's
-- share, then the rider's trip, then the stall's food before it touches the
-- money the rider laid out. `order__cancel_split` returns it as
-- `errand_spend_kobo` (repaid) and `errand_spend_recorded_kobo` (what the rider
-- recorded), so `admin_cancel_preview` shows the admin the repayment before
-- they confirm; both previews keep every key they had.
--
-- K6 -- A DISPUTE RESOLVED AS CANCELLED PAYS THROUGH THE SPLIT.
-- `admin_resolve_dispute(..., 'cancelled', ..., refund)` kept everything it did
-- not refund as Errand's `cancellation_retained`, so a stall that had cooked
-- got nothing -- while `admin_cancel_order` on the same order paid it (cancel-
-- split finding, routed here by the supervisor). Now, on an order that never
-- went through delivery settlement, resolving as cancelled runs
-- `order__cancel_split` at the stage the order was disputed FROM and pays the
-- stall, the rider and the errand spend exactly as a cancel does. THE ADMIN'S
-- FIGURE WINS WHEN IT IS LARGER: `order__cancel_split` takes a new fourth
-- argument `_min_refund_kobo`; the extra comes out of Errand's share first,
-- then the rider's trip, then the stall's food, each floored at zero, and never
-- out of the money the rider laid out on an errand. A settled order (a
-- delivered order under dispute) is untouched: the old rule, the old refund cap.
-- The new `admin_dispute_preview(_order_id, _refund_kobo)` returns what
-- resolving as cancelled would pay, for the dispute dialog (wave B, U6).
--
-- Also here, because K5 needs them:
--   * `order__cancel_pay_shares` writes the errand repayment row;
--   * `order__record_retained` counts it as paid out, so Errand's kept row is
--     still paid - refunded - stall - rider - spend (and the cancel's
--     `cancel_split_mismatch` assertion still holds);
--   * the refund seam `admin__refund_to_wallet` treats an order carrying that
--     row the way it treats one carrying a stall or rider share: a further
--     refund afterwards is Errand's own money and gets its expense row
--     (20260917000012's rule, one key added).
--
-- Every function replaced whole is guarded by the md5 of the live body it was
-- written against; the one-line edit is extracted from the live body and
-- asserted to occur exactly once.
-- ============================================================================

set local search_path = public, extensions;

do $guard$
declare
  v_fn   text;
  v_want text;
  v_have text;
begin
  for v_fn, v_want in
    select * from (values
      ('order__cancel_split',      '0a989bc9502d1c2f293dd3b2ad08d366'),
      ('order__cancel_refusal',    '0768872da67d6d740b6120f1c9a086a4'),
      ('order__cancel_pay_shares', 'a20c120699ac106941bda97369c6d457'),
      ('order__record_retained',   'fb419b9355b897ddcbd58d7d8b99b4e5'),
      ('admin_cancel_order',       'f72d969f17f16f9776549743633fba4c'),
      ('admin_cancel_preview',     '9b896f12b4c38c20c59a630e0270a301'),
      ('admin_resolve_dispute',    '1ad7ebed6ad1b6af23a605848e4ebc18')) x(fn, h)
  loop
    select md5(replace(pg_get_functiondef(p.oid), chr(13), '')) into v_have
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;
    if v_have is distinct from v_want then
      raise exception 'public.% is not the body this migration was written against (md5 % <> %); re-read it and rewrite this migration',
        v_fn, coalesce(v_have, 'missing'), v_want;
    end if;
  end loop;
end $guard$;

-- ----------------------------------------------------------------------------
-- 1. The refusal: the customer's is unchanged, the admin's is gone
-- ----------------------------------------------------------------------------
create or replace function public.order__cancel_refusal(_order_id uuid, _actor text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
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

    -- A custom errand whose rider has already bought the goods with their own
    -- money. A customer cancel would refund them the budget and repay the rider
    -- nothing, so it is refused and support takes it from here. AN ADMIN MAY
    -- NOW CANCEL IT (admin-control K5): the cancel repays the rider the spend
    -- they recorded, in the same transaction, before the split.
    if v_o.type = 'custom_errand' then
      select d.reimbursement_kobo into v_spent from public.custom_errand_details d where d.order_id = _order_id;
      if coalesce(v_spent, 0) > 0 then
        return jsonb_build_object('code', 'errand_already_bought', 'detail', v_o.ref,
          'hint', 'Your rider has already bought the goods with their own money, so this errand can no longer be cancelled. Contact support and we will sort it out with you.');
      end if;
    end if;
  elsif _actor = 'admin' then
    if v_o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor',
                      'cancelled_by_admin', 'failed_no_runner') then
      return jsonb_build_object('code', 'order_not_cancellable', 'detail', v_o.status::text, 'hint', null);
    end if;
  else
    raise exception 'bad_actor' using errcode = 'P0001', detail = coalesce(_actor, 'null');
  end if;

  return null;
end
$function$;

revoke all on function public.order__cancel_refusal(uuid, text) from public, anon, authenticated;
grant execute on function public.order__cancel_refusal(uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- 2. The split: the errand spend comes off first, and an admin's larger refund
--    figure is met out of the shares
-- ----------------------------------------------------------------------------
drop function if exists public.order__cancel_split(uuid, text, int);

create function public.order__cancel_split(_order_id uuid, _stage text, _override_pct integer default null,
                                           _min_refund_kobo bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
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
  v_spent_rec  bigint := 0;   -- what the rider recorded spending on an errand
  v_spend      bigint := 0;   -- what this cancel repays them (K5)
  v_food_back  bigint := 0;
  v_refund     bigint := 0;
  v_vendor     bigint := 0;
  v_runner     bigint := 0;
  v_platform   bigint := 0;
  v_short      bigint;
  v_cut        bigint;
  v_want       bigint;       -- an admin's own refund figure (K6)
  v_extra      bigint := 0;
  v_source     text := 'split';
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

  -- Admin-control K4 (20260918000012): every stage reads its own row in
  -- cancellation.refund_pct; there is no mapping any more. A stage with no
  -- number there refunds the food in FULL -- a missing row must never take a
  -- customer's money. The admin's override wins. A delivered order under
  -- dispute (already_settled) is not a stage in the table: with no override
  -- it refunds nothing, as before; the admin names that refund.
  v_key := v_split;
  select s.value into v_policy from public.admin_settings s where s.key = 'cancellation.refund_pct';
  v_g := case
           when v_override is not null then v_override
           when v_settled then 0
           when jsonb_typeof(v_policy -> v_key) = 'number'
             then greatest(0, least(100, round((v_policy ->> v_key)::numeric)))::int
           else 100
         end;

  v_s := greatest(coalesce(v_o.subtotal_kobo, 0), 0);
  v_d := greatest(coalesce(v_o.delivery_fee_kobo, 0), 0);
  v_f := greatest(coalesce(v_o.service_fee_kobo, 0), 0);
  v_r := greatest(least(coalesce(v_o.runner_fee_kobo, 0), v_d), 0);

  -- Admin-control K5: money the rider laid out on an errand, capped at the
  -- budget the customer authorised (the same cap `settle__errand_goods` uses at
  -- delivery). It is repaid only when there is a rider to repay and money of the
  -- customer's to repay it from; `nothing_paid` and a settled order pay nobody.
  if v_errand then
    select greatest(0, least(coalesce(d.budget_kobo, 0), coalesce(d.reimbursement_kobo, 0)))
      into v_spent_rec
      from public.custom_errand_details d where d.order_id = _order_id;
    v_spent_rec := coalesce(v_spent_rec, 0);
  end if;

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
    -- were already paid from it, the errand spend included. Unchanged.
    v_rule := 'already_settled';
    v_refund := least(round(coalesce(v_o.total_kobo, 0) * v_g / 100.0)::bigint, v_avail);

  else
    -- K5: the rider's outlay comes off the top, before anybody's share. It is
    -- the rider's own money, not income, and it is cut only after every other
    -- share has been cut to zero.
    if v_o.runner_id is not null then
      v_spend := least(v_spent_rec, v_avail);
    end if;

    if v_override = 100 then
      v_rule := 'admin_full_refund';
      v_g := 100;
      v_refund := v_avail - v_spend;

    elsif v_split in ('created', 'vendor_pending') then
      v_rule := 'not_started';
      v_refund := v_avail - v_spend;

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
      -- table's refund, plus a checkout tip, less an earlier partial refund and
      -- less what the rider laid out.
      v_refund := v_avail - v_spend - v_vendor - v_runner - v_platform;
      if v_refund < 0 then
        v_short := -v_refund;
        v_refund := 0;
        v_cut := least(v_platform, v_short); v_platform := v_platform - v_cut; v_short := v_short - v_cut;
        v_cut := least(v_runner,   v_short); v_runner   := v_runner   - v_cut; v_short := v_short - v_cut;
        v_cut := least(v_vendor,   v_short); v_vendor   := v_vendor   - v_cut; v_short := v_short - v_cut;
        v_cut := least(v_spend,    v_short); v_spend    := v_spend    - v_cut; v_short := v_short - v_cut;
      end if;
    end if;

    -- Admin-control K6: an admin resolving a dispute may name a bigger refund
    -- than the table's. The extra comes out of Errand's share first, then the
    -- rider's trip, then the stall's food -- never out of the rider's outlay,
    -- which is not Errand's to give away.
    v_want := greatest(coalesce(_min_refund_kobo, 0), 0);
    if v_want > v_refund then
      v_extra := least(v_want, v_avail - v_spend) - v_refund;
      if v_extra > 0 then
        v_source := 'admin';
        v_cut := least(v_platform, v_extra); v_platform := v_platform - v_cut; v_extra := v_extra - v_cut;
        v_cut := least(v_runner,   v_extra); v_runner   := v_runner   - v_cut; v_extra := v_extra - v_cut;
        v_cut := least(v_vendor,   v_extra); v_vendor   := v_vendor   - v_cut; v_extra := v_extra - v_cut;
        v_refund := v_avail - v_spend - v_vendor - v_runner - v_platform;
      end if;
    end if;
  end if;

  -- The assertions. Integer kobo throughout; nothing negative; and every kobo
  -- left of the payment lands somewhere.
  if v_refund < 0 or v_vendor < 0 or v_runner < 0 or v_platform < 0 or v_spend < 0 then
    raise exception 'cancel_split_negative' using errcode = 'P0001',
      detail = format('%s: refund %s, stall %s, rider %s, Errand %s, errand spend %s',
                      v_o.ref, v_refund, v_vendor, v_runner, v_platform, v_spend);
  end if;
  if v_rule = 'already_settled' then
    if v_refund > v_avail then
      raise exception 'cancel_split_unbalanced' using errcode = 'P0001',
        detail = format('%s: refund %s > refundable %s', v_o.ref, v_refund, v_avail);
    end if;
  elsif v_refund + v_vendor + v_runner + v_platform + v_spend <> v_avail then
    raise exception 'cancel_split_unbalanced' using errcode = 'P0001',
      detail = format('%s: refund %s + stall %s + rider %s + Errand %s + errand spend %s <> paid %s - already refunded %s',
                      v_o.ref, v_refund, v_vendor, v_runner, v_platform, v_spend, v_paid, v_already);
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
    'platform_kobo',          v_platform,
    -- K5: what the rider laid out, and what this cancel repays them of it.
    'errand_spend_kobo',          v_spend,
    'errand_spend_recorded_kobo', v_spent_rec,
    -- K6: the admin's own figure, and whose figure the refund is.
    'admin_refund_kobo',      _min_refund_kobo,
    'refund_source',          v_source
  );
end
$function$;

revoke all on function public.order__cancel_split(uuid, text, int, bigint) from public, anon, authenticated;
grant execute on function public.order__cancel_split(uuid, text, int, bigint) to service_role;

-- ----------------------------------------------------------------------------
-- 3. The share writer also repays the errand spend
-- ----------------------------------------------------------------------------
create or replace function public.order__cancel_pay_shares(_order_id uuid, _split jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_o     public.orders%rowtype;
  v_owner uuid;
  v_stall bigint := coalesce((_split ->> 'vendor_kobo')::bigint, 0);
  v_trip  bigint := coalesce((_split ->> 'runner_kobo')::bigint, 0);
  v_spend bigint := coalesce((_split ->> 'errand_spend_kobo')::bigint, 0);
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;
  if (_split ->> 'order_id')::uuid is distinct from _order_id then
    raise exception 'cancel_split_mismatch' using errcode = 'P0001',
      detail = 'the split passed in is for another order';
  end if;

  if v_stall > 0 then
    select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;
    if v_owner is null then
      raise exception 'cancel_split_mismatch' using errcode = 'P0001',
        detail = format('%s: a stall share of %s with no stall owner to pay', v_o.ref, v_stall);
    end if;
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
       note, actor_id, idempotency_key)
    values (v_owner, 'earning', '+', 'completed', v_stall, 0, _order_id,
            'Food prepared for cancelled order ' || v_o.ref, auth.uid(),
            'cancel-vendor:' || _order_id::text)
    on conflict (idempotency_key) do nothing;
  end if;

  if v_trip > 0 then
    if v_o.runner_id is null then
      raise exception 'cancel_split_mismatch' using errcode = 'P0001',
        detail = format('%s: a trip share of %s with no rider to pay', v_o.ref, v_trip);
    end if;
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
       note, actor_id, idempotency_key)
    values (v_o.runner_id, 'earning', '+', 'completed', v_trip, 0, _order_id,
            'Trip on cancelled order ' || v_o.ref, auth.uid(),
            'cancel-runner:' || _order_id::text)
    on conflict (idempotency_key) do nothing;
  end if;

  -- Admin-control K5: the money the rider laid out on an errand, back to them
  -- out of the customer's payment. Its own key, so the settlement check, the
  -- kept row and this build's proofs can all tell it from the trip fee.
  if v_spend > 0 then
    if v_o.runner_id is null then
      raise exception 'cancel_split_mismatch' using errcode = 'P0001',
        detail = format('%s: an errand spend of %s with no rider to repay', v_o.ref, v_spend);
    end if;
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
       note, actor_id, idempotency_key)
    values (v_o.runner_id, 'earning', '+', 'completed', v_spend, 0, _order_id,
            'Goods you bought for cancelled errand ' || v_o.ref, auth.uid(),
            'cancel-errand-spend:' || _order_id::text)
    on conflict (idempotency_key) do nothing;
  end if;

  return jsonb_build_object('vendor_kobo', v_stall, 'runner_kobo', v_trip,
                            'errand_spend_kobo', v_spend,
                            'vendor_wallet', v_owner,
                            'runner_wallet', case when v_trip > 0 or v_spend > 0 then v_o.runner_id end);
end
$function$;

revoke all on function public.order__cancel_pay_shares(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.order__cancel_pay_shares(uuid, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 4. Errand keeps paid - refunded - stall - rider - errand spend
-- ----------------------------------------------------------------------------
create or replace function public.order__record_retained(_order_id uuid, _at timestamp with time zone default null)
returns bigint
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_o        public.orders%rowtype;
  v_key      text := 'platform:retained:' || _order_id::text;
  v_existing bigint;
  v_paid     bigint;
  v_refunded bigint;
  v_stall    bigint;
  v_rider    bigint;
  v_spend    bigint;
  v_kept     bigint;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  if v_o.status not in ('cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner') then
    return 0;
  end if;

  -- Settled first and cancelled later (a dispute resolved as cancelled): the
  -- money already went where settlement sent it.
  if public.order__was_settled(_order_id) then
    return 0;
  end if;

  select pl.signed_kobo into v_existing from public.platform_ledger pl where pl.idempotency_key = v_key;
  if found then
    return v_existing;
  end if;

  v_paid := public.order__paid_kobo(_order_id);
  select coalesce(sum(t.amount_kobo), 0) into v_refunded
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.type = 'refund' and t.status = 'completed';

  -- What the owner's cancellation split pays the stall and the rider.
  select coalesce(sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end), 0) into v_stall
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.status = 'completed'
     and t.idempotency_key = 'cancel-vendor:' || _order_id::text;
  select coalesce(sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end), 0) into v_rider
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.status = 'completed'
     and t.idempotency_key = 'cancel-runner:' || _order_id::text;
  -- Admin-control K5: and what it repaid the rider for goods they had bought.
  -- Errand keeps nothing of that: it is the rider's own money coming back.
  select coalesce(sum(case t.direction when '+' then t.amount_kobo else -t.amount_kobo end), 0) into v_spend
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.status = 'completed'
     and t.idempotency_key = 'cancel-errand-spend:' || _order_id::text;

  v_kept := v_paid - v_refunded - v_stall - v_rider - v_spend;
  if v_kept <= 0 then
    return 0;
  end if;

  perform public.platform__write(
    'cancellation_retained', v_kept, _order_id, v_o.customer_id, null,
    'Kept on cancelled order ' || v_o.ref, v_key, _at,
    jsonb_build_object('order_ref', v_o.ref, 'status', v_o.status::text,
                       'paid_kobo', v_paid, 'refunded_kobo', v_refunded,
                       'paid_to_stall_kobo', v_stall, 'paid_to_rider_kobo', v_rider,
                       'repaid_errand_spend_kobo', v_spend,
                       'recipient', 'Errand: its share under the owner''s cancellation split (2026-09-17, option A); the stall''s and the rider''s are the cancel-vendor, cancel-runner and cancel-errand-spend wallet rows'));

  return v_kept;
end
$function$;

revoke all on function public.order__record_retained(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.order__record_retained(uuid, timestamptz) to service_role;

-- ----------------------------------------------------------------------------
-- 5. The refund seam: an order that repaid an errand spend is like one that
--    paid a stall or a rider -- a further refund is Errand's own money
-- ----------------------------------------------------------------------------
do $edit$
declare
  v_src text;
  v_new text;
  v_old text := $o$                  and ct.idempotency_key in ('cancel-vendor:' || _order_id::text,
                                             'cancel-runner:' || _order_id::text));$o$;
  v_rep text := $n$                  and ct.idempotency_key in ('cancel-vendor:' || _order_id::text,
                                             'cancel-runner:' || _order_id::text,
                                             -- admin-control K5, 20260918000013
                                             'cancel-errand-spend:' || _order_id::text));$n$;
begin
  select replace(pg_get_functiondef(p.oid), chr(13), '') into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'admin__refund_to_wallet';
  if v_src is null then
    raise exception 'admin__refund_to_wallet not found';
  end if;
  if (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'admin__refund_to_wallet: the cancel-share list is not where this migration expects it';
  end if;
  v_new := replace(v_src, v_old, v_rep);
  execute v_new;
end $edit$;

revoke all on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 6. admin_cancel_order: the repayment, in the same transaction
-- ----------------------------------------------------------------------------
create or replace function public.admin_cancel_order(_order_id uuid, _reason text, _refund_pct integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_order        public.orders%rowtype;
  v_vendor       public.vendors%rowtype;
  v_before       jsonb;
  v_refusal      jsonb;
  v_split        jsonb;
  v_pct          int;
  v_refund_kobo  bigint := 0;
  v_stall        bigint := 0;
  v_trip         bigint := 0;
  v_spend        bigint := 0;
  v_keep         bigint := 0;
  v_kept         bigint;
  v_paid         boolean;
  v_row          jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;

  -- Cancel-split build: the same rule `admin_cancel_preview` reports. Closed
  -- orders only, for an admin: since admin-control K5 an errand whose rider has
  -- already bought the goods CAN be cancelled here, and the rider is repaid.
  v_refusal := public.order__cancel_refusal(_order_id, 'admin');
  if v_refusal is not null then
    raise exception using message = v_refusal ->> 'code', errcode = 'P0001',
      detail = coalesce(v_refusal ->> 'detail', ''), hint = coalesce(v_refusal ->> 'hint', '');
  end if;
  v_before := to_jsonb(v_order);

  -- R3 (fix-second): one definition of paid.
  v_paid := public.order__paid_kobo(_order_id) > 0;

  -- Cancel-split build D1, at the stage the order is in now. `_refund_pct`
  -- overrides the stage's food percentage; 100 is a full refund of everything
  -- the rider did not lay out, and nobody else is paid. On an order that
  -- already settled (a delivered order under dispute) the split does not apply
  -- and the old rule stands.
  v_split       := public.order__cancel_split(_order_id, v_order.status::text, _refund_pct);
  v_pct         := (v_split ->> 'refund_pct')::int;
  v_refund_kobo := (v_split ->> 'refund_kobo')::bigint;
  v_stall       := (v_split ->> 'vendor_kobo')::bigint;
  v_trip        := (v_split ->> 'runner_kobo')::bigint;
  v_spend       := coalesce((v_split ->> 'errand_spend_kobo')::bigint, 0);
  v_keep        := (v_split ->> 'platform_kobo')::bigint;

  update public.orders
     set status = 'cancelled_by_admin',
         cancelled_at = now(),
         cancel_reason = _reason
   where id = _order_id;

  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = _order_id and status = 'pending';

  -- Fix-second R4. An unpaid order may still have a checkout open; expire it,
  -- as customer_cancel_order does, so the cancelled order has no live attempt.
  perform public.order__expire_pending_intents(_order_id, 'cancelled_by_admin');

  if v_order.runner_id is not null then
    update public.runner_status rs
       set status = 'online', last_seen_at = now()
     where rs.user_id = v_order.runner_id and rs.status = 'on_delivery'
       and not exists (select 1 from public.orders o where o.runner_id = v_order.runner_id and o.id <> _order_id
                       and o.status in ('runner_accepted', 'picked_up', 'en_route'));
  end if;

  -- F5: no explicit idem_key on purpose. An admin may cancel-with-refund and
  -- then issue a second, different partial refund; the derived key carries the
  -- amount so the two are not collapsed into one. It runs BEFORE the shares are
  -- written, so it is still the customer's own money and books no expense.
  if v_refund_kobo > 0 then
    perform public.admin__refund_to_wallet(_order_id, v_refund_kobo, _reason,
      jsonb_build_object('pct', v_pct, 'rule', v_split ->> 'rule'));
  end if;

  -- The stall's and the rider's shares (cancel-vendor:, cancel-runner:), and
  -- what the rider laid out on an errand (cancel-errand-spend:, K5).
  perform public.order__cancel_pay_shares(_order_id, v_split);

  -- Everyone whose money moved is told, with the amount. Before this build an
  -- admin cancel told nobody.
  perform public.vendor__notify(v_order.customer_id, 'order_cancelled',
    'Order ' || v_order.ref || ' was cancelled',
    'Errand cancelled this order.'
      || case when v_refund_kobo > 0
              then ' ' || '₦' || to_char(v_refund_kobo / 100.0, 'FM999,999,990.00') || ' is back in your Errand wallet.'
              else '' end,
    _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'refund_kobo', v_refund_kobo), true);

  if v_order.runner_id is not null then
    perform public.runner__notify(v_order.runner_id, 'order_cancelled',
      'Order ' || v_order.ref || ' was cancelled',
      'Errand cancelled this order.'
        || case when v_trip > 0
                then ' You were paid ' || '₦' || to_char(v_trip / 100.0, 'FM999,999,990.00') || ' for the trip.'
                else '' end
        || case when v_spend > 0
                then ' The ' || '₦' || to_char(v_spend / 100.0, 'FM999,999,990.00') || ' you spent on the goods is back in your wallet.'
                else '' end
        || ' You are free to take another.',
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'runner_kobo', v_trip,
                                    'errand_spend_kobo', v_spend), true);
  end if;

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  if v_vendor.owner_id is not null and v_order.status <> 'created' then
    perform public.vendor__notify(v_vendor.owner_id, 'order_cancelled',
      'Order ' || v_order.ref || ' was cancelled',
      'Errand cancelled it. Stop preparing this one.'
        || case when v_stall > 0
                then ' You received ' || '₦' || to_char(v_stall / 100.0, 'FM999,999,990.00') || ' for the food you prepared.'
                else '' end,
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'vendor_kobo', v_stall), true);
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'cancelled_by_admin', auth.uid(),
          jsonb_build_object('reason', _reason, 'refund_kobo', v_refund_kobo, 'refund_pct', v_pct,
                             'previous_status', v_order.status,
                             'rule', v_split ->> 'rule', 'paid_kobo', (v_split ->> 'paid_kobo')::bigint,
                             'vendor_kobo', v_stall, 'runner_kobo', v_trip, 'platform_kobo', v_keep,
                             'errand_spend_kobo', v_spend,
                             'override_pct', _refund_pct));

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('order_cancelled', 'order', _order_id, v_before,
                              v_row || jsonb_build_object('cancel_split', v_split));

  -- Errand's share on the ledger, exactly the split's, then the check, last,
  -- inside the transaction. A settled order keeps nothing here (the writer
  -- skips it) and the split said 0.
  v_kept := public.order__record_retained(_order_id);
  if v_kept is distinct from v_keep then
    raise exception 'cancel_split_mismatch' using errcode = 'P0001',
      detail = format('%s: Errand kept %s, the split says %s', v_order.ref, v_kept, v_keep);
  end if;
  perform public.order_settlement_check(_order_id);

  return v_row;
end;
$function$;

revoke all on function public.admin_cancel_order(uuid, text, int) from public, anon;
grant execute on function public.admin_cancel_order(uuid, text, int) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. admin_cancel_preview keeps its keys and gains the repayment
-- ----------------------------------------------------------------------------
create or replace function public.admin_cancel_preview(_order_id uuid, _refund_pct integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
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
      'vendor_kobo', null, 'runner_kobo', null, 'platform_kobo', null,
      -- admin-control K5: the same keys the allowed shape carries, so a reader
      -- never has to ask which shape it is holding.
      'errand_spend_kobo', null, 'errand_spend_recorded_kobo', null);
  end if;

  return public.order__cancel_split(_order_id, v_o.status::text, _refund_pct)
      || jsonb_build_object('stage', v_o.status::text, 'allowed', true, 'refusal', null, 'hint', null);
end
$function$;

revoke all on function public.admin_cancel_preview(uuid, int) from public, anon;
grant execute on function public.admin_cancel_preview(uuid, int) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. K6: a dispute resolved as cancelled pays through the split
-- ----------------------------------------------------------------------------
create or replace function public.admin_resolve_dispute(_order_id uuid, _outcome text, _resolution text, _refund_kobo bigint default 0)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_order     public.orders%rowtype;
  v_vendor    public.vendors%rowtype;
  v_settled   boolean;
  v_split     jsonb;
  v_refund    bigint := 0;
  v_stall     bigint := 0;
  v_trip      bigint := 0;
  v_spend     bigint := 0;
  v_keep      bigint := 0;
  v_kept      bigint;
  v_row       jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.status <> 'disputed' then raise exception 'not_disputed' using errcode = 'P0001'; end if;
  if _outcome not in ('delivered', 'cancelled') then raise exception 'bad_outcome' using errcode = 'P0001'; end if;

  v_settled := public.order__was_settled(_order_id);

  -- F5 / four-sides live defect 7. Before any write. Resolving as `delivered`
  -- an order that never went through settlement would mint a delivered order
  -- with no vendor earning, no runner fee and no ledger rows, and every
  -- settlement check on it from then on would raise. There is no repair for
  -- that from inside this function: the rider was never paid, the stall was
  -- never paid, and inventing those rows here would be inventing a delivery.
  if _outcome = 'delivered' and not v_settled then
    raise exception 'dispute_never_settled' using errcode = 'P0001',
      detail = v_order.ref,
      hint = 'This order never went through delivery settlement, so marking it delivered would leave money unaccounted for. Resolve it as cancelled, with a refund if the customer is owed one.';
  end if;

  -- Admin-control K6. A dispute that ends as a cancellation on an order that
  -- never settled is a cancellation: it pays the stall for food it prepared,
  -- the rider for a trip they accepted (nothing if they are the one who
  -- reported the problem) and for goods they had already bought, and Errand its
  -- service -- exactly as `admin_cancel_order` would at the stage the order was
  -- disputed FROM. The admin's own refund figure wins when it is larger, and the
  -- extra comes out of Errand's share first, then the rider's trip, then the
  -- stall's food. Until now everything not refunded was kept as Errand's, so a
  -- stall that had cooked got nothing here while the other button paid it.
  if _outcome = 'cancelled' and not v_settled then
    v_split  := public.order__cancel_split(_order_id, v_order.status::text, null, greatest(coalesce(_refund_kobo, 0), 0));
    v_refund := (v_split ->> 'refund_kobo')::bigint;
    v_stall  := (v_split ->> 'vendor_kobo')::bigint;
    v_trip   := (v_split ->> 'runner_kobo')::bigint;
    v_spend  := coalesce((v_split ->> 'errand_spend_kobo')::bigint, 0);
    v_keep   := (v_split ->> 'platform_kobo')::bigint;
  end if;

  if _outcome = 'delivered' then
    update public.orders
       set status = 'delivered', delivered_at = coalesce(delivered_at, now())
     where id = _order_id;
  else
    update public.orders
       set status = 'cancelled_by_admin', cancelled_at = coalesce(cancelled_at, now()), cancel_reason = _resolution
     where id = _order_id;

    -- An order under dispute can still hold a pending offer or a live checkout,
    -- and the rider it was taken from is free once it is closed.
    update public.runner_offers
       set status = 'expired', responded_at = now()
     where order_id = _order_id and status = 'pending';
    perform public.order__expire_pending_intents(_order_id, 'cancelled_by_admin');
    if v_order.runner_id is not null then
      update public.runner_status rs
         set status = 'online', last_seen_at = now()
       where rs.user_id = v_order.runner_id and rs.status = 'on_delivery'
         and not exists (select 1 from public.orders o where o.runner_id = v_order.runner_id and o.id <> _order_id
                         and o.status in ('runner_accepted', 'picked_up', 'en_route'));
    end if;
  end if;

  -- F5: the derived key again, deliberately. Two dispute resolutions on one
  -- order are impossible (the status guard above), but a dispute refund and a
  -- later manual refund of a different amount are not, and must not collide.
  -- On a never-settled cancellation the amount is the split's (or the admin's,
  -- when theirs is larger) and it is written BEFORE the shares, so it is still
  -- the customer's own money and books no expense.
  if v_split is not null then
    if v_refund > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund, _resolution,
        jsonb_build_object('kind', 'dispute', 'rule', v_split ->> 'rule',
                           'refund_source', v_split ->> 'refund_source'));
    end if;
    perform public.order__cancel_pay_shares(_order_id, v_split);

    perform public.vendor__notify(v_order.customer_id, 'order_cancelled',
      'Order ' || v_order.ref || ' was cancelled',
      'Errand closed the review and cancelled this order.'
        || case when v_refund > 0
                then ' ' || '₦' || to_char(v_refund / 100.0, 'FM999,999,990.00') || ' is back in your Errand wallet.'
                else '' end,
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'kind', 'dispute',
                                    'refund_kobo', v_refund), true);

    if v_order.runner_id is not null and (v_trip > 0 or v_spend > 0) then
      perform public.runner__notify(v_order.runner_id, 'order_cancelled',
        'Order ' || v_order.ref || ' was cancelled',
        'Errand closed the review and cancelled this order.'
          || case when v_trip > 0
                  then ' You were paid ' || '₦' || to_char(v_trip / 100.0, 'FM999,999,990.00') || ' for the trip.'
                  else '' end
          || case when v_spend > 0
                  then ' The ' || '₦' || to_char(v_spend / 100.0, 'FM999,999,990.00') || ' you spent on the goods is back in your wallet.'
                  else '' end
          || ' You are free to take another.',
        _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'kind', 'dispute',
                                      'runner_kobo', v_trip, 'errand_spend_kobo', v_spend), true);
    end if;

    select * into v_vendor from public.vendors where id = v_order.vendor_id;
    if v_vendor.owner_id is not null and v_stall > 0 then
      perform public.vendor__notify(v_vendor.owner_id, 'order_cancelled',
        'Order ' || v_order.ref || ' was cancelled',
        'Errand closed the review and cancelled it. You received '
          || '₦' || to_char(v_stall / 100.0, 'FM999,999,990.00') || ' for the food you prepared.',
        _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'admin', 'kind', 'dispute',
                                      'vendor_kobo', v_stall), true);
    end if;
  elsif coalesce(_refund_kobo, 0) > 0 then
    -- A settled order (a delivered one under dispute), or the delivered
    -- outcome: unchanged. R3 (fix-second): capped at what is still refundable
    -- of what was paid through Errand, not at the order's total.
    v_refund := least(_refund_kobo, public.order__refundable_kobo(_order_id));
    if v_refund > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund, _resolution, jsonb_build_object('kind', 'dispute'));
    end if;
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'note_added', auth.uid(),
          jsonb_build_object('kind', 'dispute_resolved', 'outcome', _outcome, 'resolution', _resolution,
                             'refund_kobo', v_refund)
            || case when v_split is null then '{}'::jsonb
                    else jsonb_build_object('rule', v_split ->> 'rule',
                                            'refund_source', v_split ->> 'refund_source',
                                            'admin_refund_kobo', (v_split ->> 'admin_refund_kobo')::bigint,
                                            'vendor_kobo', v_stall, 'runner_kobo', v_trip,
                                            'errand_spend_kobo', v_spend, 'platform_kobo', v_keep,
                                            'split_stage', v_split ->> 'split_stage') end);

  select to_jsonb(x) into v_row from public.admin_orders x where x.id = _order_id;
  perform public.admin__audit('dispute_resolved', 'order', _order_id, to_jsonb(v_order),
                              v_row || case when v_split is null then '{}'::jsonb
                                            else jsonb_build_object('cancel_split', v_split) end);

  -- F5. Last, inside the transaction. On the `delivered` outcome this is a real
  -- assertion, not a skip: the order is delivered and its money must add up.
  -- Fix-second R2: a dispute resolved as cancelled with less than a full refund
  -- keeps the rest. Writes nothing for the delivered outcome or a settled order.
  v_kept := public.order__record_retained(_order_id);
  if v_split is not null and v_kept is distinct from v_keep then
    raise exception 'cancel_split_mismatch' using errcode = 'P0001',
      detail = format('%s: Errand kept %s, the split says %s', v_order.ref, v_kept, v_keep);
  end if;
  perform public.order_settlement_check(_order_id);

  return v_row;
end;
$function$;

revoke all on function public.admin_resolve_dispute(uuid, text, text, bigint) from public, anon;
grant execute on function public.admin_resolve_dispute(uuid, text, text, bigint) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 9. What resolving a dispute as cancelled would pay (for the dispute dialog)
-- ----------------------------------------------------------------------------
create or replace function public.admin_dispute_preview(_order_id uuid, _refund_kobo bigint default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_o       public.orders%rowtype;
  v_settled boolean;
  v_refund  bigint;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_o from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  if v_o.status <> 'disputed' then
    return jsonb_build_object(
      'order_id', _order_id, 'ref', v_o.ref, 'stage', v_o.status::text,
      'allowed', false, 'refusal', 'not_disputed',
      'hint', 'Only an order under review can be resolved.',
      'settled', null, 'can_resolve_delivered', false,
      'rule', null, 'refund_pct', null, 'is_errand', v_o.type = 'custom_errand',
      'paid_kobo', null, 'already_refunded_kobo', null, 'refund_kobo', null,
      'vendor_kobo', null, 'runner_kobo', null, 'platform_kobo', null,
      'errand_spend_kobo', null, 'errand_spend_recorded_kobo', null,
      'admin_refund_kobo', null, 'refund_source', null);
  end if;

  v_settled := public.order__was_settled(_order_id);

  -- A delivered order under dispute: settlement already paid everybody, so
  -- resolving it as cancelled only refunds what the admin types, capped at what
  -- is still refundable. Resolving it as delivered is allowed here and nowhere
  -- else (`dispute_never_settled`).
  if v_settled then
    v_refund := least(greatest(coalesce(_refund_kobo, 0), 0), public.order__refundable_kobo(_order_id));
    return jsonb_build_object(
      'order_id', _order_id, 'ref', v_o.ref, 'stage', v_o.status::text,
      'allowed', true, 'refusal', null, 'hint', null,
      'settled', true, 'can_resolve_delivered', true,
      'rule', 'already_settled', 'refund_pct', null, 'is_errand', v_o.type = 'custom_errand',
      'paid_kobo', public.order__paid_kobo(_order_id),
      'already_refunded_kobo', public.order__paid_kobo(_order_id) - public.order__refundable_kobo(_order_id),
      'refund_kobo', v_refund,
      'vendor_kobo', 0, 'runner_kobo', 0, 'platform_kobo', 0,
      'errand_spend_kobo', 0, 'errand_spend_recorded_kobo', 0,
      'admin_refund_kobo', greatest(coalesce(_refund_kobo, 0), 0), 'refund_source', 'admin');
  end if;

  return public.order__cancel_split(_order_id, v_o.status::text, null, greatest(coalesce(_refund_kobo, 0), 0))
      || jsonb_build_object('stage', v_o.status::text, 'allowed', true, 'refusal', null, 'hint', null,
                            'settled', false, 'can_resolve_delivered', false);
end
$function$;

revoke all on function public.admin_dispute_preview(uuid, bigint) from public, anon;
grant execute on function public.admin_dispute_preview(uuid, bigint) to authenticated, service_role;

comment on function public.admin_dispute_preview(uuid, bigint) is
  'What resolving this dispute as cancelled would pay, for the admin dispute dialog (admin-control K6). Same shape as admin_cancel_preview plus settled / can_resolve_delivered, with the admin''s refund figure applied: on a never-settled order it runs order__cancel_split at the stage the order was disputed from, and the admin''s figure wins when it is larger than the split''s refund.';

-- ----------------------------------------------------------------------------
-- 10. Nothing on the books moved
-- ----------------------------------------------------------------------------
do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'order__cancel_split'
                    and p.prosrc like '%errand_spend_kobo%'
                    and p.pronargs = 4) then
    raise exception 'the errand repayment and the admin refund figure did not land in order__cancel_split';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = 'order__cancel_split' and p.pronargs <> 4) then
    raise exception 'the old three-argument order__cancel_split is still there';
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'order__cancel_pay_shares'
                    and p.prosrc like '%cancel-errand-spend:%') then
    raise exception 'the errand repayment row did not land in order__cancel_pay_shares';
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'admin__refund_to_wallet'
                    and p.prosrc like '%cancel-errand-spend:%') then
    raise exception 'the errand repayment key did not land in admin__refund_to_wallet';
  end if;

  for r in
    select o.id from public.orders o
     where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    v_seen := v_seen + 1;
  end loop;
  raise notice 'the admin money powers: % delivered, cancelled or failed order(s) balance', v_seen;
end $sanity$;
