-- A refund only costs Errand margin on an order that earned some.
-- ============================================================================
-- Fix-first build, F4 (vendor plan `docs/glovo-lessons/02-vendor-onboarding-plan.md`).
--
-- `20260915000001` made a refund a negative `platform_ledger` row, and was
-- right about the delivered case and wrong about every other one. Margin is
-- recorded at delivery and ONLY at delivery: `vendor_commission`, `service_fee`
-- and `runner_commission` are written by `runner_confirm_delivery`. A vendor
-- decline, an auto-decline, a customer cancel and a vendor reject all refund
-- the customer in full on an order that produced no positive row at all, so the
-- negative row subtracted margin Errand never earned. `order_settlement_check`
-- cannot catch it: it returns `{"skipped": true}` for anything not delivered.
--
-- Measured on the live database on 2026-09-16, unchanged from the plan's
-- 2026-09-15 reading:
--
--   refund rows on orders that never delivered   130 rows   -91,214,357 kobo
--   refund rows on delivered orders (correct)      1 row         -50,000 kobo
--
-- FOUR CHANGES
--
-- 1. `admin__refund_to_wallet` writes the ledger row only when the order has
--    actually been settled. Explicit `if`, never arithmetic.
--
-- 2. THE PATH THE PLAN MISSED (contract correction, F4). A refund taken BEFORE
--    delivery on an order that is later delivered really does come out of
--    margin -- the stall and the rider are then paid in full out of a total the
--    customer no longer paid in full. That path is live today:
--
--      `admin_issue_refund` (20260907000002:1233) has NO status guard at all.
--      An admin can refund an order at `preparing`, `ready_for_pickup`,
--      `runner_accepted`, `picked_up` or `en_route`, and the rider then calls
--      `runner_confirm_delivery` on it.
--
--    Under change 1 that refund gets no ledger row, `settle__components` counts
--    its wallet row as `refunded_kobo`, and the delivery would die on
--    `settlement_imbalance` -- a customer's paid-for order blocked at the door
--    by our own bookkeeping. So `settle__deferred_refunds` writes the rows that
--    were deferred, and `runner_confirm_delivery` calls it immediately before
--    the check.
--
--    The other six refund callers cannot reach `delivered`: five of them set
--    the order to a `cancelled_*` status in the same transaction
--    (`admin_cancel_order`, `vendor_respond_to_order`'s decline,
--    `orders_auto_decline_stale`, `customer_cancel_order`,
--    `vendor_reject_order`), and `admin_resolve_dispute` sets `delivered`
--    BEFORE it refunds, so the seam already sees a delivered order and writes
--    the row itself. Only two functions in the database write
--    `orders.status = 'delivered'`: `runner_confirm_delivery` and
--    `admin_resolve_dispute`.
--
-- 3. Backfill by deletion. The 130 rows are not recomputed, they are wrong to
--    exist. `20260915000001`'s OWN backfill must never be re-run after this
--    migration: it would put every one of them straight back.
--
-- 4. The rolled-back sanity loop over every delivered order carrying a refund,
--    the shape of `20260915000001:280-300`.
--
-- WHY THE GUARD IS `v_take > 0 OR delivered`, NOT `v_take > 0` ALONE
--
-- The contract's rule is "a positive per-order ledger row". That is a proxy for
-- "this order has been settled", and it is a proxy with a hole in it:
-- `platform__write` refuses to write a zero row (`signed_kobo <> 0` is a table
-- constraint), so a delivered order whose commission, service fee, runner
-- commission and delivery margin are all zero has NO ledger rows at all. That
-- is zero orders today, and it becomes reachable the moment F6 lands and Eke
-- Market Fresh's `exempt` override really means 0%. On such an order the proxy
-- would refuse the row and the next `order_settlement_check` would fail. The
-- status test is the thing the proxy stands for, so both are tested, and the
-- proxy is kept because it also covers the case the status test misses: a
-- delivered order that was disputed and resolved as cancelled still carries the
-- margin it earned, and a refund on it must still cost that margin.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The seam
-- ----------------------------------------------------------------------------
-- Copied from `20260915000001` and changed in exactly one place: the
-- `record_platform_ledger` call is now inside an `if`. Nothing else moves.

