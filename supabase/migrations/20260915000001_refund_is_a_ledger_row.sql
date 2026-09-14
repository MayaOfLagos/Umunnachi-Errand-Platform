-- A refund is money leaving Errand's pocket, and now it says so.
-- ============================================================================
-- Care build, contract §1. `admin__refund_to_wallet` becomes THE refund seam:
-- every refund in this build goes through it, and nothing else writes a refund
-- wallet row.
--
-- THREE CHANGES, ONE OF WHICH IS A DECISION
--
-- 1. It writes a `platform_ledger` row, source `refund`, `signed_kobo`
--    negative, tied to the order. This is Obiora's finding from the money
--    build (`docs/money-build/08-FINDINGS.md`, "A refund takes money out of
--    Errand's pocket and nothing records it"), closed with the exact line he
--    wrote and did not feel entitled to apply:
--
--      perform public.record_platform_ledger('refund', -_amount_kobo, ...)
--
--    80 completed refunds existed before this migration and not one of them
--    appears in the platform's books. `ledger_source` has had a `refund` value
--    with no writer since `20260911000001`; an enum value with no writer is a
--    revenue line nobody is reporting.
--
-- 2. It is idempotent. The old key was `'admin-refund:' || gen_random_uuid()`,
--    which cannot dedupe anything — two taps on Refund paid twice. The key is
--    now `refund:<order_id>:<reason-key>`: callers who know what they are
--    refunding pass `_extra ->> 'idem_key'` (the cancel, the vendor reject),
--    and callers who do not get a hash of the reason AND the amount. The
--    amount is in the derived key on purpose: `admin_issue_refund` is allowed
--    to issue two different partial refunds on one order, and collapsing those
--    into one because their reason text matched would lose the second.
--    A replay writes nothing at all -- no wallet row, no ledger row, no event,
--    no intent transition -- and returns the row that is already there.
--
-- 3. `settle__components` learns what a refund is. THIS IS THE DECISION, and
--    it is `docs/care-build/05-REQUESTS.md`, entry one, because the settlement
--    invariant is frozen. Measured on E14384, the one delivered order carrying
--    a refund, inside a transaction that rolled itself back:
--
--      before the ledger row   balanced=true   drift=0       take=164,000
--      after the ledger row    balanced=false  drift=50,000  take=114,000
--
--    `total_kobo` is what the customer was charged and never moves. A refund
--    puts part of it back in the customer's wallet and takes it out of the
--    margin; the negative ledger row records the second half and nothing
--    recorded the first. So the customer's refund becomes a component, exactly
--    as the rider's reimbursement and the errand's change already are.
--
--    The check is STRICTER after this, not looser. Before it, a refund on a
--    delivered order vanished from the platform's books and the invariant said
--    "balanced" about an order whose margin had quietly paid out.
--
-- WHY THE BACKFILL IS NOT OPTIONAL
--
-- Once the customer's refund is a component, a refund with no ledger row makes
-- its order fail — the same arithmetic in the other direction. The 73
-- historical refunds that are not errand change therefore get their ledger row
-- here, dated from the refund itself through `platform__write`'s `_created_at`
-- rather than stamping five months of givebacks onto today. The 7 errand-change
-- rows are excluded from both the component and the backfill: they are already
-- counted as `errand_change_kobo` by `20260914000002`, and that change was the
-- customer's own budget coming back, never Errand's margin.
--
-- The block at the bottom re-runs `order_settlement_check` on every delivered
-- order that carries a refund. If any of this is wrong it raises here, inside
-- this transaction, rather than in a reconciliation run next month.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The seam
-- ----------------------------------------------------------------------------
-- The parameter is still spelled `_extra`, not `_meta` as the contract writes
-- it: Postgres refuses to rename an input parameter through `create or
-- replace`, and dropping a function eleven callers depend on to rename an
-- argument is not a trade worth making. Signature otherwise unchanged.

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

  -- Obiora's line, at last. The customer's wallet went up; Errand's take goes
  -- down by the same amount, against the same order, so the settlement
  -- invariant and the revenue page tell the same story.
  perform public.record_platform_ledger(
    'refund', -_amount_kobo, _order_id, v_order.customer_id, v_order.vendor_id,
    _reason, 'platform:refund:' || v_tx.id::text);

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'refunded', auth.uid(),
          jsonb_build_object('amount_kobo', _amount_kobo, 'reason', _reason, 'tx_id', v_tx.id)
            || coalesce(_extra, '{}'::jsonb));

  return to_jsonb(v_tx);
end;
$fn$;

comment on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) is
  'THE refund seam (care build contract §1). Credits the order''s customer wallet, records the give-back as a negative platform_ledger row of source `refund` against the order, moves the payment intent to refunded / partially_refunded and writes one order_events `refunded` row. Idempotent per (order_id, reason-key): pass `_extra ->> ''idem_key''` for a once-per-order refund, otherwise the key is derived from the reason and the amount. A replay writes nothing and returns the existing wallet row. Internal: execute is revoked from anon and authenticated; call it from a security-definer RPC, never from a client.';

revoke all on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 2. The settlement invariant learns what a refund is
-- ----------------------------------------------------------------------------
-- `settle__components` is frozen and is the most load-bearing function in the
-- database, so it is EXTRACTED AND EDITED, never retyped. Three insertions,
-- each asserted to have exactly one anchor before anything is replaced, and the
-- result asserted to differ. A money function transcribed by hand is a money
-- function with a typo in it.

