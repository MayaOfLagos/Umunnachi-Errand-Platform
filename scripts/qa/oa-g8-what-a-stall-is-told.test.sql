-- G8 — the activation fee, and who may hear the commission. Owner answers F24,
-- F25 (decision D6).
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260919000033_what_a_stall_is_told_it_pays.sql \
--     scripts/qa/oa-g8-what-a-stall-is-told.test.sql
--
-- The access half is proved again over REST as the real actor in
-- scripts/qa/oa-plans-proofs.mjs. This file is the part that can be proved
-- without leaving the database: the grant in the catalogue, the helper's
-- answers, and the shape of vendor_terms under each policy.
--
-- Writes. All of it inside the harness transaction, which ends in rollback.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

set local search_path = public, extensions;

create temp table g8_out (ord int, name text, pass boolean, detail text);

-- ---------------------------------------------------------------------------
-- 1. The settings
-- ---------------------------------------------------------------------------

insert into g8_out
select 1, 'the activation fee is zero, in writing, and public',
       s.value = '0'::jsonb and s.is_public, s.value::text || ' public=' || s.is_public::text
from public.admin_settings s where s.key = 'pricing.vendor_activation_fee_kobo';

insert into g8_out
select 2, 'the commission policy ships as applicants',
       s.value = '"applicants"'::jsonb and s.is_public, s.value::text
from public.admin_settings s where s.key = 'pricing.publish_commission';

-- ---------------------------------------------------------------------------
-- 2. The grant, read out of the catalogue
-- ---------------------------------------------------------------------------

insert into g8_out values (3, 'authenticated may no longer read vendors.commission_pct',
  not has_column_privilege('authenticated', 'public.vendors', 'commission_pct', 'select'),
  'has_column_privilege = ' || has_column_privilege('authenticated', 'public.vendors', 'commission_pct', 'select')::text);

insert into g8_out
select 4, 'and may still read every other column of the table',
       count(*) filter (where not has_column_privilege('authenticated', 'public.vendors', column_name, 'select')) = 0,
       count(*)::text || ' other columns, '
         || count(*) filter (where not has_column_privilege('authenticated', 'public.vendors', column_name, 'select'))::text
         || ' withheld'
from information_schema.columns
where table_schema = 'public' and table_name = 'vendors' and column_name <> 'commission_pct';

insert into g8_out values (5, 'the service role is untouched, so seeds and settlement still read it',
  has_column_privilege('service_role', 'public.vendors', 'commission_pct', 'select'),
  'service_role select on commission_pct = '
    || has_column_privilege('service_role', 'public.vendors', 'commission_pct', 'select')::text);

-- The catalogue answers about privileges; this answers about the query the app
-- actually sends.
do $$
declare
  v_cust uuid;
  v_ok   text;
  v_bad  text;
  v_n    int;
begin
  select o.customer_id into v_cust from public.orders o where o.customer_id is not null limit 1;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_cust, 'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    select count(*) into v_n from public.vendors;
    v_ok := v_n::text || ' stalls readable';
  exception when others then
    v_ok := 'REFUSED: ' || sqlerrm;
  end;

  begin
    perform commission_pct from public.vendors limit 1;
    v_bad := 'NO REFUSAL';
  exception when others then
    v_bad := sqlerrm;
  end;

  reset role;
  perform set_config('request.jwt.claims', '', true);

  insert into g8_out values (6, 'a signed-in customer still browses stalls, and is refused the rate',
    v_ok not like 'REFUSED%' and v_bad like '%permission denied%',
    v_ok || ' / ' || v_bad);
end $$;

-- ---------------------------------------------------------------------------
-- 3. The helper: the stall's own rate, an admin's read, and a stranger's null
-- ---------------------------------------------------------------------------

create table public.g8_fix (vendor_id uuid primary key, owner_id uuid, pct numeric);

do $$
declare v_id uuid; v_owner uuid;
begin
  select v.id, v.owner_id into v_id, v_owner from public.vendors v order by v.created_at limit 1;
  update public.vendors set commission_pct = 7.50 where id = v_id;
  insert into public.g8_fix values (v_id, v_owner, 7.50);
end $$;

do $$
declare
  v_fix   record;
  v_admin uuid;
  v_other uuid;
  v_self  numeric;
  v_adm   numeric;
  v_str   numeric;
begin
  select * into v_fix from public.g8_fix;
  select ur.user_id into v_admin from public.user_roles ur where ur.role::text = 'admin' limit 1;
  select o.customer_id into v_other from public.orders o
   where o.customer_id is not null and o.customer_id <> v_fix.owner_id limit 1;

  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_fix.owner_id, 'role', 'authenticated')::text, true);
  v_self := public.vendor__commission_pct_for(v_fix.vendor_id);

  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_adm := public.vendor__commission_pct_for(v_fix.vendor_id);

  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  v_str := public.vendor__commission_pct_for(v_fix.vendor_id);

  perform set_config('request.jwt.claims', '', true);

  insert into g8_out values (7, 'the stall and an admin see the negotiated 7.50; a signed-in stranger sees null',
    v_self = 7.50 and v_adm = 7.50 and v_str is null,
    'owner=' || coalesce(v_self::text, 'null')
      || ' admin=' || coalesce(v_adm::text, 'null')
      || ' stranger=' || coalesce(v_str::text, 'null'));
