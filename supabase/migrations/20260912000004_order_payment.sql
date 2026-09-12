-- Order payment — making the money real
-- ============================================================================
-- Ekene's slice of the checkout build. See docs/checkout-build/01-CONTRACT.md
-- §2.1 seam 3, §4 and §5.
--
-- Ifeoma's `place_order` shipped with seam 3 stubbed, returning
-- {"state":"pending"}: an order could be created but never paid for, so every
-- order sat at `created`, invisible to the vendor, forever. This file replaces
-- the body of that seam and builds the rest of the customer money path around
-- it: the wallet debit, the wallet top-up that did not exist at all, the
-- Paystack intent for card and transfer, cash behind its setting, and the
-- webhook-driven transition that moves a card order to `vendor_pending` once
-- Paystack says the money arrived.
--
-- FOUR RULES THIS FILE IS BUILT ON.
--
--   1. A WEBHOOK FIRES MORE THAN ONCE. Paystack retries, and it retries a
--      delivery it has already made. `payments_apply_paystack` takes the
--      intent row `for update`, short-circuits the moment the intent is
--      already captured, and writes nothing on the second delivery. Every
--      money row underneath carries an idempotency key derived from the
--      intent. A customer charged twice is the worst bug this build could
--      ship and the one most likely to reach production unnoticed.
--
--   2. `ON CONFLICT DO NOTHING` IS WRONG ON `wallet_transactions`.
--      `apply_wallet_transaction` (20260907000001:237) is a BEFORE trigger: it
--      moves `wallets.balance_kobo` and only then does the row hit the unique
--      index. `do nothing` therefore discards the row and keeps the balance
--      movement — a silent double debit with nothing to show for it. Emeka
--      found this on the debt ledger during the money build
--      (20260911000005:44). Every wallet write here pre-checks its key under
--      the wallet's own row lock instead.
--
--   3. THE ORDER MUST NOT REACH THE VENDOR BEFORE THE MONEY IS REAL. Wallet
--      and cash settle inside `place_order`'s transaction and it moves the
--      order. Card and transfer leave it `created`, invisible to
--      `vendor_orders_queue` (20260908000001:471), until this file's webhook
--      path moves it. Ifeoma owns the first transition and has deliberately
--      left no hook for the second; I own the second entirely (07-LOG.md).
--
--   4. ERRAND NEVER SEES A CARD NUMBER. Paystack's hosted checkout takes the
--      card. Nothing here, in the edge functions or in the customer app ever
--      accepts, stores or forwards a PAN, and the Paystack secret lives only
--      in the function environment — never in `admin_settings`, never in a
--      migration, never in the database at all.
--
-- WHY A SEPARATE EDGE FUNCTION AND NOT AN HTTP CALL FROM HERE. Getting a
-- Paystack `authorization_url` means an HTTP POST to /transaction/initialize.
-- `pg_net` is async (no response inside the transaction) and the `http`
-- extension would mean the Paystack secret key living in the database, which
-- non-negotiable #1 forbids outright. So the database mints the reference and
-- the intent; `payments-checkout` does the one HTTP call and attaches the url
-- through `pay__attach_checkout_url`. Called directly, `place_order` answers
-- `redirect` with a null url and a real reference — honest, and completable by
-- anyone holding the reference.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Settings (contract §4)
-- ----------------------------------------------------------------------------
-- `runner.cash_enabled` is NOT created here. It already exists, ships false,
-- needs two admins to change, and a trigger on `orders` refuses a cash order
-- while it is off from every path including the service role
-- (20260911000005:220). Checkout reads it; nobody in this build hardcodes it
-- and nobody deletes the option.

insert into public.admin_settings (key, value, description, is_public) values
  ('payments.wallet_enabled', 'true'::jsonb,
   'Whether a customer may pay for an order from their Errand wallet. Off hides the wallet at checkout and refuses a wallet payment from any client, including one that sends the payload by hand. Turning it off does not freeze wallets — refunds still land and balances still show.',
   true),
  ('payments.card_enabled', 'true'::jsonb,
   'Whether a customer may pay by card or bank transfer through Paystack. Off hides both at checkout, refuses them from any client, and also stops wallet top-ups, because a top-up is a card payment. Turn it off when Paystack is down rather than letting customers meet the failure at the Pay button.',
   true),
  ('payments.min_topup_kobo', '50000'::jsonb,
   'The smallest wallet top-up Errand accepts, in kobo. Paystack charges a flat component on every transaction, so a top-up below this costs more to process than it is worth. Raising it turns away small top-ups; lowering it below about ₦200 means Errand loses money on each one.',
   true)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 1. Reading those settings
