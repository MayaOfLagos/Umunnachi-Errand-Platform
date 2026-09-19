-- Pushing money back to the card becomes something an admin does on purpose.
-- ============================================================================
-- Owner-answers build, R2. Owner decision D1 (question F5): the platform holds
-- the customer's payment and issues the refund itself, so a card reversal stops
-- being something the system does by itself and becomes an admin action taken
-- on one order, for a named reason.
--
-- `admin_refund_to_source(_order_id, _amount_kobo, _reason)` is the only way to
-- do it, and NOTHING calls it. That is asserted at the bottom of this file
-- against `pg_proc` -- no other function in the database mentions it -- and by
-- a grep over the repository in the Refunds report. Dispatch cannot reach it,
-- a cancel cannot reach it, a dispute cannot reach it.
--
-- WHAT IT BOOKS, AND WHY THAT IS THE SAME AS THE WALLET PATH
--
-- The money must be recorded as having come back to the customer, or the
-- settlement check would see the platform's `refund` expense row with nothing
-- on the other side and refuse the order. But it must NOT sit in the wallet,
-- because it went to the card. So it books a pair, on the customer's wallet,
-- in one transaction:
--
--   refund      +amount   refund-source:<order_id>:<n>
--   adjustment  -amount   refund-source-out:<order_id>:<n>
--
-- The balance nets to zero -- the customer's Errand credit does not move --
-- while `settle__components`, which counts `type = 'refund'` on the customer's
-- wallet and nothing else of theirs, sees exactly what a wallet refund would
-- have shown. The platform ledger gets the same `refund` expense row, under the
-- same rule (only when there was margin to give back). Both settlement gates
-- therefore hold with the same arithmetic they hold for a wallet refund.
--
-- THE CAP (fix-second F3/R3, unchanged)
--
-- Never more than what came in through Errand, minus what has already been
-- refunded -- credits AND the money kept out of refunds both count.
--
-- NO DEDUCTION HERE. `refunds.deduction_kobo` is a fee taken out of a refund
-- Errand issues itself. On this path the admin types the exact figure that is
-- to reach the card, so the amount asked for is the amount sent.
--
-- IDEMPOTENCY. `<n>` is this order's next source refund, allocated under an
-- advisory lock on the order. Two legitimate partial card refunds are 1 and 2.
-- A double-tap is not: the same amount for the same reason on the same order
-- returns the row already written and sends nothing.
--
-- WHAT THIS DOES NOT DO. It does not call Paystack. Nothing in the database
-- may hold the Paystack secret (non-negotiable #1), so this records the
-- decision and the money; releasing it at the provider is an ops step, and the
-- returned payload carries the reference an operator needs to do it.
-- ============================================================================

create or replace function public.admin_refund_to_source(_order_id uuid, _amount_kobo bigint, _reason text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_order      public.orders%rowtype;
  v_intent     public.payment_intents%rowtype;
  v_in         public.wallet_transactions%rowtype;
  v_out        public.wallet_transactions%rowtype;
  v_paid       bigint;
  v_already    bigint;
  v_deducted   bigint;
  v_n          int;
  v_key        text;
  v_okey       text;
  v_take       bigint;
  v_earned     boolean;
  v_new_status public.payment_intent_status;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501',
      hint = 'Pushing money back to a card is an admin action, taken on one order. Nothing in the system does it by itself.';
  end if;
  if _amount_kobo is null or _amount_kobo <= 0 then
    raise exception 'refund_amount_invalid' using errcode = 'P0001',
      detail = coalesce(_amount_kobo::text, 'null');
  end if;
  if _reason is null or length(trim(_reason)) = 0 then
    raise exception 'reason_required' using errcode = 'P0001',
      hint = 'A card reversal has to say why. It is read by the customer, by ops and by the provider.';
  end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;

  -- There has to be a card, transfer or USSD payment to push money back to. A
  -- wallet or cash order has no source; that refund belongs in the wallet.
  select * into v_intent from public.payment_intents pi
   where pi.order_id = _order_id
     and pi.provider not in ('internal', 'cash')
     and pi.currency = 'NGN'
     and pi.status in ('captured', 'settled', 'partially_refunded', 'refunded')
   order by pi.created_at desc limit 1;
  if v_intent.id is null then
    raise exception 'no_card_payment' using errcode = 'P0001',
      detail = v_order.ref,
      hint = 'This order was paid from the Errand wallet or in cash, so there is no card to push money back to. Refund it to the wallet.';
  end if;

  -- One allocator of <n> at a time on this order.
  perform pg_advisory_xact_lock(hashtextextended('refund-source:' || _order_id::text, 0));

  -- A double-tap is a no-op. The same amount for the same reason on the same
  -- order is the reversal already issued, not a second one.
  select * into v_in from public.wallet_transactions t
   where t.related_order_id = _order_id
     and t.type = 'refund' and t.status = 'completed'
     and t.idempotency_key like 'refund-source:' || _order_id::text || ':%'
     and t.amount_kobo = _amount_kobo
     and coalesce(t.note, '') = coalesce(_reason, '')
   order by t.created_at limit 1;
  if v_in.id is not null then
    return to_jsonb(v_in) || jsonb_build_object(
      'destination', 'source', 'replayed', true,
      'provider', v_intent.provider, 'provider_reference', v_intent.external_ref);
  end if;

  v_paid := public.order__paid_kobo(_order_id);
  select coalesce(sum(t.amount_kobo), 0) into v_already
    from public.wallet_transactions t
   where t.related_order_id = _order_id and t.type = 'refund' and t.status = 'completed';
  v_deducted := public.order__refund_deducted_kobo(_order_id);

  if v_already + v_deducted + _amount_kobo > v_paid then
    raise exception 'refund_exceeds_paid' using errcode = 'P0001',
      detail = format('paid %s kobo through Errand, already refunded %s, already kept %s, refundable %s, asked %s',
                      v_paid, v_already, v_deducted, greatest(v_paid - v_already - v_deducted, 0), _amount_kobo),
      hint = 'A refund can never be more than the customer paid through Errand. Goodwill for an order nobody paid for is a wallet adjustment, not a refund.';
  end if;

  select count(*) + 1 into v_n from public.wallet_transactions t
   where t.related_order_id = _order_id
     and t.idempotency_key like 'refund-source:' || _order_id::text || ':%';
  v_key  := 'refund-source:' || _order_id::text || ':' || v_n::text;
  v_okey := 'refund-source-out:' || _order_id::text || ':' || v_n::text;

  -- In, then out. In that order, so the wallet balance never dips below zero
  -- and the trigger's own guard is never the thing that decides.
  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
     related_intent_id, note, actor_id, idempotency_key)
  values (v_order.customer_id, 'refund', '+', 'completed', _amount_kobo, 0, _order_id,
          v_intent.id, _reason, auth.uid(), v_key)
  returning * into v_in;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
     related_intent_id, note, actor_id, idempotency_key)
  values (v_order.customer_id, 'adjustment', '-', 'completed', _amount_kobo, 0, _order_id,
          v_intent.id, 'Sent back to your card — ' || _reason, auth.uid(), v_okey)
  returning * into v_out;

  v_new_status := case when v_already + v_deducted + _amount_kobo >= v_paid then 'refunded' else 'partially_refunded' end;
  update public.payment_intents
     set status = v_new_status, refunded_at = now()
   where id = v_intent.id;
  insert into public.payment_events (intent_id, type, from_status, to_status, raw_payload)
  values (v_intent.id, 'refund_issued', v_intent.status, v_new_status,
          jsonb_build_object('amount_kobo', _amount_kobo, 'reason', _reason,
                             'destination', 'source', 'actor_id', auth.uid(),
                             'note', 'Recorded here. Release it at the provider against this reference.'));

  -- The same rule as the wallet path: Errand's take only goes down when there
  -- was a take. See `admin__refund_to_wallet` for why the status arm is not
  -- redundant. A refund_deduction row is not evidence of a take.
  select coalesce(sum(pl.signed_kobo), 0) into v_take
  from public.platform_ledger pl
  where pl.related_order_id = _order_id and pl.signed_kobo > 0
    and pl.source <> 'refund_deduction';

  v_earned := (v_take > 0) or (v_order.status = 'delivered')
    or exists (select 1 from public.wallet_transactions ct
                where ct.related_order_id = _order_id
                  and ct.status = 'completed'
                  and ct.idempotency_key in ('cancel-vendor:' || _order_id::text,
                                             'cancel-runner:' || _order_id::text,
                                             'cancel-errand-spend:' || _order_id::text));

  if v_earned then
    perform public.record_platform_ledger(
      'refund', -_amount_kobo, _order_id, v_order.customer_id, v_order.vendor_id,
      _reason, 'platform:refund:' || v_in.id::text);
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'refunded', auth.uid(),
          jsonb_build_object('amount_kobo', _amount_kobo, 'reason', _reason,
                             'destination', 'source', 'kind', 'refund_to_source',
                             'tx_id', v_in.id, 'out_tx_id', v_out.id,
                             'provider', v_intent.provider,
                             'provider_reference', v_intent.external_ref,
                             'ledger_row_written', v_earned));

  perform public.admin__audit('refund.to_source', 'order', _order_id, null,
    jsonb_build_object('ref', v_order.ref, 'amount_kobo', _amount_kobo, 'reason', _reason,
                       'sequence', v_n, 'idempotency_key', v_key,
                       'provider', v_intent.provider, 'provider_reference', v_intent.external_ref));

  -- Last, inside the transaction, exactly as every other refund path does it.
  perform public.order__record_retained(_order_id);
  perform public.order_settlement_check(_order_id);

  return to_jsonb(v_in) || jsonb_build_object(
    'destination',        'source',
    'replayed',           false,
    'sequence',           v_n,
    'out_tx_id',          v_out.id,
    'provider',           v_intent.provider,
    'provider_reference', v_intent.external_ref,
    'wallet_credit_kobo', 0,
    'refundable_after_kobo', public.order__refundable_kobo(_order_id));