end $$;

-- The admin views still show what they showed.
do $$
declare
  v_admin uuid;
  v_eff   numeric;
  v_bill  numeric;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role::text = 'admin' limit 1;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select effective_commission_pct into v_eff from public.admin_vendors
   where id = (select vendor_id from public.g8_fix);
  select vendor_commission_pct into v_bill from public.admin_vendor_billing
   where vendor_id = (select vendor_id from public.g8_fix);
  perform set_config('request.jwt.claims', '', true);

  insert into g8_out values (8, 'the two admin views still carry the negotiated rate',
    v_eff = 7.50 and v_bill = 7.50,
    'admin_vendors=' || coalesce(v_eff::text, 'null')
      || ' admin_vendor_billing=' || coalesce(v_bill::text, 'null'));
end $$;

-- ---------------------------------------------------------------------------
-- 4. vendor_terms under each policy
-- ---------------------------------------------------------------------------

do $$
declare
  v_fix   record;
  v_other uuid;
  r       jsonb;
begin
  select * into v_fix from public.g8_fix;
  select o.customer_id into v_other from public.orders o
   where o.customer_id is not null and o.customer_id <> v_fix.owner_id limit 1;

  -- An applicant: signed in, no stall of their own.
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  r := public.vendor_terms();
  insert into g8_out values (9, 'an applicant is told the fee and the standard rate, and nothing about anybody''s stall',
    (r ->> 'activation_fee_kobo')::bigint = 0
      and (r ->> 'commission_visible')::boolean
      and (r ->> 'standard_commission_pct') is not null
      and r ->> 'vendor_id' is null
      and r ->> 'your_commission_pct' is null,
    r::text);

  -- Anonymous, under the shipped policy.
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  r := public.vendor_terms();
  insert into g8_out values (10, 'nobody signed out is told the commission, and the fee is still stated',
    (r ->> 'activation_fee_kobo')::bigint = 0
      and not (r ->> 'commission_visible')::boolean
      and r ->> 'standard_commission_pct' is null,
    r::text);

  -- The stall itself: always told its own rate.
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_fix.owner_id, 'role', 'authenticated')::text, true);
  r := public.vendor_terms();
  insert into g8_out values (11, 'the stall is told the rate it negotiated, and told that it negotiated it',
    (r ->> 'your_commission_pct')::numeric = 7.50
      and (r ->> 'your_rate_is_negotiated')::boolean
      and r ->> 'vendor_id' = v_fix.vendor_id::text,
    r::text);

  -- hidden: nobody is told the standard rate, and the stall still knows its own.
  perform set_config('request.jwt.claims', '', true);
  update public.admin_settings set value = '"hidden"'::jsonb where key = 'pricing.publish_commission';

  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  r := public.vendor_terms();
  insert into g8_out values (12, 'hidden: an applicant is told nothing about the rate',
    not (r ->> 'commission_visible')::boolean and r ->> 'standard_commission_pct' is null, r::text);

  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_fix.owner_id, 'role', 'authenticated')::text, true);
  r := public.vendor_terms();
  insert into g8_out values (13, 'hidden: the stall is still told what it pays',
    (r ->> 'your_commission_pct')::numeric = 7.50, r::text);

  -- public: anybody may hear it.
  perform set_config('request.jwt.claims', '', true);
  update public.admin_settings set value = '"public"'::jsonb where key = 'pricing.publish_commission';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  r := public.vendor_terms();
  insert into g8_out values (14, 'public: a stranger who is not signed in hears the standard rate',
    (r ->> 'commission_visible')::boolean and r ->> 'standard_commission_pct' is not null, r::text);

  -- and a typo is the shipped policy, never "show everybody".
  perform set_config('request.jwt.claims', '', true);
  update public.admin_settings set value = '"everyone!"'::jsonb where key = 'pricing.publish_commission';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  r := public.vendor_terms();
  insert into g8_out values (15, 'a typo in the policy falls back to applicants, never to public',
    r ->> 'publish_commission' = 'applicants' and not (r ->> 'commission_visible')::boolean, r::text);

  perform set_config('request.jwt.claims', '', true);
  update public.admin_settings set value = '"applicants"'::jsonb where key = 'pricing.publish_commission';
end $$;

-- It takes no arguments, so no caller can name a stall; and the one place it
-- reads the vendors table is keyed on the caller's own id.
insert into g8_out
select 16, 'vendor_terms can only ever reach the caller''s own stall',
       pg_get_function_identity_arguments('public.vendor_terms()'::regprocedure) = ''
   and position('v.owner_id = v_uid' in d) > 0
   and (length(d) - length(replace(d, 'from public.vendors', ''))) / length('from public.vendors') = 1,
       'no arguments, ' || ((length(d) - length(replace(d, 'from public.vendors', ''))) / length('from public.vendors'))::text
         || ' read of public.vendors, keyed on the caller'
from (select pg_get_functiondef('public.vendor_terms()'::regprocedure) as d) x;

select ord, name, pass, detail from g8_out order by ord;
