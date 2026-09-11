-- Who can read a rider's billing state — proved as the real roles (Amaka).
--
--   supabase db query --linked -f scripts/qa/runner-billing-access.sql
--
-- This file exists because the two defects `20260911000009` fixes were invisible
-- to every other kind of test I ran. The Management API connects as a superuser:
-- every `revoke` is a no-op against it, and `auth.uid()` is null so every
-- `has_role(auth.uid(), 'admin')` guard takes its internal branch. A migration
-- proved correct that way is proved correct for one caller, and it is the caller
-- nobody in production ever is.
--
-- So every case below runs under `set role authenticated` with a real uid in
-- `request.jwt.claims` — once as an admin, once as a rider — and the result comes
-- back as a table rather than as notices, because a notice does not survive the
-- Management API and a silent pass would be indistinguishable from a silent skip.
--
--   1  an admin reads another rider's plan state            (was: no_runner)
--   2  an admin reads another rider's entitlements          (was: no_runner)
--   3  an admin reads another rider's feature gate          (was: no_runner)
--   4  an admin reads the runner_billing_state view         (was: permission denied)
--   5  a rider reads their own row from that view           (was: permission denied)
--   6  a rider sees ONLY their own row in that view
--   7  a rider reads their own plan state with no argument
--   8  a rider naming another rider is refused              (must not have loosened)
--   9  a rider cannot execute runner__billing_state directly, and gets no rows
--      from runner_billing_resolve for anybody but themselves
--
-- Rolled back, and the role is reset on every exit path.
begin;

create temporary table _probe (n int, outcome text, detail text) on commit drop;

do $$
declare
  v_admin uuid;
  v_rider uuid;
  v_other uuid;
  v_n     bigint;
  v_txt   text;
  v_err   text;
  v_ok    boolean;
  v_log   text[] := '{}';
  v_fails int := 0;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;
  if v_admin is null then raise exception 'no admin in the database to probe with'; end if;

  -- Two riders, and the admin must be neither, or case 8 proves nothing.
  select r.user_id into v_rider from public.runners r where r.user_id <> v_admin order by r.user_id limit 1;
  select r.user_id into v_other from public.runners r where r.user_id not in (v_admin, v_rider) order by r.user_id limit 1;
  if v_rider is null or v_other is null then raise exception 'need two riders who are not the admin'; end if;

  -- ========================= as an ADMIN ==================================
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  begin
    v_txt := public.runner_plan_state(v_rider) ->> 'runner_id';
    if v_txt is distinct from v_rider::text
      then v_log := v_log || format('1|FAIL|admin got %s', coalesce(v_txt, 'null'));
      else v_log := v_log || '1|ok|admin read runner_plan_state(another rider)'::text; end if;
  exception when others then
    v_log := v_log || format('1|FAIL|admin refused: %s', sqlerrm);
  end;

  begin
    v_ok := 'payouts' = any (public.runner_entitlements(v_rider));
    if not v_ok
      then v_log := v_log || '2|FAIL|admin read no payouts entitlement'::text;
      else v_log := v_log || '2|ok|admin read runner_entitlements(another rider)'::text; end if;
  exception when others then
    v_log := v_log || format('2|FAIL|admin refused: %s', sqlerrm);
  end;

  begin
    v_ok := public.runner_has_feature(v_rider, 'payouts');
    if not v_ok
      then v_log := v_log || '3|FAIL|admin read payouts as false'::text;
      else v_log := v_log || '3|ok|admin read runner_has_feature(another rider, payouts)'::text; end if;
  exception when others then
    v_log := v_log || format('3|FAIL|admin refused: %s', sqlerrm);
  end;

  begin
    select count(*) into v_n from public.runner_billing_state;
    if v_n < (select count(*) from public.runners)
      then v_log := v_log || format('4|FAIL|admin saw %s of %s riders', v_n, (select count(*) from public.runners));
      else v_log := v_log || format('4|ok|admin read %s rows from runner_billing_state', v_n); end if;
  exception when others then
    v_log := v_log || format('4|FAIL|admin refused the view: %s', sqlerrm);
  end;

  -- ========================== as a RIDER ==================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_rider, 'role', 'authenticated')::text, true);

  begin
    select count(*) into v_n from public.runner_billing_state;
    if v_n <> 1 then
      v_log := v_log || format('5|FAIL|rider saw %s rows, expected exactly 1', v_n);
      v_log := v_log || '6|FAIL|not evaluated'::text;
    else
      v_log := v_log || '5|ok|rider read their own row from runner_billing_state'::text;
      select s.runner_id::text into v_txt from public.runner_billing_state s;
      if v_txt is distinct from v_rider::text
        then v_log := v_log || format('6|FAIL|rider saw somebody else (%s)', v_txt);
        else v_log := v_log || '6|ok|and it is their own row, nobody else''s'::text; end if;
    end if;
  exception when others then
    v_log := v_log || format('5|FAIL|rider refused the view: %s', sqlerrm);
    v_log := v_log || '6|FAIL|not evaluated'::text;
  end;

  begin
    v_txt := public.runner_plan_state() ->> 'runner_id';
    if v_txt is distinct from v_rider::text
      then v_log := v_log || format('7|FAIL|rider resolved to %s', coalesce(v_txt, 'null'));
      else v_log := v_log || '7|ok|rider read their own runner_plan_state() with no argument'::text; end if;
  exception when others then
    v_log := v_log || format('7|FAIL|rider refused their own state: %s', sqlerrm);
  end;

  v_err := null;
  begin
    perform public.runner_plan_state(v_other);
  exception when others then
    v_err := sqlerrm;
  end;
  if v_err is null then
    v_log := v_log || '8|FAIL|a rider read another rider''s plan state'::text;
  elsif v_err <> 'forbidden' then
    v_log := v_log || format('8|FAIL|refused with %s rather than forbidden', v_err);
  else
    v_log := v_log || '8|ok|rider naming another rider: forbidden'::text;
  end if;

  v_err := null;
  begin
    perform * from public.runner__billing_state(v_other);
  exception when others then
    v_err := sqlerrm;
  end;
  if v_err is null then
    v_log := v_log || '9|FAIL|a rider executed runner__billing_state directly, which reads anybody''s rate and override note'::text;
  else
    select count(*) into v_n from public.runner_billing_resolve(v_other);
    if v_n <> 0
      then v_log := v_log || format('9|FAIL|runner_billing_resolve gave a rider %s rows for another rider', v_n);
      else v_log := v_log || format('9|ok|internal refused (%s), and the resolver returned 0 rows for another rider',
                                    left(v_err, 34)); end if;
  end if;

  perform set_config('role', 'none', true);

  insert into _probe (n, outcome, detail)
  select split_part(x, '|', 1)::int, split_part(x, '|', 2), split_part(x, '|', 3)
  from unnest(v_log) x;

  select count(*) into v_fails from _probe where outcome = 'FAIL';
  if v_fails > 0 then
    raise warning '% of 9 role-probe cases FAILED', v_fails;
  end if;
exception when others then
  perform set_config('role', 'none', true);
  raise;
end $$;

select n, outcome, detail from _probe order by n;

rollback;
