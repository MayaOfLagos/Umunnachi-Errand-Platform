-- What the customer is told is what the customer got.
-- ============================================================================
-- Owner-answers build, Refunds, the last mile of R1 and a copy fix on R5.
--
-- 1. THREE MESSAGES QUOTED THE GROSS REFUND.
--
-- `order__fail_no_runner`, `admin_cancel_order` and `admin_resolve_dispute`
-- each push a notification saying "₦X is back in your Errand wallet", and X was
-- the figure the split calculated. Since 20260919000021 the wallet receives
-- that figure LESS `refunds.deduction_kobo`, so the moment an admin sets a
-- deduction those three sentences would have been wrong -- by exactly the fee,
-- to exactly the person paying it. At 0 they are unchanged, which is precisely
-- why this had to be fixed before anyone set one rather than after.
--
-- They now quote what landed, and name the fee when there was one. `vendor_*`
-- and the auto-decline are untouched: they pass `'deduct', false`, so their
-- gross and their credit are the same number.
--
-- 2. THE RATE-LIMIT SENTENCE SAID "in the last 1 minutes".
--
-- `wallet__rate_check` built its HINT with `' minutes'` after a number that can
-- be 1. Rewritten as "inside a 10-minute window", which reads correctly at
-- every value. Only the wording changes; the refusal, the DETAIL payload and
-- every number in it are identical.
-- ============================================================================

create or replace function public.refund__credit_for(_gross_kobo bigint, _extra jsonb default '{}'::jsonb)
returns bigint
language sql
stable security definer
set search_path to 'public'
as $$
  select greatest(coalesce(_gross_kobo, 0), 0) - public.refund__deduction_for(_gross_kobo, _extra);
$$;

comment on function public.refund__credit_for(bigint, jsonb) is
  'What a refund of this size actually puts in the customer''s wallet, after refunds.deduction_kobo. The number any message to the customer must quote.';

