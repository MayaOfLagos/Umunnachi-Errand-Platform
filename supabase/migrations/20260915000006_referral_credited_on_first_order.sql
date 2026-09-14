-- Enter a friend's code, and both of you are paid when the first order lands.
-- ============================================================================
-- Care build, contract §5b and §5c. `referrals` has carried an
-- `invitee_first_order_id` column since `20260905000009` and nothing has ever
-- written it. This is the whole mechanism: the invitee enters a code before
-- their first order, and `runner_confirm_delivery` credits both wallets the
-- moment that order is delivered and clears the minimum.
--
-- `referral_credit`, NOT `referral_bonus`
--
-- Contract §5c asks for a `wallet_transactions` type called `referral_bonus`,
-- "add to the type enum if absent". It is absent, and adding it would break
-- four things that are already built:
--
--   * `admin_referrals.reward_kobo` (`20260907000001:1118`) sums
--     `type = 'referral_credit'` linked by `related_referral_id`. A
--     `referral_bonus` row makes every credited referral read as ₦0 paid in the
--     admin console.
--   * the customer, vendor and runner wallet screens all label and filter on
--     `referral_credit`; the row would draw as "Other" in three apps.
--   * `apps/admin-web/src/app/(admin)/page.tsx:57` decides a row's sign from a
--     set that contains `referral_credit`, so the bonus would be drawn as a
--     debit on the admin dashboard.
--
-- `tx_type` has carried `referral_credit` since `20260905000008` for exactly
-- this. Raised as `docs/care-build/05-REQUESTS.md` entry two and implemented as
-- `referral_credit`; if the supervisor says otherwise it is one word and an
-- `alter type`.
--
-- WHY THE BONUS CARRIES NO related_order_id
--
-- `settle__components` counts every `platform_ledger` row whose
-- `related_order_id` is the order, and the settlement invariant demands that
-- everything it counts adds up to `orders.total_kobo`. A referral bonus is not
-- part of what the customer was charged -- it is a marketing cost that happens
-- to be triggered by an order -- so both the wallet rows and the ledger rows
-- are deliberately unattached to the order, and the order still balances. The
-- link that matters is `related_referral_id`, which is what
-- `admin_referrals.reward_kobo` reads. `scripts/qa/care-check.mjs` proves the
-- order balances afterwards rather than asserting it here.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. customer_apply_referral_code (contract §5b)
-- ----------------------------------------------------------------------------

create or replace function public.customer_apply_referral_code(_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_uid    uuid := auth.uid();
  v_code   text := upper(trim(coalesce(_code, '')));
  v_owner  uuid;
  v_name   text;
  v_id     uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select rc.user_id into v_owner from public.referral_codes rc where rc.code = v_code;
  if v_owner is null then
    raise exception 'code_not_found' using errcode = 'P0001', detail = v_code,
      hint = 'Check the code with the friend who gave it to you.';
  end if;

  if v_owner = v_uid then
    raise exception 'own_code' using errcode = 'P0001',
      hint = 'That is your own code. Share it with a friend instead.';
  end if;

  if exists (select 1 from public.referrals r where r.invitee_id = v_uid) then
    raise exception 'already_referred' using errcode = 'P0001',
      hint = 'You have already used a friend''s code.';
  end if;

  -- The code has to arrive before the first order, which is the whole reason
  -- `invitee_first_order_id` exists. An order that was cancelled or never found
  -- a rider does not count as having ordered -- nothing was delivered and
  -- nobody was charged for it in the end.
  if exists (select 1 from public.orders o
              where o.customer_id = v_uid
                and o.status not in ('cancelled_by_customer', 'cancelled_by_vendor',
                                     'cancelled_by_admin', 'failed_no_runner')) then
    raise exception 'not_a_new_customer' using errcode = 'P0001',
      hint = 'A friend''s code goes in before your first order.';
  end if;

  begin
    insert into public.referrals (referrer_id, invitee_id, code_used, status)
    values (v_owner, v_uid, v_code, 'pending')
    returning id into v_id;
  exception when unique_violation then
    -- Two taps. `referrals.invitee_id` is unique, so the loser of the race gets
    -- the same answer the first refusal would have given.
    raise exception 'already_referred' using errcode = 'P0001',
      hint = 'You have already used a friend''s code.';
  end;

  select p.display_name into v_name from public.profiles p where p.id = v_owner;

  perform public.order__audit('referral.applied', 'referral', v_id,
    jsonb_build_object('code', v_code, 'referrer_id', v_owner, 'invitee_id', v_uid));

  return jsonb_build_object(
    'referral_id',           v_id,
    'referrer_name',         coalesce(v_name, 'Your friend'),
    'reward_invitee_kobo',   public.pricing__setting_num('referral.reward_invitee_kobo', 0)::bigint,
    'reward_referrer_kobo',  public.pricing__setting_num('referral.reward_referrer_kobo', 0)::bigint,
    'min_order_kobo',        public.pricing__setting_num('referral.min_order_kobo', 0)::bigint
  );
end;
$fn$;

comment on function public.customer_apply_referral_code(text) is
  'Enter a friend''s referral code, before your first order. Records a pending referrals row and returns what both sides will be paid and the minimum order that earns it, so the UI can say what happens next. Nothing is paid here -- settle__referral pays, on the first qualifying delivered order. Codes: not_authenticated, code_not_found, own_code, already_referred, not_a_new_customer.';

revoke all on function public.customer_apply_referral_code(text) from public, anon;
grant execute on function public.customer_apply_referral_code(text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. settle__referral — a new settlement seam (contract §5c)
-- ----------------------------------------------------------------------------
-- Same shape as `settle__errand_goods`: a named function with a frozen shape,
-- called from inside `runner_confirm_delivery`'s single transaction, with
-- deterministic idempotency keys so a retried settlement pays nobody twice.
-- Returns `{"applies": false}` for the ninety-nine orders in a hundred that are
-- nobody's referred first order, and never raises for them.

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
                       'order_total_kobo', coalesce(v_o.total_kobo, 0)));

  perform public.runner__notify(v_r.referrer_id, 'referral_credited',
    'Your referral paid off',
    coalesce(v_name, 'Someone') || ' you invited has had their first order delivered. Your reward is in your wallet.',
    null::uuid, jsonb_build_object('referral_id', v_r.id, 'amount_kobo', v_ref_amt), true);

  return jsonb_build_object(
    'applies',              true,
    'referral_id',          v_r.id,
    'reward_referrer_kobo', v_ref_amt,
    'reward_invitee_kobo',  v_inv_amt
  );
