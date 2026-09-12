-- Order payment — a replayed delivery writes NOTHING, not "nearly nothing"
-- ============================================================================
-- Ekene's follow-up to 20260912000004, which is already applied and therefore
-- cannot be edited (02-GUIDELINES.md). Body replacement only: the signature,
-- the grants and every other function in that file are untouched.
--
-- WHAT I FOUND, ON THE REAL DATABASE. I verified the same abandoned Paystack
-- reference six times while taking screenshots of the return page
-- (ord_48704d11…, order E14493). Each verify wrote a fresh
-- `order.payment_failed` audit row and two more `payment_events` rows, so one
-- customer who never finished paying produced six identical audit entries and
-- eighteen payment events.
--
-- The capture path was already a true no-op and the customer was never at risk
-- of a second charge — that guard is the one that matters and it held. But
-- "a replayed webhook is a no-op" is the property this slice exists to
-- guarantee, and a failure that re-records itself on every delivery is not a
-- no-op. It also does real harm to the people who read these tables: six
-- identical `order.payment_failed` rows look like six failed attempts, which
-- is exactly the signal a fraud or support question turns on.
--
-- TWO CHANGES, BOTH ABOUT WRITING LESS.
--
--   1. The `webhook_received` event is written AFTER the terminal-state checks
--      rather than before them. Paystack retries on every non-2xx and on every
--      timeout, and billing-verify replays the same reference whenever the
--      customer reloads the return page; recording each of those against an
--      intent that was settled hours ago buries the delivery that mattered.
--
--   2. An intent that is already `failed` short-circuits a further non-success
--      delivery, exactly as a captured one already short-circuited a further
--      success. A success arriving on a failed intent is still processed —
--      Paystack does not reuse a reference, so it should not happen, but if
--      money genuinely arrives the right answer is to take it, not to refuse it
--      because of an earlier abandonment.
--
-- Everything else is character-for-character the body from 20260912000004.
-- ============================================================================

set local search_path = public, extensions;

