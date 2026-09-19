-- Owner-answers build, G1 — owner answer F8, decision D3.
--
-- An unpaid order expires.
--
-- Nothing expired an unpaid `created` order. `orders_auto_decline_stale` only
-- ever looked at `vendor_pending`, which an order reaches after it is paid, so
-- a checkout somebody abandoned on the Paystack page stayed open for ever. Two
-- such orders have been sitting in this database since 12 September.
--
-- The owner set the shape: the admin picks the minutes, 30 is the default, and
-- empty still means never. This adds the setting, the job and the cron entry,
-- on the pattern `orders_auto_decline_stale` already uses: one order per
-- sub-transaction, a failure recorded against that order and the loop goes on.
--
-- NO MONEY MOVES, and that is enforced rather than assumed. An order is only
-- expired when `order__paid_kobo` is zero — not when we believe nothing was
-- taken, but when the same function the settlement check uses says so. An order
-- with money on it is left exactly where it is for ops to look at.
--
-- AN ORDER WITH A PAYMENT ATTEMPT IN FLIGHT IS NEVER CANCELLED. Two guards,
-- because one of them is not enough:
--
--   1. Any `payment_intents` row on the order whose status is not one of the
--      dead ones counts as in flight. The test is written as "not dead" rather
--      than "is live" on purpose: a provider status nobody has added yet reads
--      as in flight and the order is left alone. Failing safe here means
--      leaving an order open, which costs nothing; failing the other way
--      cancels an order somebody is paying for. `payment_intent_status` today
--      is pending, processing, authorized, captured, settled, failed, refunded,
--      partially_refunded, disputed — so `failed` is the only label the dead
--      list actually matches, and every one of the other eight, including a
--      `refunded` intent, protects the order.
--   2. The clock restarts on the last payment attempt. A customer whose card
--      failed at minute 29 and who is typing the next one in has a fresh
--      window, because the order is only expired when its newest intent is
--      itself older than the expiry. Status alone would not catch that: a
--      failed intent is dead the instant it fails.
--
-- The status is `cancelled_by_admin` — "Cancelled by Errand" in the customer
-- app, which is true: the platform's timer ended it. `cancelled_by_customer`
-- would render as "You cancelled this order", which is a lie, and there is no
-- system status in the enum. The reason token is `unpaid_expired` so a screen
-- can say the real sentence.

