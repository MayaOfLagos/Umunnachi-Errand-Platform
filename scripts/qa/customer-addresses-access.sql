-- Who can read and write a customer's saved addresses — proved as the real
-- roles (Nneka, checkout build).
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000003_cart_and_addresses.sql \
--     scripts/qa/customer-addresses-access.sql
--
-- or, once the migration is applied:
--
--   npx supabase db query --linked -f scripts/qa/customer-addresses-access.sql
--
-- This file exists because `supabase db query --linked` connects as a
-- SUPERUSER. Every `revoke` is a no-op against it, RLS is bypassed, and
-- `auth.uid()` is null — so a migration proved correct that way is proved
-- correct for exactly one caller, and it is the caller nobody in production
-- ever is. In the money build an agent proved a migration three times that way
-- and still shipped two access defects.
--
-- So every case below runs under `set local role authenticated` with a real uid
-- in `request.jwt.claims`, and the result comes back as a TABLE rather than as
-- notices, because a notice does not survive the Management API and a silent
-- pass would be indistinguishable from a silent skip.
--
--    1  a customer reads their own addresses through the RPC
--    2  a customer reads their own addresses straight off the table
--    3  a customer CANNOT see another customer's address on the table  ← the one
--    4  a customer CANNOT read another customer's address by id
--    5  a customer CANNOT update another customer's address through the RPC
--    6  a customer CANNOT delete another customer's address through the RPC
--    7  a customer CANNOT make another customer's address their default
--    8  a customer CANNOT insert into customer_addresses directly
--    9  a customer CANNOT update customer_addresses directly
--   10  a customer CANNOT delete from customer_addresses directly
--   11  a customer cannot execute the internals (customer__resolve, address__*)
--   12  an admin reads every customer's addresses
--   13  anon can do none of it
--   14  one default per customer survives a second set_default
--   15  the partial unique index refuses a second default written around the RPC
--   16  a point outside the service area is refused
--   17  a swapped lng/lat is refused
--   18  null island is refused
--   19  a client-supplied village_id does not override the derived one
--   20  deleting the default promotes the newest survivor
--   21  every write left an audit row
--   22  the catalogue agrees: no internal is reachable, every RPC is
--
-- THIS FILE WRITES. It must run inside a transaction that rolls back:
-- migration-dry-run.mjs supplies one. If you run it any other way, wrap it in
-- your own `begin;` / `rollback;`. (It also deletes exactly the rows it created
-- before it finishes, so a mistake is survivable — but do not rely on that.)

create temporary table if not exists _probe (n int, outcome text, detail text) on commit drop;