create or replace function public.admin__refund_to_wallet(
  _order_id    uuid,
  _amount_kobo bigint,
  _reason      text,
  _extra       jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_order      public.orders%rowtype;
  v_intent     public.payment_intents%rowtype;
  v_tx         public.wallet_transactions%rowtype;
  v_already    bigint;
  v_new_status public.payment_intent_status;
  v_key        text;
  v_take       bigint;
  v_earned     boolean;
begin
  select * into v_order from public.orders where id = _order_id;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if _amount_kobo is null or _amount_kobo <= 0 then
    raise exception 'refund_amount_invalid' using errcode = 'P0001';
  end if;

  -- (order, reason-key). An explicit `idem_key` means "there is only ever one
  -- refund of this kind on this order" and is what the cancel and the vendor
  -- reject pass. Without one, the reason AND the amount make the key, so a
  -- double-tap is a no-op but two genuinely different partial refunds are not.
  v_key := 'refund:' || _order_id::text || ':' ||
           coalesce(nullif(trim(coalesce(_extra ->> 'idem_key', '')), ''),
                    left(md5(lower(coalesce(_reason, '')) || ':' || _amount_kobo::text), 16));

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
     related_intent_id, note, actor_id, idempotency_key)
  select v_order.customer_id, 'refund', '+', 'completed', _amount_kobo, 0, _order_id,
         (select pi.id from public.payment_intents pi
           where pi.order_id = _order_id
             and pi.status in ('captured', 'settled', 'partially_refunded', 'authorized')
           order by pi.created_at desc limit 1),
         _reason, auth.uid(), v_key
  on conflict (idempotency_key) do nothing
  returning * into v_tx;

  -- Already refunded under this key. Nothing above was written and nothing
  -- below runs; the caller gets the row that is already there, which is what
  -- "a repeat call is a no-op returning the same result" means.
  if v_tx.id is null then
    select * into v_tx from public.wallet_transactions where idempotency_key = v_key;
    return to_jsonb(v_tx);
  end if;

  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed'
    and id <> v_tx.id;

  select * into v_intent from public.payment_intents where id = v_tx.related_intent_id;

  if v_intent.id is not null then
    v_new_status := case when v_already + _amount_kobo >= v_order.total_kobo then 'refunded' else 'partially_refunded' end;
    update public.payment_intents
       set status = v_new_status, refunded_at = now()
     where id = v_intent.id;
    insert into public.payment_events (intent_id, type, from_status, to_status, raw_payload)
    values (v_intent.id, 'refund_issued', v_intent.status, v_new_status,
            jsonb_build_object('amount_kobo', _amount_kobo, 'reason', _reason, 'actor_id', auth.uid()));
  end if;

  -- F4. The customer's wallet always goes up. Errand's take only goes down when
  -- there was a take: the three per-order positives are `vendor_commission`,
  -- `service_fee` and `runner_commission`, plus the `adjustment` delivery
  -- margin, and every one of them is written by `runner_confirm_delivery` at
  -- delivery and nowhere else. On a declined, auto-declined, cancelled or
  -- rejected order there is no margin to give back, and a negative row would
  -- invent an expense against revenue that was never recognised.
  --
  -- The status arm is not redundant: `platform__write` will not write a zero
  -- row, so a delivered order can legitimately have no ledger row at all (an
  -- exempt stall, no service fee, a rider on a plan with no commission). See
  -- the header.
  select coalesce(sum(pl.signed_kobo), 0) into v_take
  from public.platform_ledger pl
  where pl.related_order_id = _order_id and pl.signed_kobo > 0;

  v_earned := (v_take > 0) or (v_order.status = 'delivered');

  if v_earned then
    perform public.record_platform_ledger(
      'refund', -_amount_kobo, _order_id, v_order.customer_id, v_order.vendor_id,
      _reason, 'platform:refund:' || v_tx.id::text);
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'refunded', auth.uid(),
          jsonb_build_object('amount_kobo', _amount_kobo, 'reason', _reason, 'tx_id', v_tx.id,
                             'ledger_row_written', v_earned)
            || coalesce(_extra, '{}'::jsonb));

  return to_jsonb(v_tx);
