-- The referral cap gets a reader.
-- ============================================================================
-- Fix-first build, Q20 (four-sides plan `docs/glovo-lessons/01-four-sides-plan.md`).
--
-- `referral.max_earnings_per_user_kobo` was seeded, documented and read by
-- nothing -- our own findings said so, and it sits in the plan's "built and paid
-- for / never wired" table. Live value on 2026-09-16: 5,000,000 kobo, against a
-- referrer reward of 50,000 kobo, so a referrer is uncapped until their
-- hundredth credited referral.
--
-- REFUSING MUST NEVER RAISE. `settle__referral` runs inside
-- `runner_confirm_delivery`, after every money seam and before
-- `order_settlement_check`. An exception here would roll back a completed
-- delivery -- the rider's pay, the stall's earnings, the customer's order --
-- over a marketing cost. So the cap returns `{"applies": false, "why":
-- "over_cap"}` in the shape the four existing non-applying branches use, marks
-- the referral `ineligible` with a reason an admin can read, and the delivery
-- settles exactly as it would have.
--
-- WHAT IS COUNTED. The referrer's own credited `referral_credit` wallet rows,
-- joined to their referrals by `related_referral_id` -- the same join
-- `admin_referrals.reward_kobo` uses, restricted to the referrer's side of it,
-- so ops and this control can never disagree about what a referrer has earned.
-- The invitee's welcome bonus is not part of a referrer's earnings and is not
-- counted; an invitee can only ever be an invitee once.
--
-- NO VELOCITY CHECK in this build, deliberately, and this is the plan's own
-- reasoning: clearing a fraud flag today re-pends a referral whose qualifying
-- order has already passed, so the seam never runs again and an honest referrer
-- is never paid. The velocity check ships alongside an admin path that can
-- credit a cleared referral, and not before.
--
-- A cap of zero or less means NO CAP, not "no earnings allowed". The setting is
-- an ops lever and the safe reading of an unset lever is "off"; refusing every
-- referral on a misconfigured number would be the expensive mistake.
-- ============================================================================

set local search_path = public, extensions;