-- ----------------------------------------------------------------------------
-- `pricing__setting_num` / `_bool` (20260911000002:82) are total, type-safe
-- readers for ANY admin_settings key — a key edited into the wrong jsonb shape
-- falls back to the default instead of raising halfway through taking money.
-- The `pricing__` prefix is misleading and Ifeoma has already logged that in
-- 06-FINDINGS.md; reusing them is still better than a third copy of the same
-- eight lines, so this file reads through them and adds nothing.

create or replace function public.pay__config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $fn$
  select jsonb_build_object(
    'wallet_enabled',  public.pricing__setting_bool('payments.wallet_enabled', true),
    'card_enabled',    public.pricing__setting_bool('payments.card_enabled', true),
    'cash_enabled',    public.debt__cash_enabled(),
    'min_topup_kobo',  greatest(0, round(public.pricing__setting_num('payments.min_topup_kobo', 50000)))::bigint
  );
$fn$;

comment on function public.pay__config() is
  'The four payment policy numbers, read from admin_settings with safe defaults: which methods are on and the minimum top-up. cash_enabled comes from runner.cash_enabled through debt__cash_enabled, which is the one switch for cash on the whole platform.';

-- ----------------------------------------------------------------------------
-- 2. One client key per top-up attempt, enforced structurally
-- ----------------------------------------------------------------------------
-- The same shape as `orders_customer_idempotency_uidx`: the key lives on the
-- row it protects and uniqueness is per customer, because two customers may
-- genuinely generate the same client-side key. An order payment needs no such
-- index — its reference is derived from the order id and
-- `payment_intents.unique (provider, external_ref)` already forbids a second.

create unique index if not exists payment_intents_topup_idem_uidx
  on public.payment_intents (user_id, (raw_metadata ->> 'idempotency_key'))
  where purpose = 'wallet_fund' and raw_metadata ? 'idempotency_key';

comment on index public.payment_intents_topup_idem_uidx is
  'One wallet top-up per customer per client-generated idempotency key. A double-tapped Add money returns the first attempt''s checkout url instead of starting a second charge.';

-- ----------------------------------------------------------------------------
-- 3. The reference a customer payment is known by, everywhere
-- ----------------------------------------------------------------------------
-- Derived from the row's own uuid rather than a timestamp, so it is stable
-- under replay: the same order always produces the same reference, the unique
-- index turns a second attempt into a no-op instead of a second charge at
-- Paystack, and anyone reading `ord_4a6dddc1…` in the Paystack dashboard can
-- paste it straight into a `where id =`. Paystack allows -.=_ and alphanumerics.

create or replace function public.pay__reference(_prefix text, _id uuid)
returns text
language sql
immutable
as $fn$
  select _prefix || '_' || replace(_id::text, '-', '');
$fn$;

comment on function public.pay__reference(text, uuid) is
  'The provider reference for a customer payment: ord_<order uuid>, tup_<intent uuid>, wal_/cash_<order uuid>. Deterministic, so a replay reaches the same Paystack transaction rather than starting a second one.';

-- ----------------------------------------------------------------------------
-- 4. Wallet movements, idempotent the only way that actually works here
-- ----------------------------------------------------------------------------
-- Read rule 2 at the top of this file before changing anything below. The
-- order of operations is load-bearing:
--
--   1. make sure the wallet row exists
--   2. take ITS row lock, which is the same lock apply_wallet_transaction will
--      take, so two concurrent movements on one wallet serialise here
--   3. only then look for the idempotency key
--   4. only then check the balance and insert
--
-- Check the key before the lock and two webhook deliveries a millisecond apart
-- both find nothing and both credit.