end;
$fn$;

comment on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) is
  'THE refund seam (care build contract §1, narrowed by fix-first F4). Credits the order''s customer wallet, moves the payment intent to refunded / partially_refunded and writes one order_events `refunded` row. Records the give-back as a negative platform_ledger row of source `refund` ONLY when the order has actually earned margin -- a positive per-order ledger row (vendor_commission, service_fee, runner_commission, adjustment) or a delivered status. A refund before delivery on an order that later delivers gets its row from settle__deferred_refunds inside runner_confirm_delivery. Idempotent per (order_id, reason-key): pass `_extra ->> ''idem_key''` for a once-per-order refund, otherwise the key is derived from the reason and the amount. A replay writes nothing and returns the existing wallet row. Internal: execute is revoked from anon and authenticated; call it from a security-definer RPC, never from a client.';

revoke all on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 2. The deferred half of the same rule
-- ----------------------------------------------------------------------------
-- Every completed refund wallet row on this order that the seam declined to
-- write a ledger row for, written now that the order has been settled. Keyed by
-- exactly the key the seam would have used, so a row the seam already wrote is
-- a silent no-op (`platform__write` is `on conflict (idempotency_key) do
-- nothing`) and a re-run of settlement writes nothing twice.
--
-- The errand change is excluded, for the same reason `settle__components`
-- excludes it from `refunded_kobo` and `20260915000001`'s backfill excluded it
-- from the ledger: `settle__errand_goods` types it as a `refund` wallet row but
-- it is the customer's own unspent budget coming back, counted as
-- `errand_change_kobo`, and was never the platform's margin. A ledger row for
-- it would put the order out of balance by exactly the change.

