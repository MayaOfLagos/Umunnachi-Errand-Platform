-- Cash on delivery and the runner debt ledger — the whole slice, end to end
-- ============================================================================
-- Everything in docs/money-build/reports/emeka.md, runnable against the hosted
-- database. It creates two orders, settles them through the REAL
-- runner_confirm_delivery while impersonating the rider, repays, writes off,
-- and rolls the lot back. Nothing is left behind, including the cash switch.
--
--   node scripts/qa/migration-dry-run.mjs scripts/qa/cash-and-debt.test.sql
--
-- Before 20260911000005 is applied, prepend the migration itself:
--
--   node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000005_cash_and_debt.sql \
--       scripts/qa/cash-and-debt.test.sql
--
-- Only the last statement's rows come back, so everything lands in one jsonb
-- document at the end. Part 1 is the money (a cash settlement with all four
-- ledgers and the invariant), part 2 is auto-apply, part 3 repayment, part 4
-- the ceiling, part 5 the guards, grants and idempotency.
--
-- Impersonation: auth.uid() reads request.jwt.claims, so set_config with
-- is_local = true makes the rest of the transaction run as that rider — the
-- same code path the app takes, with the same RLS and the same auth.uid()
-- inside settlement. Setting it back to '' restores the migration context.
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

begin;

create temp table _q(ord int, name text, note text, result jsonb);

-- ----------------------------------------------------------------------------
-- Fixtures: a real vendor on 10% commission, one of its customers, and the
-- rider with the most delivered trips (so their wallet can absorb the reversal
-- a cash settlement makes).
-- ----------------------------------------------------------------------------
create temp table _fx as
select
  v.id                                                      as vendor_id,
  v.owner_id                                                as vendor_owner,
  coalesce(v.commission_pct, 10.0)                          as commission_pct,
  v.location                                                as pickup,
  ST_Project(v.location, 1200, radians(90))::geography      as dropoff,
  (select o.customer_id from public.orders o where o.vendor_id = v.id order by o.placed_at desc limit 1) as customer_id,
  (select x.runner_id
     from (select o2.runner_id, count(*) n
             from public.orders o2
            where o2.status = 'delivered' and o2.runner_id is not null
            group by o2.runner_id) x
     join public.wallets w on w.user_id = x.runner_id
     join public.runners r on r.user_id = x.runner_id
    where r.suspended_at is null and w.balance_kobo >= 300000
    order by w.balance_kobo desc, x.runner_id
    limit 1)                                                as runner_id,
  (select ur.user_id from public.user_roles ur where ur.role = 'admin' order by ur.user_id limit 1) as admin_id
from public.vendors v
where coalesce(v.commission_pct, 10.0) = 10.0
order by v.name
limit 1;

-- Cash has to be on to create a cash order at all — that is the trigger doing
-- its job. It goes back off in part 5.
update public.admin_settings set value = 'true'::jsonb where key = 'runner.cash_enabled';
update public.runners set cash_eligible = true where user_id = (select runner_id from _fx);

insert into _q
select 0, 'fixture', 'the vendor, customer and rider this run used',
  jsonb_build_object('vendor_id', f.vendor_id, 'commission_pct', f.commission_pct,
                     'customer_id', f.customer_id, 'runner_id', f.runner_id,
                     'runner_wallet_before_kobo', (select w.balance_kobo from public.wallets w where w.user_id = f.runner_id),
                     'runner_debt_before_kobo', (select r.debt_kobo from public.runners r where r.user_id = f.runner_id),
                     'vendor_wallet_before_kobo', (select w.balance_kobo from public.wallets w where w.user_id = f.vendor_owner))
from _fx f;

-- ==========================  part 1: the money  ==========================
-- The order from 01-DESIGN.md §1, to the kobo: ₦11,000 basket, ₦810 delivery,
-- ₦275 service fee, ₦12,085 total. Paid in cash.

