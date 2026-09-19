-- Admin-control P1: plans decide featured and priority dispatch.
--
--   node scripts/qa/migration-dry-run.mjs \
--     scripts/qa/ac-p1-before.sql \
--     supabase/migrations/20260918000031_plans_decide_featured_and_priority.sql \
--     scripts/qa/ac-p1-plans.test.sql
--
-- (After the migration is applied, run it with the migration left out:
--  `migration-dry-run.mjs scripts/qa/ac-p1-before.sql scripts/qa/ac-p1-plans.test.sql`;
--  the "unchanged" checks then compare the live state with itself.)
--
-- Writes overrides, plans and settings as the QA admin and rolls every one of
-- them back. Never run outside `migration-dry-run.mjs`.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

create temp table p1_out (n int, check_name text, ok boolean, detail text) on commit drop;
grant select, insert on p1_out to authenticated, anon;

create temp table p1_fx (k text primary key, id uuid) on commit drop;
grant select on p1_fx to authenticated, anon;
insert into p1_fx values
  ('admin',    (select u.id from auth.users u where u.email = 'qa-admin@errand.test')),
  ('customer', (select p.id from public.profiles p join public.user_roles ur on ur.user_id = p.id and ur.role = 'customer'
                 where p.village_id is not null order by p.display_name limit 1)),
  ('pro_runner',  (select r.user_id from public.runners r join public.runner_subscriptions s on s.runner_id = r.user_id
                    join public.subscription_plans p on p.id = s.plan_id
                   where p.code = 'runner_pro' and public.dispatch__plan_boost(r.user_id) = 2 order by r.user_id limit 1)),
  ('plus_runner', (select r.user_id from public.runners r join public.runner_subscriptions s on s.runner_id = r.user_id
                    join public.subscription_plans p on p.id = s.plan_id
                   where p.code = 'runner_plus' and s.status in ('active', 'trialing') order by r.user_id limit 1)),
  ('free_runner', (select r.user_id from public.runners r
                   where public.dispatch__plan_boost(r.user_id) = 0
                     and not exists (select 1 from public.runner_feature_overrides f where f.runner_id = r.user_id)
                   order by r.user_id limit 1)),
  ('starter_vendor', (select v.id from public.vendors v where v.name = 'Chidera Pharmacy')),
  ('pro_vendor',     (select v.id from public.vendors v where v.name = 'Oyeagu Provisions')),
  ('owner_pro_vendor', (select v.owner_id from public.vendors v where v.name = 'Oyeagu Provisions'));

insert into p1_out select 0, 'fixtures present', bool_and(id is not null), string_agg(k || '=' || coalesce(id::text, 'NULL'), ' ') from p1_fx;

-- ---------------------------------------------------------------------------
-- A. Nothing that was true before has changed.
-- ---------------------------------------------------------------------------

insert into p1_out
select 1, 'vendor__entitlements unchanged for every stall',
       count(*) filter (where b.ent is distinct from public.vendor__entitlements(b.vendor_id)) = 0,
       count(*) || ' stalls, ' || count(*) filter (where b.ent is distinct from public.vendor__entitlements(b.vendor_id)) || ' differ'
from p1_before_vendor b;

insert into p1_out
select 2, 'vendor_billing_resolve unchanged for every stall (internal caller)',
       count(*) filter (where b.bill is distinct from (select to_jsonb(s) from public.vendor_billing_resolve(b.vendor_id) s)) = 0,
       count(*) || ' stalls'
from p1_before_vendor b;

