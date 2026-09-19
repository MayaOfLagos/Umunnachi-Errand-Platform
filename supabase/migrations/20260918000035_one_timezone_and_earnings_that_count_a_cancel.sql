-- Admin-control build, P9 and P10 (audit S11, DB-X1, A-X3, defect 17; and the
-- Split-Apps request "Count cancel trip pay in runner_earnings_summary").
--
-- 1. One timezone. hours.timezone has existed since the first settings
--    migration and five pricing functions read it, while eleven other functions
--    and twelve views wrote 'Africa/Lagos' into their own SQL. A business day
--    is one thing or it is nothing: move the setting and every earnings figure,
--    every "today", every daily chart moves with it. hours__timezone() is the
--    one reader; the literal stays inside it as the value the row already holds.
--
-- 2. The market-day epoch. market_day already read market.eke_epoch_date, but
--    fell back to 2026-01-01 while the row says 2026-09-09 — three days apart,
--    so deleting the row would silently rename every market day. The fallback
--    now matches the row.
--
-- 3. A rider's "Paid to you" totals count the trip pay a cancellation credits
--    them. runner_earnings_summary read delivered orders only, so a
--    `cancel-runner:<order_id>` credit was in the rider's balance and in their
--    wallet list but in none of the week / month / all-time totals. Each window
--    gains two terms, and only the first is earnings:
--      cancel_trip_kobo  — trip pay on a cancelled order, added to payout_kobo
--      reimbursed_kobo   — `cancel-errand-spend:<order_id>`, the rider's own
--                          money coming back for goods they had already bought.
--                          Reported so the wallet list and the totals can be
--                          reconciled, and deliberately NOT counted as earnings.
--    Every other figure — trips, fee_kobo, commission_kobo, tips_kobo — is
--    unchanged: they are about delivered trips and stay that way.

create or replace function pg_temp.ac_edit_fn(_fn regprocedure, _old text[], _new text[])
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
      raise exception 'ac_edit_fn %: anchor % occurs % times, expected once: %', _fn, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'ac_edit_fn %: no change', _fn; end if;
  execute v_out;
end;
$$;

create or replace function pg_temp.ac_edit_view(_view regclass, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src  text;
  v_out  text;
  v_opts text;
  i      int;
  n      int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_viewdef(_view, true), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'ac_edit_view %: anchor % occurs % times, expected once: %', _view, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'ac_edit_view %: no change', _view; end if;
  select array_to_string(c.reloptions, ', ') into v_opts from pg_class c where c.oid = _view;
  execute format('create or replace view %s%s as %s', _view,
                 case when v_opts is not null then ' with (' || v_opts || ')' else '' end, v_out);
end;
$$;

-- Replace every occurrence, not one: the timezone sweep.
create or replace function pg_temp.ac_sweep(_obj text, _kind text, _old text, _new text)
returns int
language plpgsql
as $$
declare
  v_src  text;
  v_out  text;
  v_opts text;
  n      int;
begin
  perform set_config('search_path', 'public, extensions', true);
  if _kind = 'fn' then
    v_src := replace(pg_get_functiondef(_obj::regprocedure), E'\r', '');
  else
    v_src := replace(pg_get_viewdef(_obj::regclass, true), E'\r', '');
  end if;
  n := (length(v_src) - length(replace(v_src, _old, ''))) / greatest(length(_old), 1);
  if n = 0 then raise exception 'ac_sweep %: nothing to replace', _obj; end if;
  v_out := replace(v_src, _old, _new);
  if strpos(v_out, _old) > 0 then raise exception 'ac_sweep %: % left behind', _obj, _old; end if;
  if _kind = 'fn' then
    execute v_out;
  else
    select array_to_string(c.reloptions, ', ') into v_opts from pg_class c where c.oid = _obj::regclass;
    execute format('create or replace view %s%s as %s', _obj::regclass,
                   case when v_opts is not null then ' with (' || v_opts || ')' else '' end, v_out);
  end if;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. One reader of hours.timezone.
-- ---------------------------------------------------------------------------

create or replace function public.hours__timezone()
returns text
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce(nullif(trim((select s.value #>> '{}' from public.admin_settings s
                                where s.key = 'hours.timezone')), ''), 'Africa/Lagos');
$$;

comment on function public.hours__timezone() is
  'The timezone a business day is measured in, from hours.timezone. The one reader: every function and view that used to write Africa/Lagos into its own SQL calls this, so a change to the setting moves every "today", every daily total and every chart together.';

revoke all on function public.hours__timezone() from public;
grant execute on function public.hours__timezone() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Rider earnings count a cancellation's trip pay (before the sweep, so the
--    anchors are the live text).
-- ---------------------------------------------------------------------------