create or replace function public.settle__referral(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_o        public.orders%rowtype;
  v_r        public.referrals%rowtype;
  v_min      bigint;
  v_ref_amt  bigint;
  v_inv_amt  bigint;
  v_cap      bigint := 0;
  v_earned   bigint := 0;
  v_name     text;
begin
  select * into v_o from public.orders where id = _order_id;
  if not found or v_o.status <> 'delivered' then
    return jsonb_build_object('applies', false, 'why', 'not_delivered');
  end if;

  select * into v_r
    from public.referrals r
   where r.invitee_id = v_o.customer_id
     and r.status = 'pending'
     and coalesce(array_length(r.fraud_signals, 1), 0) = 0
   limit 1;
  if not found then
    return jsonb_build_object('applies', false, 'why', 'no_pending_referral');
  end if;

  -- The FIRST delivered order. `runner_confirm_delivery` has already moved this
  -- one to `delivered` by the time this runs, so it is excluded by id rather
  -- than by status.
  if exists (select 1 from public.orders o2
              where o2.customer_id = v_o.customer_id
                and o2.status = 'delivered'
                and o2.id <> _order_id) then
    return jsonb_build_object('applies', false, 'why', 'not_first_delivered_order');
  end if;

  v_min := public.pricing__setting_num('referral.min_order_kobo', 0)::bigint;
  if coalesce(v_o.total_kobo, 0) < v_min then
    return jsonb_build_object('applies', false, 'why', 'below_minimum',
                              'total_kobo', coalesce(v_o.total_kobo, 0), 'min_order_kobo', v_min);
  end if;

  v_ref_amt := public.pricing__setting_num('referral.reward_referrer_kobo', 0)::bigint;
  v_inv_amt := public.pricing__setting_num('referral.reward_invitee_kobo', 0)::bigint;

  -- Q20 -- the cap, before any write. Wrapped because nothing in this function
  -- may raise: a malformed setting must cost us a marketing control, never a
  -- delivered order.
  begin
    v_cap := public.pricing__setting_num('referral.max_earnings_per_user_kobo', 0)::bigint;

    if coalesce(v_cap, 0) > 0 then
      select coalesce(sum(wt.amount_kobo), 0) into v_earned
        from public.wallet_transactions wt
        join public.referrals r2 on r2.id = wt.related_referral_id
       where r2.referrer_id = v_r.referrer_id
         and wt.wallet_id    = v_r.referrer_id
         and wt.type         = 'referral_credit'
         and wt.status       = 'completed';
    end if;
  exception when others then
    v_cap := 0; v_earned := 0;
  end;

  if coalesce(v_cap, 0) > 0 and v_earned + v_ref_amt > v_cap then
    update public.referrals
       set status     = 'ineligible',
           admin_note = 'Referral cap reached: the referrer has already earned '
                        || to_char(v_earned / 100.0, 'FM999,999,990.00')
                        || ' naira against a cap of '
                        || to_char(v_cap / 100.0, 'FM999,999,990.00')
                        || ' naira (referral.max_earnings_per_user_kobo). Raise the cap and credit by hand if this one should be paid.'
     where id = v_r.id;

    perform public.order__audit('referral.over_cap', 'referral', v_r.id,
      jsonb_build_object('order_id', _order_id, 'ref', v_o.ref,
                         'code', v_r.code_used,
                         'referrer_id', v_r.referrer_id, 'invitee_id', v_r.invitee_id,
                         'earned_kobo', v_earned, 'cap_kobo', v_cap,
                         'would_have_paid_kobo', v_ref_amt));

    return jsonb_build_object(
      'applies',      false,
      'why',          'over_cap',
      'referral_id',  v_r.id,
      'earned_kobo',  v_earned,
      'cap_kobo',     v_cap,
      'reward_kobo',  v_ref_amt
    );
  end if;

  select p.display_name into v_name from public.profiles p where p.id = v_o.customer_id;

  -- A zero reward on either side writes nothing for that side: the wallet's own
  -- check constraint is `amount_kobo > 0`, and a ledger row of zero kobo is
  -- rejected by platform_ledger's `signed_kobo <> 0`. Neither is an error.
  if v_ref_amt > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after,
       related_order_id, related_referral_id, note, idempotency_key)
    values (v_r.referrer_id, 'referral_credit', '+', 'completed', v_ref_amt, 0,
            null, v_r.id,
            coalesce(v_name, 'Someone') || ' you invited placed their first order',
            'referral-referrer:' || v_r.id::text)
    on conflict (idempotency_key) do nothing;

    perform public.record_platform_ledger('referral', -v_ref_amt, null::uuid,
      v_r.referrer_id, null::uuid, 'Referral reward to the referrer',
      'platform:referral-referrer:' || v_r.id::text);
  end if;

  if v_inv_amt > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after,
       related_order_id, related_referral_id, note, idempotency_key)
    values (v_r.invitee_id, 'referral_credit', '+', 'completed', v_inv_amt, 0,
            null, v_r.id,
            'Welcome bonus for using a friend''s code',
            'referral-invitee:' || v_r.id::text)
    on conflict (idempotency_key) do nothing;

    perform public.record_platform_ledger('referral', -v_inv_amt, null::uuid,
      v_r.invitee_id, null::uuid, 'Referral reward to the invitee',
      'platform:referral-invitee:' || v_r.id::text);
  end if;

  update public.referrals
     set status                 = 'credited',
         rewarded_at            = now(),
         invitee_first_order_id = _order_id
   where id = v_r.id;

  perform public.order__audit('referral.credited', 'referral', v_r.id,
    jsonb_build_object('order_id', _order_id, 'ref', v_o.ref,
                       'code', v_r.code_used,
                       'referrer_id', v_r.referrer_id, 'invitee_id', v_r.invitee_id,
                       'reward_referrer_kobo', v_ref_amt, 'reward_invitee_kobo', v_inv_amt,
                       'order_total_kobo', coalesce(v_o.total_kobo, 0),
                       'referrer_earned_before_kobo', v_earned, 'cap_kobo', v_cap));

  perform public.runner__notify(v_r.referrer_id, 'referral_credited',
    'Your referral paid off',
    coalesce(v_name, 'Someone') || ' you invited has had their first order delivered. Your reward is in your wallet.',
    null::uuid, jsonb_build_object('referral_id', v_r.id, 'amount_kobo', v_ref_amt), true);

  return jsonb_build_object(
    'applies',              true,
    'referral_id',          v_r.id,
    'reward_referrer_kobo', v_ref_amt,
    'reward_invitee_kobo',  v_inv_amt,
    'referrer_earned_before_kobo', v_earned,
    'cap_kobo',             v_cap
  );
end;
$fn$;

comment on function public.settle__referral(uuid) is
  'Settlement seam. Credits a pending referral when this delivery is the invitee''s first qualifying order. Enforces referral.max_earnings_per_user_kobo over the referrer''s own credited referral_credit rows joined by related_referral_id (fix-first Q20): over the cap it writes no money, marks the referral `ineligible` with an admin_note saying why, audits referral.over_cap and returns {"applies": false, "why": "over_cap"}. A cap of zero or less means no cap. NOTHING in this function raises -- it runs inside runner_confirm_delivery before order_settlement_check, and an exception would roll back a completed delivery over a marketing cost. No velocity check in this build: clearing a flag re-pends a referral whose qualifying order has passed, so that check ships with an admin path that can credit a cleared referral.';

revoke all on function public.settle__referral(uuid) from public, anon, authenticated;
grant execute on function public.settle__referral(uuid) to service_role;