-- The one intended change: a rider whose plan carries a boost now holds
-- priority_dispatch (Runner Plus gained the feature). Every other feature, and
-- everything else in the entitlements, is as it was.
insert into p1_out
select 3, 'runner__entitlements unchanged but for priority_dispatch on boosted plans',
       count(*) filter (where (b.ent -> 'features') - 'priority_dispatch'
                              is distinct from (public.runner__entitlements(b.runner_id) -> 'features') - 'priority_dispatch'
                           or (b.ent - 'features' - 'reasons' - 'locked_features' - 'enabled_features')
                              is distinct from (public.runner__entitlements(b.runner_id) - 'features' - 'reasons' - 'locked_features' - 'enabled_features')) = 0
       and count(*) filter (where (b.ent -> 'features' ->> 'priority_dispatch')
                                  is distinct from (public.runner__entitlements(b.runner_id) -> 'features' ->> 'priority_dispatch')
                              and b.boost = 0) = 0,
       count(*) || ' riders, priority_dispatch newly on for '
         || count(*) filter (where (b.ent -> 'features' ->> 'priority_dispatch')
                                   is distinct from (public.runner__entitlements(b.runner_id) -> 'features' ->> 'priority_dispatch'))
         || ' (all on a boosted plan)'
from p1_before_runner b;

insert into p1_out
select 4, 'every rider''s dispatch boost unchanged',
       count(*) filter (where b.boost is distinct from public.dispatch__plan_boost(b.runner_id)) = 0,
       string_agg(b.boost || '->' || public.dispatch__plan_boost(b.runner_id), ' ' order by b.runner_id)
from p1_before_runner b;

-- ---------------------------------------------------------------------------
-- B. The one-key functions agree with the full ones, for every key.
-- ---------------------------------------------------------------------------

insert into p1_out
select 5, 'vendor__feature_on = vendor__entitlements, every stall x key',
       count(*) filter (where public.vendor__feature_on(v.id, k)
                          is distinct from coalesce((public.vendor__entitlements(v.id) -> 'features' ->> k)::boolean, false)) = 0,
       count(*) || ' pairs'
from public.vendors v, unnest(public.billing__feature_keys() || array['not_a_feature']) k;

insert into p1_out
select 6, 'runner__feature_on = runner__entitlements, every rider x key',
       count(*) filter (where public.runner__feature_on(r.user_id, k)
                          is distinct from coalesce((public.runner__entitlements(r.user_id) -> 'features' ->> k)::boolean, false)) = 0,
       count(*) || ' pairs'
from public.runners r, unnest(public.billing__feature_keys('runner') || array['not_a_feature']) k;

-- ---------------------------------------------------------------------------
-- C. The ceiling.
-- ---------------------------------------------------------------------------

insert into p1_out
select 7, 'ceiling is 9 with grade points 0/10/20/30', public.dispatch__max_boost() = 9, public.dispatch__max_boost()::text;

insert into p1_out
select 8, 'every runner plan with a boost lists priority_dispatch',
       not exists (select 1 from public.subscription_plans p
                    where p.audience = 'runner' and p.dispatch_boost > 0 and not ('priority_dispatch' = any (p.features))),
       (select string_agg(code || ':' || dispatch_boost || ':' || ('priority_dispatch' = any (features)), ' ' order by sort_order)
          from public.subscription_plans where audience = 'runner');

-- ---------------------------------------------------------------------------
-- D. As the QA admin: grants, withdrawals, plans, the ceiling.
-- ---------------------------------------------------------------------------