revoke all on function public.refund__credit_for(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.refund__credit_for(bigint, jsonb) to service_role;

create or replace function pg_temp.oa_edit_fn(_fn regprocedure, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src text;
  v_out text;
  i     int;
  n     int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_functiondef(_fn), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'oa_edit_fn %: anchor % occurs % times, expected once: %', _fn, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'oa_edit_fn %: no change', _fn; end if;
  execute v_out;
end;
$$;

-- 1a. Failed dispatch. v_money is used in one sentence, built once.
select pg_temp.oa_edit_fn('public.order__fail_no_runner(uuid, jsonb)'::regprocedure,
  array[E'  v_money := ''₦'' || to_char(v_refund / 100.0, ''FM999,999,990.00'');\n'],
  array[E'  -- D1: what LANDED, not what the split calculated. The two differ by\n'
     || E'  -- refunds.deduction_kobo, which is 0 until an admin sets it.\n'
     || E'  v_money := ''₦'' || to_char(public.refund__credit_for(v_refund) / 100.0, ''FM999,999,990.00'')\n'
     || E'          || case when public.refund__deduction_for(v_refund) > 0\n'
     || E'                  then '' (after a ₦'' || to_char(public.refund__deduction_for(v_refund) / 100.0, ''FM999,999,990.00'') || '' fee)''\n'
     || E'                  else '''' end;\n']);

-- 1b. An admin cancel.
select pg_temp.oa_edit_fn('public.admin_cancel_order(uuid, text, integer)'::regprocedure,
  array[E'              then '' '' || ''₦'' || to_char(v_refund_kobo / 100.0, ''FM999,999,990.00'') || '' is back in your Errand wallet.''\n'],
  array[E'              -- D1: what landed, and the fee by name when one was kept.\n'
     || E'              then '' '' || ''₦'' || to_char(public.refund__credit_for(v_refund_kobo) / 100.0, ''FM999,999,990.00'') || '' is back in your Errand wallet.''\n'
     || E'                   || case when public.refund__deduction_for(v_refund_kobo) > 0\n'
     || E'                           then '' A ₦'' || to_char(public.refund__deduction_for(v_refund_kobo) / 100.0, ''FM999,999,990.00'') || '' fee was kept.''\n'
     || E'                           else '''' end\n']);

-- 1c. A dispute resolved as cancelled.
select pg_temp.oa_edit_fn('public.admin_resolve_dispute(uuid, text, text, bigint)'::regprocedure,
  array[E'                then '' '' || ''₦'' || to_char(v_refund / 100.0, ''FM999,999,990.00'') || '' is back in your Errand wallet.''\n'],
  array[E'                -- D1: what landed, and the fee by name when one was kept.\n'
     || E'                then '' '' || ''₦'' || to_char(public.refund__credit_for(v_refund) / 100.0, ''FM999,999,990.00'') || '' is back in your Errand wallet.''\n'
     || E'                     || case when public.refund__deduction_for(v_refund) > 0\n'
     || E'                             then '' A ₦'' || to_char(public.refund__deduction_for(v_refund) / 100.0, ''FM999,999,990.00'') || '' fee was kept.''\n'
     || E'                             else '''' end\n']);

-- ---------------------------------------------------------------------------
-- 2. The rate-limit sentence. Same refusal, same numbers, English that works
--    at a window of one minute as well as at ten.
-- ---------------------------------------------------------------------------

create or replace function public.wallet__rate_check(_user uuid, _kind text, _amount_kobo bigint default 0)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_kind    text := lower(trim(coalesce(_kind, '')));
  v_window  bigint;
  v_max_n   bigint;
  v_max_amt bigint;
  v_since   timestamptz;
  v_oldest  timestamptz;
  v_n       bigint := 0;
  v_sum     bigint := 0;
  v_amount  bigint := greatest(coalesce(_amount_kobo, 0), 0);
  v_free    timestamptz;
  v_secs    bigint;
  v_mins    bigint;
  v_in      text;   -- "in 4 minutes", already pluralised
  v_win     text;   -- "a 10-minute window", correct at 1 as well
  v_which   text;
begin
  if v_kind not in ('topup', 'spend') then
    raise exception 'wallet_rate_kind_invalid' using errcode = 'P0001',
      detail = coalesce(_kind, 'null'),
      hint = 'The two kinds of wallet money movement are topup (in) and spend (out).';
  end if;
  if _user is null then
    return jsonb_build_object('kind', v_kind, 'limited', false, 'reason', 'no_user');
  end if;

  v_window  := public.wallet__rate_setting('wallet.' || v_kind || '_window_minutes');
  v_max_n   := public.wallet__rate_setting('wallet.' || v_kind || '_max_per_window');
  v_max_amt := public.wallet__rate_setting('wallet.' || v_kind || '_max_amount_per_window_kobo');

  -- Off. No window, or a window with neither limit set, is not a limit.
  if v_window is null or v_window <= 0 or (v_max_n is null and v_max_amt is null) then
    return jsonb_build_object('kind', v_kind, 'limited', false, 'reason', 'off',
                              'window_minutes', v_window, 'max_per_window', v_max_n,
                              'max_amount_kobo', v_max_amt);
  end if;

  v_since := now() - make_interval(mins => v_window::int);

  if v_kind = 'topup' then
    select count(*), coalesce(sum(pi.amount_minor), 0), min(pi.created_at)
      into v_n, v_sum, v_oldest
      from public.payment_intents pi
     where pi.user_id = _user
       and pi.purpose = 'wallet_fund'
       and pi.created_at >= v_since;
  else
    select count(*), coalesce(sum(t.amount_kobo), 0), min(t.created_at)
      into v_n, v_sum, v_oldest
      from public.wallet_transactions t
     where t.wallet_id = _user
       and t.type = 'spend'
       and t.direction = '-'
       and t.status = 'completed'
       and t.created_at >= v_since;
  end if;

  v_which := case
               when v_max_n is not null and v_n >= v_max_n then 'count'
               when v_max_amt is not null and v_sum + v_amount > v_max_amt then 'amount'
               else null
             end;

  if v_which is null then
    return jsonb_build_object('kind', v_kind, 'limited', false, 'reason', 'under',
                              'window_minutes', v_window, 'max_per_window', v_max_n,
                              'max_amount_kobo', v_max_amt, 'used_count', v_n, 'used_kobo', v_sum);
  end if;

  -- When it frees up: the oldest attempt inside the window leaves it then. With
  -- no attempt to age out (a ceiling of 0, or a limit just lowered), the whole
  -- window has to pass.
  v_free := coalesce(v_oldest, now()) + make_interval(mins => v_window::int);
  v_secs := greatest(0, ceil(extract(epoch from (v_free - now())))::bigint);
  v_mins := greatest(1, ceil(v_secs / 60.0)::bigint);
  v_in   := 'Try again in ' || v_mins || case when v_mins = 1 then ' minute' else ' minutes' end;
  v_win  := 'a ' || v_window || '-minute window';

  raise exception 'wallet_rate_limited' using errcode = 'P0001',
    detail = jsonb_build_object(
               'kind',             v_kind,
               'limit',            v_which,
               'window_minutes',   v_window,
               'max_per_window',   v_max_n,
               'max_amount_kobo',  v_max_amt,
               'used_count',       v_n,
               'used_kobo',        v_sum,
               'asked_kobo',       v_amount,
               'retry_after_seconds', v_secs,
               'retry_at',         to_char(v_free at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text,
    hint = case
             when v_kind = 'topup' and v_which = 'count' then
               'You have started ' || v_n || ' top-ups inside ' || v_win || ', which is the limit. ' || v_in || '.'
             when v_kind = 'topup' then
               'Top-ups are limited to ' || '₦' || to_char(v_max_amt / 100.0, 'FM999,999,990.00')
                 || ' in ' || v_win || ', and ' || '₦' || to_char(v_sum / 100.0, 'FM999,999,990.00')
                 || ' of that is used. ' || v_in || '.'
             when v_which = 'count' then
               'You have paid from your wallet ' || v_n || ' times inside ' || v_win
                 || ', which is the limit. ' || v_in || ', or pay by card.'
             else
               'Wallet payments are limited to ' || '₦' || to_char(v_max_amt / 100.0, 'FM999,999,990.00')
                 || ' in ' || v_win || ', and ' || '₦' || to_char(v_sum / 100.0, 'FM999,999,990.00')
                 || ' of that is used. ' || v_in || ', or pay by card.'
           end;
end;
$$;

comment on function public.wallet__rate_check(uuid, text, bigint) is
  'The one place a wallet rate limit is enforced (owner answer F9, 2026-09-19). Raises wallet_rate_limited with the window, what is used and when it frees up, in JSON in DETAIL and in a sentence in HINT. Returns a jsonb saying so when the limit is off or the caller is under it. Called by customer_start_topup (and therefore by payments-checkout) and by pay__wallet_move for a wallet spend.';

revoke all on function public.wallet__rate_check(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.wallet__rate_check(uuid, text, bigint) to service_role;

-- ---------------------------------------------------------------------------
-- Assert all four, here.
-- ---------------------------------------------------------------------------

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.order__fail_no_runner(uuid, jsonb)',
    'public.admin_cancel_order(uuid, text, integer)',
    'public.admin_resolve_dispute(uuid, text, text, bigint)'
  ] loop
    if pg_get_functiondef(v_fn::regprocedure) not like '%refund__credit_for%' then
      raise exception '% still quotes the gross refund to the customer', v_fn;
    end if;
  end loop;

  if pg_get_functiondef('public.wallet__rate_check(uuid, text, bigint)'::regprocedure) like '%minutes, which is the limit%' then
    raise exception 'wallet__rate_check can still say "in the last 1 minutes"';
  end if;

  if public.refund__credit_for(100000) <> 100000 then
    raise exception 'a 1,000 naira refund would credit % today', public.refund__credit_for(100000);
  end if;

  raise notice 'R1/R5: the three messages quote what landed, and the rate-limit sentence reads at any window';
end;
$$;