select pg_temp.ac_edit_fn('public.runner_earnings_summary(uuid)'::regprocedure,
  array[
    E'  v_out   jsonb;\n',
    E'  return v_out || jsonb_build_object(\n'
  ],
  array[
    E'  v_out   jsonb;\n  v_cx    jsonb;\n',
    E'  -- Trip pay and repayments a cancellation credited, by window\n'
    || E'  -- (admin-control P10). Keyed wallet rows, so they are exactly the credits\n'
    || E'  -- order__cancel_pay_shares and admin_cancel_order wrote and nothing else.\n'
    || E'  with c as (\n'
    || E'    select wt.created_at,\n'
    || E'           case when wt.idempotency_key like ''cancel-runner:%'' then ''trip'' else ''spend'' end as kind,\n'
    || E'           wt.amount_kobo\n'
    || E'      from public.wallet_transactions wt\n'
    || E'     where wt.wallet_id = v_id\n'
    || E'       and wt.type = ''earning''\n'
    || E'       and wt.status = ''completed''\n'
    || E'       and (wt.idempotency_key like ''cancel-runner:%''\n'
    || E'            or wt.idempotency_key like ''cancel-errand-spend:%'')\n'
    || E'  ), cw as (\n'
    || E'    select ''today''::text as win, * from c where created_at >= v_day\n'
    || E'    union all select ''week'',      * from c where created_at >= v_week\n'
    || E'    union all select ''prev_week'', * from c where created_at >= v_pweek and created_at < v_week\n'
    || E'    union all select ''month'',     * from c where created_at >= v_month\n'
    || E'    union all select ''all_time'',  * from c\n'
    || E'  )\n'
    || E'  select jsonb_object_agg(g.win, g.obj) into v_cx\n'
    || E'    from (\n'
    || E'      select cw.win,\n'
    || E'             jsonb_build_object(\n'
    || E'               ''trip'',  coalesce(sum(cw.amount_kobo) filter (where cw.kind = ''trip''), 0),\n'
    || E'               ''spend'', coalesce(sum(cw.amount_kobo) filter (where cw.kind = ''spend''), 0)) as obj\n'
    || E'        from cw group by cw.win\n'
    || E'    ) g;\n'
    || E'  v_cx := coalesce(v_cx, ''{}''::jsonb);\n'
    || E'\n'
    || E'  -- Trip pay is earnings and joins payout_kobo. A repayment for goods the\n'
    || E'  -- rider had already bought is their own money coming back, so it is\n'
    || E'  -- reported beside the totals and never added to them.\n'
    || E'  select jsonb_object_agg(e.k, e.v || jsonb_build_object(\n'
    || E'           ''cancel_trip_kobo'', coalesce((v_cx -> e.k ->> ''trip'')::bigint, 0),\n'
    || E'           ''reimbursed_kobo'',  coalesce((v_cx -> e.k ->> ''spend'')::bigint, 0),\n'
    || E'           ''payout_kobo'',      coalesce((e.v ->> ''payout_kobo'')::bigint, 0)\n'
    || E'                                 + coalesce((v_cx -> e.k ->> ''trip'')::bigint, 0)))\n'
    || E'    into v_out\n'
    || E'    from jsonb_each(v_out) as e(k, v);\n'
    || E'\n'
    || E'  return v_out || jsonb_build_object(\n'
  ]);