do $mig$
declare
  v_src text;
  v_new text;
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'settle__components';

  if v_src is null then raise exception 'settle__components not found'; end if;

  if (select count(*) from regexp_matches(v_src, 'v_acct     bigint;', 'g')) <> 1
     or (select count(*) from regexp_matches(v_src,
           'v_acct := v_vendor \+ v_runner \+ v_tip \+ v_platform \+ v_debt \+ v_goods \+ v_reimb \+ v_change;', 'g')) <> 1
     or (select count(*) from regexp_matches(v_src, '''errand_change_kobo'',     v_change,', 'g')) <> 1
  then
    raise exception 'settle__components does not have the three anchors this migration expects; it has been changed since 20260914000002 and this edit must be redone by hand';
  end if;

  v_new := replace(v_src,
    'v_acct     bigint;',
    'v_refund   bigint := 0;   -- refunded to the customer, contract §1' || E'\n' ||
    '  v_acct     bigint;');

  v_new := replace(v_new,
    'v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods + v_reimb + v_change;',
    '-- Money the customer got back. It left the platform''s margin -- there is a' || E'\n' ||
    '  -- negative platform_ledger row of source `refund` for the same amount, which' || E'\n' ||
    '  -- is already inside v_platform -- so without this term the order would show' || E'\n' ||
    '  -- a drift exactly equal to the refund. The errand change is excluded: it is' || E'\n' ||
    '  -- counted as v_change above and was never the platform''s money.' || E'\n' ||
    '  select coalesce(sum(wt.amount_kobo), 0) into v_refund' || E'\n' ||
    '  from public.wallet_transactions wt' || E'\n' ||
    '  where wt.related_order_id = _order_id' || E'\n' ||
    '    and wt.status = ''completed''' || E'\n' ||
    '    and wt.type = ''refund''' || E'\n' ||
    '    and wt.wallet_id = v_o.customer_id' || E'\n' ||
    '    and coalesce(wt.idempotency_key, '''') <> ''errand-change:'' || _order_id::text;' || E'\n' ||
    E'\n' ||
    '  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods + v_reimb + v_change + v_refund;');

  v_new := replace(v_new,
    '''errand_change_kobo'',     v_change,',
    '''errand_change_kobo'',     v_change,' || E'\n' ||
    '    ''refunded_kobo'',         v_refund,');

  if v_new = v_src then raise exception 'settle__components edit produced no change'; end if;

  execute v_new;
  raise notice 'settle__components extended with refunded_kobo (% -> % chars)', length(v_src), length(v_new);
end $mig$;

comment on function public.settle__components(uuid) is
  'The settlement arithmetic for one order, read from what was actually written. The single source of truth behind order_settlement_check and admin_settlement_recon. Counts what the customer was refunded (care build contract §1): a refund reduces platform_take through its negative ledger row, and the money reaching the customer''s wallet is the other half of that. Readable by admins, the service role and the three parties to the order.';

-- ----------------------------------------------------------------------------
-- 3. The 73 refunds that were already paid out of margin
-- ----------------------------------------------------------------------------
-- Dated from the refund, not from today, so the revenue page shows when Errand
-- actually gave the money back. `platform__write` is the private writer that
-- takes a `_created_at`; `on conflict do nothing` inside it makes re-running
-- this a no-op.

do $backfill$
declare
  r     record;
  v_n   int := 0;
  v_sum bigint := 0;
begin
  for r in
    select t.id, t.amount_kobo, t.created_at, t.note, t.related_order_id,
           o.customer_id, o.vendor_id
      from public.wallet_transactions t
      join public.orders o on o.id = t.related_order_id
     where t.type = 'refund'
       and t.status = 'completed'
       and coalesce(t.idempotency_key, '') <> 'errand-change:' || t.related_order_id::text
       and not exists (select 1 from public.platform_ledger pl
                        where pl.idempotency_key = 'platform:refund:' || t.id::text)
  loop
    perform public.platform__write('refund', -r.amount_kobo, r.related_order_id,
      r.customer_id, r.vendor_id,
      coalesce(r.note, 'Refund'), 'platform:refund:' || r.id::text, r.created_at);
    v_n := v_n + 1;
    v_sum := v_sum + r.amount_kobo;
  end loop;

  raise notice 'backfilled % refund ledger row(s), % kobo returned to customers', v_n, v_sum;
end $backfill$;

-- ----------------------------------------------------------------------------
-- 4. Prove it on the way past
-- ----------------------------------------------------------------------------
-- The claim this migration rests on is that a delivered order carrying a refund
-- balances with both halves present. Every refund in the database is a
-- one-liner away from a settlement imbalance, so it gets checked here.

do $sanity$
declare
  r       record;
  v_seen  int := 0;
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
     where t.type = 'refund' and t.status = 'completed'
       and t.related_order_id is not null
       and coalesce(t.idempotency_key, '') <> 'errand-change:' || t.related_order_id::text
       and not exists (select 1 from public.platform_ledger pl
                        where pl.idempotency_key = 'platform:refund:' || t.id::text)
  ) then
    raise exception 'a completed refund still has no platform_ledger row';
  end if;

  raise notice 'every refund is on the platform ledger; % delivered order(s) carrying one still balance', v_seen;
end $sanity$;
