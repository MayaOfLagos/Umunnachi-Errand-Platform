-- A refund can never be more than the customer paid through Errand.
-- ============================================================================
-- Fix-second build, R3. Brief decision 3. Closes two findings:
--
--   * fix-first Money, "After F4, an admin refund on an UNPAID order is wallet
--     money with no ledger row anywhere" -- `admin_issue_refund` capped at
--     `total_kobo` and never asked whether anything was paid.
--   * money-build Emeka, "A refund on a cash order would pay the customer twice
--     over" -- every automatic path read "paid" as "some intent is captured,
--     settled, partially refunded OR AUTHORIZED, or some spend row exists" and
--     then refunded a percentage of `total_kobo`, whatever had actually come in.
--
-- ONE DEFINITION OF "PAID THROUGH ERRAND"
--
--   order__paid_kobo(order) = completed wallet `spend` rows on the order
--                           + captured card payments on the order
--
-- "Captured card payment" is a `payment_intents` row whose provider is a card
-- gateway (not `internal`, which is the wallet's own mirror of the spend row and
-- would count it twice, and not `cash`, which is collected at the door and is
-- never Errand's to refund), in naira, at `captured`, `settled`,
-- `partially_refunded` or `refunded`. The last two are captured payments that a
-- refund has since touched: the money came in, and it stays "paid". `authorized`
-- is not captured and is not counted; zero such intents exist.
--
-- Cash collected at the door is not paid through Errand, by the brief's words.
-- A cash order therefore has paid = 0 and every refund path gives back 0, which
-- is exactly Emeka's cure: nothing into a wallet the customer never paid from.
--
--   order__refundable_kobo(order) = greatest(0, paid - completed refund rows)
--
-- The refund rows include the errand change `settle__errand_goods` returns at
-- delivery: that is the customer's own money coming back, so it is already off
-- what may still be refunded.
--
-- MEASURED ON THE LIVE DATABASE, 2026-09-16, with this definition
--
--   paid orders                 548 of 578: 438 wallet (451,465,937 kobo),
--                               110 card (109,916,166 kobo), 0 both
--   orders refunded but unpaid  19, 19,000 kobo -- every one a 1,000-kobo
--                               `scripts/qa/care-check.mjs` step 4 probe on a
--                               cancelled card order whose payment failed
--   refunds larger than paid    the same 19 orders, 19,000 kobo; nothing else
--   "refund, no wallet spend"   38 orders, 12,670,200 kobo -- the brief's figure,
--                               which counted card-paid orders as unpaid; 19 of
--                               the 38 were paid by card
--   diaspora (Stripe)           4 delivered orders paid in GBP/USD minor units:
--                               no naira amount exists, so paid = 0 and a refund
--                               on them is now refused. Written up as a finding.
--
-- No backfill of historical credits (contract R3). The 19 probe credits are
-- recorded as expenses by R2's migration so that cancelled orders balance.
--
-- WHAT CHANGES
--
--   1. `order__paid_kobo`, `order__refundable_kobo`: internal, service_role only.
--   2. `admin__refund_to_wallet` (the seam) refuses `refund_exceeds_paid` when a
--      refund would take the order's refunds past what was paid. Structural: it
--      holds whoever calls the seam. The replay path is untouched and runs first,
--      so a repeated refund still returns the row already there.
--   3. `admin_issue_refund` raises `order_not_paid` when paid is zero and caps at
--      paid minus already refunded (same message as before, detail = remaining).
--   4. Every automatic path refunds least(policy, refundable) and never raises
--      for zero: `customer_cancel_order`, `admin_cancel_order`,
--      `vendor_respond_to_order` (decline), `orders_auto_decline_stale`,
--      `vendor_reject_order`. `vendor_reject_order` also stops refusing an
--      unpaid order: its status list already excludes `created`, so the only
--      unpaid orders it can reach are cash orders, and a stall that cannot fulfil
--      a cash order must still be able to say so.
--   5. `admin_resolve_dispute` caps its refund at the same refundable amount.
--      It is a refund path the contract's "use it everywhere" reaches, and R2
--      has to edit it anyway ("any other" path that cancels a paid order).
--
-- Large functions are EXTRACTED AND EDITED, never retyped, with every anchor
-- asserted to occur exactly once (the pattern of 20260915000001). Carriage
-- returns are stripped before matching: some live bodies were pushed from a
-- CRLF checkout.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. The edit helper, for this session only
-- ----------------------------------------------------------------------------
-- _edits is old, new, old, new, ... Each old must occur exactly once in the
-- live definition of the one function called _fn.
create or replace function pg_temp.refunds_edit(_fn text, _edits text[])
returns void
language plpgsql
as $h$
declare
  v_src text;
  v_new text;
  v_old text;
  v_rep text;
  v_n   int;
  i     int;
begin
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = _fn) <> 1 then
    raise exception 'refunds_edit: public.% must exist exactly once', _fn;
  end if;

  select replace(pg_get_functiondef(p.oid), chr(13), '') into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = _fn;

  v_new := v_src;
  i := 1;
  while i < coalesce(array_length(_edits, 1), 0) loop
    v_old := replace(_edits[i], chr(13), '');
    v_rep := replace(_edits[i + 1], chr(13), '');
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / greatest(length(v_old), 1);
    if v_n <> 1 then
      raise exception 'refunds_edit: anchor % of public.% occurs % times, expected 1: %',
        (i + 1) / 2, _fn, v_n, left(v_old, 160);
    end if;
    v_new := replace(v_new, v_old, v_rep);
    i := i + 2;
  end loop;

  if v_new = v_src then
    raise exception 'refunds_edit: public.% edit produced no change', _fn;
  end if;

  execute v_new;
  raise notice 'refunds_edit: public.% edited (% -> % chars)', _fn, length(v_src), length(v_new);