-- The same money, in the rider's wallet card. runner_wallet_summary sums every
-- `earning` row, so the errand repayment was already counted as earnings there
-- — today, this week, this month and "fees all time". On the delivery path the
-- identical money is an `adjustment` and is reported as errand_reimbursed_kobo,
-- precisely because a repaid outlay is not pay (DB-1's finding). The repayment
-- now leaves every earnings figure and is reported on its own.
select pg_temp.ac_edit_view('public.runner_wallet_summary'::regclass,
  array[
    E'          WHERE t.wallet_id = r.user_id AND t.direction = ''+''::bpchar AND t.status = ''completed''::tx_status) e ON true\n',
    E'    GREATEST(COALESCE(r.debt_kobo, 0::bigint), 0::bigint) AS debt_kobo\n'
  ],
  array[
    E'          WHERE t.wallet_id = r.user_id AND t.direction = ''+''::bpchar AND t.status = ''completed''::tx_status\n'
    || E'            AND COALESCE(t.idempotency_key, ''''::text) !~~ ''cancel-errand-spend:%''::text) e ON true\n'
    || E'     LEFT JOIN LATERAL ( SELECT sum(t.amount_kobo) AS reimbursed_kobo\n'
    || E'           FROM wallet_transactions t\n'
    || E'          WHERE t.wallet_id = r.user_id AND t.direction = ''+''::bpchar AND t.status = ''completed''::tx_status\n'
    || E'            AND COALESCE(t.idempotency_key, ''''::text) ~~ ''cancel-errand-spend:%''::text) re ON true\n',
    E'    GREATEST(COALESCE(r.debt_kobo, 0::bigint), 0::bigint) AS debt_kobo,\n'
    || E'    COALESCE(re.reimbursed_kobo, 0::numeric)::bigint AS errand_reimbursed_all_time_kobo\n'
  ]);

comment on view public.runner_wallet_summary is
  'A rider''s wallet: balance, what is payable, and what they have earned. Earnings count trip fees and tips, including the trip pay a cancellation credits; they never count a repayment of money the rider fronted on an errand, which is reported as errand_reimbursed_all_time_kobo.';

-- ---------------------------------------------------------------------------
-- 2. The market-day epoch fallback matches the row.
-- ---------------------------------------------------------------------------

select pg_temp.ac_edit_fn('public.market_day(date)'::regprocedure,
  array[E'                   date ''2026-01-01'')) % 4) + 4) % 4) + 1\n'],
  array[E'                   -- The same date as the seeded market.eke_epoch_date row: a\n'
     || E'                   -- fallback three days out would rename every market day.\n'
     || E'                   date ''2026-09-09'')) % 4) + 4) % 4) + 1\n']);

-- ---------------------------------------------------------------------------
-- 1 (continued). The sweep.
-- ---------------------------------------------------------------------------

do $sweep$
declare
  r      record;
  v_n    int;
  v_tot  int := 0;
begin
  for r in
    select 'fn' as kind, (p.oid::regprocedure)::text as obj
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and pg_get_functiondef(p.oid) like '%Africa/Lagos%'
       and pg_get_functiondef(p.oid) not like '%hours.timezone%'
       and p.proname <> 'hours__timezone'
    union all
    select 'view', (c.oid::regclass)::text
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('v', 'm')
       and pg_get_viewdef(c.oid, true) like '%Africa/Lagos%'
  loop
    v_n := pg_temp.ac_sweep(r.obj, r.kind, '''Africa/Lagos''', 'public.hours__timezone()');
    v_tot := v_tot + v_n;
    raise notice 'timezone: % % (% occurrence(s))', r.kind, r.obj, v_n;
  end loop;
  raise notice 'timezone sweep: % occurrences', v_tot;

  -- Nothing but the one reader may hold the literal now.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname <> 'hours__timezone'
       and pg_get_functiondef(p.oid) like '%Africa/Lagos%'
       and pg_get_functiondef(p.oid) not like '%hours.timezone%')
  then
    raise exception 'a function still hard-codes Africa/Lagos';
  end if;
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('v', 'm')
       and pg_get_viewdef(c.oid, true) like '%Africa/Lagos%')
  then
    raise exception 'a view still hard-codes Africa/Lagos';
  end if;
end
$sweep$;

update public.admin_settings
   set description = 'The timezone every business day is measured in: what "today" means on a dashboard, when a week starts, which day an earning belongs to, and when night pricing begins. One setting, read by every function and view through hours__timezone().'
 where key = 'hours.timezone';
