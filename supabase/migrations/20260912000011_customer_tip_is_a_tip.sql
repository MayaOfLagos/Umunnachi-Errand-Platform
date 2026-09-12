-- The customer's side of a tip is a tip, not a spend (Somto)
-- ============================================================================
-- A one-line correction to `customer_tip_order` in `20260912000005`, plus the
-- repair of the single row it wrote before I caught it. Found by looking at a
-- screenshot rather than at the SQL, which is most of the argument for taking
-- them.
--
-- THE DEFECT
--
-- `customer_tip_order` debited the customer with `wallet_transactions.type =
-- 'spend'`. Two things read that column, and both were told something false:
--
-- 1. `order_payment_summary` (20260908000002) answers "how was this order
--    paid?" with `case when exists (select 1 from wallet_transactions where
--    related_order_id = _order_id and type = 'spend') then 'wallet' ...`. So
--    tipping a CARD-paid order silently rewrote its receipt to read "paid with
--    your Errand wallet" -- on the customer's screen, in the vendor app's order
--    detail and in the admin console, all three of which read that function. I
--    watched E14351 flip from "paid with card" to "paid with your Errand
--    wallet" between two screenshots taken four minutes apart.
--
-- 2. The customer wallet page Ekene built already has a `Tips` filter tab and a
--    "Tips paid" figure, both keyed on `type = 'tip'`
--    (`apps/customer-pwa/src/lib/payments.ts:151`,
--    `src/components/payment/wallet-view.tsx:27`). A tip filed as `spend`
--    appears under neither, so that tab would have stayed empty for every
--    customer forever and nobody would have known why.
--
-- `tip` at `direction = '-'` is what the wallet mockup has always drawn
-- ("Tip to Emeka Ude ... -N200"), and it is what both readers above expect.
--
-- WHAT THIS CANNOT BREAK
--
-- `settle__components` counts `type = 'tip'` only `and wt.wallet_id =
-- v_o.runner_id` (20260911000001:439), so a row on the CUSTOMER's wallet is
-- invisible to the settlement invariant under either spelling --
-- `order_settlement_check` returns the same answer before and after, and the
-- block at the bottom of this file proves it on every delivered order that
-- carries one. `runner__auto_apply_debt` exits on its first line for anything
-- that is not an `earning` at `+`. The runner and vendor earnings views scope
-- every `tip` sum to `wallet_id = <that user> and direction = '+'`.
--
-- Known and deliberately not fixed here: the admin dashboard decides a row's
-- sign from its TYPE rather than its `direction`
-- (`apps/admin-web/src/app/(admin)/page.tsx:57`), so it will draw this debit as
-- a credit. That is a one-line bug in a file I do not own, `direction` is right
-- there on the row, and it would mis-draw any debit of a credit-ish type, not
-- just this one. Logged in `06-FINDINGS.md`.
--
-- THE ONE ROW
--
-- I placed a real N100 tip on E14351 through the UI while proving the money
-- path end to end, before I noticed this. The update below is keyed on the
-- idempotency-key prefix that this function alone writes, so it can reach
-- nothing else, and it touches only `type`: `wallet_transactions_apply` fires
-- on INSERT and on `UPDATE OF status`, so no balance moves and no trigger runs.
--
-- WHY THIS IS A SECOND MIGRATION AND NOT AN EDIT
--
-- `20260912000005` is applied to the shared database and merged to `main`, and
-- `08-RESUME.md` is explicit that an applied migration cannot be edited. The
-- contract allocates me one file; this is the next free number after Ekene took 000009 and 000010,
-- announced on `04-BOARD.md` and in `05-REQUESTS.md` before it went up.
-- Adanna's `000006` is untouched and unaffected.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The function, with one word changed
-- ----------------------------------------------------------------------------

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

  -- 1. the customer pays for it. `tip`, not `spend` -- see the header.
  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after,
     related_order_id, note, idempotency_key)
  values (v_uid, 'tip', '-', 'completed', v_amount, 0, _order_id,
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
  'Add a tip to one of your own delivered orders, paid from your Errand wallet, 100% of it credited to the rider. The customer-side debit is type `tip` at direction `-`, never `spend`: order_payment_summary reads a `spend` row on an order as "this order was paid from the wallet", and the customer wallet page keys its Tips tab and its Tips-paid figure on `tip`. Moves the rider''s wallet, orders.tip_kobo and orders.total_kobo together so order__price_check and order_settlement_check both still pass, and calls both last inside the transaction. Codes: not_authenticated, order_not_found, not_delivered, no_runner, already_tipped, tip_out_of_range, insufficient_funds. Audits order.tipped.';

revoke all on function public.customer_tip_order(uuid, bigint) from public, anon;
grant execute on function public.customer_tip_order(uuid, bigint) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. The row that was already written
-- ----------------------------------------------------------------------------
-- Keyed on the prefix only this function writes, so it cannot reach a row it
-- did not create. `type` only: no balance moves, no trigger fires.

update public.wallet_transactions
   set type = 'tip'
 where idempotency_key like 'customer-tip:%'
   and type = 'spend'
   and direction = '-';

-- ----------------------------------------------------------------------------
-- 3. Prove it on the way past
-- ----------------------------------------------------------------------------
-- Not decoration. The claim this migration rests on is that the settlement
-- invariant cannot see a row on the customer's wallet. If that is wrong, it
-- should raise here, inside this transaction, rather than in a reconciliation
-- run next month.

do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  if exists (select 1 from public.wallet_transactions
              where idempotency_key like 'customer-tip:%' and type = 'spend') then
    raise exception 'a customer tip debit is still filed as spend';
  end if;

  for r in
    select distinct t.related_order_id as id
      from public.wallet_transactions t
      join public.orders o on o.id = t.related_order_id
     where t.idempotency_key like 'customer-tip:%'
       and o.status = 'delivered'
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    perform public.order__price_check(r.id);       -- raises unless it adds up
    v_seen := v_seen + 1;
  end loop;

  raise notice 'customer tip debits retyped; % tipped order(s) still balance', v_seen;
end $sanity$;