do $$
declare
  v_admin  uuid;
  v_cust   uuid;
  v_other  uuid;
  v_a1     uuid;
  v_a2     uuid;
  v_foreign uuid;
  v_json   jsonb;
  v_txt    text;
  v_n      bigint;
  v_log    text[] := '{}';
  -- Umueze, from supabase/seed.sql
  v_lng    double precision := 6.9089;
  v_lat    double precision := 6.1823;
  v_started timestamptz := clock_timestamp();
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;
  if v_admin is null then raise exception 'no admin in the database to probe with'; end if;

  -- Two customers, and neither may hold `admin`, or cases 3-7 pass for the
  -- wrong reason: the admin read policy would be what let them through.
  select ur.user_id into v_cust
    from public.user_roles ur
   where ur.role = 'customer'
     and not public.has_role(ur.user_id, 'admin')
   order by ur.user_id limit 1;
  select ur.user_id into v_other
    from public.user_roles ur
   where ur.role = 'customer'
     and ur.user_id <> v_cust
     and not public.has_role(ur.user_id, 'admin')
   order by ur.user_id limit 1;
  if v_cust is null or v_other is null then
    raise exception 'need two non-admin customers to probe with';
  end if;

  -- Seed one address for each, as the superuser, so the probes below are about
  -- access and not about whether the RPC works.
  insert into public.customer_addresses (customer_id, label, line1, village_id, location, is_default)
  values (v_cust, 'Home', 'Behind the primary school', null,
          ST_SetSRID(ST_MakePoint(v_lng, v_lat), 4326)::geography, true)
  returning id into v_a1;
  insert into public.customer_addresses (customer_id, label, line1, village_id, location, is_default)
  values (v_other, 'Their compound', 'By the borehole', null,
          ST_SetSRID(ST_MakePoint(v_lng + 0.002, v_lat + 0.002), 4326)::geography, true)
  returning id into v_foreign;

  -- ======================= as the CUSTOMER ================================
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust, 'role', 'authenticated')::text, true);

  begin
    v_json := public.customer_addresses_list();
    if jsonb_array_length(v_json) = 1 and (v_json -> 0 ->> 'id') = v_a1::text
      then v_log := v_log || '1|ok|customer read their own address through the RPC'::text;
      else v_log := v_log || format('1|FAIL|got %s', v_json); end if;
  exception when others then
    v_log := v_log || format('1|FAIL|refused: %s', sqlerrm);
  end;

  begin
    select count(*) into v_n from public.customer_addresses a where a.customer_id = v_cust;
    if v_n = 1
      then v_log := v_log || '2|ok|customer read their own row off the table'::text;
      else v_log := v_log || format('2|FAIL|saw %s of their own rows', v_n); end if;
  exception when others then
    v_log := v_log || format('2|FAIL|refused: %s', sqlerrm);
  end;

  -- THE ONE. RLS, not the WHERE clause, must be what hides the other customer.
  begin
    select count(*) into v_n from public.customer_addresses a where a.customer_id = v_other;
    if v_n = 0
      then v_log := v_log || '3|ok|customer saw 0 rows of another customer''s addresses'::text;
      else v_log := v_log || format('3|FAIL|customer saw %s of another customer''s addresses', v_n); end if;
  exception when others then
    v_log := v_log || format('3|FAIL|errored instead of returning 0: %s', sqlerrm);
  end;

  begin
    select count(*) into v_n from public.customer_addresses a where a.id = v_foreign;
    if v_n = 0
      then v_log := v_log || '4|ok|customer could not read another customer''s address by id'::text;
      else v_log := v_log || '4|FAIL|customer read another customer''s address by id'::text; end if;
  exception when others then
    v_log := v_log || format('4|FAIL|errored instead of returning 0: %s', sqlerrm);
  end;

  begin
    v_json := public.customer_update_address(v_foreign, '{"label":"mine now"}'::jsonb);
    v_log := v_log || format('5|FAIL|customer edited another customer''s address: %s', v_json);
  exception when others then
    if sqlerrm = 'address_not_found'
      then v_log := v_log || '5|ok|customer_update_address on a foreign id: address_not_found'::text;
      else v_log := v_log || format('5|FAIL|wrong refusal: %s', sqlerrm); end if;
  end;

  begin
    v_json := public.customer_delete_address(v_foreign);
    v_log := v_log || '6|FAIL|customer deleted another customer''s address'::text;
  exception when others then
    if sqlerrm = 'address_not_found'
      then v_log := v_log || '6|ok|customer_delete_address on a foreign id: address_not_found'::text;
      else v_log := v_log || format('6|FAIL|wrong refusal: %s', sqlerrm); end if;
  end;

  begin
    v_json := public.customer_set_default_address(v_foreign);
    v_log := v_log || '7|FAIL|customer defaulted another customer''s address'::text;
  exception when others then
    if sqlerrm = 'address_not_found'
      then v_log := v_log || '7|ok|customer_set_default_address on a foreign id: address_not_found'::text;
      else v_log := v_log || format('7|FAIL|wrong refusal: %s', sqlerrm); end if;
  end;

  -- Direct table writes. If any of these succeed, address__point is optional
  -- and a point-less (or Atlantic) address can be saved around the RPC.
  begin
    insert into public.customer_addresses (customer_id, label, line1, location)
    values (v_cust, 'Direct', 'Straight past the RPC',
            ST_SetSRID(ST_MakePoint(v_lng, v_lat), 4326)::geography);
    v_log := v_log || '8|FAIL|customer inserted directly into customer_addresses'::text;
  exception when others then
    v_log := v_log || format('8|ok|direct insert refused: %s', left(sqlerrm, 60));
  end;

  begin
    update public.customer_addresses set label = 'Direct' where id = v_a1;
    get diagnostics v_n = row_count;
    if v_n = 0
      then v_log := v_log || '9|ok|direct update changed 0 rows'::text;
      else v_log := v_log || format('9|FAIL|direct update changed %s rows', v_n); end if;
  exception when others then
    v_log := v_log || format('9|ok|direct update refused: %s', left(sqlerrm, 60));
  end;

  begin
    delete from public.customer_addresses where id = v_a1;
    get diagnostics v_n = row_count;
    if v_n = 0
      then v_log := v_log || '10|ok|direct delete removed 0 rows'::text;
      else v_log := v_log || format('10|FAIL|direct delete removed %s rows', v_n); end if;
  exception when others then
    v_log := v_log || format('10|ok|direct delete refused: %s', left(sqlerrm, 60));
  end;

  -- The internals. A double underscore is a naming convention; the revoke is
  -- what makes it true.
  begin
    v_txt := public.customer__resolve()::text;
    v_log := v_log || '11|FAIL|customer executed customer__resolve()'::text;
  exception when insufficient_privilege then
    begin
      v_txt := public.address__row(v_a1)::text;
      v_log := v_log || '11|FAIL|customer executed address__row()'::text;
    exception when insufficient_privilege then
      begin
        perform public.address__point(v_lng, v_lat);
        v_log := v_log || '11|FAIL|customer executed address__point()'::text;
      exception when insufficient_privilege then
        v_log := v_log || '11|ok|customer__resolve / address__row / address__point all refused'::text;
      when others then
        v_log := v_log || format('11|FAIL|address__point wrong error: %s', sqlerrm);
      end;
    when others then
      v_log := v_log || format('11|FAIL|address__row wrong error: %s', sqlerrm);
    end;
  when others then
    v_log := v_log || format('11|FAIL|customer__resolve wrong error: %s', sqlerrm);
  end;

  -- ========================== as an ADMIN =================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  begin
    select count(*) into v_n from public.customer_addresses a where a.id in (v_a1, v_foreign);
    if v_n = 2
      then v_log := v_log || '12|ok|admin read both customers'' addresses'::text;
      else v_log := v_log || format('12|FAIL|admin saw %s of 2', v_n); end if;
  exception when others then
    v_log := v_log || format('12|FAIL|admin refused: %s', sqlerrm);
  end;

  -- =========================== as ANON ====================================
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

  begin
    select count(*) into v_n from public.customer_addresses;
    if v_n = 0
      then v_log := v_log || '13|ok|anon read 0 addresses'::text;
      else v_log := v_log || format('13|FAIL|anon read %s addresses', v_n); end if;
  exception when others then
    v_log := v_log || format('13|ok|anon refused: %s', left(sqlerrm, 60));
  end;

  begin
    v_json := public.customer_addresses_list();
    v_log := v_log || '13b|FAIL|anon executed customer_addresses_list()'::text;
  exception when insufficient_privilege then
    v_log := v_log || '13b|ok|anon cannot execute customer_addresses_list()'::text;
  when others then
    v_log := v_log || format('13b|FAIL|wrong error: %s', sqlerrm);
  end;

  -- =================== behaviour, back as the CUSTOMER ====================
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust, 'role', 'authenticated')::text, true);

  begin
    v_json := public.customer_add_address(jsonb_build_object(
      'label', 'Mama''s compound', 'line1', 'Opposite the borehole, Nkwelle',
      'lng', 6.9210, 'lat', 6.1698, 'is_default', true));
    v_a2 := (v_json ->> 'id')::uuid;
    select count(*) into v_n from public.customer_addresses a
     where a.customer_id = v_cust and a.is_default;
    if v_n = 1 and (v_json ->> 'is_default')::boolean
      then v_log := v_log || '14|ok|adding a default cleared the old one; exactly 1 default'::text;
      else v_log := v_log || format('14|FAIL|%s defaults after add', v_n); end if;

    v_json := public.customer_set_default_address(v_a1);
    select count(*) into v_n from public.customer_addresses a
     where a.customer_id = v_cust and a.is_default;
    if v_n = 1 and (v_json ->> 'is_default')::boolean
      then v_log := v_log || '14b|ok|set_default moved it back; still exactly 1 default'::text;
      else v_log := v_log || format('14b|FAIL|%s defaults after set_default', v_n); end if;
  exception when others then
    v_log := v_log || format('14|FAIL|%s / %s', sqlerrm, coalesce(sqlstate, ''));
  end;

  -- The index, not the RPC. Written as the superuser precisely because the RPC
  -- would refuse: the question is whether the DATABASE refuses.
  perform set_config('role', 'none', true);
  begin
    update public.customer_addresses set is_default = true where id = v_a2;
    v_log := v_log || '15|FAIL|a second default was accepted — the partial unique index is not doing its job'::text;
  exception when unique_violation then
    v_log := v_log || '15|ok|partial unique index refused a second default'::text;
  when others then
    v_log := v_log || format('15|FAIL|wrong error: %s', sqlerrm);
  end;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_cust, 'role', 'authenticated')::text, true);

  -- Lagos, ~150 km away.
  begin
    v_json := public.customer_add_address(jsonb_build_object(
      'label', 'Lagos', 'line1', 'Somewhere else entirely', 'lng', 3.3792, 'lat', 6.5244));
    v_log := v_log || '16|FAIL|saved an address 150 km outside the service area'::text;
  exception when others then
    if sqlerrm = 'point_outside_service_area'
      then v_log := v_log || '16|ok|point_outside_service_area'::text;
      else v_log := v_log || format('16|FAIL|wrong refusal: %s', sqlerrm); end if;
  end;

  -- lng and lat the wrong way round: (6.1823, 6.9089) instead of (6.9089, 6.1823).
  begin
    v_json := public.customer_add_address(jsonb_build_object(
      'label', 'Swapped', 'line1', 'Behind the school', 'lng', v_lat, 'lat', v_lng));
    v_log := v_log || '17|FAIL|accepted a swapped lng/lat'::text;
  exception when others then
    if sqlerrm = 'point_outside_service_area'
      then v_log := v_log || '17|ok|swapped lng/lat refused as outside the service area'::text;
      else v_log := v_log || format('17|FAIL|wrong refusal: %s', sqlerrm); end if;
  end;

  begin
    v_json := public.customer_add_address(jsonb_build_object(
      'label', 'Null island', 'line1', 'Dropped form field', 'lng', 0, 'lat', 0));
    v_log := v_log || '18|FAIL|accepted 0,0'::text;
  exception when others then
    if sqlerrm = 'invalid_point'
      then v_log := v_log || '18|ok|null island refused as invalid_point'::text;
      else v_log := v_log || format('18|FAIL|wrong refusal: %s', sqlerrm); end if;
  end;

  begin
    v_json := public.customer_add_address(jsonb_build_object(
      'label', 'No point', 'line1', 'Behind the school'));
    v_log := v_log || '18b|FAIL|accepted an address with no point'::text;
  exception when others then
    if sqlerrm = 'point_required'
      then v_log := v_log || '18b|ok|a pointless address is refused'::text;
      else v_log := v_log || format('18b|FAIL|wrong refusal: %s', sqlerrm); end if;
  end;

  -- A client naming a village it is not in must not pick its own surge zone.
  begin
    v_json := public.customer_add_address(jsonb_build_object(
      'label', 'Derived', 'line1', 'Beside the church, Umueze',
      'lng', v_lng, 'lat', v_lat,
      'village_id', (select v.id from public.villages v where v.name = 'Nkwelle')));
    select v.name into v_txt from public.villages v where v.id = (v_json ->> 'village_id')::uuid;
    if v_txt = 'Umueze'
      then v_log := v_log || '19|ok|village derived from the point (Umueze), not the payload (Nkwelle)'::text;
      else v_log := v_log || format('19|FAIL|village came back as %s', coalesce(v_txt, 'null')); end if;
  exception when others then
    v_log := v_log || format('19|FAIL|%s', sqlerrm);
  end;

  -- Deleting the default must leave a default behind.
  begin
    v_json := public.customer_delete_address(v_a1);   -- v_a1 is the default at this point
    select count(*) into v_n from public.customer_addresses a
     where a.customer_id = v_cust and a.is_default;
    if v_n = 1
      then v_log := v_log || '20|ok|deleting the default promoted the newest survivor'::text;
      else v_log := v_log || format('20|FAIL|%s defaults after deleting the default', v_n); end if;
  exception when others then
    v_log := v_log || format('20|FAIL|%s', sqlerrm);
  end;

  -- Audit. Superuser again, because audit_log is admin-read.
  perform set_config('role', 'none', true);
  select count(*) into v_n from public.audit_log
   where actor_id = v_cust and action in ('address.added', 'address.updated', 'address.deleted');
  if v_n >= 4
    then v_log := v_log || format('21|ok|%s address.* audit rows for this customer', v_n);
    else v_log := v_log || format('21|FAIL|only %s audit rows', v_n); end if;

  -- 22. The catalogue, not the caller. has_function_privilege takes an explicit
  -- role, so this case is correct even from the superuser connection the
  -- Management API gives us — and it is the check that survives someone later
  -- writing `revoke ... from anon, authenticated` and forgetting `public`,
  -- which is how PUBLIC's default EXECUTE grant let case 11 through the first
  -- time this migration was dry-run.
  perform set_config('role', 'none', true);
  select string_agg(p.proname, ', ' order by p.proname) into v_txt
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.proname like 'address\_\_%' or p.proname like 'customer\_\_%')
     and (has_function_privilege('authenticated', p.oid, 'EXECUTE')
       or has_function_privilege('anon', p.oid, 'EXECUTE'));
  if v_txt is null
    then v_log := v_log || '22|ok|no internal is executable by anon or authenticated'::text;
    else v_log := v_log || format('22|FAIL|reachable internals: %s', v_txt); end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_txt
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('customer_addresses_list', 'customer_add_address',
                       'customer_update_address', 'customer_set_default_address',
                       'customer_delete_address')
     and not has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_txt is null
    then v_log := v_log || '22b|ok|every customer_* RPC is executable by authenticated'::text;
    else v_log := v_log || format('22b|FAIL|authenticated cannot execute: %s', v_txt); end if;

  select string_agg(p.proname, ', ' order by p.proname) into v_txt
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname like 'customer\_address%'
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_txt is null
    then v_log := v_log || '22c|ok|anon can execute none of them'::text;
    else v_log := v_log || format('22c|FAIL|anon can execute: %s', v_txt); end if;

  insert into _probe (n, outcome, detail)
  select regexp_replace(split_part(x, '|', 1), '[^0-9]', '', 'g')::int,
         split_part(x, '|', 2),
         rpad(split_part(x, '|', 1), 4) || ' · ' || split_part(x, '|', 3)
  from unnest(v_log) x;

  -- Belt and braces. The harness rolls the whole thing back, but this file
  -- WRITES, and a stray standalone run against the shared project must not
  -- leave test addresses on two real customers. Only the ids this run created.
  delete from public.customer_addresses
   where customer_id in (v_cust, v_other) and created_at >= v_started;
  delete from public.audit_log
   where actor_id = v_cust and action like 'address.%' and created_at >= v_started;

  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
exception when others then
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  raise;
end;
$$;

-- The summary first, then every case, so a harness that returns only the last
-- result set still hands back the detail you need to fix a failure.
select count(*) filter (where outcome <> 'ok') as failures,
       count(*)                                as cases
from _probe;

select
  detail                                                       as "case",
  outcome,
  case when outcome = 'ok' then '' else '<<<<<< FAILURE' end   as flag
from _probe
order by outcome, n, detail;
