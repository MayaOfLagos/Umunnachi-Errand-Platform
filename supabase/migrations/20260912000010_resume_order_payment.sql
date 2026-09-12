-- A way back into payment for an order sitting at `created`
-- ============================================================================
-- Ekene. Answers `[somto -> Ekene]` in 05-REQUESTS.md, and my own finding in
-- 06-FINDINGS.md, which were the same hole found from two directions.
--
-- THE HOLE. `created` means "placed but not paid for". A card customer who
-- closes the Paystack tab leaves one behind — real, priced, invisible to the
-- vendor, nothing charged. The intent beside it may still hold a live
-- `hosted_checkout_url`, so the information needed to finish is right there and
-- nothing offers it. Somto renders the order honestly and it is a dead end.
--
-- Resuming cannot be done from the client. It means either handing back the
-- stored checkout url or minting a fresh intent, and `place_order` will not do
-- it: a replay needs the original `idempotency_key`, which the browser threw
-- away the moment the customer navigated. The server has everything; the client
-- has an order id. So the server does it.
--
-- WHAT THIS IS NOT. It never places an order, never re-prices one, and never
-- moves a status. It answers one question — "how does this customer pay for
-- the order they already have?" — and the answer still only becomes money when
-- `payments_apply_paystack` captures it.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. How many goes a customer gets
-- ----------------------------------------------------------------------------
-- Not in the contract, so it is not a setting: a constant with a reason. Five
-- attempts is more than any honest customer needs — a declined card, a retry, a
-- bank transfer, a change of mind — and few enough that a compromised client
-- cannot mint Paystack transactions in a loop against one order.

create or replace function public.pay__resume_reference(_order_id uuid, _attempt int)
returns text
language sql
immutable
as $fn$
  -- The first attempt keeps the reference order__take_payment already minted,
  -- so an order that has never been tried resumes into its own transaction
  -- rather than starting a second one beside it.
  select case when _attempt <= 1
              then public.pay__reference('ord', _order_id)
              else public.pay__reference('ord', _order_id) || '_r' || _attempt::text
         end;
$fn$;

comment on function public.pay__resume_reference(uuid, int) is
  'The provider reference for the nth attempt to pay for one order: ord_<uuid> for the first, ord_<uuid>_rN after that. Deterministic, so a retry of the retry reaches the same Paystack transaction.';

-- ----------------------------------------------------------------------------
-- 2. customer_resume_payment
-- ----------------------------------------------------------------------------