do $t$
declare
  v_admin   uuid := (select id from p1_fx where k = 'admin');
  v_pro     uuid := (select id from p1_fx where k = 'pro_runner');
  v_plus    uuid := (select id from p1_fx where k = 'plus_runner');
  v_free    uuid := (select id from p1_fx where k = 'free_runner');
  v_starter uuid := (select id from p1_fx where k = 'starter_vendor');
  v_provend uuid := (select id from p1_fx where k = 'pro_vendor');
  v_plan    uuid;
  v_res     jsonb;
  v_err     text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- 9. Withdraw priority dispatch from one Runner Pro rider: the boost goes.
  perform public.admin_set_runner_feature(v_pro, 'priority_dispatch', false, 'qa');
  insert into p1_out values (9, 'withdrawing priority_dispatch from a Pro rider removes the boost',
    public.dispatch__plan_boost(v_pro) = 0, 'boost ' || public.dispatch__plan_boost(v_pro));
  perform public.admin_set_runner_feature(v_pro, 'priority_dispatch', null, 'qa');
  insert into p1_out values (10, 'clearing the override gives it back',
    public.dispatch__plan_boost(v_pro) = 2, 'boost ' || public.dispatch__plan_boost(v_pro));

  -- 11. Grant it to a rider with no boost: dispatch.granted_boost (1).
  perform public.admin_set_runner_feature(v_free, 'priority_dispatch', true, 'qa');
  insert into p1_out values (11, 'a grant gives a free rider dispatch.granted_boost (1)',
    public.dispatch__plan_boost(v_free) = 1, 'boost ' || public.dispatch__plan_boost(v_free));

  -- 12. An admin 0 is honoured.
  perform public.admin_update_setting('dispatch.granted_boost', '0'::jsonb, 'qa');
  insert into p1_out values (12, 'dispatch.granted_boost 0: the grant gives nothing',
    public.dispatch__plan_boost(v_free) = 0, 'boost ' || public.dispatch__plan_boost(v_free));
  perform public.admin_update_setting('dispatch.granted_boost', '1'::jsonb, 'qa');

  -- 13. A grant never lowers a plan's boost: Pro rider + grant stays 2.
  perform public.admin_set_runner_feature(v_pro, 'priority_dispatch', true, 'qa');
  insert into p1_out values (13, 'a grant on a Pro rider keeps the plan''s larger boost',
    public.dispatch__plan_boost(v_pro) = 2, 'boost ' || public.dispatch__plan_boost(v_pro));

  -- 14. Plan boost ceiling: 9 accepted, 10 refused.
  select id into v_plan from public.subscription_plans where code = 'runner_plus';
  v_res := public.admin_upsert_plan(jsonb_build_object('id', v_plan, 'dispatch_boost', 9));
  insert into p1_out values (14, 'a plan boost of 9 is accepted (ceiling 9)',
    (v_res ->> 'dispatch_boost')::int = 9 and public.dispatch__plan_boost(v_plus) = 9,
    'plan ' || (v_res ->> 'dispatch_boost') || ', rider ' || public.dispatch__plan_boost(v_plus));
  begin
    perform public.admin_upsert_plan(jsonb_build_object('id', v_plan, 'dispatch_boost', 10));
    v_err := 'accepted';
  exception when others then v_err := sqlerrm;
  end;
  insert into p1_out values (15, 'a plan boost of 10 is refused', v_err = 'dispatch_boost_out_of_range', v_err);

  -- 16. Narrow the grade gap: the ceiling follows and the stored 9 is clamped on read.
  perform public.admin_update_setting('dispatch.grade_points', '{"bronze":0,"silver":5,"gold":20,"platinum":30}'::jsonb, 'qa');
  insert into p1_out values (16, 'grade gap 5: ceiling 4, a stored boost of 9 reads as 4',
    public.dispatch__max_boost() = 4 and public.dispatch__plan_boost(v_plus) = 4,
    'ceiling ' || public.dispatch__max_boost() || ', rider ' || public.dispatch__plan_boost(v_plus));
  perform public.admin_update_setting('dispatch.grade_points', '{"bronze":0,"silver":10,"gold":20,"platinum":30}'::jsonb, 'qa');

  -- 17. Features nothing reads cannot start being sold ...
  begin
    perform public.admin_upsert_plan(jsonb_build_object('id', v_plan, 'features',
      to_jsonb((select features from public.subscription_plans where id = v_plan) || array['surge_access'])));
    v_err := 'accepted';
  exception when others then v_err := sqlerrm;
  end;
  insert into p1_out values (17, 'adding surge_access to Runner Plus is refused', v_err = 'feature_not_in_use', v_err);

  -- 18. ... but a plan that already carries one can still be saved.
  select id into v_plan from public.subscription_plans where code = 'runner_pro';
  v_res := public.admin_upsert_plan(jsonb_build_object('id', v_plan, 'price_kobo', 500000,
             'features', to_jsonb((select features from public.subscription_plans where id = v_plan))));
  insert into p1_out values (18, 'Runner Pro, which carries surge_access, can still be saved',
    v_res ->> 'code' = 'runner_pro', coalesce(v_res ->> 'features', 'null'));

  select id into v_plan from public.subscription_plans where code = 'starter';
  begin
    perform public.admin_upsert_plan(jsonb_build_object('id', v_plan, 'features',
      to_jsonb((select features from public.subscription_plans where id = v_plan) || array['priority_dispatch'])));
    v_err := 'accepted';
  exception when others then v_err := sqlerrm;
  end;
  insert into p1_out values (19, 'adding vendor priority_dispatch to Starter is refused', v_err = 'feature_not_in_use', v_err);

  -- 20. Featured listing is in use: Starter may start selling it.
  v_res := public.admin_upsert_plan(jsonb_build_object('id', v_plan, 'features',
             to_jsonb((select features from public.subscription_plans where id = v_plan) || array['featured_listing'])));
  insert into p1_out values (20, 'adding featured_listing to Starter is accepted',
    (v_res -> 'features') ? 'featured_listing', v_res ->> 'features');
  -- An active Starter stall now holds it through its plan; an expired one does
  -- not, because a lapse locks featured_listing.
  perform public.admin_set_vendor_feature((select id from public.vendors where name = 'Iya Basira Amala'), 'featured_listing', null, 'qa');
  insert into p1_out values (21, 'an active Starter stall holds featured_listing through its plan',
    public.vendor_featured_listing_on((select id from public.vendors where name = 'Iya Basira Amala')), 'Iya Basira Amala, override cleared');
  insert into p1_out values (21, 'an expired Starter stall does not (the lapse locks it)',
    not public.vendor_featured_listing_on(v_starter), 'Chidera Pharmacy');
  perform public.admin_set_vendor_feature((select id from public.vendors where name = 'Iya Basira Amala'), 'featured_listing', true, 'qa');
  perform public.admin_upsert_plan(jsonb_build_object('id', v_plan, 'features',
    to_jsonb(array_remove((select features from public.subscription_plans where id = v_plan), 'featured_listing'))));

  -- 22-23. Grants of an unread feature are refused; withdrawals are not.
  begin
    perform public.admin_set_vendor_feature(v_starter, 'priority_dispatch', true, 'qa');
    v_err := 'accepted';
  exception when others then v_err := sqlerrm;
  end;
  insert into p1_out values (22, 'granting a stall priority_dispatch is refused', v_err = 'feature_not_in_use', v_err);
  v_res := public.admin_set_vendor_feature(v_provend, 'priority_dispatch', false, 'qa');
  insert into p1_out values (23, 'withdrawing it is still allowed',
    (v_res -> 'features' ->> 'priority_dispatch')::boolean is false, v_res -> 'features' ->> 'priority_dispatch');
  begin
    perform public.admin_set_runner_feature(v_free, 'surge_access', true, 'qa');
    v_err := 'accepted';
  exception when others then v_err := sqlerrm;
  end;
  insert into p1_out values (24, 'granting a rider surge_access is refused', v_err = 'feature_not_in_use', v_err);

  -- 25. The admin feature list.
  v_res := public.admin_billing_features('vendor');
  insert into p1_out values (25, 'admin_billing_features(vendor): priority_dispatch not in use, featured_listing in use',
    exists (select 1 from jsonb_array_elements(v_res) e where e ->> 'key' = 'priority_dispatch' and (e ->> 'in_use')::boolean is false)
    and exists (select 1 from jsonb_array_elements(v_res) e where e ->> 'key' = 'featured_listing' and (e ->> 'in_use')::boolean),
    (select string_agg((e ->> 'key') || case when (e ->> 'in_use')::boolean then '' else '(unused)' end || (e ->> 'plans'), ' ')
       from jsonb_array_elements(v_res) e));
  v_res := public.admin_billing_features('runner');
  insert into p1_out values (26, 'admin_billing_features(runner): surge_access not in use, trips never gated',
    exists (select 1 from jsonb_array_elements(v_res) e where e ->> 'key' = 'surge_access' and (e ->> 'in_use')::boolean is false)
    and exists (select 1 from jsonb_array_elements(v_res) e where e ->> 'key' = 'trips' and (e ->> 'never_gated')::boolean),
    jsonb_array_length(v_res) || ' keys');
  insert into p1_out values (27, 'admin_dispatch_boost_ceiling() as admin', public.admin_dispatch_boost_ceiling() = 9,
    public.admin_dispatch_boost_ceiling()::text);

  -- Featured by grant and by withdrawal, for section E below.
  perform public.admin_set_vendor_feature(v_starter, 'featured_listing', true, 'qa');
  perform public.admin_set_vendor_feature(v_provend, 'featured_listing', false, 'qa');

  perform set_config('request.jwt.claims', '', true);
