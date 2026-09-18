-- Q20 — the referral cap gets a reader, and refusing never raises.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260915000024_the_referral_cap_gets_a_reader.sql \
--     scripts/qa/q20-referral-cap.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
--
-- One fixture, two scenarios, each inside its own sub-block that is rolled back
-- by a deliberate raise so the second starts from the same state as the first:
--   A. the cap set one kobo above what the referrer has already earned, so this
--      referral's reward would cross it -> `over_cap`, and the delivery still
--      settles and balances. ADMIN-CONTROL BUILD (20260918000011, owner decision
--      1 of 2026-09-18): over the cap the invited friend IS still paid and only
--      the referrer's reward is withheld, so this now expects the referral
--      `credited` with `outcome_reason = 'over_cap'` and exactly ONE
--      referral_credit row (the invitee's). It used to expect `ineligible`, no
--      money and a "Referral cap reached" note -- the rule the owner overturned.
--      The full K1-K3 proof is `ac-k1k3-referrals.test.sql`;
--   B. the live cap -> the referral is credited as before (the control).
-- Both deliveries are driven through the real `runner_confirm_delivery` with the
-- rider's uid in the JWT claims.
-- ============================================================================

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

create temp table if not exists q20_results (n int generated always as identity, step text, detail text);

do $q20$
declare
  v_ref     public.referrals%rowtype;
  v_o       public.orders%rowtype;
  v_earned  bigint;
  v_live    jsonb;
  v_res     jsonb;
  v_chk     jsonb;
  v_status  text;
  v_note    text;
  v_credits int;
  v_seam    text;
  v_a       text;
  v_b       text;
begin
  select r.* into v_ref from public.referrals r
   where r.status = 'pending'
     and coalesce(array_length(r.fraud_signals, 1), 0) = 0
     and not exists (select 1 from public.orders o where o.customer_id = r.invitee_id and o.status = 'delivered')
   order by r.created_at
   limit 1;

  select o.* into v_o from public.orders o
   where o.runner_id is not null and o.type = 'vendor_order'
     and o.status <> 'delivered'
     and o.total_kobo >= public.pricing__setting_num('referral.min_order_kobo', 0)::bigint
   order by o.placed_at desc
   limit 1;

  if v_ref.id is null or v_o.id is null then
    insert into q20_results(step, detail) values ('fixture', 'SKIPPED — no qualifying pending referral or in-flight order');
    return;
  end if;

  select coalesce(sum(wt.amount_kobo), 0) into v_earned
    from public.wallet_transactions wt
    join public.referrals r2 on r2.id = wt.related_referral_id
   where r2.referrer_id = v_ref.referrer_id and wt.wallet_id = v_ref.referrer_id
     and wt.type = 'referral_credit' and wt.status = 'completed';

  select value into v_live from public.admin_settings where key = 'referral.max_earnings_per_user_kobo';

  -- The order becomes the invitee's first order, back in the rider's hands.
  update public.orders
     set customer_id = v_ref.invitee_id, status = 'picked_up',
         delivery_otp_hash = null, delivered_at = null
   where id = v_o.id;
  delete from public.platform_ledger where related_order_id = v_o.id;
  delete from public.wallet_transactions
   where related_order_id = v_o.id
     and idempotency_key in ('vendor-earning:' || v_o.id::text, 'runner-fee:' || v_o.id::text,
                             'runner-tip:' || v_o.id::text, 'errand-reimbursement:' || v_o.id::text,
                             'errand-change:' || v_o.id::text);

  insert into q20_results(step, detail)
  values ('fixture', 'referral ' || v_ref.code_used || ', referrer has earned ' || v_earned::text ||
          ' kobo, live cap ' || coalesce(v_live::text, 'unset') || ', order ' || v_o.ref ||
          ' total ' || v_o.total_kobo::text);

  -- ---- A. over the cap ------------------------------------------------------
  begin
    update public.admin_settings set value = to_jsonb(v_earned + 1)
     where key = 'referral.max_earnings_per_user_kobo';

    perform set_config('request.jwt.claims',
      json_build_object('sub', v_o.runner_id::text, 'role', 'authenticated')::text, true);
    v_res := public.runner_confirm_delivery(v_o.id, null, v_o.runner_id::text || '/q20-proof.jpg');
    perform set_config('request.jwt.claims', '', true);

    select r.status::text, r.outcome_reason into v_status, v_note from public.referrals r where r.id = v_ref.id;
    select count(*) into v_credits from public.wallet_transactions wt
     where wt.related_referral_id = v_ref.id and wt.type = 'referral_credit'
       and wt.wallet_id = v_ref.invitee_id;
    select a.action into v_seam from public.audit_log a
     where a.entity_id = v_ref.id and a.action = 'referral.over_cap' order by a.created_at desc limit 1;
    v_chk := public.order_settlement_check(v_o.id);

    v_a := 'order status=' || coalesce(v_res ->> 'status', 'null') ||
           ', referral status=' || v_status ||
           ', invitee referral_credit rows=' || v_credits::text ||
           ', referrer referral_credit rows=' ||
             (select count(*) from public.wallet_transactions wt
               where wt.related_referral_id = v_ref.id and wt.type = 'referral_credit'
                 and wt.wallet_id = v_ref.referrer_id)::text ||
           ', audit=' || coalesce(v_seam, 'none') ||
           ', balanced=' || coalesce(v_chk ->> 'balanced', 'null') ||
           ' | outcome: ' || coalesce(v_note, 'NONE') ||
           (case when (v_res ->> 'status') = 'delivered' and v_status = 'credited'
                  and v_credits = 1 and v_note = 'over_cap' and v_seam = 'referral.over_cap'
                  and not exists (select 1 from public.wallet_transactions wt
                                   where wt.related_referral_id = v_ref.id and wt.type = 'referral_credit'
                                     and wt.wallet_id = v_ref.referrer_id)
                  and (v_chk ->> 'balanced') = 'true'
                 then ' — PASS' else ' — FAIL' end);
    raise exception 'q20_rollback_a';
  exception when others then
    if sqlerrm <> 'q20_rollback_a' then v_a := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform set_config('request.jwt.claims', '', true);
  end;
  insert into q20_results(step, detail) values ('A · cap one kobo above earnings', v_a);

  -- ---- B. under the cap (control) ------------------------------------------
  begin
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_o.runner_id::text, 'role', 'authenticated')::text, true);
    v_res := public.runner_confirm_delivery(v_o.id, null, v_o.runner_id::text || '/q20-proof.jpg');
    perform set_config('request.jwt.claims', '', true);

    select r.status::text into v_status from public.referrals r where r.id = v_ref.id;
    select count(*) into v_credits from public.wallet_transactions wt
     where wt.related_referral_id = v_ref.id and wt.type = 'referral_credit';
    v_chk := public.order_settlement_check(v_o.id);

    v_b := 'order status=' || coalesce(v_res ->> 'status', 'null') ||
           ', referral status=' || v_status ||
           ', referral_credit rows=' || v_credits::text ||
           ', balanced=' || coalesce(v_chk ->> 'balanced', 'null') ||
           (case when (v_res ->> 'status') = 'delivered' and v_status = 'credited'
                  and v_credits >= 1 and (v_chk ->> 'balanced') = 'true'
                 then ' — PASS' else ' — FAIL' end);
    raise exception 'q20_rollback_b';
  exception when others then
    if sqlerrm <> 'q20_rollback_b' then v_b := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform set_config('request.jwt.claims', '', true);
  end;
  insert into q20_results(step, detail) values ('B · live cap ' || coalesce(v_live::text, 'unset'), v_b);
end $q20$;

select step, detail from q20_results order by n;