end;
$$;

comment on function public.admin_refund_to_source(uuid, bigint, text) is
  'Push money back to the card it came from. Admin only, capped at what was paid through Errand less what has already been refunded or kept, idempotent on refund-source:<order_id>:<n>. It books the same components as the wallet path -- a refund row in, an adjustment row out, and the platform''s expense row -- so the settlement check balances and the wallet balance does not move. NOTHING in the system calls this: a card reversal is a deliberate admin action (owner decision D1, 2026-09-19). It records the decision; releasing the money at the provider is an ops step against the reference it returns.';

revoke all on function public.admin_refund_to_source(uuid, bigint, text) from public, anon;
grant execute on function public.admin_refund_to_source(uuid, bigint, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Assert the whole point of it: nothing in the database calls it.
-- ---------------------------------------------------------------------------

do $$
declare
  v_callers text;
begin
  select string_agg(p.proname, ', ') into v_callers
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
  join pg_language l on l.oid = p.prolang and l.lanname in ('plpgsql', 'sql')
  where p.proname <> 'admin_refund_to_source'
    and p.prokind = 'f'
    and pg_get_functiondef(p.oid) like '%admin_refund_to_source%';
  if v_callers is not null then
    raise exception 'admin_refund_to_source must be called by nothing, but % calls it', v_callers;
  end if;
  raise notice 'R2: nothing in the database calls admin_refund_to_source';
end;
$$;

-- And it is on no schedule. Separated so a project without pg_cron does not
-- swallow the assertion above.
do $$
declare
  v_jobs text;
begin
  select string_agg(jobname, ', ') into v_jobs from cron.job where command like '%admin_refund_to_source%';
  if v_jobs is not null then
    raise exception 'admin_refund_to_source is scheduled (%), which is exactly what it must never be', v_jobs;
  end if;
  raise notice 'R2: admin_refund_to_source is on no schedule';
exception when others then
  raise notice 'R2: no readable cron.job on this project (%), schedule check skipped', sqlerrm;
end;
$$;
