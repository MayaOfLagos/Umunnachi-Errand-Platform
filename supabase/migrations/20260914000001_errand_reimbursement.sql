-- Errands: pay the rider back, return the change, and make the check stricter.
-- ============================================================================
-- Seven delivered errands hold money that reached nobody. Measured on the
-- shared database, twice:
--
--   charged to customers as subtotal   48,500.00
--   spent out of riders' own pockets   46,756.00   <- never repaid
--   change never returned                1,744.00
--
-- E14108 E14119 E14137 E14150 E14161 E14170 E14183. Every one of them PASSES
-- order_settlement_check, which is the dangerous part: settle__components
-- declares `goods_budget` accounted-for merely by existing, with no
-- requirement that it reached a wallet, the ledger or the debt ledger. Obiora
-- carved that component out deliberately and was right to name the money
-- rather than hide it — but it means the platform's strongest money check
-- cannot see this hole, and would not see it growing.
--
-- THE DECISION, taken by the platform owner on 2026-09-14: the budget is
-- charged up front and the change is returned. The rider never risks their own
-- money, and the customer gets back what was not spent, because it was their
-- money and they never agreed to round up.
--
-- That also reverses Adanna's `subtotal_kobo = 0` for new errands, and her
-- reasoning deserves stating rather than overwriting: she set it to zero
-- BECAUSE nothing repaid the rider, so charging the budget would have minted
-- an eighth broken errand on every order behind a green tick. That was correct
-- while it was true. This migration makes it untrue first, in the same
-- transaction, and only then charges again.
--
-- WHY THE SPEND IS ITS OWN RPC rather than a new argument to
-- runner_confirm_delivery: adding a parameter to an existing function creates
-- an OVERLOAD in Postgres, not a replacement, and every three-argument call
-- from the runner app would become ambiguous. It also models the real thing
-- better — a rider records what they spent at the shop, with the receipt, and
-- confirms delivery at the door.
--
-- ORDER OF OPERATIONS MATTERS HERE. The historical seven are repaired BEFORE
-- `goods_budget` is removed from the check. Removing it first would make all
-- seven fail; repairing first means the component has nothing left to name,
-- which is the actual finish line: the check gets STRICTER, not looser.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Where the receipt lives
-- ----------------------------------------------------------------------------

alter table public.custom_errand_details
  add column if not exists receipt_path      text,
  add column if not exists spend_recorded_at timestamptz;

comment on column public.custom_errand_details.reimbursement_kobo is
  'What the rider actually spent on the goods. Written by '
  'runner_record_errand_spend and paid back to the rider by '
  'settle__errand_goods during delivery. Never greater than budget_kobo — the '
  'cap the customer authorised is the whole point of the cap.';

-- ----------------------------------------------------------------------------
-- 2. The rider records what they spent
-- ----------------------------------------------------------------------------