end
$h$;

-- ----------------------------------------------------------------------------
-- 1. The definition
-- ----------------------------------------------------------------------------
create or replace function public.order__paid_kobo(_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $fn$
  select coalesce((select sum(t.amount_kobo)
                     from public.wallet_transactions t
                    where t.related_order_id = _order_id
                      and t.type = 'spend'
                      and t.direction = '-'
                      and t.status = 'completed'), 0)::bigint
       + coalesce((select sum(p.amount_minor)
                     from public.payment_intents p
                    where p.order_id = _order_id
                      and p.provider not in ('internal', 'cash')
                      and p.currency = 'NGN'
                      and p.status in ('captured', 'settled', 'partially_refunded', 'refunded')), 0)::bigint;
$fn$;

comment on function public.order__paid_kobo(uuid) is
  'What the customer paid for this order THROUGH ERRAND, in kobo: completed wallet spend rows plus captured naira card payments (provider not internal -- the wallet''s own mirror -- and not cash). Cash collected at the door is not paid through Errand. The single definition every refund path uses (fix-second R3). Internal.';

revoke all on function public.order__paid_kobo(uuid) from public, anon, authenticated;
grant execute on function public.order__paid_kobo(uuid) to service_role;

create or replace function public.order__refundable_kobo(_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $fn$
  select greatest(0::bigint,
           public.order__paid_kobo(_order_id)
           - coalesce((select sum(t.amount_kobo)
                         from public.wallet_transactions t
                        where t.related_order_id = _order_id
                          and t.type = 'refund'
                          and t.status = 'completed'), 0)::bigint);
$fn$;

comment on function public.order__refundable_kobo(uuid) is
  'order__paid_kobo minus every completed refund row on the order (errand change included: it is the customer''s own money already back), never below zero. The most any refund on this order may still be. Internal.';

revoke all on function public.order__refundable_kobo(uuid) from public, anon, authenticated;
grant execute on function public.order__refundable_kobo(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 2. The seam refuses a refund past what was paid
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('admin__refund_to_wallet', array[
$o$  v_earned     boolean;$o$,
$n$  v_earned     boolean;
  v_paid       bigint;$n$,

$o$  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed'
    and id <> v_tx.id;$o$,
$n$  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed'
    and id <> v_tx.id;

  -- R3 (fix-second). A refund is the customer's own money going back, so it can
  -- never be more than came in through Errand. Checked after the replay return
  -- above, so a repeat of a refund already given still answers with its row.
  -- Raising here rolls back the wallet row inserted a few lines up.
  v_paid := public.order__paid_kobo(_order_id);
  if v_already + _amount_kobo > v_paid then
    raise exception 'refund_exceeds_paid' using errcode = 'P0001',
      detail = format('paid %s kobo through Errand, already refunded %s, refundable %s, asked %s',
                      v_paid, v_already, greatest(v_paid - v_already, 0), _amount_kobo),
      hint = 'A refund can never be more than the customer paid through Errand (wallet or card). Goodwill for an order nobody paid for is a wallet adjustment, not a refund.';
  end if;$n$,

$o$v_new_status := case when v_already + _amount_kobo >= v_order.total_kobo then 'refunded' else 'partially_refunded' end;$o$,
$n$v_new_status := case when v_already + _amount_kobo >= v_paid then 'refunded' else 'partially_refunded' end;$n$
]);

-- ----------------------------------------------------------------------------
-- 3. admin_issue_refund: order_not_paid, and the cap is what was paid
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('admin_issue_refund', array[
$o$  v_row     jsonb;$o$,
$n$  v_row     jsonb;
  v_paid    bigint;$n$,

$o$  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed';

  if _amount_kobo + v_already > v_order.total_kobo then
    raise exception 'Refund exceeds the remaining refundable amount'
      using errcode = 'P0001', detail = (v_order.total_kobo - v_already)::text;
  end if;$o$,
$n$  -- R3 (fix-second). What was paid through Errand, not what the order says it
  -- costs. An unpaid order has nothing to refund; goodwill for one is
  -- `admin_adjust_wallet`, which says what it is.
  v_paid := public.order__paid_kobo(_order_id);
  if v_paid = 0 then
    raise exception 'order_not_paid' using errcode = 'P0001',
      detail = v_order.ref,
      hint = 'Nothing was paid for this order through Errand (wallet or card), so there is nothing to refund. For goodwill, adjust the customer''s wallet instead.';
  end if;

  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed';

  if _amount_kobo + v_already > v_paid then
    raise exception 'Refund exceeds the remaining refundable amount'
      using errcode = 'P0001', detail = greatest(v_paid - v_already, 0)::text;
  end if;$n$
]);

-- ----------------------------------------------------------------------------
-- 4. The automatic paths: least(policy, refundable), never a raise for zero
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('customer_cancel_order', array[
$o$  v_paid := exists (select 1 from public.wallet_transactions t
                     where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
         or exists (select 1 from public.payment_intents p
                     where p.order_id = _order_id
                       and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));$o$,
$n$  -- R3 (fix-second): one definition of paid. A cash order is not paid through
  -- Errand and cancels with nothing refunded.
  v_paid := public.order__paid_kobo(_order_id) > 0;$n$,

$o$    v_refund := round(v_o.total_kobo * v_pct / 100.0)::bigint;$o$,
$n$    v_refund := least(round(v_o.total_kobo * v_pct / 100.0)::bigint,
                      public.order__refundable_kobo(_order_id));$n$
]);

select pg_temp.refunds_edit('admin_cancel_order', array[
$o$  v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
         or exists (select 1 from public.payment_intents p where p.order_id = _order_id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));$o$,
$n$  -- R3 (fix-second): one definition of paid.
  v_paid := public.order__paid_kobo(_order_id) > 0;$n$,

$o$    v_refund_kobo := round(v_order.total_kobo * v_pct / 100.0)::bigint;$o$,
$n$    v_refund_kobo := least(round(v_order.total_kobo * v_pct / 100.0)::bigint,
                           public.order__refundable_kobo(_order_id));$n$
]);

select pg_temp.refunds_edit('vendor_respond_to_order', array[
$o$    v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
           or exists (select 1 from public.payment_intents p where p.order_id = _order_id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));$o$,
$n$    -- R3 (fix-second): one definition of paid, and the refund is what is
    -- still refundable, never more.
    v_paid := public.order__paid_kobo(_order_id) > 0;
    v_refund := case when v_paid
                     then least(coalesce(v_order.total_kobo, 0), public.order__refundable_kobo(_order_id))
                     else 0 end;$n$,

$o$    if v_paid and v_order.total_kobo > 0 then
      v_refund := v_order.total_kobo;
      perform public.admin__refund_to_wallet(_order_id, v_refund, 'Vendor declined — ' || v_reason,$o$,
$n$    if v_refund > 0 then
      perform public.admin__refund_to_wallet(_order_id, v_refund, 'Vendor declined — ' || v_reason,$n$
]);

select pg_temp.refunds_edit('orders_auto_decline_stale', array[
$o$  v_refunded   boolean;$o$,
$n$  v_refunded   boolean;
  v_refund     bigint;$n$,

$o$      v_paid := exists (select 1 from public.wallet_transactions t where t.related_order_id = v_order.id and t.type = 'spend' and t.status = 'completed')
             or exists (select 1 from public.payment_intents p where p.order_id = v_order.id and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));
      v_refunded := v_paid and v_order.total_kobo > 0;$o$,
$n$      -- R3 (fix-second): one definition of paid; refund what is refundable.
      v_paid := public.order__paid_kobo(v_order.id) > 0;
      v_refund := case when v_paid
                       then least(coalesce(v_order.total_kobo, 0), public.order__refundable_kobo(v_order.id))
                       else 0 end;
      v_refunded := v_refund > 0;$n$,

$o$        perform public.admin__refund_to_wallet(v_order.id, v_order.total_kobo, v_reason,$o$,
$n$        perform public.admin__refund_to_wallet(v_order.id, v_refund, v_reason,$n$,

$o$                           'refund_kobo', case when v_refunded then v_order.total_kobo else 0 end,$o$,
$n$                           'refund_kobo', v_refund,$n$
]);

select pg_temp.refunds_edit('vendor_reject_order', array[
$o$  v_paid := exists (select 1 from public.wallet_transactions t
                     where t.related_order_id = _order_id and t.type = 'spend' and t.status = 'completed')
         or exists (select 1 from public.payment_intents p
                     where p.order_id = _order_id
                       and p.status in ('captured', 'settled', 'partially_refunded', 'authorized'));

  if v_o.status not in ('vendor_pending', 'vendor_accepted', 'preparing',
                        'ready_for_pickup', 'runner_offered', 'runner_accepted')
     or not v_paid then
    raise exception 'order_not_rejectable' using errcode = 'P0001',
      detail = v_o.status::text,
      hint = case
               when v_o.status in ('picked_up', 'en_route')
                 then 'The rider already has this one. Call support if there is a problem with it.'
               when not v_paid
                 then 'This order has not been paid for, so there is nothing for you to turn down yet.'
               else 'This order is already closed.'
             end;
  end if;$o$,
$n$  -- R3 (fix-second): one definition of paid. An unpaid order is no longer a
  -- refusal: `created` is already outside the list below, so the only unpaid
  -- orders a stall can reach here are cash orders, and a stall that cannot
  -- fulfil one must still be able to say so. It cancels and refunds nothing.
  v_paid := public.order__paid_kobo(_order_id) > 0;

  if v_o.status not in ('vendor_pending', 'vendor_accepted', 'preparing',
                        'ready_for_pickup', 'runner_offered', 'runner_accepted') then
    raise exception 'order_not_rejectable' using errcode = 'P0001',
      detail = v_o.status::text,
      hint = case
               when v_o.status in ('picked_up', 'en_route')
                 then 'The rider already has this one. Call support if there is a problem with it.'
               else 'This order is already closed.'
             end;
  end if;$n$,

$o$  if coalesce(v_o.total_kobo, 0) > 0 then
    v_refund := v_o.total_kobo;
    perform public.admin__refund_to_wallet(_order_id, v_refund,$o$,
$n$  v_refund := least(coalesce(v_o.total_kobo, 0), public.order__refundable_kobo(_order_id));
  if v_refund > 0 then
    perform public.admin__refund_to_wallet(_order_id, v_refund,$n$,

$o$    'Order ' || v_o.ref || ' has been cancelled and your wallet refunded in full.',$o$,
$n$    'Order ' || v_o.ref || ' has been cancelled' ||
      case when v_refund > 0 then ' and your wallet refunded in full.' else '.' end,$n$
]);

select pg_temp.refunds_edit('admin_resolve_dispute', array[
$o$    v_refund := least(_refund_kobo, greatest(v_order.total_kobo - v_already, 0));$o$,
$n$    -- R3 (fix-second): capped at what is still refundable of what was paid
    -- through Errand, not at the order's total.
    v_refund := least(_refund_kobo, public.order__refundable_kobo(_order_id));$n$
]);

-- ----------------------------------------------------------------------------
-- 5. Prove the edits landed
-- ----------------------------------------------------------------------------
do $sanity$
declare
  v_fn  text;
  v_bad text[] := '{}';
begin
  foreach v_fn in array array['customer_cancel_order', 'admin_cancel_order', 'vendor_respond_to_order',
                              'orders_auto_decline_stale', 'vendor_reject_order', 'admin_issue_refund',
                              'admin__refund_to_wallet']
  loop
    if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = v_fn
                      and p.prosrc like '%order__paid_kobo%') then
      v_bad := v_bad || v_fn;
    end if;
    -- The old reading of "paid" must be gone from every refund path. The seam
    -- keeps that status list for a different job (which intent a refund row
    -- points at), so it is not asked.
    if v_fn <> 'admin__refund_to_wallet'
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = v_fn
                      and p.prosrc like '%''partially_refunded'', ''authorized''%') then
      v_bad := v_bad || (v_fn || ' (old paid test still present)');
    end if;
  end loop;

  if cardinality(v_bad) > 0 then
    raise exception 'R3 did not land in: %', array_to_string(v_bad, ', ');
  end if;

  -- The definition on four orders whose payment is known.
  if public.order__paid_kobo((select id from public.orders where ref = 'E14555')) <> 125450      -- wallet
     or public.order__paid_kobo((select id from public.orders where ref = 'E14672')) <> 1130416  -- card, captured
     or public.order__paid_kobo((select id from public.orders where ref = 'E14659')) <> 0        -- card, pending
     or public.order__paid_kobo((select id from public.orders where ref = 'E14351')) <> 787000   -- card; the tip is not spend
  then
    raise exception 'order__paid_kobo does not read the four reference orders as measured';
  end if;

  raise notice 'R3: every refund path reads order__paid_kobo; the reference orders read as measured';
end $sanity$;
