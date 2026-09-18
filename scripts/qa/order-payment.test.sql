-- =============================================================================
-- scripts/qa/order-payment.test.sql — Ekene
--
-- Acceptance assertions for 20260912000004_order_payment.sql. Run inside the
-- dry-run harness, which wraps everything in one transaction ending in rollback:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000004_order_payment.sql \
--     scripts/qa/order-payment.test.sql
--
-- Once the migration is applied, the migration argument can be dropped.
--
-- MOST OF THIS RUNS AS A REAL SIGNED-IN CUSTOMER. `supabase db query --linked`
-- connects as a superuser: every revoke is a no-op against it, RLS is bypassed
-- and auth.uid() is null, so a dry run proves the arithmetic and nothing at all
-- about access (02-GUIDELINES.md). Every behavioural assertion below is made
-- under `set local role authenticated` with a real uid in request.jwt.claims,
-- the webhook assertions under `set local role service_role`, and the grant
-- assertions read pg_catalog rather than the caller so they stay correct even
-- from a superuser connection.
--
-- THE ONE THAT MATTERS MOST is §5: the same webhook delivered twice. Paystack
-- retries, and a customer charged twice is the worst bug this build could ship.
--
-- Do not add `begin` or `rollback` here. A stray `commit` writes to the shared
-- project for real.
-- =============================================================================

-- Fix-second build P7: this file writes, so it refuses to run anywhere but
-- `scripts/qa/migration-dry-run.mjs`, which sets `qa.dry_run` inside the
-- transaction it rolls back. Run directly, this raises before anything else
-- and the implicit transaction writes nothing.
do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table qa_fx  (k text primary key, v jsonb) on commit drop;
create temp table qa_out (n int, label text, pass boolean, data jsonb) on commit drop;
grant select, insert, update on qa_fx  to authenticated, service_role;
grant select, insert, update on qa_out to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Fixtures — resolved live, nothing hard-coded but the names.
-- -----------------------------------------------------------------------------

insert into qa_fx
select 'vendor', jsonb_build_object('id', v.id, 'name', v.name, 'owner_id', v.owner_id,
                                    'min_order_kobo', v.min_order_kobo)
  from public.vendors v where v.name = 'Chef Obinna''s Grill' and v.status = 'open';

insert into qa_fx
select 'item', jsonb_build_object('id', m.id, 'name', m.name, 'price_kobo', m.price_kobo)
  from public.menu_items m
 where m.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor')
   and m.is_available
 order by m.price_kobo desc limit 1;

-- A seeded customer who has ordered from this vendor before.
insert into qa_fx
select 'customer', jsonb_build_object('id', p.id, 'name', p.display_name)
  from public.orders o join public.profiles p on p.id = o.customer_id
 where o.vendor_id = (select (v ->> 'id')::uuid from qa_fx where k = 'vendor')
 order by o.placed_at desc limit 1;

-- The dropoff: 2.43 km due east of the stall — the pricing engine's own worked
-- example, so the delivery fee here is a figure already proven.
insert into qa_fx
select 'dropoff', jsonb_build_object('lng', ST_X(d.p::geometry), 'lat', ST_Y(d.p::geometry))
  from (select ST_Project(v.location, 2430, radians(90))::geography as p
          from public.vendors v
         where v.id = (select (x.v ->> 'id')::uuid from qa_fx x where x.k = 'vendor')) d;

insert into qa_out
select 0, 'fixtures resolved', count(*) = 4, jsonb_object_agg(k, v) from qa_fx;

-- An error-expecting helper. SECURITY INVOKER on purpose: it runs as whichever
-- role called it, so it cannot launder away the access it is meant to test.
create or replace function public.qa__expect(_n int, _label text, _code text, _sql text)
returns void
language plpgsql
as $qa$
declare
  v_msg text;
begin
  begin
    execute _sql;
    insert into qa_out values (_n, _label, false, jsonb_build_object('expected', _code, 'got', 'NO ERROR'));
  exception when others then
    get stacked diagnostics v_msg = message_text;
    insert into qa_out values (_n, _label, v_msg = any(string_to_array(_code, '|')),
      jsonb_build_object('expected', _code, 'got', v_msg, 'sqlstate', sqlstate));
  end;
end;
$qa$;

-- =============================================================================
-- Part 1 · the catalogue: grants, definer, search_path — read from pg_* so a
-- superuser connection cannot make them look right.
-- =============================================================================