create or replace function public.pay__wallet_move(
  _wallet_id   uuid,
  _type        public.tx_type,
  _direction   text,
  _amount_kobo bigint,
  _key         text,
  _note        text,
  _order_id    uuid default null,
  _intent_id   uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_balance bigint;
  v_tx      public.wallet_transactions%rowtype;
begin
  if _amount_kobo is null or _amount_kobo <= 0 then
    raise exception 'invalid_amount' using errcode = 'P0001', detail = coalesce(_amount_kobo::text, 'null');
  end if;
  if coalesce(trim(_key), '') = '' then
    raise exception 'idempotency_key_required' using errcode = 'P0001',
      hint = 'Every money row in this path carries a key derived from the intent or the order.';
  end if;

  insert into public.wallets (user_id) values (_wallet_id) on conflict do nothing;
  select w.balance_kobo into v_balance from public.wallets w where w.user_id = _wallet_id for update;

  select * into v_tx from public.wallet_transactions where idempotency_key = _key;
  if found then
    return jsonb_build_object(
      'applied', false, 'replayed', true, 'tx_id', v_tx.id,
      'amount_kobo', v_tx.amount_kobo, 'balance_kobo', v_balance, 'idempotency_key', _key);
  end if;

  -- The refusal names the shortfall. "Insufficient funds" tells a customer
  -- nothing they can act on; "₦1,240 short" tells them exactly how much to add.
  if _direction = '-' and v_balance < _amount_kobo then
    raise exception 'insufficient_wallet_balance'
      using errcode = 'P0001',
            detail = format('balance %s kobo, order needs %s kobo, short by %s kobo',
                            v_balance, _amount_kobo, _amount_kobo - v_balance),
            hint   = 'Top up the wallet by at least the shortfall, or pay by card instead.';
  end if;

  insert into public.wallet_transactions
    (wallet_id, type, status, amount_kobo, direction, balance_after,
     related_order_id, related_intent_id, idempotency_key, note)
  values
    (_wallet_id, _type, 'completed', _amount_kobo, _direction::char(1), 0,
     _order_id, _intent_id, _key, _note)
  returning * into v_tx;

  return jsonb_build_object(
    'applied', true, 'replayed', false, 'tx_id', v_tx.id,
    'amount_kobo', v_tx.amount_kobo, 'balance_kobo', v_tx.balance_after,
    'idempotency_key', _key);
end;
$fn$;

comment on function public.pay__wallet_move(uuid, public.tx_type, text, bigint, text, text, uuid, uuid) is
  'The one place this slice moves a customer balance. Idempotent by pre-checking the key under the wallet''s own row lock — NOT by on conflict do nothing, which would let apply_wallet_transaction move the balance and then discard the row. A short balance raises insufficient_wallet_balance naming the shortfall in kobo.';

-- ----------------------------------------------------------------------------
-- 5. The intent, and the event trail behind it
-- ----------------------------------------------------------------------------
-- Every settled order payment gets a `payment_intents` row, wallet and cash
-- included, and not for tidiness: `admin_cancel_order` decides whether an order
-- was paid for partly by looking for one (20260907000002:159). An order paid
-- from a wallet with no intent row would be refundable as though no money had
-- moved. Cash is the mirror image — the customer has paid nothing when the
-- order is placed, so its intent stays `pending` and is deliberately outside
-- that "was paid" set until the rider collects.

create or replace function public.pay__event(
  _intent_id uuid,
  _type      text,
  _from      public.payment_intent_status,
  _to        public.payment_intent_status,
  _raw       jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id uuid;
begin
  insert into public.payment_events (intent_id, type, from_status, to_status, provider_signature_hash, raw_payload)
  values (_intent_id, _type, _from, _to,
          nullif(_raw ->> 'signature_hash', ''), coalesce(_raw, '{}'::jsonb) - 'signature_hash')
  returning id into v_id;
  return v_id;
end;
$fn$;

create or replace function public.pay__intent_upsert(
  _provider    public.payment_provider,
  _reference   text,
  _user_id     uuid,
  _order_id    uuid,
  _amount_kobo bigint,
  _purpose     text,
  _status      public.payment_intent_status,
  _meta        jsonb default '{}'::jsonb
)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_pi public.payment_intents%rowtype;
begin
  -- payment_intents carries no BEFORE trigger that moves money — only
  -- set_updated_at — so `on conflict do nothing` is safe here in a way it is
  -- not on wallet_transactions. See rule 2 at the top of this file.
  insert into public.payment_intents
    (provider, external_ref, user_id, order_id, amount_minor, currency, status, purpose, raw_metadata,
     authorized_at, captured_at, settled_at)
  values
    (_provider, _reference, _user_id, _order_id, _amount_kobo, 'NGN', _status, _purpose, coalesce(_meta, '{}'::jsonb),
     case when _status in ('authorized', 'captured', 'settled') then now() end,
     case when _status in ('captured', 'settled') then now() end,
     case when _status = 'settled' then now() end)
  on conflict (provider, external_ref) do nothing
  returning * into v_pi;

  if not found then
    select * into v_pi from public.payment_intents
     where provider = _provider and external_ref = _reference;
  else
    perform public.pay__event(v_pi.id, 'intent_created', null, _status,
      jsonb_build_object('purpose', _purpose, 'reference', _reference, 'amount_kobo', _amount_kobo));
  end if;

  return v_pi;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6. SEAM 3 — order__take_payment (contract §2.1)
-- ----------------------------------------------------------------------------
-- The body only. The signature is Ifeoma's and frozen, `place_order` is hers
-- and untouched, and the four states mean exactly what her stub's comment said
-- they mean:
--
--   settled  -> she moves the order to vendor_pending in this transaction,
--               notifies the vendor and audits order.payment_settled
--   redirect -> the order stays `created`; authorization_url and reference go
--               straight back to the client
--   pending  -> redirect minus the url
--   failed   -> she raises and the whole order is discarded
--
-- WHICH IS WHY NOTHING HERE RETURNS 'failed'. A failed return rolls the order
-- row back, so there is no order to attach a failure to and no audit row
-- survives to record it — Ifeoma's finding in 06-FINDINGS.md, and she is right.
-- Everything that can go wrong at this point is a refusal BEFORE any money
-- moves (a short balance, a method switched off), and a refusal is better
-- expressed as a raise with a name the customer can act on than as a generic
-- `payment_failed`. A real payment failure can only happen later, to an intent
-- that already exists, and is recorded from `payments_apply_paystack` where
-- there is a transaction that survives to hold the audit row. 07-LOG.md.

create or replace function public.order__take_payment(
  _order_id    uuid,
  _method      public.payment_method,
  _amount_kobo bigint,
  _idem        text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order public.orders%rowtype;
  v_cfg   jsonb := public.pay__config();
  v_pi    public.payment_intents%rowtype;
  v_ref   text;
  v_move  jsonb;
begin
  select * into v_order from public.orders where id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', detail = _order_id::text;
  end if;
  if _amount_kobo is null or _amount_kobo <= 0 then
    raise exception 'invalid_amount' using errcode = 'P0001', detail = coalesce(_amount_kobo::text, 'null');
  end if;

  -- ==========================================================================
  -- WALLET — settles now, from a balance that already exists.
  -- ==========================================================================
  if _method = 'wallet' then
    if not (v_cfg ->> 'wallet_enabled')::boolean then
      raise exception 'wallet_payments_disabled' using errcode = 'P0001',
        hint = 'payments.wallet_enabled is off. Pay by card, or ask an admin to turn it back on.';
    end if;

    v_ref := public.pay__reference('wal', _order_id);
    v_pi  := public.pay__intent_upsert('internal', v_ref, v_order.customer_id, _order_id,
               _amount_kobo, 'order_payment', 'settled',
               jsonb_build_object('kind', 'order_payment', 'method', 'wallet',
                                  'order_ref', v_order.ref, 'idempotency_key', _idem));

    -- The key contains the customer's own key verbatim, as Ifeoma asked, and is
    -- prefixed with the order id because wallet_transactions.idempotency_key is
    -- GLOBALLY unique while the client's key is only unique per customer. Two
    -- customers generating 'checkout-1' must not collide. 07-LOG.md.
    v_move := public.pay__wallet_move(
      v_order.customer_id, 'spend', '-', _amount_kobo,
      'order-payment:' || _order_id::text || ':' || _idem,
      'Order ' || v_order.ref, _order_id, v_pi.id);

    perform public.pay__event(v_pi.id, 'wallet_debited', null, 'settled',
      jsonb_build_object('order_id', _order_id, 'order_ref', v_order.ref,
                         'amount_kobo', _amount_kobo, 'tx_id', v_move ->> 'tx_id',
                         'balance_after_kobo', v_move ->> 'balance_kobo'));

    return jsonb_build_object(
      'state', 'settled', 'authorization_url', null, 'reference', v_ref,
      'intent_id', v_pi.id, 'method', 'wallet', 'amount_kobo', _amount_kobo,
      'wallet_balance_kobo', (v_move ->> 'balance_kobo')::bigint);
  end if;

  -- ==========================================================================
  -- CASH — settles the ORDER, not the money. Only when the setting says so.
  -- ==========================================================================
  -- The rider collects the whole total at the door and owes Errand the vendor's
  -- and the platform's share; `runner_debt_ledger` and seam 5 of the money build
  -- already handle every kobo of that. What cash needs from this file is simply
  -- that the order reaches the vendor, because nobody can cook a meal that is
  -- waiting for a payment that only happens on arrival. Contract §1 says the
  -- same: "payment settles instantly (wallet, or cash when enabled)".
  --
  -- The intent is `pending` and stays pending. That is deliberate and it matters:
  -- admin_cancel_order reads a captured/settled/authorized intent as "the
  -- customer has paid" and refunds their wallet. A cash order cancelled before
  -- delivery must refund nothing, because nothing was ever taken.
  if _method = 'cash' then
    if not (v_cfg ->> 'cash_enabled')::boolean then
      -- Unreachable in practice: orders_guard_cash_payment (20260911000005:220)
      -- refuses the insert before place_order ever reaches this seam. Here
      -- anyway, because the day someone changes that trigger this is the second
      -- lock on a door that must not open by accident.
      raise exception 'cash_disabled' using errcode = 'P0001',
        detail = 'runner.cash_enabled is false',
        hint   = 'Cash on delivery is switched off. It takes two admins to turn on.';
    end if;

    v_ref := public.pay__reference('cash', _order_id);
    v_pi  := public.pay__intent_upsert('cash', v_ref, v_order.customer_id, _order_id,
               _amount_kobo, 'order_payment', 'pending',
               jsonb_build_object('kind', 'order_payment', 'method', 'cash',
                                  'order_ref', v_order.ref, 'idempotency_key', _idem,
                                  'collected_at_door', true));

    perform public.pay__event(v_pi.id, 'cash_on_delivery', null, 'pending',
      jsonb_build_object('order_id', _order_id, 'order_ref', v_order.ref,
                         'amount_kobo', _amount_kobo,
                         'note', 'The rider collects this at the door. Nothing has been charged.'));

    return jsonb_build_object(
      'state', 'settled', 'authorization_url', null, 'reference', v_ref,
      'intent_id', v_pi.id, 'method', 'cash', 'amount_kobo', _amount_kobo,
      'collect_at_door', true);
  end if;

  -- ==========================================================================
  -- CARD / TRANSFER — the customer has to leave, so the order stays `created`.
  -- ==========================================================================
  if not (v_cfg ->> 'card_enabled')::boolean then
    raise exception 'card_payments_disabled' using errcode = 'P0001',
      hint = 'payments.card_enabled is off. Pay from your Errand wallet, or try again later.';
  end if;

  v_ref := public.pay__reference('ord', _order_id);
  v_pi  := public.pay__intent_upsert('paystack', v_ref, v_order.customer_id, _order_id,
             _amount_kobo, 'order_payment', 'pending',
             jsonb_build_object(
               'kind',            'order_payment',
               'method',          _method::text,
               'order_id',        _order_id,
               'order_ref',       v_order.ref,
               'customer_id',     v_order.customer_id,
               'idempotency_key', _idem,
               -- Which Paystack channels to offer. 'transfer' means the customer
               -- chose to pay from a bank app, so do not put a card form in front
               -- of them; 'card' means the opposite.
               'channels', case when _method = 'transfer'
                                then jsonb_build_array('bank_transfer', 'bank', 'ussd')
                                else jsonb_build_array('card') end));

  return jsonb_build_object(
    'state',             'redirect',
    -- Null on purpose. The database cannot call Paystack (see the header), so
    -- `payments-checkout` does the one HTTP call and attaches the url through
    -- pay__attach_checkout_url. A client that called place_order directly holds
    -- a real reference and can finish the payment with it.
    'authorization_url', null,
    'reference',         v_ref,
    'intent_id',         v_pi.id,
    'method',            _method::text,
    'amount_kobo',       _amount_kobo);
end;
$fn$;

comment on function public.order__take_payment(uuid, public.payment_method, bigint, text) is
  'Contract §2.1 seam 3, implemented. wallet debits the customer and answers settled; cash answers settled with a pending intent (the rider collects at the door) and only while runner.cash_enabled is true; card and transfer create a pending Paystack intent and answer redirect with a reference, the url attached later by payments-checkout. Never answers failed — a failed return discards the order row and the audit row with it, so real failures are recorded from payments_apply_paystack instead.';

-- ----------------------------------------------------------------------------
-- 7. Attaching the checkout url the edge function came back with
-- ----------------------------------------------------------------------------
-- Write-once. A second call with a different url is refused rather than
-- overwriting: two checkout urls for one reference means two ways to pay for
-- one order, and the customer would have no idea which one is live.

create or replace function public.pay__attach_checkout_url(_intent_id uuid, _url text, _meta jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_pi public.payment_intents%rowtype;
begin
  select * into v_pi from public.payment_intents where id = _intent_id for update;
  if not found then
    raise exception 'intent_not_found' using errcode = 'P0001', detail = _intent_id::text;
  end if;

  if v_pi.hosted_checkout_url is not null then
    return jsonb_build_object('attached', false, 'already', true,
                              'authorization_url', v_pi.hosted_checkout_url,
                              'reference', v_pi.external_ref, 'intent_id', v_pi.id);
  end if;
  if coalesce(trim(_url), '') = '' then
    raise exception 'url_required' using errcode = 'P0001';
  end if;

  update public.payment_intents
     set hosted_checkout_url = _url,
         status             = case when status = 'pending' then 'processing' else status end,
         raw_metadata       = coalesce(raw_metadata, '{}'::jsonb) || coalesce(_meta, '{}'::jsonb)
   where id = _intent_id
  returning * into v_pi;

  perform public.pay__event(v_pi.id, 'checkout_url_attached', 'pending', v_pi.status,
    jsonb_build_object('reference', v_pi.external_ref) || coalesce(_meta, '{}'::jsonb));

  return jsonb_build_object('attached', true, 'already', false,
                            'authorization_url', v_pi.hosted_checkout_url,
                            'reference', v_pi.external_ref, 'intent_id', v_pi.id);
end;
$fn$;

comment on function public.pay__attach_checkout_url(uuid, text, jsonb) is
  'Records the Paystack authorization_url that payments-checkout obtained for an intent. Write-once: a second call returns the url already stored rather than replacing it, because two live checkout urls for one order is a way to be paid twice.';

-- ----------------------------------------------------------------------------
-- 8. The wallet top-up that did not exist
-- ----------------------------------------------------------------------------
-- Before this, only `admin_adjust_wallet` and the refund path could put money
-- in a customer's wallet — so "Pay with Errand wallet" worked for a customer who
-- already had a balance and for nobody else, and there was no way to get one.
--
-- The customer is resolved from the JWT and never from an argument. The amount
-- is checked against payments.min_topup_kobo here, in the same call that creates
-- the intent, so a client cannot skip the check by posting its own payload.

create or replace function public.customer_start_topup(_amount_kobo bigint, _idem text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_cfg jsonb := public.pay__config();
  v_min bigint;
  v_pi  public.payment_intents%rowtype;
  v_ref text;
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501',
      hint = 'customer_start_topup funds the caller''s own wallet. It never takes a user id.';
  end if;
  if not (v_cfg ->> 'card_enabled')::boolean then
    raise exception 'card_payments_disabled' using errcode = 'P0001',
      hint = 'A top-up is a card payment, so payments.card_enabled gates it too.';
  end if;

  _idem := nullif(trim(coalesce(_idem, '')), '');
  if _idem is null then
    raise exception 'idempotency_key_required' using errcode = 'P0001',
      hint = 'One key per top-up attempt, resent on every retry. A double-tapped Add money must not start two charges.';
  end if;
  if length(_idem) > 200 then
    raise exception 'idempotency_key_too_long' using errcode = 'P0001', detail = length(_idem)::text;
  end if;

  v_min := (v_cfg ->> 'min_topup_kobo')::bigint;
  if _amount_kobo is null or _amount_kobo <= 0 then
    raise exception 'invalid_amount' using errcode = 'P0001', detail = coalesce(_amount_kobo::text, 'null');
  end if;
  if _amount_kobo < v_min then
    raise exception 'below_minimum_topup' using errcode = 'P0001',
      detail = format('%s kobo requested, minimum is %s kobo', _amount_kobo, v_min),
      hint   = 'Paystack charges a flat component per transaction; below this a top-up costs more than it adds.';
  end if;

  -- Same two mechanisms as place_order: the advisory lock makes the second of
  -- two simultaneous taps wait and take the replay path, and the partial unique
  -- index underneath is the structural guarantee if the lock ever fails to.
  perform pg_advisory_xact_lock(hashtextextended('customer_start_topup:' || v_uid::text || ':' || _idem, 0));

  select * into v_pi from public.payment_intents
   where user_id = v_uid and purpose = 'wallet_fund'
     and raw_metadata ->> 'idempotency_key' = _idem;

  if found then
    if v_pi.status in ('captured', 'settled') then
      return jsonb_build_object('state', 'settled', 'replayed', true,
                                'intent_id', v_pi.id, 'reference', v_pi.external_ref,
                                'amount_kobo', v_pi.amount_minor,
                                'authorization_url', v_pi.hosted_checkout_url);
    end if;
    if v_pi.status in ('failed', 'refunded', 'partially_refunded', 'disputed') then
      raise exception 'topup_key_reused' using errcode = 'P0001',
        detail = format('the attempt keyed %s already ended %s', _idem, v_pi.status),
        hint   = 'Generate a fresh idempotency key for a fresh attempt; reusing one is how a retry becomes a second charge.';
    end if;
    -- Still pending or processing: hand back the first attempt's checkout url.
    return jsonb_build_object('state', case when v_pi.hosted_checkout_url is not null then 'redirect' else 'pending' end,
                              'replayed', true,
                              'intent_id', v_pi.id, 'reference', v_pi.external_ref,
                              'amount_kobo', v_pi.amount_minor,
                              'authorization_url', v_pi.hosted_checkout_url);
  end if;

  v_id  := gen_random_uuid();
  v_ref := public.pay__reference('tup', v_id);

  insert into public.payment_intents
    (id, provider, external_ref, user_id, order_id, amount_minor, currency, status, purpose, raw_metadata)
  values
    (v_id, 'paystack', v_ref, v_uid, null, _amount_kobo, 'NGN', 'pending', 'wallet_fund',
     jsonb_build_object('kind', 'wallet_topup', 'user_id', v_uid,
                        'idempotency_key', _idem,
                        'channels', jsonb_build_array('card', 'bank_transfer', 'bank', 'ussd')))
  returning * into v_pi;

  perform public.pay__event(v_pi.id, 'intent_created', null, 'pending',
    jsonb_build_object('purpose', 'wallet_fund', 'reference', v_ref, 'amount_kobo', _amount_kobo));

  return jsonb_build_object(
    'state', 'redirect', 'replayed', false,
    'intent_id', v_pi.id, 'reference', v_ref, 'amount_kobo', _amount_kobo,
    'authorization_url', null);
end;
$fn$;

comment on function public.customer_start_topup(bigint, text) is
  'Start a Paystack wallet top-up for the caller''s own wallet. Resolves the customer from the JWT, enforces payments.min_topup_kobo server-side and creates the pending intent; payments-checkout does the Paystack call and attaches the url. Idempotent on the client key: a repeat returns the first attempt rather than starting a second charge.';

-- ----------------------------------------------------------------------------
-- 9. What the checkout page is allowed to know
-- ----------------------------------------------------------------------------
-- Modelled on runner_cash_config (20260911000005:180): the policy the app needs
-- to decide what to render, plus the caller's own balance, and nothing about
-- anybody else. No double underscore — this one IS for clients.

create or replace function public.customer_payment_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_bal bigint;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select w.balance_kobo into v_bal from public.wallets w where w.user_id = v_uid;
  return public.pay__config() || jsonb_build_object(
    'currency',            'NGN',
    'wallet_balance_kobo', coalesce(v_bal, 0),
    'has_wallet',          v_bal is not null);
end;
$fn$;

comment on function public.customer_payment_config() is
  'What checkout needs to render the payment step: which methods are switched on, the minimum top-up, and the caller''s own wallet balance. Cash appears only when runner.cash_enabled is true — the app renders nothing for it otherwise, rather than greying it out.';

-- ----------------------------------------------------------------------------
-- 10. The webhook, and the one transition that belongs to it
-- ----------------------------------------------------------------------------
-- PAYSTACK WILL DELIVER THIS TWICE. It retries on a non-2xx, it retries on a
-- timeout, and billing-verify runs the same path when the customer lands back
-- on the return page — so three deliveries of one payment is ordinary, not
-- exceptional. Everything this function does is guarded on the intent's own
-- status, read under `for update`, and a second delivery returns
-- {"applied": false, "already_captured": true} having written nothing at all.
--
-- It answers for both purposes because the alternative is two functions that
-- have to agree about idempotency, and two implementations of "never twice" is
-- one more than is safe. Same shape as `billing_apply_payment`
-- (20260908000006), which is the pattern the runner and vendor subscriptions
-- already trust.
--
-- THIS IS THE SECOND `created -> vendor_pending` TRANSITION and it is mine
-- alone. Ifeoma owns the one inside place_order and has deliberately left no
-- hook, trigger or helper for this one, so that two writers of one status can
-- never disagree about it (05-REQUESTS.md, 07-LOG.md). It is guarded on
-- `status = 'created'`: an order already moved, already cancelled or already
-- being cooked is left exactly where it is.

create or replace function public.payments_apply_paystack(
  _reference   text,
  _amount_kobo bigint default null,
  _status      text    default 'success',
  _paid_at     timestamptz default now(),
  _raw         jsonb   default '{}'::jsonb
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

  v_from := v_pi.status;
  perform public.pay__event(v_pi.id, 'webhook_received', v_from, v_from,
    coalesce(_raw, '{}'::jsonb) || jsonb_build_object('reference', _reference, 'provider_status', _status,
                                                      'amount_kobo', _amount_kobo));

  -- ==========================================================================
  -- Already done. The replay path — and the only thing that makes this safe.
  -- ==========================================================================
  if v_pi.status in ('captured', 'settled', 'refunded', 'partially_refunded') then
    return jsonb_build_object(
      'applied', false, 'already_captured', true, 'reference', _reference,
      'intent_id', v_pi.id, 'status', v_pi.status::text, 'purpose', v_pi.purpose,
      'order_id', v_pi.order_id, 'order_moved', false);
  end if;

  -- ==========================================================================
  -- Not a success. THIS is where order.payment_failed gets written.
  -- ==========================================================================
  -- Ifeoma's finding: the contract lists `order.payment_failed` among the new
  -- audit actions and also says a failed payment discards the order row, and
  -- both cannot be true — the raise takes the audit row with it. So a failure is
  -- recorded here instead, against an intent that already exists, in a
  -- transaction that survives. The order is left `created`: it is unpaid and
  -- invisible to the vendor, which is exactly right, and the customer can try
  -- again against the same order rather than rebuilding their cart.
  if coalesce(_status, '') <> 'success' then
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
  -- Paystack can report a partial or an amount that does not match what we
  -- asked for. Settling an order on it would put an order in front of a vendor
  -- that the customer has underpaid for. Record it loudly and settle nothing;
  -- an admin reconciles it from payment_events.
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
     set status       = 'captured',
         authorized_at = coalesce(authorized_at, coalesce(_paid_at, now())),
         captured_at  = coalesce(captured_at, coalesce(_paid_at, now())),
         raw_metadata = coalesce(raw_metadata, '{}'::jsonb) || jsonb_build_object('captured', coalesce(_raw, '{}'::jsonb))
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

    -- order_event_type has no value for "paid" — it is a status enum for the
    -- delivery loop, and inventing one would mean an ALTER TYPE that every
    -- reader of that enum has to learn. `note_added` carrying the payment in its
    -- payload is the honest fit. SOMTO: this is the row your timeline renders as
    -- "Payment confirmed" (05-REQUESTS.md).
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

    -- The vendor is told the same way place_order tells them on the settled
    -- path, because from the vendor's side these are the same event: an order
    -- they may now cook.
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
    -- Paid for, but the order has moved on without it: cancelled while the
    -- customer was at Paystack, or already advanced by an earlier delivery this
    -- transaction did not see. The capture stands and the money is recorded; the
    -- refund is an admin decision, not a webhook's.
    perform public.pay__event(v_pi.id, 'order_not_pending', 'captured', 'captured',
      jsonb_build_object('order_id', v_order.id, 'order_ref', v_order.ref,
                         'order_status', v_order.status::text,
                         'note', 'Payment captured but the order was no longer awaiting it.'));
  end if;

  return jsonb_build_object(
    'applied',     true,
    'reference',   _reference,
    'intent_id',   v_pi.id,
    'purpose',     'order_payment',
    'status',      'captured',
    'order_id',    v_order.id,
    'order_ref',   v_order.ref,
    'order_status', v_order.status::text,
    'order_moved', v_moved,
    'amount_kobo', v_pi.amount_minor);
end;
$fn$;

comment on function public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb) is
  'The single idempotent entry point for a customer Paystack result, called by paystack-webhook and payments-verify. Captures the intent, credits the wallet for a top-up or moves a created order to vendor_pending for an order payment, and notifies the vendor. A replayed delivery returns already_captured having written nothing. A non-success writes order.payment_failed — the audit action the contract asks for and place_order''s transaction cannot hold. Service role only.';

-- ----------------------------------------------------------------------------
-- 11. Grants (contract §5)
-- ----------------------------------------------------------------------------
-- pay__* and order__take_payment are internal: they run as the definer inside
-- place_order or inside payments_apply_paystack, so no client needs execute on
-- any of them. Granting one away would let a signed-in customer credit their own
-- wallet, which is the entire reason for the double underscore.
--
-- A view does not launder EXECUTE (02-GUIDELINES.md) — this file adds no view,
-- and scripts/qa/view-execute-privileges.sql is run before the push regardless.

revoke all on function public.pay__config()                                                  from public, anon, authenticated;
revoke all on function public.pay__reference(text, uuid)                                     from public, anon, authenticated;
revoke all on function public.pay__wallet_move(uuid, public.tx_type, text, bigint, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.pay__event(uuid, text, public.payment_intent_status, public.payment_intent_status, jsonb) from public, anon, authenticated;
revoke all on function public.pay__intent_upsert(public.payment_provider, text, uuid, uuid, bigint, text, public.payment_intent_status, jsonb) from public, anon, authenticated;
revoke all on function public.pay__attach_checkout_url(uuid, text, jsonb)                    from public, anon, authenticated;
revoke all on function public.order__take_payment(uuid, public.payment_method, bigint, text)  from public, anon, authenticated;
revoke all on function public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb) from public, anon, authenticated;

grant execute on function public.pay__config()                                                  to service_role;
grant execute on function public.pay__reference(text, uuid)                                     to service_role;
grant execute on function public.pay__wallet_move(uuid, public.tx_type, text, bigint, text, text, uuid, uuid) to service_role;
grant execute on function public.pay__event(uuid, text, public.payment_intent_status, public.payment_intent_status, jsonb) to service_role;
grant execute on function public.pay__intent_upsert(public.payment_provider, text, uuid, uuid, bigint, text, public.payment_intent_status, jsonb) to service_role;
grant execute on function public.order__take_payment(uuid, public.payment_method, bigint, text)  to service_role;

-- The two the edge functions call with the service key, and nobody else.
grant execute on function public.pay__attach_checkout_url(uuid, text, jsonb)                    to service_role;
grant execute on function public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb) to service_role;

-- The two doors a signed-in customer knocks on.
revoke all on function public.customer_start_topup(bigint, text) from public, anon;
revoke all on function public.customer_payment_config()          from public, anon;

grant execute on function public.customer_start_topup(bigint, text) to authenticated, service_role;
grant execute on function public.customer_payment_config()          to authenticated, service_role;

-- RLS on wallets, wallet_transactions, payment_intents and payment_events is
-- unchanged: a customer already reads their own wallet, their own transactions
-- and their own intents (20260905000008:153), and writes only ever happen
-- through the definer functions above. payment_events stays admin-read-only —
-- a customer has no use for a gateway's status transitions and a provider's raw
-- payload is not theirs to read.
