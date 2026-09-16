-- A rider cannot withdraw money they owe.
-- ============================================================================
-- Fix-second build, P1. Four-sides plan live defect 3 (R-B4); money-build
-- finding "[Emeka] A rider can withdraw their whole wallet while owing Errand
-- cash"; supervisor decision 4 in `docs/fix-second-build/00-BRIEF.md`.
--
-- Measured on the live database, 2026-09-16: two riders owe Errand cash from
-- cash orders, ₦13,735 between them, and hold ₦128,668 in wallets that
-- `runner_request_payout` would let them withdraw in full. The function checked
-- speed, minimum, bank, open payouts and balance -- and not debt.
--
--   Obiora Nwankwo  owes  7,995.00  wallet  35,430.00  free  27,435.00
--   Ifeanyi Eze     owes  5,740.00  wallet  93,238.00  free  87,498.00
--
-- WHAT CHANGES
--
-- 1. `runner_request_payout` caps what leaves the wallet (the amount plus any
--    instant fee) at the FREE balance: wallet balance minus `runners.debt_kobo`,
--    never below zero. Above it the call raises `payout_exceeds_free_balance`
--    with the free amount, in kobo, as the detail. A rider with no debt sees
--    exactly the old behaviour, including `insufficient_funds`.
--
--    It is a CAP, not netting. Nothing is repaid, no wallet row and no debt row
--    and no platform_ledger row is written. Netting the debt out of the payout
--    (`runner.payout_nets_debt`, a paired wallet debit and `repayment` row) is
--    R-B4 and is not built here. The cap takes nothing a rider has earned; it
--    only stops them withdrawing money that is not theirs.
--
--    LOCKS. The wallet row is locked first, as before; then the runner row is
--    read FOR SHARE. That is the order settlement already takes them in (a
--    wallet credit locks the wallet, then the auto-apply trigger and
--    `debt__write` lock the runner), so a payout and a settlement for the same
--    rider queue behind each other rather than deadlock, and the debt read here
--    cannot be overtaken by a cash collection committing mid-request.
--
-- 2. `runner_wallet_summary`, which the payouts and wallet screens read:
--    - `available_kobo` becomes the free balance. It was a second copy of
--      `balance_kobo`, and the wallet screen draws it under the words
--      "Available to withdraw" -- which was untrue for exactly the riders this
--      defect is about. It is now the same number the RPC enforces.
--    - `debt_kobo` is appended, so the screen can say why without doing any
--      arithmetic of its own.
--    - `can_request_payout` and `payout_blocked_reason` judge the free balance
--      against the minimum. A new reason, `debt_holds_balance`, is used when the
--      wallet alone would clear the minimum but what is free after the debt
--      does not; `below_minimum` keeps its meaning.
--    Column order and types of the existing columns are unchanged
--    (`create or replace view` requires it); `security_invoker` stays on and the
--    row filter is untouched.
--
-- The edit to `runner_request_payout` is EXTRACT-AND-ASSERT: the live definition
-- is read with `pg_get_functiondef`, each anchor is asserted to occur exactly
-- once, the lines are inserted, and the result is asserted to carry them.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The RPC
-- ----------------------------------------------------------------------------

do $mig$
declare
  v_src text;
  v_new text;
  a_decl constant text := '  v_lands    text;';
  a_lock constant text := '  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_id for update;';
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_request_payout';

  if v_src is null then
    raise exception 'runner_request_payout not found';
  end if;

  if (length(v_src) - length(replace(v_src, a_decl, ''))) / length(a_decl) <> 1
     or (length(v_src) - length(replace(v_src, a_lock, ''))) / length(a_lock) <> 1
     or position('payout_exceeds_free_balance' in v_src) > 0
  then
    raise exception 'runner_request_payout does not have the two anchors this migration expects (or already has the cap); it has changed since 20260911000008 and this edit must be redone by hand';
  end if;

  v_new := replace(v_src, a_decl,
    a_decl || E'\n' ||
    '  v_debt     bigint := 0;' || E'\n' ||
    '  v_free     bigint := 0;');

  v_new := replace(v_new, a_lock,
    a_lock || E'\n' ||
    E'\n' ||
    '  -- Fix-second build P1: a rider cannot withdraw money they owe. The runner' || E'\n' ||
    '  -- row is read FOR SHARE after the wallet lock, the order settlement takes' || E'\n' ||
    '  -- them in, so a cash collection cannot commit between this read and the' || E'\n' ||
    '  -- payout. What leaves the wallet (amount plus any instant fee) must fit in' || E'\n' ||
    '  -- the free balance. A cap only: nothing is repaid and no row is written.' || E'\n' ||
    '  select greatest(coalesce(r.debt_kobo, 0), 0) into v_debt' || E'\n' ||
    '    from public.runners r where r.user_id = v_id for share;' || E'\n' ||
    '  v_debt := coalesce(v_debt, 0);' || E'\n' ||
    '  v_free := greatest(coalesce(v_balance, 0) - v_debt, 0);' || E'\n' ||
    '  if v_debt > 0 and _amount_kobo + v_fee > v_free then' || E'\n' ||
    '    raise exception ''payout_exceeds_free_balance'' using errcode = ''P0001'',' || E'\n' ||
    '      detail = v_free::text,' || E'\n' ||
    '      hint   = ''The wallet balance minus what the rider owes Errand from cash orders is the most that can be withdrawn. runner_wallet_summary.available_kobo is the same number.'';' || E'\n' ||
    '  end if;');

  if v_new = v_src
     or (length(v_new) - length(replace(v_new, 'payout_exceeds_free_balance', ''))) / length('payout_exceeds_free_balance') <> 1
     or position('for share;' in v_new) = 0
     or position('v_free     bigint := 0;' in v_new) = 0
  then
    raise exception 'runner_request_payout edit did not land as asserted';
  end if;

  execute v_new;
