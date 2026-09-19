-- R1 — a refund is Errand credit, and a deduction still balances the books.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs scripts/qa/oa-r1-refund-is-credit.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`,
-- which supplies the `begin`, the `set local qa.dry_run` and the `rollback`.
--
-- What it proves, in order:
--   0  the two settings shipped at their defaults and no deduction row exists
--   1  at 0 the customer cancel is byte-for-byte what it was: credit = refund
--   2  at 200 naira the credit drops by exactly that, the kept money gets its
--      own row, `cancellation_retained` does NOT move, and the order balances
--   3  the same on failed dispatch (order__fail_no_runner)
--   4  the same on a goodwill refund of a DELIVERED order, where the ledger
--      carries the gross expense and the deduction together
--   5  a stall declining does not charge the customer a penalty (deduct: false)
--   6  the cap counts deductions: a refund can never exceed what was paid
--   7  the three previews carry destination, deduction and wallet credit
--   8  a deduction bigger than the refund credits nothing, keeps all of it,
--      and still balances
-- ============================================================================

do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists r1_results (n int generated always as identity, step text, detail text);

create or replace function pg_temp.r1_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.r1_credit(_order uuid) returns bigint language sql as $$
  select coalesce(sum(t.amount_kobo), 0)::bigint from public.wallet_transactions t
   where t.related_order_id = _order and t.type = 'refund' and t.status = 'completed';
$$;

create or replace function pg_temp.r1_kept(_order uuid) returns bigint language sql as $$
  select coalesce(sum(pl.signed_kobo), 0)::bigint from public.platform_ledger pl
   where pl.related_order_id = _order and pl.source = 'refund_deduction';
$$;

create or replace function pg_temp.r1_retained(_order uuid) returns bigint language sql as $$
  select coalesce(sum(pl.signed_kobo), 0)::bigint from public.platform_ledger pl
   where pl.related_order_id = _order and pl.source = 'cancellation_retained';
$$;

create or replace function pg_temp.r1_balanced(_order uuid) returns boolean language sql as $$
  select (public.settle__components(_order) ->> 'balanced')::boolean;
$$;

create or replace function pg_temp.r1_line(_order uuid) returns text language sql as $$
  select 'credited ' || pg_temp.r1_credit(_order)
      || ', kept ' || pg_temp.r1_kept(_order)
      || ', retained ' || pg_temp.r1_retained(_order)
      || ', ledger [' || coalesce((select string_agg(source::text || ' ' || signed_kobo, ', ' order by created_at)
                                    from public.platform_ledger where related_order_id = _order), '') || ']'
      || ', balanced ' || pg_temp.r1_balanced(_order)::text
      || ' (' || (public.settle__components(_order) ->> 'basis') || ')';
$$;

do $r1$
declare
  D          constant bigint := 20000;   -- the deduction under test: 200 naira
  v_admin    uuid;
  v_ids      uuid[];
  v_o        public.orders%rowtype;
  v_owner    uuid;
  v_row      jsonb;
  v_prev     jsonb;
  v_gross    bigint;
  v_paid     bigint;
  v_credit   bigint;
  v_kept     bigint;
  v_retained bigint;
  v_err      text;
  v_detail   text;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;

  -- Six disputed, unsettled, fully paid orders with a stall on them, nothing
  -- refunded and no ledger row. Each step below repurposes one.
  select array_agg(id) into v_ids from (
    select o.id from public.orders o
     where o.vendor_id is not null and o.total_kobo > 0 and o.status = 'disputed'
       and public.order__paid_kobo(o.id) = o.total_kobo
       and not exists (select 1 from public.wallet_transactions t
                        where t.related_order_id = o.id and t.type in ('refund', 'tip'))
       and not exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
       and not public.order__was_settled(o.id)
     order by o.placed_at limit 6) x;

  -- --------------------------------------------------------------------------
  -- 0. What shipped
  -- --------------------------------------------------------------------------
  insert into r1_results(step, detail) values
    ('0 · the two settings as they ship',
     'refunds.destination=' || public.refunds__destination()
       || ', refunds.deduction_kobo=' || public.refunds__deduction_kobo()
       || ', refund_deduction rows on the whole platform='
       || (select count(*) from public.platform_ledger where source = 'refund_deduction')
       || case when public.refunds__destination() = 'wallet'
                and public.refunds__deduction_kobo() = 0
                and (select count(*) from public.platform_ledger where source = 'refund_deduction') = 0
               then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 1. At 0 — the customer cancel is exactly what it was
  -- --------------------------------------------------------------------------
  update public.orders set status = 'runner_accepted', delivered_at = null where id = v_ids[1];
  select * into v_o from public.orders where id = v_ids[1];
  perform pg_temp.r1_as(v_o.customer_id);
  v_row := public.customer_cancel_order(v_o.id, 'changed_mind');
  perform pg_temp.r1_as(null);
  v_gross    := (v_row ->> 'refund_kobo')::bigint;
  v_retained := pg_temp.r1_retained(v_o.id);
  insert into r1_results(step, detail) values
    ('1 · customer_cancel_order at deduction 0 on ' || v_o.ref,
     'split refund ' || v_gross || ', ' || pg_temp.r1_line(v_o.id) ||
     case when pg_temp.r1_credit(v_o.id) = v_gross
               and pg_temp.r1_kept(v_o.id) = 0
               and pg_temp.r1_balanced(v_o.id)
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- The admin sets a 200-naira deduction. Everything below runs with it on.
  -- --------------------------------------------------------------------------
  update public.admin_settings set value = to_jsonb(D) where key = 'refunds.deduction_kobo';
  insert into r1_results(step, detail) values
    ('1b · refunds.deduction_kobo set to ' || D,
     'reader says ' || public.refunds__deduction_kobo()
       || ', refund__deduction_for(1000000)=' || public.refund__deduction_for(1000000)
       || ', with deduct:false=' || public.refund__deduction_for(1000000, '{"deduct": false}'::jsonb)
       || case when public.refunds__deduction_kobo() = D
                and public.refund__deduction_for(1000000) = D
                and public.refund__deduction_for(1000000, '{"deduct": false}'::jsonb) = 0
               then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 2. The customer cancel with the deduction on
  --
  -- The split still calculates the SAME gross refund; the wallet gets that
  -- minus D; the D gets its own row; and `cancellation_retained` -- what Errand
  -- keeps of the cancellation itself -- is unchanged, because the deduction is
  -- named separately rather than swallowed by the residue.
  -- --------------------------------------------------------------------------
  update public.orders set status = 'runner_accepted', delivered_at = null where id = v_ids[2];
  select * into v_o from public.orders where id = v_ids[2];
  perform pg_temp.r1_as(v_o.customer_id);
  v_row := public.customer_cancel_order(v_o.id, 'changed_mind');
  perform pg_temp.r1_as(null);
  v_gross := (v_row ->> 'refund_kobo')::bigint;
  insert into r1_results(step, detail) values
    ('2 · customer_cancel_order at deduction ' || D || ' on ' || v_o.ref,
     'split refund ' || v_gross || ' (unchanged shape), ' || pg_temp.r1_line(v_o.id) ||
     ', preview wallet_credit ' || coalesce((v_row ->> 'wallet_credit_kobo'), 'MISSING') ||
     case when pg_temp.r1_credit(v_o.id) = v_gross - D
               and pg_temp.r1_kept(v_o.id) = D
               and pg_temp.r1_retained(v_o.id) = (v_row ->> 'platform_kobo')::bigint
               and (v_row ->> 'wallet_credit_kobo')::bigint = v_gross - D
               and (v_row ->> 'deduction_kobo')::bigint = D
               and (v_row ->> 'destination') = 'wallet'
               and pg_temp.r1_balanced(v_o.id)
          then ' — PASS' else ' — FAIL' end);

  insert into r1_results(step, detail) values
    ('2b · the deduction row''s key on ' || v_o.ref,
     coalesce((select pl.idempotency_key from public.platform_ledger pl
                where pl.related_order_id = v_o.id and pl.source = 'refund_deduction'), 'NONE') ||
     case when exists (select 1 from public.platform_ledger pl
                        where pl.related_order_id = v_o.id and pl.source = 'refund_deduction'
                          and pl.idempotency_key = 'refund-deduction:refund:' || v_o.id::text || ':cancel')
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 3. Failed dispatch
  -- --------------------------------------------------------------------------
  update public.orders set status = 'ready_for_pickup', runner_id = null, delivered_at = null where id = v_ids[3];
  select * into v_o from public.orders where id = v_ids[3];
  v_paid  := public.order__paid_kobo(v_o.id);
  v_gross := public.order__refundable_kobo(v_o.id);
  v_row   := public.order__fail_no_runner(v_o.id, '{}'::jsonb);
  insert into r1_results(step, detail) values
    ('3 · order__fail_no_runner at deduction ' || D || ' on ' || v_o.ref,
     'paid ' || v_paid || ', refundable was ' || v_gross || ', ' || pg_temp.r1_line(v_o.id) ||
     case when pg_temp.r1_credit(v_o.id) = v_gross - D
               and pg_temp.r1_kept(v_o.id) = D
               and pg_temp.r1_balanced(v_o.id)
               and public.order__refundable_kobo(v_o.id) = 0
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 4. Goodwill on a DELIVERED order — the basis that measures against the
  --    total, where the gross expense row and the deduction row must cancel out
  -- --------------------------------------------------------------------------
  select * into v_o from public.orders o
   where o.status = 'delivered'
     and public.order__paid_kobo(o.id) > 500000
     and not exists (select 1 from public.wallet_transactions t
                      where t.related_order_id = o.id and t.type = 'refund')
     and exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
   order by o.placed_at limit 1;
  perform pg_temp.r1_as(v_admin);
  v_row := public.admin_issue_refund(v_o.id, 100000, 'R1 goodwill with a deduction');
  perform pg_temp.r1_as(null);
  insert into r1_results(step, detail) values
    ('4 · admin_issue_refund 100,000 on delivered ' || v_o.ref,
     pg_temp.r1_line(v_o.id) ||
     case when pg_temp.r1_credit(v_o.id) = 100000 - D
               and pg_temp.r1_kept(v_o.id) = D
               and (select coalesce(sum(signed_kobo), 0) from public.platform_ledger
                     where related_order_id = v_o.id and source = 'refund') = -100000
               and pg_temp.r1_balanced(v_o.id)
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 6. The cap counts the deduction. 100,000 of this order's money is spent
  --    (80,000 credited + 20,000 kept), so asking for the old refundable figure
  --    must now be refused.
  -- --------------------------------------------------------------------------
  v_paid := public.order__paid_kobo(v_o.id);
  perform pg_temp.r1_as(v_admin);
  begin
    perform public.admin_issue_refund(v_o.id, v_paid - (100000 - D), 'R1 one kobo too far');
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_temp.r1_as(null);
  insert into r1_results(step, detail) values
    ('6 · a refund of paid minus the CREDIT (ignoring the kept ' || D || ') on ' || v_o.ref,
     'raised ' || v_err || ': ' || left(coalesce(v_detail, ''), 120) ||
     case when v_err <> 'RETURNED' then ' — PASS' else ' — FAIL' end);

  insert into r1_results(step, detail) values
    ('6b · order__refundable_kobo counts the kept money on ' || v_o.ref,
     'refundable ' || public.order__refundable_kobo(v_o.id) ||
     ', paid ' || v_paid || ', credited ' || pg_temp.r1_credit(v_o.id) || ', kept ' || pg_temp.r1_kept(v_o.id) ||
     case when public.order__refundable_kobo(v_o.id) = v_paid - pg_temp.r1_credit(v_o.id) - pg_temp.r1_kept(v_o.id)
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 5. The stall declines — the customer pays no penalty
  -- --------------------------------------------------------------------------
  update public.orders set status = 'vendor_pending', placed_at = now() - interval '2 hours'
   where id = v_ids[4];
  select * into v_o from public.orders where id = v_ids[4];
  select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;
  v_gross := public.order__refundable_kobo(v_o.id);
  perform pg_temp.r1_as(v_owner);
  perform public.vendor_respond_to_order(v_o.id, 'decline', 'out of gas');
  perform pg_temp.r1_as(null);
  insert into r1_results(step, detail) values
    ('5 · vendor_respond_to_order(decline) at deduction ' || D || ' on ' || v_o.ref,
     'refundable was ' || v_gross || ', ' || pg_temp.r1_line(v_o.id) ||
     case when pg_temp.r1_credit(v_o.id) = v_gross
               and pg_temp.r1_kept(v_o.id) = 0
               and pg_temp.r1_balanced(v_o.id)
          then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 7. The previews (R3)
  -- --------------------------------------------------------------------------
  update public.orders set status = 'preparing', runner_id = null, delivered_at = null where id = v_ids[5];
  select * into v_o from public.orders where id = v_ids[5];
  perform pg_temp.r1_as(v_o.customer_id);
  v_prev := public.customer_cancel_preview(v_o.id);
  perform pg_temp.r1_as(v_admin);
  v_row  := public.admin_cancel_preview(v_o.id, null);
  perform pg_temp.r1_as(null);
  insert into r1_results(step, detail) values
    ('7 · customer_cancel_preview and admin_cancel_preview on ' || v_o.ref,
     'customer: destination=' || coalesce(v_prev ->> 'destination', 'MISSING')
       || ' deduction=' || coalesce(v_prev ->> 'deduction_kobo', 'MISSING')
       || ' credit=' || coalesce(v_prev ->> 'wallet_credit_kobo', 'MISSING')
       || ' refund=' || coalesce(v_prev ->> 'refund_kobo', 'MISSING')
       || '; admin: destination=' || coalesce(v_row ->> 'destination', 'MISSING')
       || ' deduction=' || coalesce(v_row ->> 'deduction_kobo', 'MISSING')
       || case when (v_prev ->> 'destination') = 'wallet'
                and (v_prev ->> 'deduction_kobo')::bigint = D
                and (v_prev ->> 'wallet_credit_kobo')::bigint = (v_prev ->> 'refund_kobo')::bigint - D
                and (v_row ->> 'destination') = 'wallet'
                and (v_row ->> 'deduction_kobo')::bigint = D
               then ' — PASS' else ' — FAIL' end);

  update public.orders set status = 'disputed' where id = v_ids[6];
  select * into v_o from public.orders where id = v_ids[6];
  perform pg_temp.r1_as(v_admin);
  v_row := public.admin_dispute_preview(v_o.id, 0);
  perform pg_temp.r1_as(null);
  insert into r1_results(step, detail) values
    ('7b · admin_dispute_preview on ' || v_o.ref,
     'destination=' || coalesce(v_row ->> 'destination', 'MISSING')
       || ' deduction=' || coalesce(v_row ->> 'deduction_kobo', 'MISSING')
       || ' credit=' || coalesce(v_row ->> 'wallet_credit_kobo', 'MISSING')
       || ' refund=' || coalesce(v_row ->> 'refund_kobo', 'MISSING')
       || case when (v_row ->> 'destination') = 'wallet'
                and (v_row ->> 'wallet_credit_kobo') is not null
               then ' — PASS' else ' — FAIL' end);

  -- --------------------------------------------------------------------------
  -- 8. A deduction bigger than the refund: nothing is credited, all of it is
  --    kept, and the order still balances.
  -- --------------------------------------------------------------------------
  update public.admin_settings set value = to_jsonb(100000000::bigint) where key = 'refunds.deduction_kobo';
  update public.orders set status = 'ready_for_pickup', runner_id = null, delivered_at = null,
         cancelled_at = null, cancel_reason = null
   where id = v_ids[5];
  select * into v_o from public.orders where id = v_ids[5];
  v_gross := public.order__refundable_kobo(v_o.id);
  v_row   := public.order__fail_no_runner(v_o.id, '{}'::jsonb);
  insert into r1_results(step, detail) values
    ('8 · a deduction of 1,000,000 naira against a refundable ' || v_gross || ' on ' || v_o.ref,
     pg_temp.r1_line(v_o.id) ||
     case when pg_temp.r1_credit(v_o.id) = 0
               and pg_temp.r1_kept(v_o.id) = v_gross
               and pg_temp.r1_balanced(v_o.id)
          then ' — PASS' else ' — FAIL' end);

  update public.admin_settings set value = '0'::jsonb where key = 'refunds.deduction_kobo';
end
$r1$;

select step, detail from r1_results order by n;