end
$t$;

-- The reference, computed as the internal caller from the full eleven-key
-- function rather than from the one-key function the view uses.
create temp table p1_expect on commit drop as
select v.id, v.name, v.is_featured as star,
       v.is_featured or coalesce((public.vendor__entitlements(v.id) -> 'features' ->> 'featured_listing')::boolean, false) as featured
from public.vendors v;
grant select on p1_expect to authenticated, anon;

-- ---------------------------------------------------------------------------
-- E. As a real signed-in customer, under RLS.
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select id from p1_fx where k = 'customer'), 'role', 'authenticated')::text, true);

insert into p1_out
select 28, 'customer: featured = star OR featured_listing, for every listed stall',
       count(*) > 0 and count(*) filter (where cv.is_featured is distinct from e.featured) = 0,
       string_agg(cv.name || case when cv.is_featured then ' F' || case when e.star then '*' else '' end else '' end,
                  ', ' order by cv.name)
from public.customer_vendors cv join p1_expect e on e.id = cv.id;

insert into p1_out
select 29, 'customer: a grant features a stall with no star and no plan feature', cv.is_featured, cv.name
from public.customer_vendors cv where cv.id = (select id from p1_fx where k = 'starter_vendor');

insert into p1_out
select 30, 'customer: a withdrawal un-features a Pro stall with no star', not cv.is_featured, cv.name
from public.customer_vendors cv where cv.id = (select id from p1_fx where k = 'pro_vendor');

