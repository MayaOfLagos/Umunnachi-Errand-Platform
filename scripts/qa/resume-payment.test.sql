-- =============================================================================
-- scripts/qa/resume-payment.test.sql — Ekene
--
-- Acceptance assertions for 20260912000010_resume_order_payment.sql.
--
--   node scripts/qa/migration-dry-run.mjs --     supabase/migrations/20260912000010_resume_order_payment.sql --     scripts/qa/resume-payment.test.sql
--
-- Every behavioural assertion runs under `set local role authenticated` with a
-- real customer's uid in request.jwt.claims. A dry run proves arithmetic, not
-- access (02-GUIDELINES.md), and the whole point of this function is that it
-- hands back a live payment url — so "whose order is it" is the assertion that
-- matters most (#4).
--
-- Do not add `begin` or `rollback` here.
-- =============================================================================

-- Assertions for 20260912000010 — resuming payment on an order at `created`.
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

create temp table r (n int, label text, pass boolean, data jsonb) on commit drop;
grant select, insert on r to authenticated, service_role;

create temp table rfx (k text primary key, v jsonb) on commit drop;
grant select, insert on rfx to authenticated, service_role;

insert into rfx
select 'customer', jsonb_build_object('id', o.customer_id)
  from public.orders o where o.status = 'created' and o.payment_method = 'card'
 order by o.placed_at desc limit 1;

insert into rfx
select 'order', jsonb_build_object('id', o.id, 'ref', o.ref, 'total', o.total_kobo)
  from public.orders o where o.status = 'created' and o.payment_method = 'card'
 order by o.placed_at desc limit 1;

insert into rfx
select 'other_order', jsonb_build_object('id', o.id)
  from public.orders o
 where o.customer_id <> (select (v ->> 'id')::uuid from rfx where k = 'customer')
 limit 1;

create or replace function public.qa__expect2(_n int, _label text, _code text, _sql text)
returns void language plpgsql as $qa$
declare v_msg text;
begin
  begin
    execute _sql;
    insert into r values (_n, _label, false, jsonb_build_object('expected', _code, 'got', 'NO ERROR'));
  exception when others then
    get stacked diagnostics v_msg = message_text;
    insert into r values (_n, _label, v_msg = _code, jsonb_build_object('expected', _code, 'got', v_msg));
  end;
end; $qa$;

insert into r select 0, 'fixtures', count(*) = 3, jsonb_object_agg(k, v) from rfx;

insert into r
select 1, 'granted to authenticated, never to anon',
       has_function_privilege('authenticated', 'public.customer_resume_payment(uuid)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.customer_resume_payment(uuid)', 'EXECUTE')
   and not has_function_privilege('authenticated', 'public.pay__resume_reference(uuid, integer)', 'EXECUTE'),
       jsonb_build_object('auth', has_function_privilege('authenticated', 'public.customer_resume_payment(uuid)', 'EXECUTE'),
                          'anon', has_function_privilege('anon', 'public.customer_resume_payment(uuid)', 'EXECUTE'));

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'id' from rfx where k = 'customer'), 'role', 'authenticated')::text, true);

-- The order already has a failed intent with a url (E14493's real history), so
-- the first resume mints attempt 2 rather than reusing a dead one.
insert into rfx select 'resume1', public.customer_resume_payment((select (v ->> 'id')::uuid from rfx where k = 'order'));

insert into r
select 2, 'an order at created is resumable and comes back with a reference',
       (x ->> 'resumable')::boolean
   and (x ->> 'state') in ('redirect', 'pending')
   and (x ->> 'reference') is not null
   and (x ->> 'order_status') = 'created'
   and (x ->> 'total_kobo')::bigint = (select (v ->> 'total')::bigint from rfx where k = 'order'),
       x
  from (select v as x from rfx where k = 'resume1') q;

insert into rfx select 'resume2', public.customer_resume_payment((select (v ->> 'id')::uuid from rfx where k = 'order'));

insert into r
select 3, 'resuming twice reuses the live attempt rather than minting a second',
       (b ->> 'intent_id') = (a ->> 'intent_id')
   and (b ->> 'reused')::boolean,
       jsonb_build_object('first', a, 'second', b)
  from (select v as a from rfx where k = 'resume1') x, (select v as b from rfx where k = 'resume2') y;

select public.qa__expect2(4, 'somebody else''s order is not found, not forbidden', 'order_not_found',
  'select public.customer_resume_payment((select (v ->> ''id'')::uuid from rfx where k = ''other_order''))');

-- A delivered order of anybody's: resumable = false with a reason, not an error.
reset role;
insert into rfx
select 'settled_order', jsonb_build_object('id', o.id, 'customer', o.customer_id)
  from public.orders o where o.status = 'delivered' order by o.placed_at desc limit 1;

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select v ->> 'customer' from rfx where k = 'settled_order'), 'role', 'authenticated')::text, true);

insert into rfx select 'settled_resume', public.customer_resume_payment((select (v ->> 'id')::uuid from rfx where k = 'settled_order'));

insert into r
select 5, 'an order that has moved on says so instead of raising',
       not (x ->> 'resumable')::boolean and (x ->> 'reason') = 'order_not_awaiting_payment',
       x
  from (select v as x from rfx where k = 'settled_resume') q;

reset role;
select set_config('request.jwt.claims', '', true);

insert into r
select 6, 'no order changed status and nothing was charged',
       (select o.status::text from public.orders o where o.id = (select (v ->> 'id')::uuid from rfx where k = 'order')) = 'created'
   and not exists (select 1 from public.wallet_transactions
                    where related_order_id = (select (v ->> 'id')::uuid from rfx where k = 'order')),
       jsonb_build_object('status', (select o.status::text from public.orders o where o.id = (select (v ->> 'id')::uuid from rfx where k = 'order')));

select n, label, pass, case when pass then null else data end as data from r order by n;
