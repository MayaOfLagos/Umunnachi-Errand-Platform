-- R2 — a card reversal is a deliberate admin act, and it still balances.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260919000023_a_card_refund_is_a_deliberate_act.sql \
--     scripts/qa/oa-r2-refund-to-source.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
--
-- The refusals here are the arithmetic half only. The access half -- an admin
-- may, a customer may not -- is proved over REST as the real signed-in actor by
-- `scripts/qa/oa-refunds-refusals.mjs`, because this harness connects as a
-- superuser where every `has_role` guard takes its internal branch.
-- ============================================================================

do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists r2s_results (n int generated always as identity, step text, detail text);

create or replace function pg_temp.r2s_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.r2s_balance(_uid uuid) returns bigint language sql as $$
  select coalesce((select w.balance_kobo from public.wallets w where w.user_id = _uid), 0);
$$;

do $r2s$
declare
  v_admin    uuid;
  v_o        public.orders%rowtype;
  v_wallet_o public.orders%rowtype;
  v_row      jsonb;
  v_row2     jsonb;
  v_before   bigint;
  v_after    bigint;
  v_paid     bigint;
  v_refl     bigint;
  v_err      text;
  v_detail   text;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;

  -- A delivered order paid by card, nothing refunded, with its settlement rows.
  select o.* into v_o from public.orders o
   where o.status = 'delivered'
     and exists (select 1 from public.payment_intents pi
                  where pi.order_id = o.id and pi.provider = 'paystack'
                    and pi.status in ('captured', 'settled'))
     and not exists (select 1 from public.wallet_transactions t
                      where t.related_order_id = o.id and t.type = 'refund')
     and exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
     and public.order__paid_kobo(o.id) > 300000
   order by o.placed_at limit 1;

  -- An order paid from the wallet, for the "there is no card" refusal.
  select o.* into v_wallet_o from public.orders o
   where o.status = 'delivered'
     and not exists (select 1 from public.payment_intents pi
                      where pi.order_id = o.id and pi.provider not in ('internal', 'cash'))
     and public.order__paid_kobo(o.id) > 0
   order by o.placed_at limit 1;

  -- --------------------------------------------------------------------------
  -- 1. The happy path: the pair is booked, the wallet does not move, the order
  --    still balances and the refundable balance falls by the full amount.
  -- --------------------------------------------------------------------------
  v_paid   := public.order__paid_kobo(v_o.id);
  v_refl   := public.order__refundable_kobo(v_o.id);
  v_before := pg_temp.r2s_balance(v_o.customer_id);
  perform pg_temp.r2s_as(v_admin);
  v_row := public.admin_refund_to_source(v_o.id, 50000, 'R2 card reversal, first');
  perform pg_temp.r2s_as(null);
  v_after := pg_temp.r2s_balance(v_o.customer_id);
  insert into r2s_results(step, detail) values
    ('1 · admin_refund_to_source 50,000 on delivered card order ' || v_o.ref,
     'key=' || (v_row ->> 'idempotency_key')
       || ', destination=' || (v_row ->> 'destination')
       || ', provider=' || (v_row ->> 'provider')
       || ', wallet ' || v_before || '->' || v_after
       || ', refundable ' || v_refl || '->' || public.order__refundable_kobo(v_o.id)
       || ', ledger [' || coalesce((select string_agg(source::text || ' ' || signed_kobo, ', ' order by created_at)
                                     from public.platform_ledger where related_order_id = v_o.id), '') || ']'
       || ', balanced ' || (public.settle__components(v_o.id) ->> 'balanced')
       || case when (v_row ->> 'idempotency_key') = 'refund-source:' || v_o.id::text || ':1'
                and (v_row ->> 'destination') = 'source'
                and v_after = v_before
                and public.order__refundable_kobo(v_o.id) = v_refl - 50000
                and (public.settle__components(v_o.id) ->> 'balanced')::boolean
                and (select count(*) from public.wallet_transactions t
                      where t.idempotency_key = 'refund-source-out:' || v_o.id::text || ':1'
                        and t.direction = '-' and t.amount_kobo = 50000) = 1
               then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 2. A double-tap sends nothing twice.
  -- --------------------------------------------------------------------------
  perform pg_temp.r2s_as(v_admin);
  v_row2 := public.admin_refund_to_source(v_o.id, 50000, 'R2 card reversal, first');
  perform pg_temp.r2s_as(null);
  insert into r2s_results(step, detail) values
    ('2 · the same amount and reason again on ' || v_o.ref,
     'replayed=' || coalesce(v_row2 ->> 'replayed', 'MISSING')
       || ', same tx=' || ((v_row2 ->> 'id') = (v_row ->> 'id'))::text
       || ', refund rows=' || (select count(*) from public.wallet_transactions t
                                where t.related_order_id = v_o.id and t.type = 'refund')
       || ', wallet ' || pg_temp.r2s_balance(v_o.customer_id)
       || case when (v_row2 ->> 'replayed')::boolean
                and (v_row2 ->> 'id') = (v_row ->> 'id')
                and (select count(*) from public.wallet_transactions t
                      where t.related_order_id = v_o.id and t.type = 'refund') = 1
                and pg_temp.r2s_balance(v_o.customer_id) = v_before
               then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 3. A second, genuinely different partial reversal is number two.
  -- --------------------------------------------------------------------------
  perform pg_temp.r2s_as(v_admin);
  v_row2 := public.admin_refund_to_source(v_o.id, 10000, 'R2 card reversal, second');
  perform pg_temp.r2s_as(null);
  insert into r2s_results(step, detail) values
    ('3 · a different amount on ' || v_o.ref,
     'key=' || (v_row2 ->> 'idempotency_key') || ', sequence=' || (v_row2 ->> 'sequence')
       || ', wallet ' || pg_temp.r2s_balance(v_o.customer_id)
       || ', balanced ' || (public.settle__components(v_o.id) ->> 'balanced')
       || case when (v_row2 ->> 'idempotency_key') = 'refund-source:' || v_o.id::text || ':2'
                and pg_temp.r2s_balance(v_o.customer_id) = v_before
                and (public.settle__components(v_o.id) ->> 'balanced')::boolean
               then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 4. The cap. One kobo more than what is left is refused.
  -- --------------------------------------------------------------------------
  perform pg_temp.r2s_as(v_admin);
  begin
    perform public.admin_refund_to_source(v_o.id, public.order__refundable_kobo(v_o.id) + 1, 'R2 one kobo too far');
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_temp.r2s_as(null);
  insert into r2s_results(step, detail) values
    ('4 · one kobo more than refundable on ' || v_o.ref,
     'raised ' || v_err || ': ' || left(coalesce(v_detail, ''), 130)
       || case when v_err = 'refund_exceeds_paid' then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 5. An order with no card has no source to push money back to.
  -- --------------------------------------------------------------------------
  perform pg_temp.r2s_as(v_admin);
  begin
    perform public.admin_refund_to_source(v_wallet_o.id, 1000, 'R2 wallet-paid order');
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_temp.r2s_as(null);
  insert into r2s_results(step, detail) values
    ('5 · a wallet-paid order ' || coalesce(v_wallet_o.ref, '(none found)'),
     'raised ' || v_err || ': ' || left(coalesce(v_detail, ''), 80)
       || case when v_err = 'no_card_payment' then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 6. A reason is not optional.
  -- --------------------------------------------------------------------------
  perform pg_temp.r2s_as(v_admin);
  begin
    perform public.admin_refund_to_source(v_o.id, 1000, '   ');
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text;
  end;
  perform pg_temp.r2s_as(null);
  insert into r2s_results(step, detail) values
    ('6 · a blank reason', 'raised ' || v_err
       || case when v_err = 'reason_required' then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 7. And on a cancelled order that never settled, where the books are a sum
  --    of components rather than a total.
  -- --------------------------------------------------------------------------
  select o.* into v_o from public.orders o
   where o.status in ('cancelled_by_customer', 'cancelled_by_admin', 'failed_no_runner')
     and not public.order__was_settled(o.id)
     and public.order__refundable_kobo(o.id) > 20000
     and exists (select 1 from public.payment_intents pi
                  where pi.order_id = o.id and pi.provider = 'paystack'
                    and pi.status in ('captured', 'settled', 'partially_refunded'))
   order by o.placed_at limit 1;
  if v_o.id is null then
    insert into r2s_results(step, detail) values
      ('7 · a cancelled card order with money still refundable', 'none on this database — SKIPPED');
  else
    v_before := pg_temp.r2s_balance(v_o.customer_id);
    perform pg_temp.r2s_as(v_admin);
    v_row := public.admin_refund_to_source(v_o.id, 10000, 'R2 card reversal on a cancelled order');
    perform pg_temp.r2s_as(null);
    insert into r2s_results(step, detail) values
      ('7 · admin_refund_to_source on cancelled ' || v_o.ref,
       'wallet ' || v_before || '->' || pg_temp.r2s_balance(v_o.customer_id)
         || ', ledger [' || coalesce((select string_agg(source::text || ' ' || signed_kobo, ', ' order by created_at)
                                       from public.platform_ledger where related_order_id = v_o.id), '') || ']'
         || ', balanced ' || (public.settle__components(v_o.id) ->> 'balanced')
         || ' (' || (public.settle__components(v_o.id) ->> 'basis') || ')'
         || case when pg_temp.r2s_balance(v_o.customer_id) = v_before
                  and (public.settle__components(v_o.id) ->> 'balanced')::boolean
                 then ' — PASS' else ' — FAIL' end);
  end if;
end
$r2s$;

select step, detail from r2s_results order by n;
