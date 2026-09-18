-- The referral programme is the admin's: on/off, which orders qualify, the
-- rules at the cap, expiry -- and over the cap the invited friend is still paid.
-- ============================================================================
-- Admin-control build, DB-1, items K1, K2 and K3 (audit G.1 M1 and M2, G.2 S7,
-- section C, defect 9; owner decisions 1 and 2 of 2026-09-18). Every new
-- setting's default is today's behaviour, so nothing changes for a customer
-- until an admin changes one.
--
-- K1 (decision 1). Over `referral.max_earnings_per_user_kobo`, the invited
--    friend still receives `referral.reward_invitee_kobo`; only the referrer's
--    reward is withheld. Until now `settle__referral` returned before either
--    credit and marked the referral `ineligible` with an admin note, which the
--    admin view then showed as "Voided". Now the referral is `credited` (the
--    friend was paid), and the outcome is recorded distinctly on the row:
--      referrals.outcome_reason = 'over_cap'   the referrer got nothing
--                               = 'partial_at_cap'  the referrer got the part
--                                  up to the cap (K3's switch, off by default)
--                               = 'expired'    nobody was paid (K3)
--      referrals.referrer_reward_kobo / invitee_reward_kobo   what each side
--                                  was actually paid at settlement (null until
--                                  then; backfilled below from the wallet rows)
--    The referrer is not told "your reward is in your wallet" when it is not;
--    they are told the friend was welcomed and they are at the limit. The
--    audit row `referral.over_cap` stays and now carries both amounts.
--    Still never raises: a malformed setting costs a marketing payment, never
--    a delivered order.
--
-- K2 (decision 2). `referral.enabled` (public, default true). Off:
--    `customer_apply_referral_code` refuses `programme_off` before anything
--    else, so no referral can be applied while the programme is off. A
--    referral applied while it was on is honoured: `settle__referral` pays it
--    on the friend's first qualifying delivery whatever the switch says now
--    (open question F54, answered as the audit recommended: a promise made is
--    kept). `referral.qualifying_order_types` (public, default both kinds a
--    customer can place, `["vendor_order", "custom_errand"]`): the invitee's
--    first delivered order OF A LISTED KIND is the qualifying one; another kind
--    neither pays nor uses the referral up. (`order__prepare` accepts only these
--    two kinds today, so the default is today's rule for every order that can
--    be placed. The four seeded `diaspora` orders are the only others.)
--
-- K3 (audit S7). `referral.min_order_basis` (public, default `total`: the
--    minimum is compared with the whole order, fees included, as today;
--    `subtotal` compares the food or errand goods only).
--    `referral.partial_reward_at_cap` (private, default false: today's rule,
--    the whole referrer reward is withheld once it would cross the cap).
--    `referral.pending_expiry_days` (public, default empty = never, as today;
--    a number N lapses a referral whose code went in N days or more before
--    the qualifying delivery; 0 is honoured and lapses every referral).
--    And the minimum's fallback is gone (audit S2, fallback drift 3):
--    `pricing__setting_num('referral.min_order_kobo', 0)` meant that a missing
--    row made every first order qualify. A missing or malformed rule now
--    leaves the referral pending, pays nothing, and says which setting in the
--    audit row `referral.setting_invalid`. Nothing in this function has a
--    literal fallback any more except the three that ARE today's documented
--    rule for an unset value: no cap (0 or empty), no partial reward, never
--    expires.
--
-- The admin view `admin_referrals` (defect 9):
--    reward_status gains 'over_cap' (friend paid, referrer over the cap) and
--    'expired'; an over-cap referral is no longer "voided". reward_kobo means
--    the same thing on every row: THE REFERRER'S REWARD -- what they were
--    actually paid once the referral settled (0 over the cap), and what today's
--    `referral.reward_referrer_kobo` would pay before that. (It used to be both
--    sides' total on paid rows and one side on the rest, with a literal 50000
--    when the setting was missing; the literal is gone.) New columns at the
--    end: referrer_reward_kobo, invitee_reward_kobo, paid_kobo (both sides, from
--    the wallet rows), outcome_reason, expires_at (while pending).
--
-- `customer_my_referral` (the invitee's own line) also returns what the
-- invitee was actually paid, the outcome and when a pending referral lapses,
-- so the app can stop quoting today's setting as what landed (defect 10, W1).
--
-- Functions replaced whole, each guarded by the md5 of the live body it was
-- written against: if one has changed since, this migration aborts.
-- ============================================================================

set local search_path = public, extensions;

do $guard$
declare
  v_fn   text;
  v_want text;
  v_have text;
begin
  for v_fn, v_want in
    select * from (values
      ('settle__referral',             'e2053b1fe1c1182585bd8c98430ddd1b'),
      ('customer_apply_referral_code', '37f6808b557a794bca0eff4d2eb026f1'),
      ('customer_my_referral',         'f15737c7aa16540f0516e78506d49214')) x(fn, h)
  loop
    select md5(replace(pg_get_functiondef(p.oid), chr(13), '')) into v_have
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;
    if v_have is distinct from v_want then
      raise exception 'public.% is not the body this migration was written against (md5 % <> %); re-read it and rewrite this migration',
        v_fn, coalesce(v_have, 'missing'), v_want;
    end if;
  end loop;
end $guard$;

-- ----------------------------------------------------------------------------
-- 1. The programme's settings. New rows only if absent; the four that exist get
--    plain descriptions (values untouched).
-- ----------------------------------------------------------------------------
insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('referral.enabled', 'true'::jsonb,
   'Whether the invite-a-friend programme is running. Off: the customer app hides the share card '
   || 'and the code entry, and a code cannot be applied. A referral applied while the programme was '
   || 'on still pays when the friend''s first qualifying order is delivered.',
   true, false),
  ('referral.qualifying_order_types', '["vendor_order", "custom_errand"]'::jsonb,
   'Which kinds of order count as the invited friend''s qualifying first order: vendor_order (an '
   || 'order from a stall) and custom_errand (an errand). The first delivered order of a listed kind '
   || 'pays the rewards; an order of another kind neither pays nor uses the referral up. An empty '
   || 'list means no order qualifies, so no referral pays.',
   true, false),
  ('referral.min_order_basis', '"total"'::jsonb,
   'What the qualifying minimum (referral.min_order_kobo) is compared with: total, the whole order '
   || 'including delivery and service fees; or subtotal, the food or errand goods only.',
   true, false),
  ('referral.partial_reward_at_cap', 'false'::jsonb,
   'When a referrer''s reward would take them past the referral earnings cap: off withholds that '
   || 'whole reward; on pays the part up to the cap. The invited friend gets their welcome bonus '
   || 'either way.',
   false, false),
  ('referral.pending_expiry_days', 'null'::jsonb,
   'How many days an invited friend has, counted from applying the code, to have a qualifying order '
   || 'delivered. After that the referral lapses and pays nobody. Empty means it never lapses; 0 '
   || 'means every referral lapses.',
   true, false)
on conflict (key) do nothing;

update public.admin_settings set description =
  'What the customer who shared their code is paid, in kobo, when the friend they invited has their '
  || 'first qualifying order delivered. Two admins must agree to a change. 0 pays the referrer nothing.'
 where key = 'referral.reward_referrer_kobo';
update public.admin_settings set description =
  'The welcome bonus the invited friend is paid, in kobo, when their first qualifying order is '
  || 'delivered. Paid even when the person who invited them has reached the referral earnings cap. '
  || 'Two admins must agree to a change. 0 pays no bonus.'
 where key = 'referral.reward_invitee_kobo';
update public.admin_settings set description =
  'The smallest first order that earns the referral rewards, in kobo, measured as '
  || 'referral.min_order_basis says (the order total including delivery and service fees, unless '
  || 'that is set to subtotal). 0 means any first order qualifies.'
 where key = 'referral.min_order_kobo';
update public.admin_settings set description =
  'The most one customer can ever earn from inviting friends, in kobo. When a referral would take '
  || 'them past it, their reward is withheld (or the part up to the cap is paid, if '
  || 'referral.partial_reward_at_cap is on) and the invited friend still gets their welcome bonus. '
  || '0 means no cap.'
 where key = 'referral.max_earnings_per_user_kobo';

-- ----------------------------------------------------------------------------
-- 2. The outcome, recorded on the referral
-- ----------------------------------------------------------------------------
alter table public.referrals
  add column if not exists referrer_reward_kobo bigint,
  add column if not exists invitee_reward_kobo  bigint,
  add column if not exists outcome_reason       text;

alter table public.referrals drop constraint if exists referrals_outcome_reason_check;
alter table public.referrals add constraint referrals_outcome_reason_check
  check (outcome_reason is null or outcome_reason in ('over_cap', 'partial_at_cap', 'expired'));
alter table public.referrals drop constraint if exists referrals_reward_amounts_check;
alter table public.referrals add constraint referrals_reward_amounts_check
  check (coalesce(referrer_reward_kobo, 0) >= 0 and coalesce(invitee_reward_kobo, 0) >= 0);

comment on column public.referrals.referrer_reward_kobo is
  'What the referrer was actually paid when this referral settled, in kobo (0 when withheld over the cap). Null until it settles. Written by settle__referral.';
comment on column public.referrals.invitee_reward_kobo is
  'What the invited friend was actually paid when this referral settled, in kobo. Null until it settles. Written by settle__referral.';
comment on column public.referrals.outcome_reason is
  'Why a settled referral paid less than the full rewards: over_cap (the referrer was at the earnings cap and got nothing; the friend was paid), partial_at_cap (the referrer got the part up to the cap), expired (it lapsed under referral.pending_expiry_days; nobody was paid). Null otherwise.';

-- Referrals that already paid: what each side actually received, from the
-- wallet rows themselves (the seeded ones carry demo keys, so by wallet, not key).
update public.referrals r
   set referrer_reward_kobo = coalesce((select sum(t.amount_kobo) from public.wallet_transactions t
                                         where t.related_referral_id = r.id and t.type = 'referral_credit'
                                           and t.status = 'completed' and t.wallet_id = r.referrer_id), 0),
       invitee_reward_kobo  = coalesce((select sum(t.amount_kobo) from public.wallet_transactions t
                                         where t.related_referral_id = r.id and t.type = 'referral_credit'
                                           and t.status = 'completed' and t.wallet_id = r.invitee_id), 0)
 where r.rewarded_at is not null
   and r.referrer_reward_kobo is null;

-- ----------------------------------------------------------------------------
-- 3. settle__referral
-- ----------------------------------------------------------------------------
create or replace function public.settle__referral(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_o        public.orders%rowtype;
  v_r        public.referrals%rowtype;
  v_types    jsonb;
  v_basis    text;
  v_min      bigint;
  v_ref_amt  bigint;
  v_inv_amt  bigint;
  v_cap      bigint := 0;
  v_earned   bigint := 0;
  v_partial  boolean := false;
  v_expiry   numeric;
  v_enabled  boolean;
  v_bad      text;
  v_measured bigint;
  v_ref_pay  bigint;
  v_reason   text;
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

  -- The programme's rules, read once, before anything is written. Nothing in
  -- this function may raise: a malformed setting must cost a marketing payment,
  -- never a delivered order. A rule that is missing or the wrong shape leaves
  -- the referral pending and names the setting; only the three whose unset
  -- value IS today's documented rule have one (no cap, no partial reward,
  -- never lapses). `referral.enabled` is read for the record only: a referral
  -- that exists was applied while the programme was on, and is honoured (F54).
  begin
    select s.value into v_types from public.admin_settings s where s.key = 'referral.qualifying_order_types';
    if jsonb_typeof(v_types) is distinct from 'array' then
      v_bad := 'referral.qualifying_order_types';
    end if;

    select s.value #>> '{}' into v_basis from public.admin_settings s
     where s.key = 'referral.min_order_basis' and jsonb_typeof(s.value) = 'string';
    if v_bad is null and v_basis is distinct from 'total' and v_basis is distinct from 'subtotal' then
      v_bad := 'referral.min_order_basis';
    end if;

    select round((s.value #>> '{}')::numeric)::bigint into v_min from public.admin_settings s
     where s.key = 'referral.min_order_kobo' and jsonb_typeof(s.value) = 'number';
    if v_bad is null and v_min is null then v_bad := 'referral.min_order_kobo'; end if;

    select round((s.value #>> '{}')::numeric)::bigint into v_ref_amt from public.admin_settings s
     where s.key = 'referral.reward_referrer_kobo' and jsonb_typeof(s.value) = 'number';
    if v_bad is null and v_ref_amt is null then v_bad := 'referral.reward_referrer_kobo'; end if;

    select round((s.value #>> '{}')::numeric)::bigint into v_inv_amt from public.admin_settings s
     where s.key = 'referral.reward_invitee_kobo' and jsonb_typeof(s.value) = 'number';
    if v_bad is null and v_inv_amt is null then v_bad := 'referral.reward_invitee_kobo'; end if;

    select round((s.value #>> '{}')::numeric)::bigint into v_cap from public.admin_settings s
     where s.key = 'referral.max_earnings_per_user_kobo' and jsonb_typeof(s.value) = 'number';
    v_cap := greatest(coalesce(v_cap, 0), 0);

    select s.value = 'true'::jsonb into v_partial from public.admin_settings s
     where s.key = 'referral.partial_reward_at_cap';
    v_partial := coalesce(v_partial, false);

    select (s.value #>> '{}')::numeric into v_expiry from public.admin_settings s
     where s.key = 'referral.pending_expiry_days' and jsonb_typeof(s.value) = 'number';

    select s.value = 'true'::jsonb into v_enabled from public.admin_settings s
     where s.key = 'referral.enabled';
  exception when others then
    v_bad := coalesce(v_bad, 'referral.* (' || sqlerrm || ')');
  end;

  if v_bad is not null then
    perform public.order__audit('referral.setting_invalid', 'referral', v_r.id,
      jsonb_build_object('order_id', _order_id, 'ref', v_o.ref, 'code', v_r.code_used,
                         'setting', v_bad,
                         'note', 'The referral was left pending and nothing was paid, because this setting is missing or not the shape it should be.'));
    return jsonb_build_object('applies', false, 'why', 'setting_invalid', 'setting', v_bad,
                              'referral_id', v_r.id);
  end if;

  -- K3: a referral whose code went in longer ago than the programme allows lapses.
  if v_expiry is not null and v_r.created_at + (v_expiry * interval '1 day') <= now() then
    update public.referrals
       set status         = 'ineligible',
           outcome_reason = 'expired',
           admin_note     = 'Lapsed: the code was applied on ' || to_char(v_r.created_at, 'DD Mon YYYY')
                            || ' and referral.pending_expiry_days is ' || v_expiry::text
                            || ', which had passed when order ' || v_o.ref || ' was delivered.'
     where id = v_r.id and status = 'pending';

    perform public.order__audit('referral.expired', 'referral', v_r.id,
      jsonb_build_object('order_id', _order_id, 'ref', v_o.ref, 'code', v_r.code_used,
                         'referrer_id', v_r.referrer_id, 'invitee_id', v_r.invitee_id,
                         'applied_at', v_r.created_at, 'pending_expiry_days', v_expiry));
    return jsonb_build_object('applies', false, 'why', 'expired', 'referral_id', v_r.id,
                              'applied_at', v_r.created_at, 'pending_expiry_days', v_expiry);
  end if;

  -- K2: only a listed kind of order qualifies; another kind leaves it pending.
  if not (v_types ? v_o.type::text) then
    return jsonb_build_object('applies', false, 'why', 'not_a_qualifying_order_type',
                              'order_type', v_o.type::text, 'qualifying_order_types', v_types);
  end if;

  -- The FIRST delivered order of a qualifying kind. `runner_confirm_delivery`
  -- has already moved this one to `delivered` by the time this runs, so it is
  -- excluded by id rather than by status.
  if exists (select 1 from public.orders o2
              where o2.customer_id = v_o.customer_id
                and o2.status = 'delivered'
                and o2.id <> _order_id
                and v_types ? o2.type::text) then
    return jsonb_build_object('applies', false, 'why', 'not_first_delivered_order');
  end if;

  -- K3: the minimum, measured as the admin chose.
  v_measured := case v_basis when 'subtotal' then coalesce(v_o.subtotal_kobo, 0)
                             else coalesce(v_o.total_kobo, 0) end;
  if v_measured < v_min then
    return jsonb_build_object('applies', false, 'why', 'below_minimum', 'min_order_basis', v_basis,
                              'measured_kobo', v_measured, 'total_kobo', coalesce(v_o.total_kobo, 0),
                              'min_order_kobo', v_min);
  end if;

  -- Q20: what the referrer has already earned, before any write. Wrapped because
  -- nothing in this function may raise.
  begin
    if v_cap > 0 then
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

  -- K1 (owner decision 1): over the cap only the referrer's reward is withheld
  -- (or, with the K3 switch on, cut to what is left under the cap). The invited
  -- friend is paid below regardless.
  v_ref_pay := greatest(v_ref_amt, 0);
  if v_ref_pay > 0 and v_cap > 0 and v_earned + v_ref_pay > v_cap then
    if v_partial and v_earned < v_cap then
      v_ref_pay := v_cap - v_earned;
      v_reason  := 'partial_at_cap';
    else
      v_ref_pay := 0;
      v_reason  := 'over_cap';
    end if;

    perform public.order__audit('referral.over_cap', 'referral', v_r.id,
      jsonb_build_object('order_id', _order_id, 'ref', v_o.ref,
                         'code', v_r.code_used,
                         'referrer_id', v_r.referrer_id, 'invitee_id', v_r.invitee_id,
                         'earned_kobo', v_earned, 'cap_kobo', v_cap,
                         'would_have_paid_kobo', v_ref_amt,
                         'referrer_paid_kobo', v_ref_pay,
                         'invitee_paid_kobo', greatest(v_inv_amt, 0),
                         'partial_reward_at_cap', v_partial,
                         'outcome_reason', v_reason));
  end if;

  select p.display_name into v_name from public.profiles p where p.id = v_o.customer_id;

  -- A zero amount on either side writes nothing for that side: the wallet's own
  -- check constraint is `amount_kobo > 0`, and a ledger row of zero kobo is
  -- rejected by platform_ledger's `signed_kobo <> 0`. Neither is an error.
  if v_ref_pay > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after,
       related_order_id, related_referral_id, note, idempotency_key)
    values (v_r.referrer_id, 'referral_credit', '+', 'completed', v_ref_pay, 0,
            null, v_r.id,
            coalesce(v_name, 'Someone') || ' you invited placed their first order',
            'referral-referrer:' || v_r.id::text)
    on conflict (idempotency_key) do nothing;

    perform public.record_platform_ledger('referral', -v_ref_pay, null::uuid,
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
         invitee_first_order_id = _order_id,
         referrer_reward_kobo   = v_ref_pay,
         invitee_reward_kobo    = greatest(v_inv_amt, 0),
         outcome_reason         = v_reason
   where id = v_r.id;

  perform public.order__audit('referral.credited', 'referral', v_r.id,
    jsonb_build_object('order_id', _order_id, 'ref', v_o.ref,
                       'code', v_r.code_used,
                       'referrer_id', v_r.referrer_id, 'invitee_id', v_r.invitee_id,
                       'reward_referrer_kobo', v_ref_pay, 'reward_invitee_kobo', greatest(v_inv_amt, 0),
                       'referrer_reward_setting_kobo', v_ref_amt,
                       'outcome_reason', v_reason,
                       'order_total_kobo', coalesce(v_o.total_kobo, 0),
                       'min_order_basis', v_basis, 'measured_kobo', v_measured,
                       'programme_enabled_now', coalesce(v_enabled, false),
                       'referrer_earned_before_kobo', v_earned, 'cap_kobo', v_cap));

  -- The referrer is told what actually happened. "Your reward is in your
  -- wallet" only when it is.
  if v_reason is null and v_ref_pay > 0 then
    perform public.runner__notify(v_r.referrer_id, 'referral_credited',
      'Your referral paid off',
      coalesce(v_name, 'Someone') || ' you invited has had their first order delivered. Your reward is in your wallet.',
      null::uuid, jsonb_build_object('referral_id', v_r.id, 'amount_kobo', v_ref_pay), true);
  elsif v_reason = 'partial_at_cap' then
    perform public.runner__notify(v_r.referrer_id, 'referral_credited',
      'Your referral paid off',
      coalesce(v_name, 'Someone') || ' you invited has had their first order delivered. '
        || '₦' || to_char(v_ref_pay / 100.0, 'FM999,999,990.00')
        || ' is in your wallet, which brings you to the most Errand pays for referrals.',
      null::uuid, jsonb_build_object('referral_id', v_r.id, 'amount_kobo', v_ref_pay,
                                     'outcome_reason', v_reason), true);
  elsif v_reason = 'over_cap' then
    perform public.runner__notify(v_r.referrer_id, 'referral_credited',
      'Your friend is in',
      coalesce(v_name, 'Someone') || ' you invited has had their first order delivered and got their welcome bonus. '
        || 'You have already earned the most Errand pays for referrals, so this one does not add to your wallet.',
      null::uuid, jsonb_build_object('referral_id', v_r.id, 'amount_kobo', 0,
                                     'outcome_reason', v_reason), true);
  end if;

  return jsonb_build_object(
    'applies',              true,
    'referral_id',          v_r.id,
    'reward_referrer_kobo', v_ref_pay,
    'reward_invitee_kobo',  greatest(v_inv_amt, 0),
    'outcome_reason',       v_reason,
    'referrer_earned_before_kobo', v_earned,
    'cap_kobo',             v_cap
  );
end;
$function$;

revoke all on function public.settle__referral(uuid) from public, anon, authenticated;
grant execute on function public.settle__referral(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 4. customer_apply_referral_code: refuses while the programme is off
-- ----------------------------------------------------------------------------
create or replace function public.customer_apply_referral_code(_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_uid    uuid := auth.uid();
  v_code   text := upper(trim(coalesce(_code, '')));
  v_owner  uuid;
  v_name   text;
  v_id     uuid;
  v_expiry numeric;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- K2: the admin's switch. Only an explicit true runs the programme; a missing
  -- or malformed row is "off", which costs a marketing payment and nothing else.
  if not coalesce((select s.value = 'true'::jsonb from public.admin_settings s
                    where s.key = 'referral.enabled'), false) then
    raise exception 'programme_off' using errcode = 'P0001',
      hint = 'Errand is not running its invite-a-friend offer right now, so a friend''s code cannot be used.';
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

  select (s.value #>> '{}')::numeric into v_expiry from public.admin_settings s
   where s.key = 'referral.pending_expiry_days' and jsonb_typeof(s.value) = 'number';

  -- The terms the customer is being promised, all from the settings. A
  -- missing reward or minimum reads as null (not a number the admin never set).
  return jsonb_build_object(
    'referral_id',            v_id,
    'referrer_name',          coalesce(v_name, 'Your friend'),
    'reward_invitee_kobo',    (select round((s.value #>> '{}')::numeric)::bigint from public.admin_settings s
                                where s.key = 'referral.reward_invitee_kobo' and jsonb_typeof(s.value) = 'number'),
    'reward_referrer_kobo',   (select round((s.value #>> '{}')::numeric)::bigint from public.admin_settings s
                                where s.key = 'referral.reward_referrer_kobo' and jsonb_typeof(s.value) = 'number'),
    'min_order_kobo',         (select round((s.value #>> '{}')::numeric)::bigint from public.admin_settings s
                                where s.key = 'referral.min_order_kobo' and jsonb_typeof(s.value) = 'number'),
    'min_order_basis',        (select s.value #>> '{}' from public.admin_settings s
                                where s.key = 'referral.min_order_basis'),
    'qualifying_order_types', (select s.value from public.admin_settings s
                                where s.key = 'referral.qualifying_order_types'),
    'expires_at',             case when v_expiry is not null then now() + (v_expiry * interval '1 day') end
  );
end;
$function$;

revoke all on function public.customer_apply_referral_code(text) from public, anon;
grant execute on function public.customer_apply_referral_code(text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. customer_my_referral: what the invitee was actually paid
-- ----------------------------------------------------------------------------
create or replace function public.customer_my_referral()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_uid    uuid := auth.uid();
  v_row    record;
  v_expiry numeric;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select r.code_used,
         r.status,
         r.created_at,
         r.rewarded_at,
         r.invitee_reward_kobo,
         r.outcome_reason,
         split_part(coalesce(nullif(trim(p.display_name), ''), 'Your friend'), ' ', 1) as referrer_first_name
    into v_row
    from public.referrals r
    join public.profiles p on p.id = r.referrer_id
   where r.invitee_id = v_uid
   limit 1;

  if not found then
    return null;
  end if;

  select (s.value #>> '{}')::numeric into v_expiry from public.admin_settings s
   where s.key = 'referral.pending_expiry_days' and jsonb_typeof(s.value) = 'number';

  return jsonb_build_object(
    'code',                v_row.code_used,
    'status',              v_row.status,
    'referrer_first_name', v_row.referrer_first_name,
    'applied_at',          v_row.created_at,
    'rewarded_at',         v_row.rewarded_at,
    -- What actually landed in this customer's wallet, null until it settles
    -- (admin-control K1). Never today's setting.
    'reward_paid_kobo',    v_row.invitee_reward_kobo,
    'outcome_reason',      v_row.outcome_reason,
    -- When a still-pending referral lapses under referral.pending_expiry_days;
    -- null when it never does.
    'expires_at',          case when v_row.status = 'pending' and v_expiry is not null
                                then v_row.created_at + (v_expiry * interval '1 day') end
  );
end;
$function$;

revoke all on function public.customer_my_referral() from public, anon;
grant execute on function public.customer_my_referral() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. admin_referrals (defect 9)
-- ----------------------------------------------------------------------------
create or replace view public.admin_referrals
with (security_invoker = true)
as
 select r.id,
    r.referrer_id,
    rp.display_name as referrer_name,
    rp.phone as referrer_phone,
    r.invitee_id,
    ip.display_name as invitee_name,
    ip.phone as invitee_phone,
    r.code_used as code,
    r.status,
    r.invitee_first_order_id,
    fo.ref as invitee_first_order_ref,
    fo.status as invitee_first_order_status,
    fo.placed_at as invitee_first_order_at,
    fo.total_kobo as invitee_first_order_total_kobo,
        case
            when r.rewarded_at is not null and r.outcome_reason = 'over_cap' then 'over_cap'::text
            when r.rewarded_at is not null then 'paid'::text
            when r.status = 'ineligible'::referral_status and r.outcome_reason = 'expired' then 'expired'::text
            when r.status = 'ineligible'::referral_status and r.admin_note is not null then 'voided'::text
            when r.status = 'fraud_flagged'::referral_status and r.rewarded_at is null then 'withheld'::text
            when r.status = 'pending'::referral_status and lapse.expires_at is not null and lapse.expires_at <= now() then 'expired'::text
            when r.status = 'pending'::referral_status and r.invitee_first_order_id is not null then 'due'::text
            else 'pending'::text
        end as reward_status,
    -- The referrer's reward on every row: what they were paid once the referral
    -- settled (0 over the cap), what today's setting would pay before that.
        case
            when r.rewarded_at is not null then coalesce(rw.referrer_paid_kobo, 0::numeric)
            else cfg.reward_kobo::numeric
        end::bigint as reward_kobo,
    r.rewarded_at,
    r.fraud_signals as manual_flags,
    cf.computed_flags,
    ( select coalesce(array_agg(distinct f.f order by f.f), '{}'::text[]) as "coalesce"
           from unnest(r.fraud_signals || cf.computed_flags) f(f)) as flags,
    r.status = 'fraud_flagged'::referral_status or cardinality(r.fraud_signals || cf.computed_flags) > 0 as is_flagged,
    r.admin_note,
    r.flagged_by,
    r.flagged_at,
    coalesce(cnt.total, 0::bigint)::integer as referrer_referral_count,
    coalesce(cnt.within_24h, 0::bigint)::integer as referrer_referrals_24h,
    r.created_at,
    r.referrer_reward_kobo,
    r.invitee_reward_kobo,
    coalesce(rw.paid_kobo, 0::numeric)::bigint as paid_kobo,
    r.outcome_reason,
    case when r.status = 'pending'::referral_status then lapse.expires_at end as expires_at
   from referrals r
     join profiles rp on rp.id = r.referrer_id
     join profiles ip on ip.id = r.invitee_id
     left join orders fo on fo.id = r.invitee_first_order_id
     cross join lateral ( select ( select round((s.value #>> '{}'::text[])::numeric)::bigint
                   from admin_settings s
                  where s.key = 'referral.reward_referrer_kobo'::text and jsonb_typeof(s.value) = 'number') as reward_kobo) cfg
     cross join lateral ( select ( select r.created_at + (s.value #>> '{}'::text[])::numeric * interval '1 day'
                   from admin_settings s
                  where s.key = 'referral.pending_expiry_days'::text and jsonb_typeof(s.value) = 'number') as expires_at) lapse
     left join lateral ( select sum(t.amount_kobo) as paid_kobo,
            sum(t.amount_kobo) filter (where t.wallet_id = r.referrer_id) as referrer_paid_kobo
           from wallet_transactions t
          where t.related_referral_id = r.id and t.type = 'referral_credit'::tx_type and t.status = 'completed'::tx_status) rw on true
     left join lateral ( select count(*) as total,
            count(*) filter (where r2.created_at >= (r.created_at - '24:00:00'::interval) and r2.created_at <= (r.created_at + '24:00:00'::interval)) as within_24h
           from referrals r2
          where r2.referrer_id = r.referrer_id) cnt on true
     cross join lateral ( select array_remove(array[
                case
                    when rp.phone is not null and rp.phone = ip.phone then 'same_phone'::text
                    else null::text
                end,
                case
                    when rp.phone is not null and ip.phone is not null and rp.phone <> ip.phone and regexp_replace(rp.phone, '\D'::text, ''::text, 'g'::text) <> ''::text and regexp_replace(ip.phone, '\D'::text, ''::text, 'g'::text) <> ''::text and abs(regexp_replace(rp.phone, '\D'::text, ''::text, 'g'::text)::numeric - regexp_replace(ip.phone, '\D'::text, ''::text, 'g'::text)::numeric) <= 3::numeric then 'sequential_phone'::text
                    else null::text
                end,
                case
                    when cnt.within_24h > 5 then 'rapid_chain'::text
                    else null::text
                end,
                case
                    when fo.status = any (array['cancelled_by_customer'::order_status, 'cancelled_by_vendor'::order_status, 'cancelled_by_admin'::order_status, 'failed_no_runner'::order_status]) then 'invitee_cancelled_first_order'::text
                    else null::text
                end,
                case
                    when (exists ( select 1
                       from referrals r3
                      where r3.referrer_id = r.invitee_id and r3.invitee_id = r.referrer_id)) then 'circular_referral'::text
                    else null::text
                end,
                case
                    when r.invitee_first_order_id is null and r.created_at < (now() - '30 days'::interval) then 'invitee_never_ordered'::text
                    else null::text
                end], null::text) as computed_flags) cf;

comment on view public.admin_referrals is
  'Admin ledger of referrals. reward_status: pending | due | paid | over_cap (the friend was paid, the referrer was at the earnings cap and got nothing) | expired | withheld | voided. reward_kobo is the REFERRER''s reward on every row: what they were paid once settled, what today''s referral.reward_referrer_kobo would pay before that. referrer_reward_kobo / invitee_reward_kobo are what each side was paid at settlement; paid_kobo is both sides from the wallet rows.';