create or replace function public.customer_resume_payment(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid     uuid := auth.uid();
  v_order   public.orders%rowtype;
  v_cfg     jsonb := public.pay__config();
  v_pi      public.payment_intents%rowtype;
  v_tries   int;
  v_ref     text;
  v_method  public.payment_method;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501',
      hint = 'customer_resume_payment resolves the customer from the JWT. It never takes a customer id.';
  end if;

  -- Theirs, and only theirs. Matched on customer_id as well as the id, so one
  -- customer cannot reach another's checkout url by guessing a uuid.
  select * into v_order from public.orders
   where id = _order_id and customer_id = v_uid
   for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001',
      hint = 'That order is not yours, or it does not exist.';
  end if;

  -- Anything past `created` has been paid for or cancelled, and either way
  -- there is nothing here to pay. Saying which is more useful than refusing.
  if v_order.status <> 'created' then
    return jsonb_build_object(
      'state',        'settled',
      'resumable',    false,
      'reason',       'order_not_awaiting_payment',
      'order_id',     v_order.id,
      'ref',          v_order.ref,
      'order_status', v_order.status::text,
      'total_kobo',   v_order.total_kobo);
  end if;

  -- A wallet or cash order at `created` should not exist: both settle inside
  -- place_order's transaction or the whole order rolls back. If one is ever
  -- found, it is a bug worth naming rather than quietly handing to Paystack —
  -- charging a card for an order the customer chose to pay in cash is exactly
  -- the kind of "helpful" that ends up on a chargeback.
  if v_order.payment_method in ('wallet', 'cash') then
    return jsonb_build_object(
      'state',        'pending',
      'resumable',    false,
      'reason',       'not_a_gateway_payment',
      'order_id',     v_order.id,
      'ref',          v_order.ref,
      'method',       v_order.payment_method::text,
      'order_status', v_order.status::text,
      'total_kobo',   v_order.total_kobo);
  end if;

  if not (v_cfg ->> 'card_enabled')::boolean then
    raise exception 'card_payments_disabled' using errcode = 'P0001',
      hint = 'payments.card_enabled is off, so there is nowhere to send you. Your order is saved and nothing has been charged.';
  end if;

  v_method := v_order.payment_method;

  -- The live one, if there is one. `processing` means payments-checkout has
  -- already attached a url; `pending` means it has not got that far yet.
  select * into v_pi
    from public.payment_intents p
   where p.order_id = _order_id
     and p.provider = 'paystack'
     and p.purpose  = 'order_payment'
     and p.status in ('pending', 'processing')
   order by p.created_at desc
   limit 1;

  if found then
    return jsonb_build_object(
      'state',             case when v_pi.hosted_checkout_url is not null then 'redirect' else 'pending' end,
      'resumable',         true,
      'reused',            true,
      'order_id',          v_order.id,
      'ref',               v_order.ref,
      'intent_id',         v_pi.id,
      'reference',         v_pi.external_ref,
      'authorization_url', v_pi.hosted_checkout_url,
      'method',            v_method::text,
      'order_status',      v_order.status::text,
      'total_kobo',        v_order.total_kobo);
  end if;

  -- Nothing live. Every previous attempt failed or was abandoned, so mint the
  -- next one — Paystack will not take a second transaction on a reference it
  -- has already seen, which is why the attempt number is in it.
  select count(*) into v_tries
    from public.payment_intents p
   where p.order_id = _order_id and p.provider = 'paystack' and p.purpose = 'order_payment';

  if v_tries >= 5 then
    raise exception 'too_many_payment_attempts' using errcode = 'P0001',
      detail = format('order %s has %s payment attempts', v_order.ref, v_tries),
      hint   = 'Nothing has been charged. Contact Errand support, or place the order again.';
  end if;

  v_ref := public.pay__resume_reference(_order_id, v_tries + 1);
  v_pi  := public.pay__intent_upsert('paystack', v_ref, v_uid, _order_id,
             v_order.total_kobo, 'order_payment', 'pending',
             jsonb_build_object(
               'kind',        'order_payment',
               'method',      v_method::text,
               'order_id',    _order_id,
               'order_ref',   v_order.ref,
               'customer_id', v_uid,
               'resumed',     true,
               'attempt',     v_tries + 1,
               'channels', case when v_method = 'transfer'
                                then jsonb_build_array('bank_transfer', 'bank', 'ussd')
                                else jsonb_build_array('card') end));

  perform public.order__audit('order.payment_initiated', 'order', _order_id, jsonb_build_object(
    'ref', v_order.ref, 'method', v_method::text, 'amount_kobo', v_order.total_kobo,
    'state', 'redirect', 'reference', v_ref, 'intent_id', v_pi.id,
    'resumed', true, 'attempt', v_tries + 1));

  return jsonb_build_object(
    'state',             'redirect',
    'resumable',         true,
    'reused',            false,
    'attempt',           v_tries + 1,
    'order_id',          v_order.id,
    'ref',               v_order.ref,
    'intent_id',         v_pi.id,
    'reference',         v_ref,
    'authorization_url', null,
    'method',            v_method::text,
    'order_status',      v_order.status::text,
    'total_kobo',        v_order.total_kobo);
end;
$fn$;

comment on function public.customer_resume_payment(uuid) is
  'How a customer finishes paying for an order of theirs still sitting at `created`. Returns the live Paystack checkout url when one exists, or mints the next attempt for payments-checkout to initialise; answers resumable=false, with a reason, for an order that has moved on or was never a gateway payment. Never places, re-prices or moves an order. Five attempts per order.';

-- ----------------------------------------------------------------------------
-- 3. Grants
-- ----------------------------------------------------------------------------

revoke all on function public.pay__resume_reference(uuid, int) from public, anon, authenticated;
grant  execute on function public.pay__resume_reference(uuid, int) to service_role;

revoke all on function public.customer_resume_payment(uuid) from public, anon;
grant  execute on function public.customer_resume_payment(uuid) to authenticated, service_role;