insert into p1_out
select 31, 'customer: vendor_billing_resolve returns nothing for any stall',
       not exists (select 1 from public.vendors v, public.vendor_billing_resolve(v.id)), 'rows hidden';

do $t$
declare v_err text;
begin
  begin
    perform public.vendor__feature_on((select id from p1_fx where k = 'pro_vendor'), 'featured_listing');
    v_err := 'executed';
  exception when others then v_err := sqlstate || ' ' || sqlerrm;
  end;
  insert into p1_out values (32, 'customer: vendor__feature_on is not executable', v_err like '42501%', v_err);
  begin
    perform public.admin_billing_features('vendor');
    v_err := 'executed';
  exception when others then v_err := sqlerrm;
  end;
  insert into p1_out values (33, 'customer: admin_billing_features is forbidden', v_err = 'forbidden', v_err);
end
$t$;

-- The owner of the Pro stall sees their own billing row and nobody else's.
select set_config('request.jwt.claims',
       json_build_object('sub', (select id from p1_fx where k = 'owner_pro_vendor'), 'role', 'authenticated')::text, true);
insert into p1_out
select 34, 'owner: vendor_billing_resolve shows their stall only',
       (select count(*) from public.vendors v, public.vendor_billing_resolve(v.id)) = 1
       and exists (select 1 from public.vendor_billing_resolve((select id from p1_fx where k = 'pro_vendor'))),
       (select count(*) from public.vendors v, public.vendor_billing_resolve(v.id))::text || ' row(s)';

reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
insert into p1_out
select 35, 'anon: the catalogue still reads, featured included', count(*) > 0,
       count(*) || ' stalls, ' || count(*) filter (where is_featured) || ' featured'
from public.customer_vendors;
reset role;

select n, check_name, ok, detail from p1_out order by n;