end
$mig$;

-- `create or replace function` keeps the existing grants; restated so a reader
-- does not have to go and find them.
revoke all on function public.runner_request_payout(bigint, uuid, text) from public, anon;
grant execute on function public.runner_request_payout(bigint, uuid, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. The summary the screens read
-- ----------------------------------------------------------------------------
-- Retyped from `pg_get_viewdef` on 2026-09-16, with only the lines marked P1
-- changed. A view has no body to extract an anchor from; the assertion block
-- below checks the result instead.

create or replace view public.runner_wallet_summary
with (security_invoker = true)
as
select r.user_id as runner_id,
    r.user_id as wallet_id,
    coalesce(w.balance_kobo, 0::bigint) as balance_kobo,
    -- P1: what can actually be withdrawn -- the balance less what is owed.
    greatest(coalesce(w.balance_kobo, 0::bigint) - greatest(coalesce(r.debt_kobo, 0::bigint), 0::bigint), 0::bigint) as available_kobo,
    coalesce(po.pending_kobo, 0::numeric)::bigint as pending_payouts_kobo,
    coalesce(po.pending_count, 0::bigint)::integer as pending_payouts_count,
    coalesce(e.today_kobo, 0::numeric)::bigint as earnings_today_kobo,
    coalesce(e.week_kobo, 0::numeric)::bigint as earnings_this_week_kobo,
    coalesce(e.prev_week_kobo, 0::numeric)::bigint as earnings_prev_week_kobo,
    coalesce(e.month_kobo, 0::numeric)::bigint as earnings_this_month_kobo,
    coalesce(e.all_time_kobo, 0::numeric)::bigint as earnings_all_time_kobo,
    coalesce(e.fees_all_time_kobo, 0::numeric)::bigint as fees_all_time_kobo,
    coalesce(e.tips_all_time_kobo, 0::numeric)::bigint as tips_all_time_kobo,
    coalesce(po.paid_kobo, 0::numeric)::bigint as paid_out_all_time_kobo,
    coalesce(po.paid_count, 0::bigint)::integer as payouts_paid_count,
    e.last_earning_at,
    po.last_payout,
    ba.default_bank_account,
    coalesce(ba.bank_accounts_count, 0::bigint)::integer as bank_accounts_count,
    coalesce(ba.verified_accounts_count, 0::bigint)::integer as verified_bank_accounts_count,
    cfg.min_payout_kobo,
    -- P1: judged on the free balance.
    greatest(coalesce(w.balance_kobo, 0::bigint) - greatest(coalesce(r.debt_kobo, 0::bigint), 0::bigint), 0::bigint) >= cfg.min_payout_kobo
      and coalesce(po.pending_count, 0::bigint) < cfg.max_open
      and coalesce(ba.verified_accounts_count, 0::bigint) > 0 as can_request_payout,
    case
        when coalesce(ba.verified_accounts_count, 0::bigint) = 0 then 'no_verified_account'::text
        when coalesce(po.pending_count, 0::bigint) >= cfg.max_open then 'payout_in_progress'::text
        when coalesce(w.balance_kobo, 0::bigint) < cfg.min_payout_kobo then 'below_minimum'::text
        -- P1: the wallet clears the minimum, what is free after the debt does not.
        when greatest(coalesce(w.balance_kobo, 0::bigint) - greatest(coalesce(r.debt_kobo, 0::bigint), 0::bigint), 0::bigint) < cfg.min_payout_kobo then 'debt_holds_balance'::text
        else null::text
    end as payout_blocked_reason,
    -- P1, appended: what the rider owes Errand, so the screen can say why.
    greatest(coalesce(r.debt_kobo, 0::bigint), 0::bigint) as debt_kobo
   from runners r
     left join wallets w on w.user_id = r.user_id
     cross join lateral ( select coalesce(( select (s.value #>> '{}'::text[])::bigint as int8
                   from admin_settings s
                  where s.key = 'payouts.min_amount_kobo'::text), 100000::bigint) as min_payout_kobo,
            coalesce(( select (s.value #>> '{}'::text[])::integer as int4
                   from admin_settings s
                  where s.key = 'payouts.max_open_per_user'::text), 1) as max_open) cfg
     left join lateral ( select sum(t.amount_kobo) filter (where (t.type = any (array['earning'::tx_type, 'tip'::tx_type])) and (t.created_at at time zone 'Africa/Lagos'::text)::date = (now() at time zone 'Africa/Lagos'::text)::date) as today_kobo,
            sum(t.amount_kobo) filter (where (t.type = any (array['earning'::tx_type, 'tip'::tx_type])) and t.created_at >= (date_trunc('week'::text, (now() at time zone 'Africa/Lagos'::text)) at time zone 'Africa/Lagos'::text)) as week_kobo,
            sum(t.amount_kobo) filter (where (t.type = any (array['earning'::tx_type, 'tip'::tx_type])) and t.created_at >= ((date_trunc('week'::text, (now() at time zone 'Africa/Lagos'::text)) - '7 days'::interval) at time zone 'Africa/Lagos'::text) and t.created_at < (date_trunc('week'::text, (now() at time zone 'Africa/Lagos'::text)) at time zone 'Africa/Lagos'::text)) as prev_week_kobo,
            sum(t.amount_kobo) filter (where (t.type = any (array['earning'::tx_type, 'tip'::tx_type])) and t.created_at >= (date_trunc('month'::text, (now() at time zone 'Africa/Lagos'::text)) at time zone 'Africa/Lagos'::text)) as month_kobo,
            sum(t.amount_kobo) filter (where t.type = any (array['earning'::tx_type, 'tip'::tx_type])) as all_time_kobo,
            sum(t.amount_kobo) filter (where t.type = 'earning'::tx_type) as fees_all_time_kobo,
            sum(t.amount_kobo) filter (where t.type = 'tip'::tx_type) as tips_all_time_kobo,
            max(t.created_at) filter (where t.type = any (array['earning'::tx_type, 'tip'::tx_type])) as last_earning_at
           from wallet_transactions t
          where t.wallet_id = r.user_id and t.direction = '+'::bpchar and t.status = 'completed'::tx_status) e on true
     left join lateral ( select sum(p.amount_kobo) filter (where p.status = any (array['pending'::payout_status, 'processing'::payout_status])) as pending_kobo,
            count(*) filter (where p.status = any (array['pending'::payout_status, 'processing'::payout_status])) as pending_count,
            sum(p.amount_kobo) filter (where p.status = 'paid'::payout_status) as paid_kobo,
            count(*) filter (where p.status = 'paid'::payout_status) as paid_count,
            ( select jsonb_build_object('id', x.id, 'amount_kobo', x.amount_kobo, 'status', x.status, 'requested_at', x.requested_at, 'paid_at', x.paid_at, 'bank_name', x.destination_bank, 'account_last4', "right"(x.destination_account_number, 4)) as jsonb_build_object
                   from payouts x
                  where x.user_id = r.user_id
                  order by x.requested_at desc
                 limit 1) as last_payout
           from payouts p
          where p.user_id = r.user_id) po on true
     left join lateral ( select ( select jsonb_build_object('id', b.id, 'bank_code', b.bank_code, 'bank_name', b.bank_name, 'account_last4', b.account_last4, 'account_name', b.account_name, 'verified', b.verified, 'is_default', b.is_default) as jsonb_build_object
                   from runner_bank_accounts b
                  where b.runner_id = r.user_id
                  order by b.is_default desc, b.verified desc, b.created_at desc
                 limit 1) as default_bank_account,
            ( select count(*) as count
                   from runner_bank_accounts b
                  where b.runner_id = r.user_id) as bank_accounts_count,
            ( select count(*) as count
                   from runner_bank_accounts b
                  where b.runner_id = r.user_id and b.verified) as verified_accounts_count) ba on true
  where r.user_id = (( select auth.uid() as uid)) or has_role(( select auth.uid() as uid), 'admin'::app_role);

comment on column public.runner_wallet_summary.available_kobo is
  'What the rider can withdraw now: wallet balance minus runners.debt_kobo, never below zero. The same number runner_request_payout enforces (payout_exceeds_free_balance). Fix-second build P1.';
comment on column public.runner_wallet_summary.debt_kobo is
  'What the rider owes Errand from cash orders (runners.debt_kobo), so a screen can say why available_kobo is below balance_kobo without doing arithmetic.';

-- ----------------------------------------------------------------------------
-- 3. Assert, inside this transaction
-- ----------------------------------------------------------------------------
-- The installed function carries the cap once and still carries every check it
-- had; the view has the new column. The behaviour -- each rider refused above
-- the free balance and admitted at it, as that rider -- is proven in
-- `scripts/qa/p1-payout-debt-cap.test.sql` and through REST in the report.

do $chk$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_request_payout';

  if position('payout_exceeds_free_balance' in v_def) = 0
     or position('insufficient_funds' in v_def) = 0
     or position('amount_below_minimum' in v_def) = 0
     or position('payout_in_progress' in v_def) = 0
     or position('instant_not_available' in v_def) = 0
     or position('bank_account_unverified' in v_def) = 0
     or position('security definer' in lower(v_def)) = 0
  then
    raise exception 'runner_request_payout lost a check or did not gain the cap';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'runner_wallet_summary' and column_name = 'debt_kobo'
  ) then
    raise exception 'runner_wallet_summary.debt_kobo was not added';
  end if;
end
$chk$;
