-- P1 (fix-second build): a rider cannot withdraw money they owe.
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260916000020_payout_leaves_what_is_owed.sql \
--     scripts/qa/p1-payout-debt-cap.test.sql
--
--   node scripts/qa/migration-dry-run.mjs scripts/qa/p1-payout-debt-cap.test.sql   # once applied
--
-- Writes a payout and rolls it back. Never run outside `migration-dry-run.mjs`,
-- which supplies the `begin`, the `rollback` and `qa.dry_run`.
--
-- Every call is made AS THE RIDER: `set local role authenticated` with the
-- rider's uid in `request.jwt.claims`, because `runner__resolve()` reads the JWT
-- and a superuser call proves nothing about who may withdraw what. Each rider
-- currently in debt is checked: refused one kobo above the free balance, refused
-- well above it, admitted at exactly the free balance (when that clears the
-- minimum), and the view reports the same free number the refusal carries.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

create temp table p1_results (rider text, check_name text, ok boolean, detail text) on commit drop;
grant all on p1_results to authenticated;

do $t$
declare
  rec        record;
  v_bank     uuid;
  v_free     bigint;
  v_balance  bigint;
  v_min      bigint := coalesce((select (s.value #>> '{}')::bigint from public.admin_settings s where s.key = 'payouts.min_amount_kobo'), 100000);
  v_view     record;
  v_state    text;
  v_detail   text;
  v_msg      text;
  v_row      jsonb;
  v_after    bigint;
  v_debt_after bigint;
begin
  for rec in
    select r.user_id, p.display_name, r.debt_kobo, coalesce(w.balance_kobo, 0) as balance_kobo
    from public.runners r
    join public.profiles p on p.id = r.user_id
    left join public.wallets w on w.user_id = r.user_id
    where r.debt_kobo > 0
    order by r.debt_kobo desc
  loop
    select b.id into v_bank from public.runner_bank_accounts b
     where b.runner_id = rec.user_id and b.verified
     order by b.is_default desc limit 1;
    v_free := greatest(rec.balance_kobo - rec.debt_kobo, 0);

    perform set_config('request.jwt.claims',
      json_build_object('sub', rec.user_id, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- the view, as the rider
    select available_kobo, balance_kobo, debt_kobo, can_request_payout, payout_blocked_reason
      into v_view
      from public.runner_wallet_summary where runner_id = rec.user_id;
    insert into p1_results values (rec.display_name, 'view available = balance - debt',
      v_view.available_kobo = v_free and v_view.debt_kobo = rec.debt_kobo and v_view.balance_kobo = rec.balance_kobo,
      format('available %s balance %s debt %s', v_view.available_kobo, v_view.balance_kobo, v_view.debt_kobo));

    -- one kobo above the free balance: refused, with the free amount
    begin
      perform public.runner_request_payout(v_free + 1, v_bank, 'standard');
      insert into p1_results values (rec.display_name, 'free + 1 refused', false, 'was admitted');
    exception when others then
      get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
      insert into p1_results values (rec.display_name, 'free + 1 refused',
        v_msg = 'payout_exceeds_free_balance' and v_detail = v_free::text, v_msg || ' / ' || coalesce(v_detail, ''));
    end;

    -- the whole wallet: refused the same way
    begin
      perform public.runner_request_payout(rec.balance_kobo, v_bank, 'standard');
      insert into p1_results values (rec.display_name, 'whole wallet refused', false, 'was admitted');
    exception when others then
      get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
      insert into p1_results values (rec.display_name, 'whole wallet refused',
        v_msg = 'payout_exceeds_free_balance' and v_detail = v_free::text, v_msg || ' / ' || coalesce(v_detail, ''));
    end;

    -- exactly the free balance: admitted, leaves the debt covered
    if v_free >= v_min and v_bank is not null then
      begin
        v_row := public.runner_request_payout(v_free, v_bank, 'standard');
        reset role;
        select w.balance_kobo into v_after from public.wallets w where w.user_id = rec.user_id;
        select r.debt_kobo into v_debt_after from public.runners r where r.user_id = rec.user_id;
        insert into p1_results values (rec.display_name, 'exactly free admitted',
          (v_row ->> 'amount_kobo')::bigint = v_free and v_after = rec.debt_kobo and v_debt_after = rec.debt_kobo,
          format('paid %s, wallet after %s, debt after %s', v_row ->> 'amount_kobo', v_after, v_debt_after));
      exception when others then
        reset role;
        get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
        insert into p1_results values (rec.display_name, 'exactly free admitted', false, v_msg || ' / ' || coalesce(v_detail, ''));
      end;
    else
      reset role;
      insert into p1_results values (rec.display_name, 'exactly free admitted', true,
        format('skipped: free %s below minimum %s', v_free, v_min));
    end if;
  end loop;

  -- a rider with no debt is not touched by the cap: whole wallet still admitted
  select r.user_id, p.display_name, coalesce(w.balance_kobo, 0) as balance_kobo
    into rec
    from public.runners r
    join public.profiles p on p.id = r.user_id
    join public.wallets w on w.user_id = r.user_id
   where r.debt_kobo = 0 and r.suspended_at is null
     and coalesce(w.balance_kobo, 0) >= v_min
     and exists (select 1 from public.runner_bank_accounts b where b.runner_id = r.user_id and b.verified)
     and not exists (select 1 from public.payouts x where x.user_id = r.user_id and x.status in ('pending', 'processing'))
   order by w.balance_kobo desc limit 1;
  if rec.user_id is not null then
    -- The view's new blocked reason. No live rider is in this state (both
    -- indebted riders are free well above the minimum), so a debt is set on a
    -- debt-free rider INSIDE a sub-block that raises to undo itself, leaving the
    -- free balance one kobo under the minimum. The harness rolls back anyway.
    begin
      update public.runners set debt_kobo = rec.balance_kobo - (v_min - 1) where user_id = rec.user_id;
      perform set_config('request.jwt.claims',
        json_build_object('sub', rec.user_id, 'role', 'authenticated')::text, true);
      set local role authenticated;
      select available_kobo, balance_kobo, debt_kobo, can_request_payout, payout_blocked_reason
        into v_view
        from public.runner_wallet_summary where runner_id = rec.user_id;
      reset role;
      -- Carried out of the sub-block in the exception's own text: the raise
      -- that undoes the fixture also undoes anything inserted inside it.
      raise exception 'p1_undo_fixture|%|%',
        (v_view.available_kobo = v_min - 1 and v_view.can_request_payout = false
          and v_view.payout_blocked_reason = 'debt_holds_balance'),
        format('available %s balance %s debt %s can_request %s reason %s', v_view.available_kobo,
               v_view.balance_kobo, v_view.debt_kobo, v_view.can_request_payout, v_view.payout_blocked_reason);
    exception when others then
      reset role;
      insert into p1_results values (rec.display_name, 'debt leaves under the minimum: debt_holds_balance',
        sqlerrm like 'p1_undo_fixture|t|%', sqlerrm);
    end;

    select b.id into v_bank from public.runner_bank_accounts b
     where b.runner_id = rec.user_id and b.verified order by b.is_default desc limit 1;
    perform set_config('request.jwt.claims',
      json_build_object('sub', rec.user_id, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      v_row := public.runner_request_payout(rec.balance_kobo, v_bank, 'standard');
      insert into p1_results values (rec.display_name, 'no debt: whole wallet admitted',
        (v_row ->> 'amount_kobo')::bigint = rec.balance_kobo, format('paid %s', v_row ->> 'amount_kobo'));
    exception when others then
      get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
      insert into p1_results values (rec.display_name, 'no debt: whole wallet admitted', false, v_msg || ' / ' || coalesce(v_detail, ''));
    end;
    reset role;
  end if;
end
$t$;

select rider, check_name, ok, detail from p1_results order by rider, check_name;