end;
$fn$;

comment on function public.settle__referral(uuid) is
  'Settlement seam (care build contract §5c). On the invitee''s first delivered order that clears `referral.min_order_kobo`, credits both wallets as `referral_credit` linked by related_referral_id, records two negative `referral` rows on the platform ledger and marks the referral credited. Deliberately writes NO related_order_id on any of the four rows: a referral bonus is a marketing cost, not part of what the customer was charged, and settle__components must not see it. Idempotent, and a no-op returning {"applies": false} for every order that is not one. Internal: revoked from anon and authenticated.';

revoke all on function public.settle__referral(uuid) from public, anon, authenticated;
grant execute on function public.settle__referral(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 3. Settlement calls the new seam
-- ----------------------------------------------------------------------------
-- `runner_confirm_delivery` is frozen beyond this one inserted line, and it is
-- 240 lines of money. It is EXTRACTED FROM THE DATABASE AND EDITED, never
-- retyped -- the same mechanism `20260914000001` used for the errand
-- reimbursement, and for the same reason: a money function transcribed by hand
-- is a money function with a typo in it. The anchor is asserted to appear
-- exactly once before anything is replaced, and the result is asserted to
-- differ.

do $mig$
declare
  v_src text;
  v_new text;
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_confirm_delivery';

  if v_src is null then raise exception 'runner_confirm_delivery not found'; end if;

  if (select count(*) from regexp_matches(v_src,
        'perform public\.order_settlement_check\(_order_id\);', 'g')) <> 1 then
    raise exception 'runner_confirm_delivery does not call order_settlement_check exactly once; this insertion must be redone by hand';
  end if;

  v_new := replace(v_src,
    'perform public.order_settlement_check(_order_id);',
    '-- contract §5c -- the referral, if this delivery is the invitee''s first' || E'\n' ||
    '  -- qualifying order. After every money seam and before the check, which it' || E'\n' ||
    '  -- cannot disturb: none of the four rows it writes carries a' || E'\n' ||
    '  -- related_order_id, so settle__components cannot see them and the order' || E'\n' ||
    '  -- still balances. A no-op for every order that is not one.' || E'\n' ||
    '  perform public.settle__referral(_order_id);' || E'\n' ||
    E'\n' ||
    '  perform public.order_settlement_check(_order_id);');

  if v_new = v_src then raise exception 'runner_confirm_delivery edit produced no change'; end if;

  execute v_new;
  raise notice 'settle__referral inserted into runner_confirm_delivery (% -> % chars)', length(v_src), length(v_new);
end $mig$;

-- ----------------------------------------------------------------------------
-- 4. Prove the wiring on the way past
-- ----------------------------------------------------------------------------

do $sanity$
declare
  v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_confirm_delivery';

  if position('perform public.settle__referral(_order_id);' in v_src) = 0 then
    raise exception 'settle__referral is not called from runner_confirm_delivery';
  end if;

  -- Order matters: the seam runs BEFORE the invariant, never after.
  if position('perform public.settle__referral(_order_id);' in v_src)
     > position('perform public.order_settlement_check(_order_id);' in v_src) then
    raise exception 'settle__referral is called after order_settlement_check';
  end if;

  raise notice 'runner_confirm_delivery calls settle__referral before order_settlement_check';
end $sanity$;