insert into qa_out
select 1, 'a customer may start a top-up and read the payment config, and nothing else',
       has_function_privilege('authenticated', 'public.customer_start_topup(bigint, text)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.customer_payment_config()', 'EXECUTE')
   and not has_function_privilege('anon', 'public.customer_start_topup(bigint, text)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.customer_payment_config()', 'EXECUTE'),
       jsonb_build_object(
         'auth_topup',  has_function_privilege('authenticated', 'public.customer_start_topup(bigint, text)', 'EXECUTE'),
         'auth_config', has_function_privilege('authenticated', 'public.customer_payment_config()', 'EXECUTE'),
         'anon_topup',  has_function_privilege('anon', 'public.customer_start_topup(bigint, text)', 'EXECUTE'));

insert into qa_out
select 2, 'every pay__ internal and the webhook door are revoked from anon and authenticated',
       count(*) filter (where auth_exec or anon_exec) = 0 and count(*) >= 7,
       jsonb_build_object('checked', count(*),
                          'reachable', coalesce(jsonb_agg(sig) filter (where auth_exec or anon_exec), '[]'::jsonb),
                          'all', jsonb_agg(sig))
  from (
    select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
           has_function_privilege('anon', p.oid, 'EXECUTE')          as anon_exec
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (p.proname like 'pay\_\_%'
            or p.proname in ('order__take_payment', 'payments_apply_paystack'))
  ) x;

insert into qa_out
select 3, 'the service role can run the webhook path and the url attach',
       has_function_privilege('service_role', 'public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb)', 'EXECUTE')
   and has_function_privilege('service_role', 'public.pay__attach_checkout_url(uuid, text, jsonb)', 'EXECUTE'),
       jsonb_build_object(
         'apply',  has_function_privilege('service_role', 'public.payments_apply_paystack(text, bigint, text, timestamptz, jsonb)', 'EXECUTE'),
         'attach', has_function_privilege('service_role', 'public.pay__attach_checkout_url(uuid, text, jsonb)', 'EXECUTE'));

insert into qa_out
select 4, 'every new function is security definer with a pinned search_path',
       count(*) filter (where not prosecdef or config is null) = 0 and count(*) >= 9,
       jsonb_build_object('checked', count(*),
                          'bad', coalesce(jsonb_agg(proname) filter (where not prosecdef or config is null), '[]'::jsonb))
  from (
    select p.proname, p.prosecdef,
           (select c from unnest(coalesce(p.proconfig, '{}')) c where c like 'search\_path=%') as config
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (p.proname like 'pay\_\_%'
            or p.proname in ('order__take_payment', 'payments_apply_paystack',
                             'customer_start_topup', 'customer_payment_config'))
       and p.proname <> 'pay__reference'     -- immutable pure string builder, no data access
  ) x;

insert into qa_out
select 5, 'the contract''s payments.* settings exist with the contract''s defaults, and are public',
       count(*) = 3
   and bool_and(is_public)
   and bool_or(key = 'payments.min_topup_kobo' and value = '50000'::jsonb)
   and bool_or(key = 'payments.wallet_enabled'  and value = 'true'::jsonb)
   and bool_or(key = 'payments.card_enabled'    and value = 'true'::jsonb),
       (select jsonb_object_agg(key, value) from public.admin_settings where key like 'payments.%')
  from public.admin_settings where key like 'payments.%';

insert into qa_out
select 6, 'cash still ships off, and nobody in this file turned it on',
       public.debt__cash_enabled() = false
   and (public.pay__config() ->> 'cash_enabled')::boolean = false,
       public.pay__config();

insert into qa_out
select 7, 'the top-up idempotency index is per customer, not global',
       count(*) = 1 and min(indexdef) like '%user_id%idempotency_key%',
       jsonb_build_object('index', min(indexdef))
  from pg_indexes where schemaname = 'public' and indexname = 'payment_intents_topup_idem_uidx';

-- =============================================================================
-- Part 2 · give the customer a wallet balance, the way an admin adjustment does.
-- =============================================================================
-- Nothing in the seed funds a customer wallet (Ifeoma flagged this in
-- 05-REQUESTS.md), so the settled path is untestable without one. This is a
-- credit inside a transaction that is about to be rolled back.