-- ----------------------------------------------------------------------------
-- 1. The setting
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('orders.unpaid_expiry_minutes', '30'::jsonb,
   'How long an order may sit unpaid before Errand cancels it, in minutes. The clock runs from the last thing that happened on the order: placing it, or the last payment attempt, so a customer whose card was declined gets the full window again. Empty means an unpaid order never expires. No money moves either way — an order that was paid is never touched by this, whatever its state.',
   true, false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. The window, read the way every "empty means off" key is read
-- ----------------------------------------------------------------------------

create or replace function public.orders__unpaid_expiry_minutes()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  -- NULL means never. Anything that is not a positive number -- the empty
  -- string an admin saves to clear a key, a stray text value, a missing row --
  -- is "never", never a fallback of 30. A cleared key is an answer.
  select (select case
            when jsonb_typeof(s.value) = 'number' and (s.value #>> '{}')::numeric > 0
              then floor((s.value #>> '{}')::numeric)::int
            else null
          end
          from public.admin_settings s
          where s.key = 'orders.unpaid_expiry_minutes');
$$;

comment on function public.orders__unpaid_expiry_minutes() is
  'The unpaid-order expiry window in minutes, or NULL for never. Empty, zero, negative or missing all read as never: a key an admin cleared is the answer, not a reason to guess.';

revoke all on function public.orders__unpaid_expiry_minutes() from public, anon;
grant execute on function public.orders__unpaid_expiry_minutes() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Is somebody paying for this order right now?
-- ----------------------------------------------------------------------------

create or replace function public.orders__payment_in_flight(_order_id uuid, _window_minutes integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    -- (a) an intent that has not finished badly. Written as "not dead" so a
    -- status nobody has added yet counts as in flight.
    exists (
      select 1 from public.payment_intents p
      where p.order_id = _order_id
        and p.status::text not in ('failed', 'cancelled', 'canceled', 'expired', 'abandoned')
    )
    -- (b) or any attempt at all, live or dead, newer than the window: the
    -- customer whose card was just declined is typing the next one in.
    or exists (
      select 1 from public.payment_intents p
      where p.order_id = _order_id
        and greatest(p.created_at, p.updated_at)
            > now() - make_interval(mins => greatest(coalesce(_window_minutes, 0), 0))
    );
$$;

comment on function public.orders__payment_in_flight(uuid, integer) is
  'True when an order has a payment attempt that must not be cancelled under it: an intent in any status that is not one of the dead ones, or any intent -- including a failed one -- touched inside the expiry window. Used by orders_expire_unpaid. A provider status this function has never heard of reads as in flight, because leaving an order open costs nothing and cancelling one somebody is paying for costs everything.';

revoke all on function public.orders__payment_in_flight(uuid, integer) from public, anon, authenticated;
grant execute on function public.orders__payment_in_flight(uuid, integer) to service_role;

-- ----------------------------------------------------------------------------
-- 4. The job
-- ----------------------------------------------------------------------------

create or replace function public.orders_expire_unpaid()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_minutes int;
  v_order   public.orders%rowtype;
  v_paid    bigint;
  v_n       int := 0;
  v_failed  int := 0;
  v_err     text;
  v_state   text;
  v_reason  constant text := 'unpaid_expired';
begin
  v_minutes := public.orders__unpaid_expiry_minutes();
  if v_minutes is null then return 0; end if;

  for v_order in
    select * from public.orders o
    where o.status = 'created'
      and o.placed_at < now() - make_interval(mins => v_minutes)
    order by o.placed_at
    for update skip locked
  loop
    begin
      -- The two refusals, checked per order rather than in the WHERE clause so
      -- the reason is obvious when somebody reads this in six months.
      if public.orders__payment_in_flight(v_order.id, v_minutes) then
        continue;
      end if;

      -- No money has been taken: the same function the settlement check uses,
      -- not our own belief about it. An order with money on it is an ops
      -- problem, and this job is not ops.
      v_paid := coalesce(public.order__paid_kobo(v_order.id), 0);
      if v_paid <> 0 then
        continue;
      end if;

      update public.orders
         set status        = 'cancelled_by_admin',
             cancelled_at  = now(),
             cancel_reason = v_reason
       where id = v_order.id;

      insert into public.order_events (order_id, type, actor_id, payload)
      values (v_order.id, 'cancelled_by_admin', null,
              jsonb_build_object('auto', true, 'kind', 'unpaid_expired', 'reason', v_reason,
                                 'expiry_minutes', v_minutes, 'paid_kobo', 0));

      perform public.vendor__notify(v_order.customer_id, 'order_expired_unpaid',
        'Order ' || v_order.ref || ' expired',
        'It was not paid for within ' || v_minutes::text || ' minutes, so it was cancelled. Nothing was charged.',
        v_order.id,
        jsonb_build_object('order_ref', v_order.ref, 'auto', true, 'expiry_minutes', v_minutes),
        true);

      -- The books, on an order that must have none. Cheap, and it is what makes
      -- "no money moved" a checked claim rather than a sentence in a migration.
      perform public.order_settlement_check(v_order.id);

      v_n := v_n + 1;
    exception when others then
      get stacked diagnostics v_err = message_text, v_state = returned_sqlstate;
      insert into public.order_events (order_id, type, actor_id, payload)
      values (v_order.id, 'note_added', null,
              jsonb_build_object('kind', 'unpaid_expiry_failed', 'auto', true,
                                 'error', v_err, 'sqlstate', v_state,
                                 'expiry_minutes', v_minutes));
      v_failed := v_failed + 1;
    end;
  end loop;

  if v_failed > 0 then
    raise warning 'orders_expire_unpaid: % order(s) expired, % left alone after an error', v_n, v_failed;
  end if;

  return v_n;
end;
$fn$;

comment on function public.orders_expire_unpaid() is
  'Cron, every minute. Cancels orders left at `created` past orders.unpaid_expiry_minutes with cancel_reason `unpaid_expired` and status cancelled_by_admin ("Cancelled by Errand"). Empty setting means never and the job returns 0 without reading an order. Skips any order with a payment attempt in flight (orders__payment_in_flight) and any order where order__paid_kobo is not zero, so no money moves on any path. Each order runs in its own sub-block ending in order_settlement_check; a failure rolls that order back alone and is written against it as an unpaid_expiry_failed note. Returns the number of orders expired, not the number seen.';

revoke all on function public.orders_expire_unpaid() from public, anon, authenticated;
grant execute on function public.orders_expire_unpaid() to service_role;

-- ----------------------------------------------------------------------------
-- 5. The cron entry — the pattern orders-auto-decline-stale already uses
-- ----------------------------------------------------------------------------

select cron.schedule('orders-expire-unpaid', '* * * * *', $$select public.orders_expire_unpaid();$$);