create or replace function public.runner_record_errand_spend(
  _order_id uuid, _spent_kobo bigint, _receipt_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_id     uuid := public.runner__resolve();
  v_order  public.orders%rowtype;
  v_detail public.custom_errand_details%rowtype;
begin
  perform public.runner__require_active(v_id);

  select * into v_order from public.orders where id = _order_id for update;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if v_order.runner_id is distinct from v_id then
    raise exception 'not_your_order' using errcode = '42501';
  end if;
  if v_order.type <> 'custom_errand' then
    raise exception 'not_an_errand' using errcode = 'P0001';
  end if;
  if v_order.status not in ('picked_up', 'en_route', 'runner_accepted') then
    raise exception 'wrong_status' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  select * into v_detail from public.custom_errand_details where order_id = _order_id;
  if not found then raise exception 'errand_details_missing' using errcode = 'P0001'; end if;

  if _spent_kobo is null or _spent_kobo < 0 then
    raise exception 'spend_invalid' using errcode = 'P0001';
  end if;

  -- The cap the customer authorised. An overspend is not a silent charge; it
  -- needs the customer to agree, and that flow does not exist yet.
  if _spent_kobo > v_detail.budget_kobo then
    raise exception 'spend_over_budget' using errcode = 'P0001',
      detail = format('spent %s, budget %s', _spent_kobo, v_detail.budget_kobo),
      hint = 'Ask the customer to approve the extra before buying above the budget.';
  end if;

  -- Same rule as the delivery photo: proof lives in the rider's own folder.
  if coalesce(trim(_receipt_path), '') = '' then
    raise exception 'receipt_required' using errcode = 'P0001';
  end if;
  if split_part(_receipt_path, '/', 1) <> v_id::text then
    raise exception 'invalid_receipt_path' using errcode = 'P0001',
      detail = 'must be <runner_id>/<file> inside the runner-media bucket';
  end if;

  update public.custom_errand_details
     set reimbursement_kobo = _spent_kobo,
         receipt_path       = _receipt_path,
         spend_recorded_at  = now()
   where order_id = _order_id;

  perform public.runner__audit(v_id, 'errand.spend_recorded', 'order', _order_id,
    jsonb_build_object('spent_kobo', _spent_kobo, 'budget_kobo', v_detail.budget_kobo,
                       'change_kobo', v_detail.budget_kobo - _spent_kobo));

  return jsonb_build_object(
    'order_id', _order_id,
    'spent_kobo', _spent_kobo,
    'budget_kobo', v_detail.budget_kobo,
    'change_kobo', v_detail.budget_kobo - _spent_kobo
  );
end;
$fn$;

revoke all on function public.runner_record_errand_spend(uuid, bigint, text) from public, anon;
grant execute on function public.runner_record_errand_spend(uuid, bigint, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. The seam that moves the goods money
-- ----------------------------------------------------------------------------
-- Follows Obiora's pattern: a named function with a frozen shape, called from
-- inside runner_confirm_delivery's single transaction, with deterministic
-- idempotency keys so a retried settlement is a no-op rather than a second
-- payment.

create or replace function public.settle__errand_goods(_order_id uuid, _runner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_order  public.orders%rowtype;
  v_detail public.custom_errand_details%rowtype;
  v_spent  bigint;
  v_change bigint;
begin
  select * into v_order from public.orders where id = _order_id;
  if not found or v_order.type <> 'custom_errand' then
    return jsonb_build_object('reimbursed_kobo', 0, 'change_kobo', 0, 'applies', false);
  end if;

  select * into v_detail from public.custom_errand_details where order_id = _order_id;
  if not found or v_detail.reimbursement_kobo is null then
    return jsonb_build_object('reimbursed_kobo', 0, 'change_kobo', 0, 'applies', false);
  end if;

  v_spent  := greatest(0::bigint, least(v_detail.budget_kobo, v_detail.reimbursement_kobo));
  v_change := v_detail.budget_kobo - v_spent;

  -- The rider gets back exactly what they laid out.
  if v_spent > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (_runner_id, 'adjustment', '+', 'completed', v_spent, 0, _order_id,
            'Errand goods reimbursed', 'errand-reimbursement:' || _order_id::text)
    on conflict (idempotency_key) do nothing;
  end if;

  -- The change goes back to the customer. It was their money and they never
  -- agreed to round up. Written here rather than through
  -- admin__refund_to_wallet, which keys on gen_random_uuid() and therefore
  -- cannot dedupe a retry.
  if v_change > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (v_order.customer_id, 'refund', '+', 'completed', v_change, 0, _order_id,
            'Errand change returned', 'errand-change:' || _order_id::text)
    on conflict (idempotency_key) do nothing;
  end if;

  return jsonb_build_object('reimbursed_kobo', v_spent, 'change_kobo', v_change, 'applies', true);
end;
$fn$;

revoke all on function public.settle__errand_goods(uuid, uuid) from public, anon, authenticated;
grant execute on function public.settle__errand_goods(uuid, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 4. Settlement calls the new seam
-- ----------------------------------------------------------------------------
-- Obiora's function, reproduced with exactly two additions: one declaration and
-- one call. Extracted from 20260911000001 mechanically rather than retyped —
-- a money function transcribed by hand is a money function with a typo in it.

create or replace function public.runner_confirm_delivery(_order_id uuid, _otp text default null, _photo_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_id           uuid := public.runner__resolve();
  v_order        public.orders%rowtype;
  v_vendor       public.vendors%rowtype;
  v_name         text;
  v_otp          text := regexp_replace(coalesce(_otp, ''), '[^0-9]', '', 'g');
  v_photo        text := nullif(trim(coalesce(_photo_path, '')), '');
  v_need_photo   boolean;
  v_commission   numeric;
  v_vendor_net   bigint := 0;
  v_vendor_take  bigint := 0;
  v_service_fee  bigint := 0;
  v_fee          bigint;          -- the rider's GROSS pay (seam 1)
  v_net_fee      bigint;          -- what actually reaches the wallet
  v_tip          bigint;
  v_errand       jsonb := '{}'::jsonb;
  v_mode         text;
  v_comm_row     jsonb;
  v_comm         bigint := 0;
  v_margin       bigint := 0;
  v_take         bigint := 0;
  v_debt         bigint := 0;
  v_now          timestamptz := now();
  v_balance      bigint;
begin
  v_order := public.runner__lock_order(_order_id);

  if v_order.status not in ('picked_up', 'en_route') then
    raise exception 'bad_status' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  select coalesce((s.value)::boolean, true) into v_need_photo
  from public.admin_settings s where s.key = 'runner.delivery_photo_required';

  if coalesce(v_need_photo, true) and v_photo is null then
    raise exception 'photo_required' using errcode = 'P0001';
  end if;

  -- Keep the regex bound under 255: Postgres rejects a larger repetition count
  -- at RUN time, not at CREATE FUNCTION time.
  if v_photo is not null and v_photo !~ ('^' || v_id::text || '/[^/].{0,200}$') then
    raise exception 'invalid_photo_path' using errcode = 'P0001',
      detail = 'must be <runner_id>/<file> inside the runner-media bucket';
  end if;

  if v_order.delivery_otp_hash is not null then
    perform public.runner__guard_attempts(v_id, _order_id, 'delivery.wrong_otp');
    if v_otp = '' or extensions.crypt(v_otp, v_order.delivery_otp_hash) <> v_order.delivery_otp_hash then
      -- See the note on runner__guard_attempts: an audit row written here would
      -- be rolled back by the raise. runner_log_event('delivery.wrong_otp')
      -- from the client is what records it.
      raise exception 'wrong_otp' using errcode = 'P0001';
    end if;
  end if;

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  -- §3.1 step 1 — what the rider is paid, and the tip.
  v_fee         := coalesce(public.settle__resolve_runner_fee(_order_id), 0);
  v_tip         := coalesce(v_order.tip_kobo, 0);
  v_service_fee := coalesce(v_order.service_fee_kobo, 0);

  -- §3.1 step 2 — how the customer paid.
  v_mode := coalesce(public.settle__payment_mode(_order_id), 'digital');

  -- §3.1 step 3 — the rider's commission.
  v_comm_row := public.settle__runner_commission(_order_id, v_id, v_fee);
  -- Clamped, not trusted. A seam is a place another agent's code runs inside
  -- the money path; a commission larger than the fee or smaller than nothing
  -- would credit a negative amount and trip the wallet's own guard with a
  -- confusing error. Clamp here, where the intent is obvious.
  v_comm    := greatest(0::bigint, least(v_fee, coalesce((v_comm_row ->> 'commission_kobo')::bigint, 0)));
  v_net_fee := v_fee - v_comm;

  update public.orders
     set status              = 'delivered',
         delivered_at        = v_now,
         delivery_photo_path = coalesce(v_photo, delivery_photo_path),
         eta_minutes         = null
   where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'delivered', v_id,
          jsonb_build_object('photo', v_photo, 'otp_checked', v_order.delivery_otp_hash is not null,
                             'fee_kobo', v_fee, 'tip_kobo', v_tip,
                             'commission_kobo', v_comm, 'payment_mode', v_mode));

  -- money -------------------------------------------------------------------
  -- §3.1 step 4 — the vendor, unchanged, and the commission Errand keeps.
  -- Commission is charged on the SUBTOTAL, not the order total: the delivery
  -- fee is the rider's money and the service fee is already the platform's.
  if v_vendor.id is not null then
    v_commission := coalesce(v_vendor.commission_pct,
                             (select (s.value #>> '{}')::numeric from public.admin_settings s where s.key = 'pricing.vendor_commission_pct'),
                             10.0);
    v_vendor_net  := round(coalesce(v_order.subtotal_kobo, 0) * (1 - v_commission / 100.0));
    v_vendor_take := coalesce(v_order.subtotal_kobo, 0) - v_vendor_net;

    if v_vendor_net > 0 then
      insert into public.wallet_transactions
        (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
      values (v_vendor.owner_id, 'earning', '+', 'completed', v_vendor_net, 0, _order_id,
              'Order earnings (' || rtrim(rtrim(to_char(v_commission, 'FM999999990.00'), '0'), '.') || '% commission)',
              'vendor-earning:' || _order_id::text);
    end if;

    perform public.record_platform_ledger(
      'vendor_commission', v_vendor_take, _order_id, v_vendor.owner_id, v_vendor.id,
      'Vendor commission on ' || v_order.ref,
      'platform:vendor_commission:' || _order_id::text);
  end if;

  -- §3.1 step 5 — the customer's service fee.
  perform public.record_platform_ledger(
    'service_fee', v_service_fee, _order_id, v_order.customer_id, v_order.vendor_id,
    'Service fee on ' || v_order.ref,
    'platform:service_fee:' || _order_id::text);

  -- §3.1 step 6 — the rider. The NET reaches the wallet and the commission is
  -- recorded against the platform. Two rows in two ledgers, never a debit
  -- against a wallet that never held the gross.
  if v_net_fee > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (v_id, 'earning', '+', 'completed', v_net_fee, 0, _order_id,
            case when v_comm > 0
                 then 'Delivery fee ₦' || to_char(v_fee / 100.0, 'FM999,999,990.00')
                      || ' less Errand commission ₦' || to_char(v_comm / 100.0, 'FM999,999,990.00')
                 else 'Delivery fee' end,
            'runner-fee:' || _order_id::text);
  end if;

  -- Tips are never a lever. 100% of every tip reaches the rider, always.
  if v_tip > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (v_id, 'tip', '+', 'completed', v_tip, 0, _order_id, 'Tip', 'runner-tip:' || _order_id::text);
  end if;

  perform public.record_platform_ledger(
    'runner_commission', v_comm, _order_id, v_id, v_order.vendor_id,
    'Runner commission on ' || v_order.ref
      || coalesce(' (' || nullif(v_comm_row ->> 'rate_pct', '') || '%)', ''),
    'platform:runner_commission:' || _order_id::text);

  -- The spread between what the customer was charged for delivery and what the
  -- rider is paid. Zero today, because ADR-005 ships the two equal. The moment
  -- the pricing engine diverges them this is the difference, and without a row
  -- for it the settlement invariant would fail on the first discounted
  -- delivery. Positive is margin Errand keeps; negative is Errand topping the
  -- rider up (rain pay, market-day uplift), which is a runner incentive.
  v_margin := coalesce(v_order.delivery_fee_kobo, 0) - v_fee;
  if v_margin > 0 then
    perform public.record_platform_ledger(
      'adjustment', v_margin, _order_id, v_order.customer_id, v_order.vendor_id,
      'Delivery margin on ' || v_order.ref,
      'platform:delivery_margin:' || _order_id::text);
  elsif v_margin < 0 then
    perform public.record_platform_ledger(
      'runner_incentive', v_margin, _order_id, v_id, v_order.vendor_id,
      'Delivery top-up on ' || v_order.ref,
      'platform:delivery_margin:' || _order_id::text);
  end if;

  v_take := v_vendor_take + v_service_fee + v_comm + v_margin;

  -- §3.1 step 7 — cash on delivery: the rider collected the customer's whole
  -- payment, so he owes Errand the vendor's share and the platform's.
  if v_mode = 'cash' then
    v_debt := coalesce(public.settle__runner_debt(_order_id, v_id, v_vendor_net + v_take, 'cash_collected'), 0);
  end if;

  -- the rider is free again -------------------------------------------------
  update public.runner_status
     set status = case when status = 'suspended' then status else 'online' end,
         last_seen_at = v_now
   where user_id = v_id;

  update public.runners set trips_count = trips_count + 1 where user_id = v_id;

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_id;

  -- who hears about it ------------------------------------------------------
  perform public.runner__notify(v_order.customer_id, 'delivered',
    'Order ' || v_order.ref || ' delivered',
    coalesce(v_name, 'Your runner') || ' marked it delivered. Rate the trip so other riders know.',
    _order_id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);

  if v_vendor.owner_id is not null then
    perform public.runner__notify(v_vendor.owner_id, 'order_delivered',
      'Order ' || v_order.ref || ' delivered',
      '₦' || to_char(v_vendor_net / 100.0, 'FM999,999,990.00') || ' has been added to your wallet.',
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'earning_kobo', v_vendor_net), false);
  end if;

  perform public.runner__audit(v_id, 'delivery.completed', 'order', _order_id,
    jsonb_build_object('order_ref', v_order.ref, 'fee_kobo', v_fee, 'tip_kobo', v_tip,
                       'commission_kobo', v_comm, 'net_fee_kobo', v_net_fee,
                       'earnings_kobo', v_net_fee + v_tip, 'vendor_net_kobo', v_vendor_net,
                       'platform_take_kobo', v_take, 'payment_mode', v_mode, 'debt_kobo', v_debt,
                       'photo_path', v_photo, 'otp_checked', v_order.delivery_otp_hash is not null,
                       'ride_seconds', greatest(0, extract(epoch from (v_now - coalesce(v_order.picked_up_at, v_order.accepted_at, v_order.placed_at))))::int));

  if v_comm > 0 then
    perform public.runner__audit(v_id, 'commission.charged', 'order', _order_id,
      jsonb_build_object('order_ref', v_order.ref, 'fee_kobo', v_fee, 'commission_kobo', v_comm,
                         'rate_pct', v_comm_row ->> 'rate_pct', 'cap_kobo', v_comm_row ->> 'cap_kobo',
                         'source', v_comm_row ->> 'source', 'plan_code', v_comm_row ->> 'plan_code'));
  end if;

  -- §3.1 step 8 — last, and inside the transaction. If the money does not add
  -- up, everything above this line is rolled back.
  -- §3.1 step 7b — an errand's goods money. The rider is paid back exactly what
  -- they laid out, and the change goes to the customer. Added 2026-09-14; until
  -- then an errand's budget was charged to the customer and reached nobody, and
  -- settle__components declared it accounted-for merely by existing.
  --
  -- Placed before the check on purpose: after this runs, every kobo of an
  -- errand has landed somewhere real, which is what lets `goods_budget` be
  -- deleted from the check below rather than kept as a name for a hole.
  v_errand := public.settle__errand_goods(_order_id, v_id);

  perform public.order_settlement_check(_order_id);

  return jsonb_build_object(
    'order_id',        _order_id,
    'ref',             v_order.ref,
    'status',          'delivered',
    'fee_kobo',        v_fee,
    'commission_kobo', v_comm,
    'net_fee_kobo',    v_net_fee,
    'tip_kobo',        v_tip,
    'earnings_kobo',   v_net_fee + v_tip,
    'balance_kobo',    coalesce(v_balance, 0),
    'payment_mode',    v_mode,
    'debt_kobo',       v_debt,
    'delivered_at',    v_now,
    'today',           public.runner__today_row(v_id)
  );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5. The budget is charged again
-- ----------------------------------------------------------------------------
-- Adanna's function with two lines changed, extracted mechanically. Her zero
-- was right while nothing repaid the rider; sections 2 to 4 above make that
-- untrue, and this is the same transaction.

create or replace function public.quote_errand_pricing(
  _dropoff     geography(point, 4326),
  _budget_kobo bigint      default 0,
  _village_id  uuid        default null,
  _at          timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_at            timestamptz := coalesce(_at, now());
  v_budget        bigint := greatest(coalesce(_budget_kobo, 0), 0);
  v_pickup        geography(point, 4326);
  v_pickup_name   text;
  v_pickup_src    text;
  v_pickup_id     uuid;
  v_distance_m    int;
  v_village_id    uuid;
  v_village_name  text;
  v_village_src   text;
  v_base          bigint;
  v_per_km        numeric;
  v_distance_kobo bigint;
  v_pre_kobo      bigint;
  v_night         numeric;
  v_surge         numeric;
  v_rain          numeric;
  v_market        numeric;
  v_market_day    text;
  v_raw_fee       numeric;   -- numeric until after the clamp, so a wild
                             -- multiplier cannot overflow bigint mid-quote
  v_min_fee       bigint;
  v_max_fee       bigint;
  v_fee           bigint;
  v_clamped       text;
  v_service       bigint;
  v_runner_pct    numeric;
  v_runner_fee    bigint;
begin
  if _dropoff is null then
    raise exception 'dropoff_required' using errcode = 'P0001',
      detail = 'quote_errand_pricing measures the distance itself; it needs the delivery point.';
  end if;

  -- WHICH VILLAGE IS BEING DELIVERED TO, for surge — and it is DERIVED FROM THE
  -- POINT, not taken from `_village_id`.
  --
  -- `quote_order_pricing` takes a village and trusts it, which is the shape
  -- `20260912000008` had to go and fix at the seam after Nneka found a client
  -- could name a cheaper village and halve its own delivery fee. This function
  -- is granted to `authenticated` exactly as that one is, so it is reachable by
  -- a client directly. Seam 2 already derives the village before calling here,
  -- so today the argument is always honest — but "the only caller happens to be
  -- careful" is not a property, it is a coincidence waiting for a second caller.
  --
  -- So `address__village` (Nneka's, `20260912000003`) decides, and `_village_id`
  -- is a fallback used only when the point resolves to nothing at all. That is
  -- strictly less trusting than the argument allows, it keeps the signature
  -- Nkiru's request named, and it deletes the boundary-then-nearest walk I had
  -- restated here — the service radius is now `address__service_radius_m()`
  -- rather than a hardcoded 10km, which is one fewer number to keep in step.
  v_village_id := public.address__village(_dropoff);
  if v_village_id is not null then
    v_village_src := 'point';
  elsif _village_id is not null then
    select v.id into v_village_id from public.villages v where v.id = _village_id;
    if v_village_id is not null then
      v_village_src := 'fallback_given';
    end if;
  end if;

  select v.name into v_village_name from public.villages v where v.id = v_village_id;

  -- the pickup an errand does not have: nearest market, then the village
  -- centre, then the dropoff itself.
  select m.id, m.name, m.location into v_pickup_id, v_pickup_name, v_pickup
    from public.markets m
   order by ST_Distance(m.location, _dropoff) asc
   limit 1;
  if v_pickup is not null then
    v_pickup_src := 'nearest_market';
  end if;

  if v_pickup is null and v_village_id is not null then
    select v.location, v.name into v_pickup, v_pickup_name
      from public.villages v where v.id = v_village_id;
    if v_pickup is not null then
      v_pickup_src := 'village_centre';
    end if;
  end if;

  if v_pickup is null then
    v_pickup      := _dropoff;
    v_pickup_name := null;
    v_pickup_src  := 'dropoff';
  end if;

  v_distance_m := round(ST_Distance(v_pickup, _dropoff))::int;

  -- 1. base + distance -------------------------------------------------------
  v_base          := round(public.pricing__setting_num('pricing.base_delivery_fee_kobo', 60000))::bigint;
  v_per_km        := public.pricing__setting_num('pricing.per_km_kobo', 15000);
  v_distance_kobo := round(v_distance_m / 1000.0 * v_per_km)::bigint;
  v_pre_kobo      := v_base + v_distance_kobo;

  -- 2-4. the multipliers, combined and applied in ONE rounding ---------------
  v_night      := public.pricing__night_multiplier(v_at);
  v_surge      := public.pricing__surge_multiplier(v_village_id);
  v_rain       := public.pricing__rain_multiplier();
  v_market     := public.pricing__market_day_multiplier(v_at);
  v_market_day := public.pricing__market_day_at(v_at);

  v_raw_fee := round(v_pre_kobo * v_night * v_surge * v_rain * v_market);

  -- 5. clamp ----------------------------------------------------------------
  v_min_fee := greatest(round(public.pricing__setting_num('pricing.min_delivery_fee_kobo', 60000))::bigint, 0);
  v_max_fee := round(public.pricing__setting_num('pricing.max_delivery_fee_kobo', 350000))::bigint;
  v_max_fee := greatest(v_max_fee, v_min_fee);

  if v_raw_fee < v_min_fee then
    v_fee := v_min_fee; v_clamped := 'min';
  elsif v_raw_fee > v_max_fee then
    v_fee := v_max_fee; v_clamped := 'max';
  else
    v_fee := v_raw_fee::bigint; v_clamped := null;
  end if;

  -- 6. service fee — flat, because there is no subtotal to take a share of ---
  v_service := greatest(round(public.pricing__setting_num('pricing.custom_errand_service_fee_kobo', 50000))::bigint, 0);

  -- 7. the runner's fee -----------------------------------------------------
  v_runner_pct := least(greatest(public.pricing__setting_num('pricing.runner_fee_pct_of_delivery', 100), 0), 100);
  v_runner_fee := public.pricing__runner_fee_kobo(v_fee);

  return jsonb_build_object(
    'vendor_id',         null,
    'currency',          'NGN',
    'quoted_at',         v_at,
    'distance_meters',   v_distance_m,
    -- The budget IS charged, as of 20260914000001. It was zero here because
    -- nothing repaid the rider, so charging it would have minted another
    -- errand whose goods money reached nobody. That is fixed: the rider is
    -- reimbursed and the change returned inside settlement, so the money now
    -- lands somewhere real and can honestly be collected.
    'subtotal_kobo',     v_budget,
    'budget_kobo',       v_budget,
    'delivery_fee_kobo', v_fee,
    'runner_fee_kobo',   v_runner_fee,
    'service_fee_kobo',  v_service,
    'total_kobo',        v_budget + v_fee + v_service,   -- excludes the tip
    'min_order_kobo',    0,
    'meets_minimum',     true,
    'breakdown', jsonb_build_object(
      'base_kobo',             v_base,
      'distance_kobo',         v_distance_kobo,
      'per_km_kobo',           v_per_km,
      'night_multiplier',      v_night,
      'rain_multiplier',       v_rain,
      'surge_multiplier',      v_surge,
      'market_day_multiplier', v_market,
      'market_day',            v_market_day,
      'fee_before_clamp_kobo', v_raw_fee,
      'clamped_to',            v_clamped,
      'min_fee_kobo',          v_min_fee,
      'max_fee_kobo',          v_max_fee,
      'service_fee_flat_kobo', v_service,
      'runner_fee_pct',        v_runner_pct,
      'pickup_source',         v_pickup_src,
      'pickup_name',           v_pickup_name,
      'pickup_market_id',      v_pickup_id,
      'village_id',            v_village_id,
      'village_name',          v_village_name,
      'village_source',        v_village_src,
      'budget_charged',        false,
      'budget_note',           'The shopping budget is a spending cap the rider must not exceed. It is not charged through the platform and is not part of total_kobo.',
      'timezone',              coalesce(nullif(public.billing__setting_text('hours.timezone', 'Africa/Lagos'), ''), 'Africa/Lagos')
    )
  );
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6. Repair the seven, BEFORE the check gets stricter
-- ----------------------------------------------------------------------------
-- Order matters. Tightening settle__components first would make all seven fail
-- on the next recon run. Repaid here, through the same seam a live delivery
-- uses, so there is one code path and one set of idempotency keys rather than
-- a special case that drifts.

do $repair$
declare
  r record;
  v jsonb;
  n int := 0;
begin
  for r in
    select o.id, o.ref, o.runner_id
    from public.orders o
    join public.custom_errand_details d on d.order_id = o.id
    where o.type = 'custom_errand'
      and o.status = 'delivered'
      and d.reimbursement_kobo is not null
      and o.runner_id is not null
  loop
    v := public.settle__errand_goods(r.id, r.runner_id);
    n := n + 1;
    raise notice 'errand %: reimbursed % kobo, change % kobo',
      r.ref, v ->> 'reimbursed_kobo', v ->> 'change_kobo';
  end loop;
  raise notice 'repaired % delivered errand(s)', n;
end
$repair$;

-- ----------------------------------------------------------------------------
-- 7. And now the component has nothing left to name
-- ----------------------------------------------------------------------------

create or replace function public.settle__components(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_o        public.orders%rowtype;
  v_owner    uuid;
  v_uid      uuid := auth.uid();
  v_jwt_role text;
  v_vendor   bigint := 0;
  v_runner   bigint := 0;
  v_tip      bigint := 0;
  v_platform bigint := 0;
  v_debt     bigint := 0;
  v_goods    bigint := 0;
  v_acct     bigint;
begin
  select * into v_o from public.orders o where o.id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;

  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;

  -- Admins, the service role, the migration/QA context (no JWT at all) and the
  -- three parties to the order. A money breakdown of an order is not secret
  -- from the people whose money it is — the rider is shown his commission
  -- before he accepts (pre-mortem 5.6) and the service fee is on the
  -- customer's receipt — but it is secret from everybody else.
  if not (v_uid is null
          or v_jwt_role = 'service_role'
          or public.has_role(v_uid, 'admin')
          or v_uid = v_o.customer_id
          or v_uid = v_o.runner_id
          or v_uid = v_owner) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_owner is not null then
    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_vendor
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'earning'
      and wt.wallet_id = v_owner;
  end if;

  if v_o.runner_id is not null then
    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_runner
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'earning'
      and wt.wallet_id = v_o.runner_id;

    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_tip
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'tip'
      and wt.wallet_id = v_o.runner_id;
  end if;

  select coalesce(sum(pl.signed_kobo), 0) into v_platform
  from public.platform_ledger pl
  where pl.related_order_id = _order_id;

  v_debt  := public.settle__debt_applied(_order_id);

  -- The shopping budget on a custom errand: the customer's money, spent on the
  -- customer's behalf, never anybody's income. Zero whenever there is a vendor.
  -- goods_budget is now always ZERO, and stays in the payload only so existing
  -- readers do not break. It used to hold an errand's whole budget and declare
  -- it accounted-for merely by existing — no requirement that it reached a
  -- wallet, the ledger or the debt ledger. That was the right call when nothing
  -- could pay it, because six delivered errands could never have passed a
  -- five-component check and naming the money beat hiding it.
  --
  -- As of 20260914000001 an errand's budget is reimbursed to the rider and the
  -- change refunded to the customer, both as real wallet rows, so it is counted
  -- by runner_net and by the refund like any other money. Leaving the old
  -- carve-out would now double-count it AND go on excusing any future hole.
  -- The check is stricter than it was, which is how you know the bug was fixed
  -- rather than moved.
  v_goods := 0;

  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods;

  return jsonb_build_object(
    'order_id',            _order_id,
    'ref',                 v_o.ref,
    'status',              v_o.status::text,
    'total_kobo',          coalesce(v_o.total_kobo, 0),
    'subtotal_kobo',       coalesce(v_o.subtotal_kobo, 0),
    'delivery_fee_kobo',   coalesce(v_o.delivery_fee_kobo, 0),
    'runner_fee_kobo',     coalesce(v_o.runner_fee_kobo, 0),
    'service_fee_kobo',    coalesce(v_o.service_fee_kobo, 0),
    'order_tip_kobo',      coalesce(v_o.tip_kobo, 0),
    'vendor_net_kobo',     v_vendor,
    'runner_net_kobo',     v_runner,
    'tip_kobo',            v_tip,
    'platform_take_kobo',  v_platform,
    'debt_recorded_kobo',  v_debt,
    'goods_budget_kobo',   v_goods,
    'accounted_kobo',      v_acct,
    'drift_kobo',          coalesce(v_o.total_kobo, 0) - v_acct,
    'balanced',            coalesce(v_o.total_kobo, 0) = v_acct
  );
end;
$fn$;
