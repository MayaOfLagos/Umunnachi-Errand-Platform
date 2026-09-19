-- Every endpoint that moves wallet money is rate limited, in one place.
-- ============================================================================
-- Owner-answers build, R5. Owner decision D4 (question F9), in his own words:
--
--   "no maximum topup, minimum stays at 500 naira, but rate limit, just like
--    Uber, after you fund 5 times in a row within 10 minutes it throws a rate
--    limit."
--
-- SIX SETTINGS, TWO DIRECTIONS
--
--   wallet.topup_max_per_window                5      how many
--   wallet.topup_window_minutes               10      over how long
--   wallet.topup_max_amount_per_window_kobo  empty    and how much (no ceiling)
--   wallet.spend_max_per_window              empty
--   wallet.spend_window_minutes              empty
--   wallet.spend_max_amount_per_window_kobo  empty
--
-- Empty on any key turns that limit off. Empty on the window turns BOTH of that
-- direction's limits off, because a frequency with no window is not a limit.
-- Spend ships entirely off: the owner named top-ups, and refusing a customer at
-- the Pay button is a bigger thing than refusing them at Add money. The keys are
-- there, with today's behaviour as their default, for the day it is wanted.
--
-- The 500-naira minimum (`payments.min_topup_kobo`) is untouched, and there is
-- still no maximum on a single top-up. This limits the rate, not the size.
--
-- ONE ENFORCER
--
-- `wallet__rate_check(_user, _kind, _amount_kobo)`. `customer_start_topup`
-- calls it -- and therefore so does `payments-checkout`, which is the only way
-- the app reaches a top-up -- and `pay__wallet_move` calls it for a wallet
-- spend, which is the single choke point every wallet payment goes through.
-- Both call it AFTER their replay check, so retrying an attempt already made is
-- never what trips the limit.
--
-- WHAT COUNTS AS ONE TOP-UP. A `wallet_fund` payment intent created in the
-- window, whatever became of it. That is the endpoint being hit, which is what
-- a rate limit is for; an abandoned Paystack page is still a hit. A retry that
-- reuses its idempotency key is not: `customer_start_topup` replays it and
-- creates no intent, so a flaky network costs nobody their fifth attempt.
--
-- WHAT COUNTS AS ONE SPEND. A completed `spend` row on the customer's wallet.
--
-- THE REFUSAL. `wallet_rate_limited`, with the whole picture in DETAIL as JSON
-- -- limit, used, window, seconds until it frees up -- and a sentence in HINT
-- the app can show as it stands. Never a bare code.
-- ============================================================================

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('wallet.topup_window_minutes', '10'::jsonb,
   'The window the two top-up limits are measured over, in minutes. Empty turns both of them off. Ten minutes is what the owner named on 19 September 2026.',
   true, false),
  ('wallet.topup_max_per_window', '5'::jsonb,
   'How many times one customer may start a wallet top-up inside the window before they are refused. Empty means no limit on how often. Every attempt counts, including one abandoned at the payment page — that is the point of a rate limit — but a retry that reuses its idempotency key does not, because it starts no new payment. 0 stops top-ups for everybody.',
   true, false),
  ('wallet.topup_max_amount_per_window_kobo', 'null'::jsonb,
   'The most one customer may start topping up, in total, inside the window. Empty means no ceiling, which is how it ships and what the owner asked for: no maximum top-up. This is a rate, not a size limit — a single large top-up is still allowed unless this is set.',
   true, false),
  ('wallet.spend_window_minutes', 'null'::jsonb,
   'The window the two wallet-spend limits are measured over, in minutes. Empty — which is how it ships — turns both of them off, so nothing changes at checkout until an admin sets it.',
   true, false),
  ('wallet.spend_max_per_window', 'null'::jsonb,
   'How many orders one customer may pay for from their wallet inside the window. Empty means no limit, which is how it ships. Set it and a customer who hits it is refused at the Pay button, so set it high enough that a real evening of ordering does not meet it.',
   true, false),
  ('wallet.spend_max_amount_per_window_kobo', 'null'::jsonb,
   'The most one customer may spend from their wallet, in total, inside the window. Empty means no ceiling, which is how it ships.',
   true, false)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- The readers. Null is "off" everywhere: a missing row, an empty value and
-- anything that is not a number all read as no limit, and an admin's 0 is a
-- real 0 (refuse everybody).
-- ---------------------------------------------------------------------------

create or replace function public.wallet__rate_setting(_key text)
returns bigint
language sql
stable security definer
set search_path to 'public'
as $$
  select (s.value #>> '{}')::bigint
    from public.admin_settings s
   where s.key = _key and jsonb_typeof(s.value) = 'number';
$$;

comment on function public.wallet__rate_setting(text) is
  'One wallet rate-limit number, or null when the admin has left it empty — which means that limit is off.';

create or replace function public.wallet__rate_limits(_kind text)
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'kind',             _kind,
    'window_minutes',   public.wallet__rate_setting('wallet.' || _kind || '_window_minutes'),
    'max_per_window',   public.wallet__rate_setting('wallet.' || _kind || '_max_per_window'),
    'max_amount_kobo',  public.wallet__rate_setting('wallet.' || _kind || '_max_amount_per_window_kobo'));
$$;

comment on function public.wallet__rate_limits(text) is
  'The three wallet rate-limit settings for topup or spend, nulls and all. A null window turns both of that kind''s limits off.';

revoke all on function public.wallet__rate_setting(text) from public, anon, authenticated;
revoke all on function public.wallet__rate_limits(text) from public, anon, authenticated;
grant execute on function public.wallet__rate_setting(text) to service_role;
grant execute on function public.wallet__rate_limits(text) to service_role;

