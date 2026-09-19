-- G1 — an unpaid order expires. Owner answer F8 (decision D3).
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260919000030_an_unpaid_order_expires.sql \
--     scripts/qa/oa-g1-unpaid-expiry.test.sql
--
-- Writes. Everything here happens inside the harness transaction, which ends in
-- rollback; the first statement refuses to run any other way.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

set local search_path = public, extensions;

create temp table g1_out (ord int, name text, pass boolean, detail text);

-- ---------------------------------------------------------------------------
-- 1. The setting and the window reader
-- ---------------------------------------------------------------------------

insert into g1_out
select 1, 'orders.unpaid_expiry_minutes ships at 30, public',
       s.value = '30'::jsonb and s.is_public,
       coalesce(s.value::text, 'MISSING') || ' is_public=' || coalesce(s.is_public::text, '?')
from public.admin_settings s where s.key = 'orders.unpaid_expiry_minutes';

insert into g1_out values (2, 'the window reads 30', public.orders__unpaid_expiry_minutes() = 30,
                           coalesce(public.orders__unpaid_expiry_minutes()::text, 'null'));

update public.admin_settings set value = '""'::jsonb where key = 'orders.unpaid_expiry_minutes';
insert into g1_out values (3, 'empty means never (null), and the job does nothing',
                           public.orders__unpaid_expiry_minutes() is null and public.orders_expire_unpaid() = 0,
                           coalesce(public.orders__unpaid_expiry_minutes()::text, 'null'));

update public.admin_settings set value = '0'::jsonb where key = 'orders.unpaid_expiry_minutes';
insert into g1_out values (4, 'zero also means never, not "expire everything now"',
                           public.orders__unpaid_expiry_minutes() is null and public.orders_expire_unpaid() = 0,
                           coalesce(public.orders__unpaid_expiry_minutes()::text, 'null'));

update public.admin_settings set value = '45'::jsonb where key = 'orders.unpaid_expiry_minutes';
insert into g1_out values (5, 'an admin number is honoured', public.orders__unpaid_expiry_minutes() = 45,
                           coalesce(public.orders__unpaid_expiry_minutes()::text, 'null'));

update public.admin_settings set value = '30'::jsonb where key = 'orders.unpaid_expiry_minutes';

-- ---------------------------------------------------------------------------
-- 2. Extract and assert — the guards are in the function that is installed,
--    read back out of the catalogue rather than out of the file.
-- ---------------------------------------------------------------------------

insert into g1_out
select 6, 'the installed orders_expire_unpaid holds both guards and the settlement check',
       d like '%orders__payment_in_flight%'
   and d like '%order__paid_kobo%'
   and d like '%order_settlement_check%'
   and d like '%cancelled_by_admin%'
   and d like '%unpaid_expired%',
       length(d)::text || ' chars'
from (select pg_get_functiondef('public.orders_expire_unpaid()'::regprocedure) as d) x;

insert into g1_out
select 7, 'nothing in orders_expire_unpaid moves money',
       d not like '%wallet_transactions%'
   and d not like '%platform_ledger%'
   and d not like '%refund%'
   and d not like '%record_platform_ledger%',
       'no wallet, ledger or refund call in the body'
from (select pg_get_functiondef('public.orders_expire_unpaid()'::regprocedure) as d) x;

insert into g1_out
select 8, 'the cron entry exists, every minute',
       count(*) = 1, coalesce(max(schedule), '(none)')
from cron.job where jobname = 'orders-expire-unpaid';

-- ---------------------------------------------------------------------------
-- 3. Two abandoned checkouts
-- ---------------------------------------------------------------------------
--
-- Built here rather than found in the data. When this was first written there
-- were two real orders sitting at `created` since 12 September -- the defect
-- itself -- and the assertions read them. The cron has since cancelled both, so
-- a test that looked for them would now pass by finding nothing. It makes its
-- own, from a real order's stall, customer and points.

do $$
declare
  v_src public.orders%rowtype;
  i     int;