create temp table _o as
with ins as (
  insert into public.orders
    (type, status, customer_id, vendor_id, runner_id, pickup_location, dropoff_location,
     dropoff_address_line1, distance_meters, subtotal_kobo, delivery_fee_kobo, runner_fee_kobo,
     service_fee_kobo, tip_kobo, total_kobo, payment_method, placed_at, accepted_at, picked_up_at)
  select 'vendor_order', 'picked_up', f.customer_id, f.vendor_id, f.runner_id, f.pickup, f.dropoff,
         'QA cash test — Umuchu road', 1200, 1100000, 81000, 81000, 27500, 0, 1208500, 'cash',
         now() - interval '40 minutes', now() - interval '30 minutes', now() - interval '12 minutes'
  from _fx f
  returning id, ref
)
select id as cash_order_id, ref as cash_ref from ins;

-- Settle it exactly as the rider's phone would.
select set_config('request.jwt.claims',
  jsonb_build_object('sub', (select runner_id from _fx), 'role', 'authenticated')::text, true);

insert into _q
select 1, 'cash settlement', 'runner_confirm_delivery on a ₦12,085 cash order, as the rider',
  public.runner_confirm_delivery(o.cash_order_id, null, (select runner_id from _fx)::text || '/qa-cash-proof.jpg')
from _o o;