-- ---------------------------------------------------------------------------
-- The one enforcer.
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
               'You have started ' || v_n || ' top-ups in the last ' || v_window || ' minutes, which is the limit. Try again in '
                 || v_mins || case when v_mins = 1 then ' minute.' else ' minutes.' end
             when v_kind = 'topup' then
               'Top-ups are limited to ' || '₦' || to_char(v_max_amt / 100.0, 'FM999,999,990.00')
                 || ' every ' || v_window || ' minutes, and ' || '₦' || to_char(v_sum / 100.0, 'FM999,999,990.00')
                 || ' of that is used. Try again in ' || v_mins || case when v_mins = 1 then ' minute.' else ' minutes.' end
             when v_which = 'count' then
               'You have paid from your wallet ' || v_n || ' times in the last ' || v_window
                 || ' minutes, which is the limit. Try again in ' || v_mins
                 || case when v_mins = 1 then ' minute,' else ' minutes,' end || ' or pay by card.'
             else
               'Wallet payments are limited to ' || '₦' || to_char(v_max_amt / 100.0, 'FM999,999,990.00')
                 || ' every ' || v_window || ' minutes, and ' || '₦' || to_char(v_sum / 100.0, 'FM999,999,990.00')
                 || ' of that is used. Try again in ' || v_mins
                 || case when v_mins = 1 then ' minute,' else ' minutes,' end || ' or pay by card.'
           end;
end;
$$;

comment on function public.wallet__rate_check(uuid, text, bigint) is
  'The one place a wallet rate limit is enforced (owner answer F9, 2026-09-19). Raises wallet_rate_limited with the window, what is used and when it frees up, in JSON in DETAIL and in a sentence in HINT. Returns a jsonb saying so when the limit is off or the caller is under it. Called by customer_start_topup (and therefore by payments-checkout) and by pay__wallet_move for a wallet spend.';

revoke all on function public.wallet__rate_check(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.wallet__rate_check(uuid, text, bigint) to service_role;

-- ---------------------------------------------------------------------------
-- The two call sites. Both after their own replay check, so a retry of an
-- attempt already made is never what trips the limit.
-- ---------------------------------------------------------------------------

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

select pg_temp.oa_edit_fn('public.customer_start_topup(bigint, text)'::regprocedure,
  array[E'  v_id  := gen_random_uuid();\n'],
  array[E'  -- D4 (owner answer F9). Below the replay block on purpose: a retry that\n'
     || E'  -- reuses its key returns the first attempt above and never reaches here, so\n'
     || E'  -- a flaky network cannot spend a customer''s allowance. Ships at 5 in 10\n'
     || E'  -- minutes; raises wallet_rate_limited with the window and when it frees up.\n'
     || E'  perform public.wallet__rate_check(v_uid, ''topup'', _amount_kobo);\n'
     || E'\n'
     || E'  v_id  := gen_random_uuid();\n']);

select pg_temp.oa_edit_fn('public.pay__wallet_move(uuid, tx_type, text, bigint, text, text, uuid, uuid)'::regprocedure,
  array[E'  -- The refusal names the shortfall. "Insufficient funds" tells a customer\n'],
  array[E'  -- D4 (owner answer F9). The single choke point every wallet payment goes\n'
     || E'  -- through, checked after the replay return above. Spend limits ship empty,\n'
     || E'  -- so this looks at nothing at all until an admin sets one.\n'
     || E'  if _type = ''spend'' and _direction = ''-'' then\n'
     || E'    perform public.wallet__rate_check(_wallet_id, ''spend'', _amount_kobo);\n'
     || E'  end if;\n'
     || E'\n'
     || E'  -- The refusal names the shortfall. "Insufficient funds" tells a customer\n']);

-- ---------------------------------------------------------------------------
-- Assert the defaults and the wiring, here, rather than trusting the file.
-- ---------------------------------------------------------------------------

do $$
declare
  v_topup jsonb := public.wallet__rate_limits('topup');
  v_spend jsonb := public.wallet__rate_limits('spend');
  v_uid   uuid;
  v_res   jsonb;
begin
  if (v_topup ->> 'window_minutes')::int <> 10 or (v_topup ->> 'max_per_window')::int <> 5
     or v_topup ->> 'max_amount_kobo' is not null then
    raise exception 'the top-up limits did not ship at 5 per 10 minutes with no ceiling: %', v_topup;
  end if;
  if v_spend ->> 'window_minutes' is not null or v_spend ->> 'max_per_window' is not null
     or v_spend ->> 'max_amount_kobo' is not null then
    raise exception 'the spend limits did not ship empty: %', v_spend;
  end if;

  -- Spend is off, so the check must be a no-op for every customer alive.
  select o.customer_id into v_uid from public.orders o where o.customer_id is not null limit 1;
  v_res := public.wallet__rate_check(v_uid, 'spend', 100000);
  if (v_res ->> 'limited')::boolean or v_res ->> 'reason' <> 'off' then
    raise exception 'the spend check is not off: %', v_res;
  end if;

  if pg_get_functiondef('public.customer_start_topup(bigint, text)'::regprocedure) not like '%wallet__rate_check%' then
    raise exception 'customer_start_topup does not call the rate check';
  end if;
  if pg_get_functiondef('public.pay__wallet_move(uuid, tx_type, text, bigint, text, text, uuid, uuid)'::regprocedure) not like '%wallet__rate_check%' then
    raise exception 'pay__wallet_move does not call the rate check';
  end if;

  raise notice 'R5: topup 5 per 10 minutes, spend off, both call sites wired';
end;
$$;