begin
  select * into v_src from public.orders o
   where o.vendor_id is not null and o.dropoff_location is not null
   order by o.placed_at desc limit 1;

  for i in 1 .. 2 loop
    insert into public.orders (ref, type, status, customer_id, vendor_id, pickup_location,
                               dropoff_location, delivery_village_id, dropoff_address_line1,
                               subtotal_kobo, delivery_fee_kobo, service_fee_kobo, tip_kobo,
                               total_kobo, runner_fee_kobo, placed_at)
    values ('QA-G1-' || i::text, v_src.type, 'created', v_src.customer_id, v_src.vendor_id,
            v_src.pickup_location, v_src.dropoff_location, v_src.delivery_village_id,
            'QA G1 abandoned checkout ' || i::text,
            v_src.subtotal_kobo, v_src.delivery_fee_kobo, v_src.service_fee_kobo, 0,
            v_src.total_kobo, v_src.runner_fee_kobo,
            now() - make_interval(hours => 2, mins => i));
  end loop;
end $$;

create temp table g1_before as
  select id, ref, status, placed_at from public.orders
   where status = 'created' and placed_at < now() - interval '30 minutes';

-- a. an intent in flight on one of them
do $$
declare
  v_id uuid;
begin
  select id into v_id from g1_before order by placed_at limit 1;
  insert into public.payment_intents (order_id, user_id, provider, external_ref, amount_minor, currency, status, purpose)
  select v_id, o.customer_id, 'paystack', 'qa-g1-inflight', o.total_kobo, 'NGN', 'pending', 'order'
  from public.orders o where o.id = v_id;
end $$;

insert into g1_out
select 9, 'an order with a pending intent is left alone; the other one expires',
       public.orders_expire_unpaid() = (select count(*) - 1 from g1_before),
       (select count(*)::text from g1_before) || ' created orders, one of them paying';

insert into g1_out
select 10, 'the order with the pending intent is still `created`',
       (select o.status::text from public.orders o
         where o.id = (select id from g1_before order by placed_at limit 1)) = 'created',
       (select o.status::text from public.orders o
         where o.id = (select id from g1_before order by placed_at limit 1));

insert into g1_out
select 11, 'the expired one is cancelled_by_admin / unpaid_expired, with nothing paid',
       count(*) = (select count(*) - 1 from g1_before), string_agg(ref || ' ' || status::text || ' ' || coalesce(cancel_reason, '-'), ', ')
from (
  select o.ref, o.status, o.cancel_reason
  from public.orders o join g1_before b on b.id = o.id
  where o.status = 'cancelled_by_admin' and o.cancel_reason = 'unpaid_expired'
    and coalesce(public.order__paid_kobo(o.id), 0) = 0
) y;

-- b. the intent fails, but it failed just now: the clock restarted
update public.payment_intents set status = 'failed', updated_at = now()
 where external_ref = 'qa-g1-inflight';

-- The job runs in its own statement. Inside one expression Postgres is free to
-- evaluate the status subquery before the function call, and then every "it
-- changed" assertion reads the world as it was a moment before the change.
create temp table g1_run (step int, returned int);
insert into g1_run values (12, public.orders_expire_unpaid());

insert into g1_out
select 12, 'a card that failed a moment ago still protects the order',
       (select returned from g1_run where step = 12) = 0
   and (select o.status::text from public.orders o
         where o.id = (select id from g1_before order by placed_at limit 1)) = 'created',
       'failed intent, updated_at = now(), job returned '
         || (select returned::text from g1_run where step = 12);

-- c. the same failed intent, older than the window.
--    `payment_intents_set_updated_at` rewrites updated_at on every UPDATE, which
--    is exactly why guard (b) can trust that column in production -- and why a
--    test cannot age a row without turning the trigger off for one statement.
alter table public.payment_intents disable trigger payment_intents_set_updated_at;
update public.payment_intents
   set created_at = now() - interval '3 hours', updated_at = now() - interval '3 hours'
 where external_ref = 'qa-g1-inflight';
alter table public.payment_intents enable trigger payment_intents_set_updated_at;

insert into g1_run values (13, public.orders_expire_unpaid());