-- The defaults are part of the signature: dropping them makes this a `drop
-- function` rather than a replace, and Postgres says so outright. They match
-- 20260912000004 exactly.
create or replace function public.payments_apply_paystack(
  _reference   text,
  _amount_kobo bigint      default null,
  _status      text        default 'success',
  _paid_at     timestamptz default now(),
  _raw         jsonb       default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_pi     public.payment_intents%rowtype;
  v_order  public.orders%rowtype;
  v_vendor public.vendors%rowtype;
  v_from   public.payment_intent_status;
  v_move   jsonb;
  v_moved  boolean := false;
  v_units  bigint;
  v_success boolean;
begin
  if coalesce(trim(_reference), '') = '' then
    raise exception 'reference_required' using errcode = 'P0001';
  end if;

  -- The row lock is the whole idempotency story. Two deliveries arriving at the
  -- same moment queue here; the second one reads the status the first one wrote.
  select * into v_pi from public.payment_intents
   where provider = 'paystack' and external_ref = _reference
   for update;

  if not found then
    -- Subscriptions are billing_apply_payment's and arrive at the same webhook.
    -- An unknown reference is not an error worth a 500 and a Paystack retry.
    return jsonb_build_object('applied', false, 'reason', 'unknown_reference', 'reference', _reference);
  end if;

  v_from    := v_pi.status;
  v_success := coalesce(_status, '') = 'success';

  -- ==========================================================================
  -- Already finished. Both replay paths, and neither writes a single row.
  -- ==========================================================================
  if v_pi.status in ('captured', 'settled', 'refunded', 'partially_refunded') then
    return jsonb_build_object(
      'applied', false, 'already_captured', true, 'reference', _reference,
      'intent_id', v_pi.id, 'status', v_pi.status::text, 'purpose', v_pi.purpose,
      'order_id', v_pi.order_id, 'order_moved', false);
  end if;

  if v_pi.status = 'failed' and not v_success then
    -- The customer abandoned it once; being told so again is not news, and
    -- recording it again turns one abandonment into a history of them.
    return jsonb_build_object(
      'applied', false, 'already_failed', true, 'reference', _reference,
      'intent_id', v_pi.id, 'status', 'failed', 'purpose', v_pi.purpose,
      'order_id', v_pi.order_id, 'order_moved', false);
  end if;

  -- Only a delivery that is going to change something gets recorded.
  perform public.pay__event(v_pi.id, 'webhook_received', v_from, v_from,
    coalesce(_raw, '{}'::jsonb) || jsonb_build_object('reference', _reference, 'provider_status', _status,
                                                      'amount_kobo', _amount_kobo));

  -- ==========================================================================
  -- Not a success. THIS is where order.payment_failed gets written.
  -- ==========================================================================
  -- Ifeoma's finding: the contract lists `order.payment_failed` among the new
  -- audit actions and also says a failed payment discards the order row, and
  -- both cannot be true — the raise takes the audit row with it. So a failure is
  -- recorded here instead, against an intent that already exists, in a
  -- transaction that survives. The order is left `created`: it is unpaid and
  -- invisible to the vendor, which is exactly right.
  if not v_success then
    update public.payment_intents set status = 'failed' where id = v_pi.id returning * into v_pi;
    perform public.pay__event(v_pi.id, 'status_changed', v_from, 'failed',
      coalesce(_raw, '{}'::jsonb) || jsonb_build_object('provider_status', _status));

    if v_pi.purpose = 'order_payment' and v_pi.order_id is not null then
      select * into v_order from public.orders where id = v_pi.order_id;
      perform public.order__audit('order.payment_failed', 'order', v_pi.order_id, jsonb_build_object(
        'ref', v_order.ref, 'reference', _reference, 'intent_id', v_pi.id,
        'provider_status', _status, 'amount_kobo', coalesce(_amount_kobo, v_pi.amount_minor),
        'gateway_response', _raw ->> 'gateway_response',
        'order_status', v_order.status::text));
    elsif v_pi.purpose = 'wallet_fund' then
      perform public.order__audit('wallet.funded', 'wallet', v_pi.user_id, jsonb_build_object(
        'outcome', 'failed', 'reference', _reference, 'intent_id', v_pi.id,
        'amount_kobo', v_pi.amount_minor, 'provider_status', _status));
    end if;

    return jsonb_build_object('applied', false, 'reference', _reference, 'intent_id', v_pi.id,
                              'status', 'failed', 'purpose', v_pi.purpose,
                              'order_id', v_pi.order_id, 'order_moved', false);
  end if;

  -- ==========================================================================
  -- A success for the wrong amount is not a success.
  -- ==========================================================================
  if _amount_kobo is not null and _amount_kobo <> v_pi.amount_minor then
    perform public.pay__event(v_pi.id, 'amount_mismatch', v_from, v_from,
      jsonb_build_object('expected_kobo', v_pi.amount_minor, 'received_kobo', _amount_kobo,
                         'reference', _reference, 'drift_kobo', _amount_kobo - v_pi.amount_minor));
    return jsonb_build_object('applied', false, 'reason', 'amount_mismatch',
                              'expected_kobo', v_pi.amount_minor, 'received_kobo', _amount_kobo,
                              'reference', _reference, 'intent_id', v_pi.id, 'order_moved', false);
  end if;

  -- ==========================================================================
  -- The money is real.
  -- ==========================================================================
  update public.payment_intents
     set status        = 'captured',
         authorized_at = coalesce(authorized_at, coalesce(_paid_at, now())),
         captured_at   = coalesce(captured_at, coalesce(_paid_at, now())),
         raw_metadata  = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object('captured', coalesce(_raw, '{}'::jsonb))
   where id = v_pi.id
  returning * into v_pi;

  perform public.pay__event(v_pi.id, 'status_changed', v_from, 'captured',
    coalesce(_raw, '{}'::jsonb) || jsonb_build_object('paid_at', _paid_at));

  -- --- a wallet top-up -------------------------------------------------------
  if v_pi.purpose = 'wallet_fund' then
    v_move := public.pay__wallet_move(
      v_pi.user_id, 'fund', '+', v_pi.amount_minor,
      'topup:' || v_pi.id::text,
      'Wallet top-up · ' || _reference, null, v_pi.id);

    perform public.order__audit('wallet.funded', 'wallet', v_pi.user_id, jsonb_build_object(
      'outcome', 'credited', 'reference', _reference, 'intent_id', v_pi.id,
      'amount_kobo', v_pi.amount_minor, 'tx_id', v_move ->> 'tx_id',
      'balance_kobo', v_move ->> 'balance_kobo', 'via', _raw ->> 'via'));

    return jsonb_build_object(
      'applied', (v_move ->> 'applied')::boolean, 'reference', _reference,
      'intent_id', v_pi.id, 'purpose', 'wallet_fund', 'status', 'captured',
      'amount_kobo', v_pi.amount_minor, 'balance_kobo', (v_move ->> 'balance_kobo')::bigint,
      'order_moved', false);
  end if;

  -- --- an order payment ------------------------------------------------------
  if v_pi.order_id is null then
    return jsonb_build_object('applied', true, 'reference', _reference, 'intent_id', v_pi.id,
                              'purpose', v_pi.purpose, 'status', 'captured', 'order_moved', false);
  end if;

  select * into v_order from public.orders where id = v_pi.order_id for update;
  if not found then
    return jsonb_build_object('applied', true, 'reference', _reference, 'intent_id', v_pi.id,
                              'reason', 'order_missing', 'order_moved', false);
  end if;

  if v_order.status = 'created' then
    update public.orders set status = 'vendor_pending' where id = v_order.id;
    select * into v_order from public.orders where id = v_order.id;
    v_moved := true;

    -- SOMTO: this is the row your timeline renders as "Payment confirmed".
    -- `note_added` because order_event_type has no value for "paid" — it is a
    -- status enum for the delivery loop, and an alter type would make every
    -- reader of it learn a value only one writer uses.
    insert into public.order_events (order_id, type, actor_id, payload)
    values (v_order.id, 'note_added', null, jsonb_build_object(
      'source', 'paystack-webhook', 'event', 'payment_captured',
      'reference', _reference, 'intent_id', v_pi.id,
      'method', v_order.payment_method::text, 'amount_kobo', v_pi.amount_minor,
      'from_status', 'created', 'to_status', 'vendor_pending'));

    perform public.order__audit('order.payment_settled', 'order', v_order.id, jsonb_build_object(
      'ref', v_order.ref, 'method', v_order.payment_method::text,
      'amount_kobo', v_pi.amount_minor, 'reference', _reference, 'intent_id', v_pi.id,
      'via', coalesce(_raw ->> 'via', 'paystack-webhook')));

    select * into v_vendor from public.vendors where id = v_order.vendor_id;
    if v_vendor.owner_id is not null then
      select coalesce(sum(i.qty), 0) into v_units from public.order_items i where i.order_id = v_order.id;
      perform public.vendor__notify(
        v_vendor.owner_id, 'order_placed',
        'New order ' || v_order.ref,
        coalesce(v_units::text, '0') || ' item(s) to ' ||
          coalesce(v_order.dropoff_label, v_order.dropoff_address_line1, 'a customer'),
        v_order.id,
        jsonb_build_object('order_ref', v_order.ref, 'total_kobo', v_order.total_kobo),
        true);
    end if;
  else
    perform public.pay__event(v_pi.id, 'order_not_pending', 'captured', 'captured',
      jsonb_build_object('order_id', v_order.id, 'order_ref', v_order.ref,
                         'order_status', v_order.status::text,
                         'note', 'Payment captured but the order was no longer awaiting it.'));
  end if;

  return jsonb_build_object(
    'applied',      true,
    'reference',    _reference,
    'intent_id',    v_pi.id,
    'purpose',      'order_payment',
    'status',       'captured',
    'order_id',     v_order.id,
    'order_ref',    v_order.ref,
    'order_status', v_order.status::text,
    'order_moved',  v_moved,
    'amount_kobo',  v_pi.amount_minor);
end;
$fn$;

comment on function public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb) is
  'The single idempotent entry point for a customer Paystack result, called by paystack-webhook and payments-verify. Captures the intent, credits the wallet for a top-up or moves a created order to vendor_pending for an order payment, and notifies the vendor. A replayed delivery — of a success OR of a failure — writes nothing at all and answers already_captured / already_failed. A first non-success writes order.payment_failed, the audit action the contract asks for and place_order''s transaction cannot hold. Service role only.';

-- The grants from 20260912000004 still apply: `create or replace` keeps them.
-- Asserted rather than assumed, because a silently public webhook door is the
-- kind of thing nobody notices until it is used.
do $$
begin
  if has_function_privilege('authenticated', 'public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb)', 'EXECUTE') then
    raise exception 'payments_apply_paystack is reachable by a client role'
      using errcode = 'P0001',
            hint = 'It must be service_role only — it settles orders and credits wallets.';
  end if;
end $$;
