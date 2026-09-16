-- When dispatch gives up, the customer gets back everything they paid.
-- ============================================================================
-- Fix-second build, R1. Brief decision 2; four-sides plan A-B2 ("On expiry,
-- refund 100% automatically") and live defect 2 ("`failed_no_runner` refunds
-- nothing and is not cancellable, so the customer's money is stranded until an
-- admin notices").
--
-- Until now the `dispatch-order` edge function gave up by writing the order
-- row and an event straight through the service role, and then:
--
--     // TODO: enqueue refund via `refund-order` fn (Month 3 followup)
--
-- A platform failure to find a rider is not a stage the customer pays for.
--
-- WHAT THIS ADDS
--
--   order__fail_no_runner(order, detail) -- internal, service_role only. In one
--   transaction, under an advisory lock on the order:
--
--     1. the order moves `ready_for_pickup` / `runner_offered` -> `failed_no_runner`
--        (any other status is left alone and reported: a rider accepted in the
--        last second, or the customer cancelled while dispatch was searching --
--        the edge function used to overwrite either one);
--     2. pending offers are expired (`order__cancel_release`);
--     3. one `failed_no_runner` order event, carrying what was paid and refunded;
--     4. everything paid through Errand and not yet refunded goes back through
--        the refund seam with the explicit key `no_runner`
--        (`refund:<order_id>:no_runner`), capped by R3's `order__refundable_kobo`
--        and never raising for zero (a cash order fails with nothing refunded);
--     5. the customer and the stall are told;
--     6. `order_settlement_check`, last.
--
--   Idempotent. A second call on a failed order writes no event, no
--   notification and no refund: there is nothing left refundable, and the seam's
--   key would replay anyway. The only thing a repeat can still do is refund
--   money that is somehow still held on an order that failed before this
--   function existed -- which is exactly the backfill below.
--
-- AND ONE GUARD IT NEEDS
--
--   `admin_redispatch_order` accepted `failed_no_runner` and put the order back
--   to `ready_for_pickup`. After this migration every such order has been
--   refunded in full, so sending it out again would deliver goods the customer
--   has been paid back for: the stall and the rider paid at settlement, the
--   customer refunded, Errand out the whole total. It now refuses
--   `order_refunded` for a failed order that carries a refund. An unpaid failed
--   order can still be re-dispatched. Admin translates the code.
--
-- BACKFILL
--
--   The three existing `failed_no_runner` orders go through the same function.
--   Measured before writing this: E13998 (card, 551,750), E14026 (card, 479,750)
--   and E14030 (wallet, 1,300,000) were each refunded in full by the demo seed
--   ("No runner found — full refund"), so the backfill refunds 0 kobo on each and
--   writes nothing. The brief counted them as unpaid because it read only wallet
--   spend; two were paid by card.
--
-- The stall that prepared food for an order no rider collected receives nothing
-- here. Paying it is four-sides A-B1 and an owner decision; see
-- docs/fix-second-build/04-FINDINGS.md.
-- ============================================================================

set local search_path = public, extensions;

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
-- 1. order__fail_no_runner
-- ----------------------------------------------------------------------------
create or replace function public.order__fail_no_runner(_order_id uuid, _detail jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_o        public.orders%rowtype;
  v_vendor   public.vendors%rowtype;
  v_first    boolean;
  v_paid     bigint;
  v_before   bigint;
  v_refund   bigint := 0;
  v_money    text;
begin
  -- Two dispatch runs giving up on the same order at once must not both fail it.
  perform pg_advisory_xact_lock(hashtext('order__fail_no_runner'), hashtext(_order_id::text));

  select * into v_o from public.orders where id = _order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  -- Only a search that is still open can fail. Anything else moved on while
  -- dispatch was searching -- a rider accepted, the customer cancelled -- and is
  -- not this function's to overwrite.
  if v_o.status not in ('ready_for_pickup', 'runner_offered', 'failed_no_runner') then
    return jsonb_build_object(
      'applied', false, 'reason', 'order_moved_on',
      'order_id', _order_id, 'ref', v_o.ref, 'status', v_o.status::text);
  end if;

  v_first := v_o.status <> 'failed_no_runner';
  v_paid  := public.order__paid_kobo(_order_id);
  select coalesce(sum(t.amount_kobo), 0) into v_before
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.type = 'refund' and t.status = 'completed';

  -- Everything paid through Errand and not yet given back. Zero on a cash order
  -- and on one already refunded; neither is an error.
  v_refund := public.order__refundable_kobo(_order_id);

  if v_first then
    update public.orders
       set status        = 'failed_no_runner',
           cancelled_at  = now(),
           cancel_reason = 'No runner accepted within radius expansion'
     where id = _order_id;

    perform public.order__cancel_release(_order_id, v_o.runner_id);

    -- Before the refund, so the timeline reads "no rider" then "refunded".
    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'failed_no_runner', null,
            jsonb_build_object('auto', true, 'previous_status', v_o.status::text,
                               'paid_kobo', v_paid, 'refund_kobo', v_refund)
              || coalesce(_detail, '{}'::jsonb));
  end if;

  if v_refund > 0 then
    perform public.admin__refund_to_wallet(_order_id, v_refund,
      'No rider was available for order ' || v_o.ref,
      jsonb_build_object('idem_key', 'no_runner', 'kind', 'no_runner', 'pct', 100));
  end if;

  v_money := '₦' || to_char(v_refund / 100.0, 'FM999,999,990.00');

  if v_first or v_refund > 0 then
    perform public.vendor__notify(v_o.customer_id, 'order_cancelled',
      'No rider could take order ' || v_o.ref,
      case when v_refund > 0
           then 'We could not find a rider, so the order was cancelled. ' || v_money || ' is back in your Errand wallet.'
           else 'We could not find a rider, so the order was cancelled.' end,
      _order_id,
      jsonb_build_object('order_ref', v_o.ref, 'by', 'dispatch', 'reason', 'no_runner',
                         'refund_kobo', v_refund),
      true);
  end if;

  if v_first then
    select * into v_vendor from public.vendors where id = v_o.vendor_id;
    if v_vendor.owner_id is not null then
      perform public.vendor__notify(v_vendor.owner_id, 'order_cancelled',
        'Order ' || v_o.ref || ' was cancelled',
        'No rider could be found for this order, so it was cancelled'
          || case when v_refund > 0 then ' and the customer refunded' else '' end
          || '. Do not wait for a rider for it.',
        _order_id,
        jsonb_build_object('order_ref', v_o.ref, 'by', 'dispatch', 'reason', 'no_runner'),
        true);
    end if;
  end if;

  -- A repeat that finds nothing to do writes nothing, not even an audit row.
  if v_first or v_refund > 0 then
    perform public.order__audit(
      case when v_first then 'order.failed_no_runner' else 'order.failed_no_runner_refund' end,
      'order', _order_id,
      jsonb_build_object('ref', v_o.ref, 'previous_status', v_o.status::text,
                         'paid_kobo', v_paid, 'refunded_before_kobo', v_before,
                         'refund_kobo', v_refund) || coalesce(_detail, '{}'::jsonb));
  end if;

  -- Last, inside the transaction.
  perform public.order_settlement_check(_order_id);

  return jsonb_build_object(
    'applied',              v_first or v_refund > 0,
    'first',                v_first,
    'order_id',             _order_id,
    'ref',                  v_o.ref,
    'status',               'failed_no_runner',
    'previous_status',      v_o.status::text,
    'paid_kobo',            v_paid,
    'refunded_before_kobo', v_before,
    'refund_kobo',          v_refund);
end
$fn$;

comment on function public.order__fail_no_runner(uuid, jsonb) is
  'Dispatch gave up (fix-second R1). Moves a ready_for_pickup / runner_offered order to failed_no_runner, expires its offers, refunds everything paid through Errand and not yet refunded through admin__refund_to_wallet with key no_runner, writes the event, tells the customer and the stall, and runs order_settlement_check. Idempotent: a second call writes nothing. Leaves an order that has moved on untouched and says so. Internal: service_role only; the dispatch-order edge function is its caller.';

revoke all on function public.order__fail_no_runner(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.order__fail_no_runner(uuid, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 2. A refunded failed order cannot be sent out again
-- ----------------------------------------------------------------------------
select pg_temp.refunds_edit('admin_redispatch_order', array[
$o$  if v_order.status not in ('ready_for_pickup', 'runner_offered', 'failed_no_runner') then
    raise exception 'wrong_state' using errcode = 'P0001';
  end if;$o$,
$n$  if v_order.status not in ('ready_for_pickup', 'runner_offered', 'failed_no_runner') then
    raise exception 'wrong_state' using errcode = 'P0001';
  end if;

  -- R1 (fix-second). When dispatch gives up the customer is refunded in full.
  -- Sending that order out again would deliver goods the customer has already
  -- been paid back for. An unpaid failed order carries no refund and may go.
  if v_order.status = 'failed_no_runner'
     and exists (select 1 from public.wallet_transactions t
                  where t.related_order_id = _order_id and t.type = 'refund' and t.status = 'completed') then
    raise exception 'order_refunded' using errcode = 'P0001',
      detail = v_order.ref,
      hint = 'The customer was refunded when no rider could be found. Ask them to place the order again.';
  end if;$n$
]);

-- ----------------------------------------------------------------------------
-- 3. Backfill the orders that failed before this existed
-- ----------------------------------------------------------------------------
do $backfill$
declare
  r     record;
  v_res jsonb;
  v_n   int := 0;
  v_sum bigint := 0;
begin
  for r in select o.id, o.ref from public.orders o where o.status = 'failed_no_runner' order by o.placed_at loop
    v_res := public.order__fail_no_runner(r.id, jsonb_build_object('backfill', '20260916000011'));
    raise notice 'R1 backfill %: paid %, refunded before %, refunded now %',
      r.ref, v_res ->> 'paid_kobo', v_res ->> 'refunded_before_kobo', v_res ->> 'refund_kobo';
    v_n := v_n + 1;
    v_sum := v_sum + (v_res ->> 'refund_kobo')::bigint;
  end loop;

  if exists (select 1 from public.orders o
              where o.status = 'failed_no_runner' and public.order__refundable_kobo(o.id) > 0) then
    raise exception 'a failed_no_runner order still holds money after the backfill';
  end if;

  raise notice 'R1 backfill: % failed order(s), % kobo newly refunded', v_n, v_sum;
end $backfill$;