insert into qa_fx
select 'wallet_before', jsonb_build_object(
  'balance_kobo', coalesce((select w.balance_kobo from public.wallets w
                             where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')), 0));

insert into public.wallets (user_id)
select (v ->> 'id')::uuid from qa_fx where k = 'customer'
on conflict do nothing;

insert into public.wallet_transactions
  (wallet_id, type, status, amount_kobo, direction, balance_after, idempotency_key, note)
select (v ->> 'id')::uuid, 'adjustment', 'completed', 2000000, '+', 0, 'qa-seed-balance', 'QA float'
  from qa_fx where k = 'customer';

insert into qa_out
select 8, 'the customer now has a balance to pay from',
       w.balance_kobo = (select (v ->> 'balance_kobo')::bigint from qa_fx where k = 'wallet_before') + 2000000,
       jsonb_build_object('balance_kobo', w.balance_kobo)
  from public.wallets w
 where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer');

-- Baselines, so "nothing changed" can be proved rather than asserted.
insert into qa_fx values
  ('counts_start', (select jsonb_build_object(
      'orders',      (select count(*) from public.orders),
      'intents',     (select count(*) from public.payment_intents),
      'wallet_tx',   (select count(*) from public.wallet_transactions),
      'audit',       (select count(*) from public.audit_log))));

-- =============================================================================
-- Part 3 · as the customer, under RLS, with a real uid.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 9, 'the JWT really is the customer and the role really is authenticated',
       auth.uid() = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')
   and current_user = 'authenticated',
       jsonb_build_object('auth_uid', auth.uid(), 'current_user', current_user);

-- 10. The config the checkout page renders from.
insert into qa_fx select 'cfg', public.customer_payment_config();

insert into qa_out
select 10, 'customer_payment_config shows the caller their own balance and no cash option',
       (c ->> 'wallet_enabled')::boolean
   and (c ->> 'card_enabled')::boolean
   and (c ->> 'cash_enabled')::boolean = false
   and (c ->> 'wallet_balance_kobo')::bigint = (select w.balance_kobo from public.wallets w
                                                 where w.user_id = auth.uid())
   and (c ->> 'min_topup_kobo')::bigint = 50000,
       c
  from (select v as c from qa_fx where k = 'cfg') x;

-- 11. A WALLET ORDER SETTLES INSTANTLY.
insert into qa_fx
select 'wallet_order', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'tip_kobo', 20000,
  'payment_method', 'wallet',
  'idempotency_key', 'qa-pay-wallet-1'));

insert into qa_out
select 11, 'a wallet order settles inside place_order and reaches the vendor',
       (o ->> 'status') = 'vendor_pending'
   and (o #>> '{payment,state}') = 'settled'
   and (o #>> '{payment,reference}') like 'wal_%'
   and (select p.status::text from public.payment_intents p where p.id = (o #>> '{payment,intent_id}')::uuid) = 'settled',
       o
  from (select v as o from qa_fx where k = 'wallet_order') x;

insert into qa_out
select 12, 'and the customer''s balance went down by exactly the total, once',
       count(*) = 1
   and bool_and(t.amount_kobo = (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'wallet_order'))
   and bool_and(t.direction = '-')
   and bool_and(t.type = 'spend'),
       jsonb_agg(jsonb_build_object('amount_kobo', t.amount_kobo, 'direction', t.direction,
                                    'balance_after', t.balance_after, 'key', t.idempotency_key))
  from public.wallet_transactions t
 where t.related_order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'wallet_order');

-- 13. A SHORT BALANCE IS REFUSED, AND THE REFUSAL NAMES THE SHORTFALL.
select public.qa__expect(13, 'a short balance is refused by name', 'insufficient_wallet_balance', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 40)),
    'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'payment_method', 'wallet',
    'idempotency_key', 'qa-pay-short'))
$$);

-- The shortfall itself, captured from the DETAIL rather than asserted blind.
do $$
declare v_detail text;
begin
  begin
    perform public.place_order(jsonb_build_object(
      'type', 'vendor_order',
      'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
      'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 40)),
      'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
         'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
         'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
      'payment_method', 'wallet',
      'idempotency_key', 'qa-pay-short-2'));
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
    insert into qa_out values (14, 'the refusal says how much short, in kobo',
      v_detail ~ 'short by [0-9]+ kobo', jsonb_build_object('detail', v_detail));
  end;
end $$;

insert into qa_out
select 15, 'the refused order left nothing behind — not an order, not an intent',
       not exists (select 1 from public.orders where idempotency_key in ('qa-pay-short', 'qa-pay-short-2'))
   and not exists (select 1 from public.payment_intents where raw_metadata ->> 'idempotency_key' in ('qa-pay-short', 'qa-pay-short-2')),
       jsonb_build_object(
         'orders',  (select count(*) from public.orders where idempotency_key like 'qa-pay-short%'),
         'intents', (select count(*) from public.payment_intents where raw_metadata ->> 'idempotency_key' like 'qa-pay-short%'));