insert into _q
select 2, 'the four ledgers', 'what each ledger holds for that order afterwards',
  jsonb_build_object(
    'vendor_wallet', (select jsonb_agg(jsonb_build_object('type', wt.type, 'dir', wt.direction, 'kobo', wt.amount_kobo, 'note', wt.note))
                        from public.wallet_transactions wt
                       where wt.related_order_id = o.cash_order_id and wt.wallet_id = (select vendor_owner from _fx)),
    'runner_wallet', (select jsonb_agg(jsonb_build_object('type', wt.type, 'dir', wt.direction, 'kobo', wt.amount_kobo, 'note', wt.note) order by wt.created_at)
                        from public.wallet_transactions wt
                       where wt.related_order_id = o.cash_order_id and wt.wallet_id = (select runner_id from _fx)),
    'platform_ledger', (select jsonb_agg(jsonb_build_object('source', pl.source, 'kobo', pl.signed_kobo, 'note', pl.note) order by pl.source)
                        from public.platform_ledger pl where pl.related_order_id = o.cash_order_id),
    'runner_debt_ledger', (select jsonb_agg(jsonb_build_object('reason', d.reason, 'kobo', d.signed_kobo, 'balance_after', d.balance_after, 'note', d.note) order by d.created_at)
                        from public.runner_debt_ledger d where d.related_order_id = o.cash_order_id),
    'runner_wallet_balance_kobo', (select w.balance_kobo from public.wallets w where w.user_id = (select runner_id from _fx)),
    'runner_debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = (select runner_id from _fx)))
from _o o;

insert into _q
select 3, 'order_settlement_check', 'the invariant, on the cash order',
  public.order_settlement_check(o.cash_order_id)
from _o o;

-- Second run: a retry must be a no-op, not a second payment.
do $$
declare
  v_order uuid := (select cash_order_id from _o);
  v_run   uuid := (select runner_id from _fx);
  v_before jsonb;
  v_after  jsonb;
  v_err   text;
begin
  select jsonb_build_object(
    'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
    'wallet_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run),
    'wallet_rows', (select count(*) from public.wallet_transactions t where t.related_order_id = v_order),
    'debt_rows', (select count(*) from public.runner_debt_ledger d where d.related_order_id = v_order),
    'platform_rows', (select count(*) from public.platform_ledger p where p.related_order_id = v_order))
  into v_before;

  begin
    perform public.runner_confirm_delivery(v_order, null, v_run::text || '/qa-cash-proof.jpg');
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    v_err := sqlerrm;
  end;

  -- and the seam on its own, which is what a partial retry would reach, with
  -- the same figure settlement passed it (vendor_net + platform_take, read back
  -- from what was actually written rather than typed in here)
  perform public.settle__runner_debt(v_order, v_run,
    (select (c.j ->> 'vendor_net_kobo')::bigint + (c.j ->> 'platform_take_kobo')::bigint
       from (select public.settle__components(v_order) as j) c),
    'cash_collected');

  select jsonb_build_object(
    'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
    'wallet_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run),
    'wallet_rows', (select count(*) from public.wallet_transactions t where t.related_order_id = v_order),
    'debt_rows', (select count(*) from public.runner_debt_ledger d where d.related_order_id = v_order),
    'platform_rows', (select count(*) from public.platform_ledger p where p.related_order_id = v_order))
  into v_after;

  insert into _q values (4, 'run it twice',
    'a second runner_confirm_delivery and a second seam-5 call',
    jsonb_build_object('second_confirm_raised', v_err, 'before', v_before, 'after', v_after,
                       'unchanged', v_before = v_after,
                       'check_still_balances', public.order_settlement_check(v_order) -> 'balanced'));
end $$;

-- ==========================  part 2: auto-apply  ==========================
-- A DIGITAL order for the same rider, who now owes ₦11,275. The earnings must
-- clear debt before they are spendable, and the tip must not.

create temp table _o2 as
with ins as (
  insert into public.orders
    (type, status, customer_id, vendor_id, runner_id, pickup_location, dropoff_location,
     dropoff_address_line1, distance_meters, subtotal_kobo, delivery_fee_kobo, runner_fee_kobo,
     service_fee_kobo, tip_kobo, total_kobo, payment_method, placed_at, accepted_at, picked_up_at)
  select 'vendor_order', 'picked_up', f.customer_id, f.vendor_id, f.runner_id, f.pickup, f.dropoff,
         'QA digital test — Umuchu road', 1200, 500000, 81000, 81000, 12500, 20000, 613500, 'wallet',
         now() - interval '40 minutes', now() - interval '30 minutes', now() - interval '12 minutes'
  from _fx f
  returning id, ref
)
select id as digital_order_id, ref as digital_ref from ins;

do $$
declare
  v_run    uuid := (select runner_id from _fx);
  v_order  uuid := (select digital_order_id from _o2);
  v_wallet bigint := (select w.balance_kobo from public.wallets w where w.user_id = v_run);
  v_debt   bigint := (select r.debt_kobo from public.runners r where r.user_id = v_run);
  v_res    jsonb;
begin
  v_res := public.runner_confirm_delivery(v_order, null, v_run::text || '/qa-digital-proof.jpg');

  insert into _q values (5, 'auto-apply',
    'a ₦810 fee and a ₦200 tip on a digital order, while the rider owes ₦11,275',
    jsonb_build_object(
      'settlement', v_res,
      'wallet_before_kobo', v_wallet,
      'wallet_after_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run),
      'wallet_delta_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run) - v_wallet,
      'debt_before_kobo', v_debt,
      'debt_after_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
      'wallet_rows', (select jsonb_agg(jsonb_build_object('type', t.type, 'dir', t.direction, 'kobo', t.amount_kobo, 'note', t.note) order by t.created_at)
                        from public.wallet_transactions t where t.related_order_id = v_order and t.wallet_id = v_run),
      'debt_rows', (select jsonb_agg(jsonb_build_object('reason', d.reason, 'kobo', d.signed_kobo, 'balance_after', d.balance_after) order by d.created_at)
                        from public.runner_debt_ledger d where d.related_order_id = v_order),
      'check', public.order_settlement_check(v_order)));
end $$;

do $$
declare
  v_run   uuid := (select runner_id from _fx);
  v_order uuid := (select digital_order_id from _o2);
  v_before jsonb;
  v_err   text;
begin
  select jsonb_build_object(
    'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
    'wallet_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run),
    'rows', (select count(*) from public.wallet_transactions t where t.related_order_id = v_order))
  into v_before;

  begin
    perform public.runner_confirm_delivery(v_order, null, v_run::text || '/qa-digital-proof.jpg');
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    v_err := sqlerrm;
  end;

  insert into _q values (6, 'auto-apply run twice', 'the same delivery confirmed again',
    jsonb_build_object('raised', v_err, 'before', v_before,
      'after', jsonb_build_object(
        'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
        'wallet_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run),
        'rows', (select count(*) from public.wallet_transactions t where t.related_order_id = v_order)),
      'unchanged', v_before = jsonb_build_object(
        'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
        'wallet_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run),
        'rows', (select count(*) from public.wallet_transactions t where t.related_order_id = v_order))));
end $$;

-- ==========================  part 3: repayment  ==========================

do $$
declare
  v_run    uuid := (select runner_id from _fx);
  v_wallet bigint;
  v_debt   bigint;
  v_first  jsonb;
  v_second jsonb;
  v_err    text;
  v_state  jsonb;
begin
  v_wallet := (select w.balance_kobo from public.wallets w where w.user_id = v_run);
  v_debt   := (select r.debt_kobo from public.runners r where r.user_id = v_run);

  v_first := public.runner_repay_debt(300000);

  insert into _q values (7, 'repayment',
    '₦3,000 paid in from the wallet',
    jsonb_build_object(
      'wallet_before_kobo', v_wallet, 'debt_before_kobo', v_debt,
      'wallet_after_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run),
      'debt_after_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
      'summary', v_first,
      'wallet_row', (select jsonb_build_object('type', t.type, 'dir', t.direction, 'kobo', t.amount_kobo, 'note', t.note)
                       from public.wallet_transactions t
                      where t.wallet_id = v_run and t.idempotency_key like 'debt-repay:%'
                      order by t.created_at desc limit 1),
      -- every row in this transaction shares one now(), so filter rather than
      -- order by created_at: the auto-apply rows are debt.repaid too
      'audit_row', (select jsonb_build_object('action', a.action, 'meta', a.meta)
                      from public.runner_audit_log a
                     where a.runner_id = v_run and a.action = 'debt.repaid'
                       and a.meta ->> 'source' = 'wallet'
                     order by a.created_at desc limit 1)));

  -- again: a repayment is not idempotent, it is a second payment, and that is
  -- correct. What must not change is the arithmetic.
  v_wallet := (select w.balance_kobo from public.wallets w where w.user_id = v_run);
  v_debt   := (select r.debt_kobo from public.runners r where r.user_id = v_run);
  v_second := public.runner_repay_debt(300000);

  v_state := jsonb_build_object(
    'wallet_delta_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run) - v_wallet,
    'debt_delta_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run) - v_debt);

  begin
    perform public.runner_repay_debt((select r.debt_kobo from public.runners r where r.user_id = v_run) + 1);
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    v_err := sqlerrm || ' (detail: ' || coalesce((select r.debt_kobo::text from public.runners r where r.user_id = v_run), '') || ')';
  end;

  insert into _q values (8, 'repay again, and over-repay',
    'the second ₦3,000 moves both sides by exactly ₦3,000; a kobo more than is owed is refused',
    v_state || jsonb_build_object('over_repay_raised', v_err,
      'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
      'wallet_kobo', (select w.balance_kobo from public.wallets w where w.user_id = v_run)));
end $$;

-- ==========================  part 4: the ceiling  ==========================
-- Take the rider offline, push them over runner.max_debt_kobo with one more
-- cash order, and watch them fail to start a shift.

create temp table _o3 as
with ins as (
  insert into public.orders
    (type, status, customer_id, vendor_id, runner_id, pickup_location, dropoff_location,
     dropoff_address_line1, distance_meters, subtotal_kobo, delivery_fee_kobo, runner_fee_kobo,
     service_fee_kobo, tip_kobo, total_kobo, payment_method, placed_at, accepted_at, picked_up_at)
  select 'vendor_order', 'picked_up', f.customer_id, f.vendor_id, f.runner_id, f.pickup, f.dropoff,
         'QA ceiling test — Umuchu road', 1200, 400000, 81000, 81000, 10000, 0, 491000, 'cash',
         now() - interval '40 minutes', now() - interval '30 minutes', now() - interval '12 minutes'
  from _fx f
  returning id, ref
)
select id as ceiling_order_id from ins;

do $$
declare
  v_run     uuid := (select runner_id from _fx);
  v_order   uuid := (select ceiling_order_id from _o3);
  v_ceiling bigint := public.debt__ceiling_kobo();
  v_err     text;
  v_detail  text;
  v_hint    text;
  v_status  text;
begin
  perform public.runner_confirm_delivery(v_order, null, v_run::text || '/qa-ceiling-proof.jpg');

  -- end the shift, then try to start another one
  update public.runner_status set status = 'offline', online_since = null where user_id = v_run;

  begin
    perform public.runner_set_status('online');
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    get stacked diagnostics v_err = message_text, v_detail = pg_exception_detail, v_hint = pg_exception_hint;
  end;

  select rs.status::text into v_status from public.runner_status rs where rs.user_id = v_run;

  insert into _q values (9, 'blocked from going online',
    'the rider is over runner.max_debt_kobo and tries to start a shift',
    jsonb_build_object(
      'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
      'max_debt_kobo', v_ceiling,
      'debt_blocked_at', (select r.debt_blocked_at from public.runners r where r.user_id = v_run),
      'error', v_err, 'owed_kobo_in_detail', v_detail, 'message_shown', v_hint,
      'runner_status_after', v_status,
      -- and while they are over it, no more cash orders either
      'can_take_another_cash_order', public.runner__can_take_order(v_run, (select cash_order_id from _o))));

  -- twice
  begin
    perform public.runner_set_status('online');
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    get stacked diagnostics v_err = message_text, v_detail = pg_exception_detail;
  end;

  insert into _q values (10, 'blocked again',
    'the second attempt behaves identically and still leaves them offline',
    jsonb_build_object('error', v_err, 'owed_kobo_in_detail', v_detail,
      'runner_status_after', (select rs.status::text from public.runner_status rs where rs.user_id = v_run),
      'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run)));

  -- and the way out: pay enough in to drop under the ceiling
  perform public.runner_repay_debt(least(
    (select r.debt_kobo from public.runners r where r.user_id = v_run) - v_ceiling + 100,
    (select w.balance_kobo from public.wallets w where w.user_id = v_run)));

  begin
    perform public.runner_set_status('online');
    v_err := 'went online';
  exception when others then
    get stacked diagnostics v_err = message_text;
  end;

  insert into _q values (11, 'and the way out',
    'repay enough to fall under the ceiling and the same call succeeds',
    jsonb_build_object('debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
      'max_debt_kobo', v_ceiling, 'result', v_err,
      'runner_status', (select rs.status::text from public.runner_status rs where rs.user_id = v_run),
      'debt_blocked_at', (select r.debt_blocked_at from public.runners r where r.user_id = v_run)));
end $$;

-- ==========================  part 5: the guards  ==========================

-- back to the migration/QA context (no JWT at all)
select set_config('request.jwt.claims', '', true);

do $$
declare
  v_run   uuid := (select runner_id from _fx);
  v_order uuid := (select digital_order_id from _o2);
  v_admin uuid := (select admin_id from _fx);
  v_err   text;
  v_before jsonb;
  v_can   jsonb;
begin
  -- eligibility: a rider Errand has not switched cash on for
  update public.runners set cash_eligible = false where user_id = v_run;
  v_can := jsonb_build_object(
    'cash_order_not_eligible', public.runner__can_take_order(v_run, (select cash_order_id from _o)),
    'digital_order_not_eligible', public.runner__can_take_order(v_run, v_order));
  update public.runners set cash_eligible = true where user_id = v_run;
  v_can := v_can || jsonb_build_object(
    'cash_order_eligible_under_ceiling', public.runner__can_take_order(v_run, (select cash_order_id from _o)));

  insert into _q values (12, 'who may take a cash order',
    'runner__can_take_order, which is what find_dispatch_candidates filters on',
    v_can);

  -- the switch: with cash off, no order may become cash, by any path
  update public.admin_settings set value = 'false'::jsonb where key = 'runner.cash_enabled';
  begin
    update public.orders set payment_method = 'cash' where id = v_order;
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    v_err := sqlerrm;
  end;

  insert into _q values (13, 'the switch',
    'runner.cash_enabled is false and something tries to write a cash order',
    jsonb_build_object('raised', v_err,
      'payment_method_now', (select o.payment_method::text from public.orders o where o.id = v_order),
      'cash_enabled', public.debt__cash_enabled(),
      'can_take_existing_cash_order', public.runner__can_take_order(v_run, (select cash_order_id from _o))));
end $$;

-- admin: write off, and cash eligibility
do $$
declare
  v_run   uuid := (select runner_id from _fx);
  v_admin uuid := (select admin_id from _fx);
  v_debt  bigint;
  v_err   text;
  v_row   jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  v_debt := (select r.debt_kobo from public.runners r where r.user_id = v_run);

  begin
    perform public.admin_write_off_runner_debt(v_run, 50000, '   ');
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    v_err := sqlerrm;
  end;

  v_row := public.admin_write_off_runner_debt(v_run, 50000, 'QA: rider left Umunnachi, uncollectable');

  insert into _q values (14, 'admin write-off',
    '₦500 written off, with a reason, by an admin',
    jsonb_build_object(
      'no_reason_raised', v_err,
      'debt_before_kobo', v_debt,
      'debt_after_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_run),
      'debt_row', (select jsonb_build_object('reason', d.reason, 'kobo', d.signed_kobo, 'note', d.note, 'actor', d.actor_id = v_admin)
                     from public.runner_debt_ledger d where d.runner_id = v_run and d.reason = 'write_off'
                     order by d.created_at desc limit 1),
      'platform_row', (select jsonb_build_object('source', p.source, 'kobo', p.signed_kobo, 'order_id', p.related_order_id, 'note', p.note)
                     from public.platform_ledger p where p.note like 'Runner debt written off%'
                     order by p.created_at desc limit 1),
      'audit_row', (select jsonb_build_object('action', a.action, 'after', a.after)
                     from public.audit_log a where a.action = 'debt.written_off'
                     order by a.created_at desc limit 1)));

  perform public.admin_set_runner_cash_eligible(v_run, false, 'QA: too much debt for too long');

  insert into _q values (15, 'admin cash eligibility',
    'switching cash off for one rider',
    jsonb_build_object(
      'cash_eligible', (select r.cash_eligible from public.runners r where r.user_id = v_run),
      'audit_row', (select jsonb_build_object('action', a.action, 'after', a.after)
                      from public.audit_log a where a.action = 'runner.cash_eligible_set'
                      order by a.created_at desc limit 1),
      'rider_told', (select n.payload from public.notification_log n
                      where n.user_id = v_run and n.template_key = 'cash_disabled_for_you'
                      order by n.created_at desc limit 1)));

  perform set_config('request.jwt.claims', '', true);
end $$;

-- grants: contract §7 — nothing under a double underscore is reachable from a
-- browser, and the two things that are, are the two that should be
insert into _q
select 16, 'grants', 'has_function_privilege for the authenticated role',
  jsonb_object_agg(f.name, has_function_privilege('authenticated', f.sig, 'execute'))
from (values
  ('settle__payment_mode',            'public.settle__payment_mode(uuid)'),
  ('settle__runner_debt',             'public.settle__runner_debt(uuid,uuid,bigint,public.debt_reason)'),
  ('debt__write',                     'public.debt__write(uuid,public.debt_reason,bigint,uuid,text,uuid,text)'),
  ('debt__seed_demo',                 'public.debt__seed_demo()'),
  ('runner__can_take_order',          'public.runner__can_take_order(uuid,uuid)'),
  ('runner__debt_row',                'public.runner__debt_row(uuid)'),
  ('runner_cash_config',              'public.runner_cash_config()'),
  ('runner_repay_debt',               'public.runner_repay_debt(bigint)'),
  ('admin_write_off_runner_debt',     'public.admin_write_off_runner_debt(uuid,bigint,text)'),
  ('admin_set_runner_cash_eligible',  'public.admin_set_runner_cash_eligible(uuid,boolean,text)')
) as f(name, sig);

-- the debt ledger cannot be written directly, by anybody
insert into _q
select 17, 'table privileges', 'runner_debt_ledger is read-only outside debt__write',
  jsonb_build_object(
    'authenticated_select', has_table_privilege('authenticated', 'public.runner_debt_ledger', 'select'),
    'authenticated_insert', has_table_privilege('authenticated', 'public.runner_debt_ledger', 'insert'),
    'authenticated_update', has_table_privilege('authenticated', 'public.runner_debt_ledger', 'update'),
    'service_role_insert',  has_table_privilege('service_role', 'public.runner_debt_ledger', 'insert'),
    'service_role_update',  has_table_privilege('service_role', 'public.runner_debt_ledger', 'update'),
    'service_role_delete',  has_table_privilege('service_role', 'public.runner_debt_ledger', 'delete'),
    'rls_enabled', (select c.relrowsecurity from pg_class c where c.oid = 'public.runner_debt_ledger'::regclass),
    'policies', (select jsonb_agg(polname) from pg_policy where polrelid = 'public.runner_debt_ledger'::regclass));

-- the debt balance can never go negative, and nothing here made a wallet negative
do $$
declare v_err text;
begin
  begin
    perform public.debt__write((select runner_id from _fx), 'repayment', -999999999, null, 'QA underflow', null, null);
    v_err := 'no error — THIS IS A BUG';
  exception when others then
    v_err := sqlerrm;
  end;

  insert into _q values (18, 'the floor', 'repaying past zero',
    jsonb_build_object('raised', v_err,
      'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = (select runner_id from _fx)),
      'negative_wallets', (select count(*) from public.wallets where balance_kobo < 0),
      'negative_debts', (select count(*) from public.runners where debt_kobo < 0)));
end $$;

-- and nothing in the whole database came out of balance
insert into _q
select 19, 'every delivered order', 'the invariant across the entire database after all of the above',
  jsonb_build_object(
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'unbalanced', (select count(*) from public.admin_settlement_recon where not balanced),
    'the_three_qa_orders', (select jsonb_agg(jsonb_build_object('ref', x.ref, 'total', x.total_kobo,
                              'vendor', x.vendor_net_kobo, 'runner', x.runner_net_kobo, 'tip', x.tip_kobo,
                              'platform', x.platform_take_kobo, 'debt_applied', x.debt_recorded_kobo,
                              'balanced', x.balanced))
                            from public.admin_settlement_recon x
                            where x.order_id in ((select cash_order_id from _o), (select digital_order_id from _o2), (select ceiling_order_id from _o3))));

-- the switch is off again
insert into _q
select 20, 'the switch, finally', 'what runner.cash_enabled is when this test ends',
  jsonb_build_object('value', (select value from public.admin_settings where key = 'runner.cash_enabled'),
                     'dual_approval', (select requires_dual_approval from public.admin_settings where key = 'runner.cash_enabled'),
                     'is_public', (select is_public from public.admin_settings where key = 'runner.cash_enabled'));

select jsonb_pretty(jsonb_agg(jsonb_build_object('n', ord, 'case', name, 'note', note, 'result', result) order by ord)) as cash_and_debt
from _q;

rollback;