create or replace function public.settle__deferred_refunds(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_o    public.orders%rowtype;
  r      record;
  v_n    int := 0;
  v_sum  bigint := 0;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found then
    return jsonb_build_object('applies', false, 'why', 'order_not_found');
  end if;

  for r in
    select wt.id, wt.amount_kobo, wt.note
      from public.wallet_transactions wt
     where wt.related_order_id = _order_id
       and wt.status = 'completed'
       and wt.type = 'refund'
       and wt.wallet_id = v_o.customer_id
       and coalesce(wt.idempotency_key, '') <> 'errand-change:' || _order_id::text
       and not exists (select 1 from public.platform_ledger pl
                        where pl.idempotency_key = 'platform:refund:' || wt.id::text)
     order by wt.created_at
  loop
    perform public.record_platform_ledger(
      'refund', -r.amount_kobo, _order_id, v_o.customer_id, v_o.vendor_id,
      coalesce(r.note, 'Refund'), 'platform:refund:' || r.id::text);
    v_n   := v_n + 1;
    v_sum := v_sum + r.amount_kobo;
  end loop;

  return jsonb_build_object('applies', v_n > 0, 'rows', v_n, 'refunded_kobo', v_sum);
end;
$fn$;

comment on function public.settle__deferred_refunds(uuid) is
  'Settlement seam (fix-first F4). Writes the negative platform_ledger `refund` row for every completed customer refund on this order that did not get one at the time, because the order had not earned any margin yet. Called by runner_confirm_delivery immediately before order_settlement_check, so a refund taken before delivery on an order that is then delivered costs the margin it really costs. Excludes the errand change, which is the customer''s own budget and is accounted as errand_change_kobo. A no-op on re-run and on every order with no deferred refund.';

revoke all on function public.settle__deferred_refunds(uuid) from public, anon, authenticated;
grant execute on function public.settle__deferred_refunds(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 3. One `perform` inside runner_confirm_delivery
-- ----------------------------------------------------------------------------
-- Extract, assert the anchor is unique, insert, assert the result changed. The
-- function is 250 lines of money and is never retyped by hand.

do $mig$
declare
  v_src text;
  v_new text;
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_confirm_delivery';

  if v_src is null then raise exception 'runner_confirm_delivery not found'; end if;

  if (select count(*) from regexp_matches(v_src, '  perform public\.order_settlement_check\(_order_id\);', 'g')) <> 1 then
    raise exception 'runner_confirm_delivery does not have exactly one order_settlement_check call; this edit must be redone by hand';
  end if;

  if v_src like '%settle__deferred_refunds%' then
    raise exception 'runner_confirm_delivery already calls settle__deferred_refunds';
  end if;

  v_new := replace(v_src,
    '  perform public.order_settlement_check(_order_id);',
    '  -- F4 -- a refund taken before delivery on an order that is delivered' || E'\n' ||
    '  -- anyway really does come out of margin, and did not get its ledger row' || E'\n' ||
    '  -- at the time because there was no margin yet. Last money write before' || E'\n' ||
    '  -- the check, and a no-op on every order that carries no such refund.' || E'\n' ||
    '  perform public.settle__deferred_refunds(_order_id);' || E'\n' ||
    E'\n' ||
    '  perform public.order_settlement_check(_order_id);');

  if v_new = v_src then raise exception 'runner_confirm_delivery edit produced no change'; end if;

  execute v_new;

  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_confirm_delivery';

  if (select count(*) from regexp_matches(v_src, 'perform public\.settle__deferred_refunds\(_order_id\);', 'g')) <> 1
     or (select count(*) from regexp_matches(v_src, '  perform public\.order_settlement_check\(_order_id\);', 'g')) <> 1
  then
    raise exception 'runner_confirm_delivery did not come back with exactly one deferred-refund call and one settlement check';
  end if;

  raise notice 'runner_confirm_delivery now calls settle__deferred_refunds before order_settlement_check';
end $mig$;

-- ----------------------------------------------------------------------------
-- 4. The 130 rows that should never have been written
-- ----------------------------------------------------------------------------
-- Deletion, not recomputation: there is no correct amount for these rows, they
-- are wrong to exist. Expect 130 rows and -91,214,357 kobo.
--
-- `20260915000001`'s backfill block MUST NOT BE RE-RUN after this migration. It
-- writes a ledger row for every completed refund wallet row regardless of the
-- order's status, which is precisely the defect this deletes. If that migration
-- is ever replayed against a live database, this block has to be replayed after
-- it.

do $backfill$
declare
  v_n   int := 0;
  v_sum bigint := 0;
begin
  with gone as (
    delete from public.platform_ledger pl
     where pl.source = 'refund'
       and pl.related_order_id in (select o.id from public.orders o where o.status <> 'delivered')
    returning pl.signed_kobo
  )
  select count(*), coalesce(sum(signed_kobo), 0) into v_n, v_sum from gone;

  raise notice 'F4 backfill: deleted % refund ledger row(s) on orders that never delivered, % kobo returned to revenue', v_n, v_sum;

  if exists (
    select 1 from public.platform_ledger pl
      join public.orders o on o.id = pl.related_order_id
     where pl.source = 'refund' and o.status <> 'delivered'
  ) then
    raise exception 'a refund ledger row still exists on an order that never delivered';
  end if;
end $backfill$;

-- ----------------------------------------------------------------------------
-- 5. Prove it on the way past
-- ----------------------------------------------------------------------------
-- Every delivered order carrying a refund must still balance, and every
-- delivered order carrying a refund must still HAVE its ledger row -- the
-- deletion above must not have taken one it needed.

do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  for r in
    select distinct t.related_order_id as id
      from public.wallet_transactions t
      join public.orders o on o.id = t.related_order_id
     where t.type = 'refund' and t.status = 'completed'
       and o.status = 'delivered'
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    v_seen := v_seen + 1;
  end loop;

  if exists (
    select 1
      from public.wallet_transactions t
      join public.orders o on o.id = t.related_order_id
     where t.type = 'refund' and t.status = 'completed'
       and o.status = 'delivered'
       and t.wallet_id = o.customer_id
       and coalesce(t.idempotency_key, '') <> 'errand-change:' || t.related_order_id::text
       and not exists (select 1 from public.platform_ledger pl
                        where pl.idempotency_key = 'platform:refund:' || t.id::text)
  ) then
    raise exception 'a delivered order carries a refund with no platform_ledger row';
  end if;

  raise notice 'F4: % delivered order(s) carrying a refund still balance and still have their ledger row', v_seen;
end $sanity$;