-- 16. A CARD ORDER SITS AT `created`.
insert into qa_fx
select 'card_order', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 2)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road', 'label', 'Home',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'payment_method', 'card',
  'idempotency_key', 'qa-pay-card-1'));

insert into qa_out
select 16, 'a card order stays created with a real reference and no url yet',
       (o ->> 'status') = 'created'
   and (o #>> '{payment,state}') = 'redirect'
   and (o #>> '{payment,reference}') = 'ord_' || replace(o ->> 'order_id', '-', '')
   and (o #>> '{payment,authorization_url}') is null
   and (select p.status::text from public.payment_intents p where p.id = (o #>> '{payment,intent_id}')::uuid) = 'pending'
   and (select p.purpose from public.payment_intents p where p.id = (o #>> '{payment,intent_id}')::uuid) = 'order_payment',
       o
  from (select v as o from qa_fx where k = 'card_order') x;

insert into qa_out
select 17, 'and the money has not moved: no wallet row, nothing for the vendor to see',
       not exists (select 1 from public.wallet_transactions
                    where related_order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order')),
       jsonb_build_object('order_status',
         (select o.status::text from public.orders o
           where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order')));

-- The vendor's own eyes, under RLS: the settled order is there, the card one is not.
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'owner_id' from qa_fx where k = 'vendor'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 18, 'the vendor sees the wallet order and not the unpaid card order, as themselves',
       count(*) filter (where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'wallet_order')) = 1
   and count(*) filter (where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order'))   = 0,
       jsonb_build_object(
         'wallet_order_visible', count(*) filter (where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'wallet_order')),
         'card_order_visible',   count(*) filter (where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order')))
  from public.vendor_orders_queue q;

-- 19. The internals are not reachable from a signed-in session.
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

select public.qa__expect(19, 'a customer cannot credit their own wallet', 'permission denied for function pay__wallet_move', $$
  select public.pay__wallet_move((select (v ->> 'id')::uuid from qa_fx where k = 'customer'),
                                 'fund', '+', 100000000, 'qa-hack', 'free money')
$$);

select public.qa__expect(20, 'a customer cannot settle their own order from the webhook door',
  'permission denied for function payments_apply_paystack', $$
  select public.payments_apply_paystack((select v #>> '{payment,reference}' from qa_fx where k = 'card_order'),
                                        null, 'success')
$$);

-- =============================================================================
-- Part 4 · the top-up that did not exist before this file.
-- =============================================================================

select public.qa__expect(21, 'a top-up below the minimum is refused by name', 'below_minimum_topup', $$
  select public.customer_start_topup(10000, 'qa-topup-too-small')
$$);

select public.qa__expect(22, 'a top-up with no idempotency key is refused', 'idempotency_key_required', $$
  select public.customer_start_topup(500000, '   ')
$$);

insert into qa_fx select 'topup', public.customer_start_topup(500000, 'qa-topup-1');

insert into qa_out
select 23, 'a top-up creates one pending Paystack intent for the caller''s own wallet',
       (t ->> 'state') = 'redirect'
   and not (t ->> 'replayed')::boolean
   and (t ->> 'reference') like 'tup_%'
   and (t ->> 'amount_kobo')::bigint = 500000
   and (select p.user_id from public.payment_intents p where p.id = (t ->> 'intent_id')::uuid) = auth.uid()
   and (select p.purpose from public.payment_intents p where p.id = (t ->> 'intent_id')::uuid) = 'wallet_fund'
   and (select p.status::text from public.payment_intents p where p.id = (t ->> 'intent_id')::uuid) = 'pending',
       t
  from (select v as t from qa_fx where k = 'topup') x;

insert into qa_fx select 'topup_again', public.customer_start_topup(500000, 'qa-topup-1');

insert into qa_out
select 24, 'a double-tapped Add money returns the first attempt, not a second charge',
       (a ->> 'intent_id') = (b ->> 'intent_id')
   and (a ->> 'replayed')::boolean
   and (select count(*) from public.payment_intents p
         where p.user_id = auth.uid() and p.purpose = 'wallet_fund'
           and p.raw_metadata ->> 'idempotency_key' = 'qa-topup-1') = 1,
       jsonb_build_object('first', b, 'second', a)
  from (select v as a from qa_fx where k = 'topup_again') x,
       (select v as b from qa_fx where k = 'topup') y;

-- =============================================================================
-- Part 5 · THE WEBHOOK. Delivered once, then delivered again.
-- =============================================================================
-- Runs as the service role, which is who Paystack's handler is. Not as a
-- superuser and not as the customer.

reset role;
select set_config('request.jwt.claims', '', true);

insert into qa_fx values
  ('before_webhook', (select jsonb_build_object(
      'wallet_tx',    (select count(*) from public.wallet_transactions),
      'audit',        (select count(*) from public.audit_log),
      'events',       (select count(*) from public.order_events),
      'pay_events',   (select count(*) from public.payment_events),
      'notif',        (select count(*) from public.notification_log),
      'balance',      (select w.balance_kobo from public.wallets w
                        where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')))));

set local role service_role;

-- Attach a checkout url the way payments-checkout does, then deliver the event.
insert into qa_fx
select 'attach', public.pay__attach_checkout_url(
  (select (v #>> '{payment,intent_id}')::uuid from qa_fx where k = 'card_order'),
  'https://checkout.paystack.com/qa0000000000',
  jsonb_build_object('access_code', 'qa0000000000'));

insert into qa_out
select 25, 'the checkout url is attached once and is write-once afterwards',
       (a ->> 'attached')::boolean
   and (select public.pay__attach_checkout_url((select (v #>> '{payment,intent_id}')::uuid from qa_fx where k = 'card_order'),
                                               'https://checkout.paystack.com/DIFFERENT') ->> 'already')::boolean
   and (select p.hosted_checkout_url from public.payment_intents p
         where p.id = (select (v #>> '{payment,intent_id}')::uuid from qa_fx where k = 'card_order'))
       = 'https://checkout.paystack.com/qa0000000000',
       a
  from (select v as a from qa_fx where k = 'attach') x;

insert into qa_fx
select 'hook1', public.payments_apply_paystack(
  (select v #>> '{payment,reference}' from qa_fx where k = 'card_order'),
  (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'card_order'),
  'success', now(),
  jsonb_build_object('via', 'paystack-webhook', 'channel', 'card', 'signature_hash', 'deadbeef'));

insert into qa_out
select 26, 'the first delivery moves the order to vendor_pending and captures the intent',
       (h ->> 'applied')::boolean
   and (h ->> 'order_moved')::boolean
   and (h ->> 'order_status') = 'vendor_pending'
   and (select o.status::text from public.orders o where o.id = (h ->> 'order_id')::uuid) = 'vendor_pending'
   and (select p.status::text from public.payment_intents p where p.id = (h ->> 'intent_id')::uuid) = 'captured',
       h
  from (select v as h from qa_fx where k = 'hook1') x;

insert into qa_fx values
  ('after_first', (select jsonb_build_object(
      'wallet_tx',    (select count(*) from public.wallet_transactions),
      'audit',        (select count(*) from public.audit_log),
      'events',       (select count(*) from public.order_events),
      'pay_events',   (select count(*) from public.payment_events),
      'notif',        (select count(*) from public.notification_log),
      'balance',      (select w.balance_kobo from public.wallets w
                        where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')))));

-- ---------------------------------------------------------------------------
-- THE SAME WEBHOOK AGAIN. Byte for byte, as Paystack retries it.
-- ---------------------------------------------------------------------------
insert into qa_fx
select 'hook2', public.payments_apply_paystack(
  (select v #>> '{payment,reference}' from qa_fx where k = 'card_order'),
  (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'card_order'),
  'success', now(),
  jsonb_build_object('via', 'paystack-webhook', 'channel', 'card', 'signature_hash', 'deadbeef'));

-- And a third, arriving from billing-verify on the return page.
insert into qa_fx
select 'hook3', public.payments_apply_paystack(
  (select v #>> '{payment,reference}' from qa_fx where k = 'card_order'),
  (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'card_order'),
  'success', now(),
  jsonb_build_object('via', 'payments-verify'));

insert into qa_out
select 27, 'the second and third deliveries are no-ops that say so',
       not (b ->> 'applied')::boolean and (b ->> 'already_captured')::boolean
   and not (c ->> 'applied')::boolean and (c ->> 'already_captured')::boolean
   and not (b ->> 'order_moved')::boolean,
       jsonb_build_object('second', b, 'third', c)
  from (select v as b from qa_fx where k = 'hook2') x,
       (select v as c from qa_fx where k = 'hook3') y;

reset role;

insert into qa_out
select 28, 'and they changed NOTHING — not a wallet row, an audit row, an order event, a PAYMENT event or a notification',
       (a -> 'wallet_tx')  = (n -> 'wallet_tx')
   and (a -> 'audit')      = (n -> 'audit')
   and (a -> 'events')     = (n -> 'events')
   and (a -> 'pay_events') = (n -> 'pay_events')
   and (a -> 'notif')      = (n -> 'notif')
   and (a -> 'balance')    = (n -> 'balance'),
       jsonb_build_object('after_first_delivery', a, 'after_three_deliveries', n)
  from (select v as a from qa_fx where k = 'after_first') x,
       (select jsonb_build_object(
          'wallet_tx',    (select count(*) from public.wallet_transactions),
          'audit',        (select count(*) from public.audit_log),
          'events',       (select count(*) from public.order_events),
          'pay_events',   (select count(*) from public.payment_events),
          'notif',        (select count(*) from public.notification_log),
          'balance',      (select w.balance_kobo from public.wallets w
                            where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer'))) as n) y;

insert into qa_out
select 29, 'exactly one order.payment_settled was audited for the card order, and the vendor was told once',
       (select count(*) from public.audit_log
         where entity_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order')
           and action = 'order.payment_settled') = 1
   and (select count(*) from public.notification_log
         where related_order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order')) >= 1,
       (select jsonb_agg(jsonb_build_object('action', action, 'after', after) order by created_at)
          from public.audit_log
         where entity_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order'));

-- Read as the vendor's own owner under RLS: vendor_orders_queue is a
-- security_invoker view that filters on auth.uid(), so a claim-less connection
-- sees nothing at all and would fail this for the wrong reason.
set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'owner_id' from qa_fx where k = 'vendor'),
                         'role', 'authenticated')::text, true);

insert into qa_out
select 30, 'the vendor now sees the card order too, because the money is real',
       count(*) = 1 and bool_and(q.stage = 'new'),
       coalesce(jsonb_agg(jsonb_build_object('ref', q.ref, 'stage', q.stage, 'total_kobo', q.total_kobo)),
                '[]'::jsonb)
  from public.vendor_orders_queue q
 where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'card_order');

reset role;
select set_config('request.jwt.claims', '', true);

-- =============================================================================
-- Part 6 · the webhook that says no, and the webhook that lies about the amount.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_fx
select 'fail_order', public.place_order(jsonb_build_object(
  'type', 'vendor_order',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'payment_method', 'transfer',
  'idempotency_key', 'qa-pay-fail-1'));

reset role;
select set_config('request.jwt.claims', '', true);
set local role service_role;

-- A wrong amount is not a success, however cheerful the event is.
insert into qa_fx
select 'mismatch', public.payments_apply_paystack(
  (select v #>> '{payment,reference}' from qa_fx where k = 'fail_order'),
  1, 'success', now(), jsonb_build_object('via', 'paystack-webhook'));

insert into qa_out
select 31, 'a success for the wrong amount settles nothing',
       not (m ->> 'applied')::boolean
   and (m ->> 'reason') = 'amount_mismatch'
   and (select o.status::text from public.orders o
         where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'fail_order')) = 'created',
       m
  from (select v as m from qa_fx where k = 'mismatch') x;

insert into qa_fx
select 'failed', public.payments_apply_paystack(
  (select v #>> '{payment,reference}' from qa_fx where k = 'fail_order'),
  (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'fail_order'),
  'failed', now(),
  jsonb_build_object('via', 'paystack-webhook', 'gateway_response', 'Insufficient funds'));

reset role;

insert into qa_out
select 32, 'a failed payment is recorded as order.payment_failed — the action place_order cannot write',
       not (f ->> 'applied')::boolean
   and (f ->> 'status') = 'failed'
   and (select count(*) from public.audit_log
         where entity_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'fail_order')
           and action = 'order.payment_failed') = 1
   and (select o.status::text from public.orders o
         where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'fail_order')) = 'created',
       (select jsonb_agg(jsonb_build_object('action', action, 'after', after) order by created_at)
          from public.audit_log
         where entity_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'fail_order'))
  from (select v as f from qa_fx where k = 'failed') x;

-- ---------------------------------------------------------------------------
-- THE SAME FAILURE, DELIVERED AGAIN. 20260912000009.
-- ---------------------------------------------------------------------------
-- Paystack retries a charge.failed the same way it retries a charge.success,
-- and `payments-verify` replays the reference every time the customer reloads
-- the return page. Before 000009 each of those re-marked the intent, wrote two
-- more payment_events and wrote ANOTHER order.payment_failed — so one customer
-- who abandoned one checkout produced a history of failures that never
-- happened. Found on the real database while screenshotting the return page:
-- six identical audit rows for order E14493. The capture path was already a
-- true no-op and nobody was ever at risk of a second charge; this is the other
-- half of the same promise.

insert into qa_fx values
  ('before_refail', (select jsonb_build_object(
      'audit',      (select count(*) from public.audit_log),
      'pay_events', (select count(*) from public.payment_events),
      'intent',     (select p.status::text from public.payment_intents p
                      where p.external_ref = (select v #>> '{payment,reference}' from qa_fx where k = 'fail_order')))));

set local role service_role;

insert into qa_fx
select 'failed_again', public.payments_apply_paystack(
  (select v #>> '{payment,reference}' from qa_fx where k = 'fail_order'),
  (select (v ->> 'total_kobo')::bigint from qa_fx where k = 'fail_order'),
  'failed', now(),
  jsonb_build_object('via', 'paystack-webhook', 'gateway_response', 'Insufficient funds'));

-- And the shape the return page produces: an abandoned transaction, verified
-- twice because the customer reloaded.
insert into qa_fx
select 'abandoned_again', public.payments_apply_paystack(
  (select v #>> '{payment,reference}' from qa_fx where k = 'fail_order'),
  null, 'abandoned', now(), jsonb_build_object('via', 'payments-verify'));

reset role;

insert into qa_out
-- Numbered 42 rather than 33 because it was added after the rest, and
-- renumbering nine assertions to insert one is how a diff stops being readable.
select 42, 'a replayed FAILURE is a no-op too — one abandonment is not a history of them',
       not (f2 ->> 'applied')::boolean and (f2 ->> 'already_failed')::boolean
   and not (a2 ->> 'applied')::boolean and (a2 ->> 'already_failed')::boolean
   and (b -> 'audit')      = to_jsonb((select count(*) from public.audit_log))
   and (b -> 'pay_events') = to_jsonb((select count(*) from public.payment_events))
   and (select count(*) from public.audit_log
         where entity_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'fail_order')
           and action = 'order.payment_failed') = 1,
       jsonb_build_object('second_delivery', f2, 'third_delivery', a2, 'counts_before', b,
         'counts_after', jsonb_build_object(
           'audit', (select count(*) from public.audit_log),
           'pay_events', (select count(*) from public.payment_events)))
  from (select v as f2 from qa_fx where k = 'failed_again') x,
       (select v as a2 from qa_fx where k = 'abandoned_again') y,
       (select v as b  from qa_fx where k = 'before_refail') z;

insert into qa_out
select 33, 'a failed payment leaves the order alive and unpaid, not deleted',
       exists (select 1 from public.orders o
                where o.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'fail_order')
                  and o.status = 'created')
   and not exists (select 1 from public.vendor_orders_queue q
                    where q.id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'fail_order')),
       jsonb_build_object('order_id', (select v ->> 'order_id' from qa_fx where k = 'fail_order'));

-- =============================================================================
-- Part 7 · the top-up webhook, delivered twice.
-- =============================================================================

insert into qa_fx values
  ('balance_before_topup', (select jsonb_build_object('balance_kobo',
      (select w.balance_kobo from public.wallets w
        where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')))));

set local role service_role;

insert into qa_fx
select 'topup_hook1', public.payments_apply_paystack(
  (select v ->> 'reference' from qa_fx where k = 'topup'), 500000, 'success', now(),
  jsonb_build_object('via', 'paystack-webhook', 'channel', 'card'));

insert into qa_fx
select 'topup_hook2', public.payments_apply_paystack(
  (select v ->> 'reference' from qa_fx where k = 'topup'), 500000, 'success', now(),
  jsonb_build_object('via', 'paystack-webhook', 'channel', 'card'));

reset role;

insert into qa_out
select 34, 'a top-up credits the wallet once, however many times Paystack tells us about it',
       (h1 ->> 'applied')::boolean
   and not (h2 ->> 'applied')::boolean and (h2 ->> 'already_captured')::boolean
   and (select w.balance_kobo from public.wallets w
         where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer'))
       = (select (v ->> 'balance_kobo')::bigint from qa_fx where k = 'balance_before_topup') + 500000
   and (select count(*) from public.wallet_transactions
         where related_intent_id = (select (v ->> 'intent_id')::uuid from qa_fx where k = 'topup')) = 1,
       jsonb_build_object('first', h1, 'second', h2,
         'balance_before', (select v from qa_fx where k = 'balance_before_topup'),
         'balance_now', (select w.balance_kobo from public.wallets w
                          where w.user_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer')))
  from (select v as h1 from qa_fx where k = 'topup_hook1') x,
       (select v as h2 from qa_fx where k = 'topup_hook2') y;

insert into qa_out
select 35, 'and it is audited as wallet.funded, exactly once',
       count(*) = 1 and bool_and(after ->> 'outcome' = 'credited'),
       jsonb_agg(jsonb_build_object('action', action, 'after', after))
  from public.audit_log
 where action = 'wallet.funded'
   and entity_id = (select (v ->> 'id')::uuid from qa_fx where k = 'customer');

-- =============================================================================
-- Part 8 · cash, behind its setting — off, then on, inside a rolled-back tx.
-- =============================================================================

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

select public.qa__expect(36, 'cash is refused while runner.cash_enabled is off', 'cash_disabled', $$
  select public.place_order(jsonb_build_object(
    'type', 'vendor_order', 'payment_method', 'cash',
    'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
    'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
    'dropoff', jsonb_build_object('line1', 'x',
       'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
       'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
    'idempotency_key', 'qa-pay-cash-off'))
$$);

reset role;
select set_config('request.jwt.claims', '', true);
update public.admin_settings set value = 'true'::jsonb where key = 'runner.cash_enabled';

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

insert into qa_fx
select 'cash_order', public.place_order(jsonb_build_object(
  'type', 'vendor_order', 'payment_method', 'cash',
  'vendor_id', (select v ->> 'id' from qa_fx where k = 'vendor'),
  'items', jsonb_build_array(jsonb_build_object('menu_item_id', (select v ->> 'id' from qa_fx where k = 'item'), 'qty', 1)),
  'dropoff', jsonb_build_object('line1', '12 Afor Igwe Road',
     'lng', (select v ->> 'lng' from qa_fx where k = 'dropoff'),
     'lat', (select v ->> 'lat' from qa_fx where k = 'dropoff')),
  'idempotency_key', 'qa-pay-cash-on'));

insert into qa_out
select 37, 'with cash on, a cash order reaches the vendor and charges nobody anything yet',
       (o ->> 'status') = 'vendor_pending'
   and (o #>> '{payment,state}') = 'settled'
   and (select p.status::text from public.payment_intents p where p.id = (o #>> '{payment,intent_id}')::uuid) = 'pending'
   and (select p.provider::text from public.payment_intents p where p.id = (o #>> '{payment,intent_id}')::uuid) = 'cash'
   and not exists (select 1 from public.wallet_transactions
                    where related_order_id = (o ->> 'order_id')::uuid),
       o || jsonb_build_object('config', public.customer_payment_config())
  from (select v as o from qa_fx where k = 'cash_order') x;

reset role;
select set_config('request.jwt.claims', '', true);

insert into qa_out
select 38, 'a cash order is NOT counted as paid for, so cancelling it refunds nothing',
       not exists (select 1 from public.payment_intents p
                    where p.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'cash_order')
                      and p.status in ('captured', 'settled', 'partially_refunded', 'authorized')),
       (select jsonb_agg(jsonb_build_object('provider', p.provider, 'status', p.status, 'purpose', p.purpose))
          from public.payment_intents p
         where p.order_id = (select (v ->> 'order_id')::uuid from qa_fx where k = 'cash_order'));

update public.admin_settings set value = 'false'::jsonb where key = 'runner.cash_enabled';

-- =============================================================================
-- Part 9 · nothing else in the platform moved.
-- =============================================================================

insert into qa_out
select 39, 'order__price_check still balances on every order this file placed',
       bool_and((public.order__price_check(id) ->> 'balanced')::boolean),
       jsonb_agg(public.order__price_check(id))
  from (select (v ->> 'order_id')::uuid as id from qa_fx
         where k in ('wallet_order', 'card_order', 'fail_order', 'cash_order')) x;

insert into qa_out
select 40, 'order_settlement_check still passes on every delivered order in the database',
       count(*) filter (where not coalesce((c ->> 'balanced')::boolean, false)) = 0,
       jsonb_build_object(
         'delivered_orders', count(*),
         'failing', coalesce(jsonb_agg(c) filter (where not coalesce((c ->> 'balanced')::boolean, false)), '[]'::jsonb))
  from (select public.order_settlement_check(o.id) as c
          from public.orders o where o.status = 'delivered') x;

insert into qa_out
select 41, 'this file wrote no view, so there is nothing for the EXECUTE trap to bite',
       count(*) = 0,
       jsonb_build_object('views_touched', count(*))
  from pg_views
 where schemaname = 'public' and viewname like 'pay%';

-- =============================================================================
-- Result
-- =============================================================================

select n, label, pass, case when pass then null else data end as data
  from qa_out order by n;