insert into g1_out
select 13, 'once the last attempt is older than the window, the order expires',
       (select returned from g1_run where step = 13) = 1
   and (select o.status::text from public.orders o
         where o.id = (select id from g1_before order by placed_at limit 1)) = 'cancelled_by_admin',
       'failed intent 3 hours old, job returned '
         || (select returned::text from g1_run where step = 13)
         || ', order now '
         || (select o.status::text from public.orders o
              where o.id = (select id from g1_before order by placed_at limit 1));

-- ---------------------------------------------------------------------------
-- 4. An order that was paid is never touched, whatever its state
-- ---------------------------------------------------------------------------

do $$
declare
  v_new uuid;
  v_src public.orders%rowtype;
begin
  select * into v_src from public.orders where status = 'delivered' and vendor_id is not null
   order by placed_at desc limit 1;

  insert into public.orders (ref, type, status, customer_id, vendor_id, pickup_location, dropoff_location,
                             delivery_village_id, dropoff_address_line1, distance_meters,
                             subtotal_kobo, delivery_fee_kobo, service_fee_kobo, tip_kobo, total_kobo,
                             runner_fee_kobo, placed_at)
  values ('QA-G1-PAID', v_src.type, 'created', v_src.customer_id, v_src.vendor_id, v_src.pickup_location,
          v_src.dropoff_location, v_src.delivery_village_id, v_src.dropoff_address_line1, v_src.distance_meters,
          v_src.subtotal_kobo, v_src.delivery_fee_kobo, v_src.service_fee_kobo, 0, v_src.total_kobo,
          v_src.runner_fee_kobo, now() - interval '5 hours')
  returning id into v_new;

  -- A captured intent: money reached Errand, the order simply never moved on.
  insert into public.payment_intents (order_id, user_id, provider, external_ref, amount_minor, currency, status, purpose, captured_at)
  values (v_new, v_src.customer_id, 'paystack', 'qa-g1-paid', v_src.total_kobo, 'NGN', 'captured', 'order', now() - interval '5 hours');
  alter table public.payment_intents disable trigger payment_intents_set_updated_at;
  update public.payment_intents
     set created_at = now() - interval '5 hours', updated_at = now() - interval '5 hours'
   where external_ref = 'qa-g1-paid';
  alter table public.payment_intents enable trigger payment_intents_set_updated_at;
end $$;

insert into g1_out
select 14, 'an order that was actually paid is never expired',
       public.orders_expire_unpaid() = 0
   and (select status::text from public.orders where ref = 'QA-G1-PAID') = 'created'
   and coalesce(public.order__paid_kobo((select id from public.orders where ref = 'QA-G1-PAID')), 0) > 0,
       'paid_kobo=' || coalesce(public.order__paid_kobo((select id from public.orders where ref = 'QA-G1-PAID'))::text, 'null');

-- ---------------------------------------------------------------------------
-- 5. Every order this job cancelled still balances
-- ---------------------------------------------------------------------------

do $$
declare
  r        record;
  v_failed int := 0;
  v_first  text;
begin
  for r in select o.id, o.ref from public.orders o
            where o.cancel_reason = 'unpaid_expired' loop
    begin
      perform public.order_settlement_check(r.id);
    exception when others then
      v_failed := v_failed + 1;
      if v_first is null then v_first := r.ref || ': ' || sqlerrm; end if;
    end;
  end loop;
  insert into g1_out values (15, 'every order the job cancelled passes order_settlement_check',
                             v_failed = 0, coalesce(v_first, 'none failed'));
end $$;

-- ---------------------------------------------------------------------------
-- 6. Grants: the job is not reachable by a signed-in user
-- ---------------------------------------------------------------------------

do $$
declare v_err text;
begin
  set local role authenticated;
  begin
    perform public.orders_expire_unpaid();
    v_err := 'NO REFUSAL';
  exception when others then
    v_err := sqlerrm;
  end;
  reset role;
  insert into g1_out values (16, 'a signed-in user cannot run the expiry job',
                             v_err like '%permission denied%', v_err);
end $$;

select ord, name, pass, detail from g1_out order by ord;
