-- Admin-control build, DB-1, K1-K3: the referral programme is the admin's.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260918000011_the_referral_programme_is_the_admins.sql \
--     scripts/qa/ac-k1k3-referrals.test.sql
--   (after the push: node scripts/qa/migration-dry-run.mjs scripts/qa/ac-k1k3-referrals.test.sql)
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
-- Every scenario is a real invitation: a fresh customer applies a real code with
-- `customer_apply_referral_code` (their uid in the JWT claims), places a real
-- order with `place_order` from their own wallet, and the rider delivers it with
-- `runner_confirm_delivery` (the rider's uid in the claims), which calls
-- `settle__referral`. Each scenario then raises to roll itself back, so the next
-- starts from the same state. Settings are changed inside the scenario only.
-- Each line ends PASS or FAIL.
-- ============================================================================

do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists kr_results (n int generated always as identity, step text, detail text);
create temp table if not exists kr_ctx (k text primary key, v text);

create or replace function pg_temp.kr_as(_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when _uid is null then '' else json_build_object('sub', _uid::text, 'role', 'authenticated')::text end, true);
$$;

create or replace function pg_temp.kr_ctx(_k text) returns uuid language sql as $$
  select v::uuid from kr_ctx where k = _k;
$$;

create or replace function pg_temp.kr_set(_key text, _value jsonb) returns void language sql as $$
  update public.admin_settings set value = _value where key = _key;
$$;

-- The invitee applies the referrer's code, as themselves.
create or replace function pg_temp.kr_apply() returns jsonb language plpgsql as $$
declare v_out jsonb;
begin
  perform pg_temp.kr_as(pg_temp.kr_ctx('invitee'));
  v_out := public.customer_apply_referral_code((select c.v from kr_ctx c where c.k = 'code'));
  perform pg_temp.kr_as(null);
  return v_out;
end $$;

-- The invitee's first order: placed as them from their wallet, handed to the
-- rider, delivered by the rider through runner_confirm_delivery. Returns the order.
create or replace function pg_temp.kr_deliver(_type text default 'vendor_order') returns uuid language plpgsql as $$
declare
  v_inv   uuid := pg_temp.kr_ctx('invitee');
  v_rider uuid := pg_temp.kr_ctx('rider');
  v_p     jsonb;
  v_id    uuid;
begin
  perform pg_temp.kr_as(pg_temp.kr_ctx('admin'));
  perform public.admin_adjust_wallet(v_inv, 5000000, 'QA referral dry run float');
  perform pg_temp.kr_as(v_inv);
  if _type = 'custom_errand' then
    v_p := public.place_order(jsonb_build_object(
      'type', 'custom_errand',
      'errand', jsonb_build_object('description', 'QA referral: buy a crate of bottled water at the market and bring it to the gate.',
                                   'budget_kobo', 400000),
      'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
      'payment_method', 'wallet', 'tip_kobo', 0, 'idempotency_key', gen_random_uuid()::text));
  else
    v_p := public.place_order(jsonb_build_object(
      'type', 'vendor_order', 'vendor_id', pg_temp.kr_ctx('vendor'),
      'items', (select jsonb_agg(jsonb_build_object('menu_item_id', m.id, 'qty', 1))
                  from (select id from public.menu_items where vendor_id = pg_temp.kr_ctx('vendor') and is_available
                         order by price_kobo desc, id limit 2) m),
      'dropoff', jsonb_build_object('line1', 'Behind the school', 'label', 'Home', 'lng', 6.9089, 'lat', 6.1823),
      'payment_method', 'wallet', 'tip_kobo', 0, 'idempotency_key', gen_random_uuid()::text));
  end if;
  v_id := (v_p ->> 'order_id')::uuid;
  update public.orders set status = 'picked_up', runner_id = v_rider, accepted_at = now(), ready_at = now(),
                           picked_up_at = now(), delivery_otp_hash = null
   where id = v_id;
  if _type = 'custom_errand' then
    update public.custom_errand_details set reimbursement_kobo = 250000,
           receipt_path = v_rider::text || '/qa-referral-receipt.png', spend_recorded_at = now()
     where order_id = v_id;
  end if;
  perform pg_temp.kr_as(v_rider);
  perform public.runner_confirm_delivery(v_id, null, v_rider::text || '/qa-referral-proof.jpg');
  perform pg_temp.kr_as(null);
  return v_id;
end $$;

create or replace function pg_temp.kr_balanced(_order uuid) returns boolean language plpgsql as $$
begin
  perform public.order_settlement_check(_order);
  return true;
exception when others then
  return false;
end $$;

-- What a referral paid, as one line: its row, its wallet rows and ledger rows.
create or replace function pg_temp.kr_line(_ref uuid) returns text language sql as $$
  select format('status %s, referrer paid %s, invitee paid %s, outcome %s, note %s | wallet [%s] | ledger [%s] | view %s/%s',
    r.status, coalesce(r.referrer_reward_kobo::text, 'null'), coalesce(r.invitee_reward_kobo::text, 'null'),
    coalesce(r.outcome_reason, 'null'), coalesce(left(r.admin_note, 40), 'null'),
    coalesce((select string_agg(case when t.wallet_id = r.referrer_id then 'referrer ' else 'invitee ' end || t.amount_kobo, ', ')
                from public.wallet_transactions t where t.related_referral_id = r.id), ''),
    coalesce((select string_agg(pl.signed_kobo::text, ', ') from public.platform_ledger pl
               where pl.source = 'referral' and pl.idempotency_key like 'platform:referral-%:' || r.id::text), ''),
    v.reward_status, v.reward_kobo)
  from public.referrals r join public.admin_referrals v on v.id = r.id where r.id = _ref;
$$;

create or replace function pg_temp.kr_credits(_ref uuid, _side text) returns bigint language sql as $$
  select coalesce(sum(t.amount_kobo), 0)::bigint from public.wallet_transactions t
    join public.referrals r on r.id = t.related_referral_id
   where t.related_referral_id = _ref and t.type = 'referral_credit' and t.status = 'completed'
     and t.wallet_id = case _side when 'referrer' then r.referrer_id else r.invitee_id end;
$$;

-- ----------------------------------------------------------------------------
-- Cast
-- ----------------------------------------------------------------------------
do $cast$
declare
  v_admin uuid; v_vendor uuid; v_owner uuid; v_rider uuid; v_inv uuid; v_inv2 uuid; v_ref uuid; v_code text;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' order by ur.user_id limit 1;
  select v.id, v.owner_id into v_vendor, v_owner from public.vendors v
   where v.status = 'open' and v.owner_id is not null
     and (select count(*) from public.menu_items m where m.vendor_id = v.id and m.is_available) >= 2
   order by v.created_at limit 1;
  select rn.user_id into v_rider from public.runners rn
   where rn.suspended_at is null and coalesce(rn.debt_kobo, 0) = 0 and rn.user_id <> v_owner
   order by rn.user_id limit 1;
  select ur.user_id into v_inv from public.user_roles ur
   where ur.role = 'customer'
     and not exists (select 1 from public.orders o where o.customer_id = ur.user_id)
     and not exists (select 1 from public.referrals r where r.invitee_id = ur.user_id)
     and not exists (select 1 from public.user_roles x where x.user_id = ur.user_id and x.role <> 'customer')
   order by ur.user_id limit 1;
  select ur.user_id into v_inv2 from public.user_roles ur
   where ur.role = 'customer' and ur.user_id <> v_inv
     and not exists (select 1 from public.orders o where o.customer_id = ur.user_id)
     and not exists (select 1 from public.referrals r where r.invitee_id = ur.user_id)
     and not exists (select 1 from public.user_roles x where x.user_id = ur.user_id and x.role <> 'customer')
   order by ur.user_id limit 1;
  select rc.user_id, rc.code into v_ref, v_code from public.referral_codes rc
    join public.user_roles ur on ur.user_id = rc.user_id and ur.role = 'customer'
   where rc.user_id not in (v_inv, coalesce(v_inv2, v_inv))
   order by rc.user_id limit 1;

  insert into kr_ctx values ('admin', v_admin::text), ('vendor', v_vendor::text), ('owner', v_owner::text),
    ('rider', v_rider::text), ('invitee', v_inv::text), ('invitee2', v_inv2::text), ('referrer', v_ref::text),
    ('code', v_code);
  insert into kr_results(step, detail) values ('0 · cast',
    format('invitee %s, second invitee %s, referrer %s (code %s), stall %s, rider %s',
           v_inv, v_inv2, v_ref, v_code, (select name from public.vendors where id = v_vendor), v_rider)
    || case when v_inv is not null and v_inv2 is not null and v_code is not null and v_rider is not null
            then ' — PASS' else ' — FAIL (no fixture)' end);
end
$cast$;

-- ----------------------------------------------------------------------------
-- Settings and schema, as the migration left them
-- ----------------------------------------------------------------------------
insert into kr_results(step, detail)
select '1 · new settings: today''s values, visibility, descriptions',
       string_agg(format('%s=%s%s', s.key, s.value, case when s.is_public then ' (public)' else ' (private)' end), '; ' order by s.key)
       || case when count(*) = 5
                and bool_and(length(coalesce(s.description, '')) > 60)
                and bool_and(not s.requires_dual_approval)
                and bool_and(case s.key
                    when 'referral.enabled' then s.value = 'true'::jsonb and s.is_public
                    when 'referral.qualifying_order_types' then s.value = '["vendor_order", "custom_errand"]'::jsonb and s.is_public
                    when 'referral.min_order_basis' then s.value = '"total"'::jsonb and s.is_public
                    when 'referral.partial_reward_at_cap' then s.value = 'false'::jsonb and not s.is_public
                    when 'referral.pending_expiry_days' then s.value = 'null'::jsonb and s.is_public
                  end)
               then ' — PASS' else ' — FAIL' end
  from public.admin_settings s
 where s.key in ('referral.enabled', 'referral.qualifying_order_types', 'referral.min_order_basis',
                 'referral.partial_reward_at_cap', 'referral.pending_expiry_days');

insert into kr_results(step, detail)
select '2 · paid referrals backfilled from their wallet rows; the view''s reward_kobo is the referrer''s',
       format('credited %s, backfilled %s, mismatched %s; view paid rows whose reward_kobo is not the referrer''s credit: %s; over_cap/voided mislabels: %s',
              count(*) filter (where r.rewarded_at is not null),
              count(*) filter (where r.rewarded_at is not null and r.referrer_reward_kobo is not null and r.invitee_reward_kobo is not null),
              count(*) filter (where r.rewarded_at is not null and (r.referrer_reward_kobo <> pg_temp.kr_credits(r.id, 'referrer')
                                                                  or r.invitee_reward_kobo <> pg_temp.kr_credits(r.id, 'invitee'))),
              (select count(*) from public.admin_referrals v where v.reward_status = 'paid'
                 and v.reward_kobo <> pg_temp.kr_credits(v.id, 'referrer')),
              (select count(*) from public.admin_referrals v where v.reward_status in ('over_cap', 'expired')))
       || case when count(*) filter (where r.rewarded_at is not null) > 0
                and count(*) filter (where r.rewarded_at is not null and (r.referrer_reward_kobo is null or r.invitee_reward_kobo is null)) = 0
                and count(*) filter (where r.rewarded_at is not null and (r.referrer_reward_kobo <> pg_temp.kr_credits(r.id, 'referrer')
                                                                  or r.invitee_reward_kobo <> pg_temp.kr_credits(r.id, 'invitee'))) = 0
                and (select count(*) from public.admin_referrals v where v.reward_status = 'paid'
                       and v.reward_kobo <> pg_temp.kr_credits(v.id, 'referrer')) = 0
               then ' — PASS' else ' — FAIL' end
  from public.referrals r;

-- ----------------------------------------------------------------------------
-- The scenarios
-- ----------------------------------------------------------------------------
do $kr$
declare
  v_ref_uid  uuid := pg_temp.kr_ctx('referrer');
  v_ap       jsonb;
  v_id       uuid;
  v_rid      uuid;
  v_earned   bigint;
  v_rew_r    bigint := (select (value #>> '{}')::bigint from public.admin_settings where key = 'referral.reward_referrer_kobo');
  v_rew_i    bigint := (select (value #>> '{}')::bigint from public.admin_settings where key = 'referral.reward_invitee_kobo');
  v_line     text;
  v_body     text;
  v_seam     text;
  v_mine     jsonb;
  v_err      text;
  v_o        public.orders%rowtype;
  v_res      text;
begin
  select coalesce(sum(wt.amount_kobo), 0) into v_earned
    from public.wallet_transactions wt join public.referrals r2 on r2.id = wt.related_referral_id
   where r2.referrer_id = v_ref_uid and wt.wallet_id = v_ref_uid and wt.type = 'referral_credit' and wt.status = 'completed';
  insert into kr_ctx values ('earned', v_earned::text);

  -- A. The control: under the cap, both sides paid, as before -------------------
  begin
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    v_id := pg_temp.kr_deliver();
    v_line := pg_temp.kr_line(v_rid);
    select payload ->> 'body' into v_body from public.notification_log
     where user_id = v_ref_uid and template_key = 'referral_credited' and channel = 'in_app'
       and payload ->> 'referral_id' = v_rid::text order by created_at desc limit 1;
    v_res := v_line || ' | apply said min ' || (v_ap ->> 'min_order_kobo') || ' basis ' || (v_ap ->> 'min_order_basis')
          || ' | told "' || coalesce(v_body, 'nothing') || '"' ||
      case when pg_temp.kr_credits(v_rid, 'referrer') = v_rew_r and pg_temp.kr_credits(v_rid, 'invitee') = v_rew_i
                and (select status::text from public.referrals where id = v_rid) = 'credited'
                and (select referrer_reward_kobo from public.referrals where id = v_rid) = v_rew_r
                and (select invitee_reward_kobo from public.referrals where id = v_rid) = v_rew_i
                and (select outcome_reason from public.referrals where id = v_rid) is null
                and (select reward_status from public.admin_referrals where id = v_rid) = 'paid'
                and (select reward_kobo from public.admin_referrals where id = v_rid) = v_rew_r
                and (select paid_kobo from public.admin_referrals where id = v_rid) = v_rew_r + v_rew_i
                and v_body like '%Your reward is in your wallet%'
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('A · under the cap (control): both paid, view paid, reward_kobo = the referrer''s', v_res);

  -- B. K1: over the cap, the friend is paid and only the referrer is withheld ----
  begin
    perform pg_temp.kr_set('referral.max_earnings_per_user_kobo', to_jsonb(v_earned + 1));
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    v_id := pg_temp.kr_deliver();
    v_line := pg_temp.kr_line(v_rid);
    select payload ->> 'body' into v_body from public.notification_log
     where user_id = v_ref_uid and template_key = 'referral_credited' and channel = 'in_app'
       and payload ->> 'referral_id' = v_rid::text order by created_at desc limit 1;
    select a.action into v_seam from public.audit_log a
     where a.entity_id = v_rid and a.action = 'referral.over_cap' limit 1;
    perform pg_temp.kr_as(pg_temp.kr_ctx('invitee'));
    v_mine := public.customer_my_referral();
    perform pg_temp.kr_as(null);
    v_res := v_line || ' | audit ' || coalesce(v_seam, 'none') || ' | invitee reads paid '
          || coalesce(v_mine ->> 'reward_paid_kobo', 'null') || ' ' || coalesce(v_mine ->> 'outcome_reason', 'null')
          || ' | referrer told "' || coalesce(v_body, 'nothing') || '"' ||
      case when pg_temp.kr_credits(v_rid, 'referrer') = 0 and pg_temp.kr_credits(v_rid, 'invitee') = v_rew_i
                and (select status::text from public.referrals where id = v_rid) = 'credited'
                and (select outcome_reason from public.referrals where id = v_rid) = 'over_cap'
                and (select referrer_reward_kobo from public.referrals where id = v_rid) = 0
                and (select invitee_reward_kobo from public.referrals where id = v_rid) = v_rew_i
                and (select reward_status from public.admin_referrals where id = v_rid) = 'over_cap'
                and (select reward_kobo from public.admin_referrals where id = v_rid) = 0
                and (select count(*) from public.platform_ledger pl
                      where pl.idempotency_key in ('platform:referral-referrer:' || v_rid, 'platform:referral-invitee:' || v_rid)) = 1
                and v_seam = 'referral.over_cap'
                and (v_mine ->> 'reward_paid_kobo')::bigint = v_rew_i
                and v_body not like '%Your reward is in your wallet%' and v_body like '%welcome bonus%'
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('B · K1 cap one kobo above earnings: friend paid, referrer withheld, over_cap', v_res);

  -- C. K3: partial reward at the cap ----------------------------------------------
  begin
    perform pg_temp.kr_set('referral.max_earnings_per_user_kobo', to_jsonb(v_earned + 20000));
    perform pg_temp.kr_set('referral.partial_reward_at_cap', 'true'::jsonb);
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    v_id := pg_temp.kr_deliver();
    v_line := pg_temp.kr_line(v_rid);
    v_res := v_line ||
      case when pg_temp.kr_credits(v_rid, 'referrer') = 20000 and pg_temp.kr_credits(v_rid, 'invitee') = v_rew_i
                and (select outcome_reason from public.referrals where id = v_rid) = 'partial_at_cap'
                and (select reward_status from public.admin_referrals where id = v_rid) = 'paid'
                and (select reward_kobo from public.admin_referrals where id = v_rid) = 20000
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('C · K3 partial_reward_at_cap on, 20,000 left under the cap: referrer 20,000, friend full', v_res);

  -- D. K2: the programme off refuses a new code, and honours one applied while on
  begin
    v_ap := pg_temp.kr_apply();                              -- applied while on
    v_rid := (v_ap ->> 'referral_id')::uuid;
    perform pg_temp.kr_set('referral.enabled', 'false'::jsonb);
    perform pg_temp.kr_as(pg_temp.kr_ctx('invitee2'));
    begin
      perform public.customer_apply_referral_code((select c.v from kr_ctx c where c.k = 'code'));
      v_err := 'it succeeded';
    exception when others then
      v_err := sqlerrm;
    end;
    perform pg_temp.kr_as(null);
    v_id := pg_temp.kr_deliver();                            -- delivered while off
    v_line := pg_temp.kr_line(v_rid);
    v_res := 'a new code while off: ' || v_err || ' (referrals for the second invitee: '
          || (select count(*) from public.referrals where invitee_id = pg_temp.kr_ctx('invitee2')) || ')'
          || ' | the one applied while on, delivered while off: ' || v_line ||
      case when v_err = 'programme_off'
                and (select count(*) from public.referrals where invitee_id = pg_temp.kr_ctx('invitee2')) = 0
                and pg_temp.kr_credits(v_rid, 'referrer') = v_rew_r and pg_temp.kr_credits(v_rid, 'invitee') = v_rew_i
                and (select status::text from public.referrals where id = v_rid) = 'credited'
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('D · K2 referral.enabled off: programme_off for a new code; an earlier referral is honoured', v_res);

  -- E. K2: only a listed kind of order qualifies; [] pays nobody --------------------
  begin
    perform pg_temp.kr_set('referral.qualifying_order_types', '["custom_errand"]'::jsonb);
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    v_id := pg_temp.kr_deliver('vendor_order');
    v_line := pg_temp.kr_line(v_rid);
    v_res := 'a stall order while only errands qualify: ' || v_line;
    if not (pg_temp.kr_credits(v_rid, 'referrer') = 0 and pg_temp.kr_credits(v_rid, 'invitee') = 0
            and (select status::text from public.referrals where id = v_rid) = 'pending'
            and pg_temp.kr_balanced(v_id)) then
      v_res := v_res || ' — FAIL';
    else
      -- ... and the errand that follows is the first QUALIFYING order, so it pays.
      v_id := pg_temp.kr_deliver('custom_errand');
      v_res := v_res || ' | then an errand: ' || pg_temp.kr_line(v_rid) ||
        case when pg_temp.kr_credits(v_rid, 'referrer') = v_rew_r and pg_temp.kr_credits(v_rid, 'invitee') = v_rew_i
                  and (select invitee_first_order_id from public.referrals where id = v_rid) = v_id
                  and pg_temp.kr_balanced(v_id)
             then ' — PASS' else ' — FAIL' end;
    end if;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := coalesce(v_res, '') || ' raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('E · K2 qualifying_order_types ["custom_errand"]: the stall order does not use it up, the errand pays', v_res);

  begin
    perform pg_temp.kr_set('referral.qualifying_order_types', '[]'::jsonb);
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    v_id := pg_temp.kr_deliver();
    v_res := pg_temp.kr_line(v_rid) ||
      case when pg_temp.kr_credits(v_rid, 'referrer') = 0 and pg_temp.kr_credits(v_rid, 'invitee') = 0
                and (select status::text from public.referrals where id = v_rid) = 'pending'
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('F · K2 qualifying_order_types [] is honoured: nothing qualifies, nothing paid', v_res);

  -- G. K3: the minimum measured on the subtotal ------------------------------------
  begin
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    -- A minimum between the food and the whole order: passes on total, fails on subtotal.
    perform pg_temp.kr_set('referral.min_order_basis', '"subtotal"'::jsonb);
    perform pg_temp.kr_set('referral.min_order_kobo',
      to_jsonb((select sum(m.price_kobo) from (select price_kobo from public.menu_items
                 where vendor_id = pg_temp.kr_ctx('vendor') and is_available order by price_kobo desc, id limit 2) m) + 1));
    v_id := pg_temp.kr_deliver();
    select * into v_o from public.orders where id = v_id;
    v_res := format('min %s, subtotal %s, total %s: ', v_o.subtotal_kobo + 1, v_o.subtotal_kobo, v_o.total_kobo)
          || pg_temp.kr_line(v_rid) ||
      case when v_o.total_kobo > v_o.subtotal_kobo + 1
                and pg_temp.kr_credits(v_rid, 'referrer') = 0 and pg_temp.kr_credits(v_rid, 'invitee') = 0
                and (select status::text from public.referrals where id = v_rid) = 'pending'
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('G · K3 min_order_basis subtotal: a minimum the total clears but the food does not pays nothing', v_res);

  -- H. K3: expiry. 0 lapses it; 30 days after a code applied today does not -------
  begin
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    perform pg_temp.kr_set('referral.pending_expiry_days', '0'::jsonb);
    v_id := pg_temp.kr_deliver();
    v_res := '0 days: ' || pg_temp.kr_line(v_rid) ||
      case when pg_temp.kr_credits(v_rid, 'referrer') = 0 and pg_temp.kr_credits(v_rid, 'invitee') = 0
                and (select status::text from public.referrals where id = v_rid) = 'ineligible'
                and (select outcome_reason from public.referrals where id = v_rid) = 'expired'
                and (select reward_status from public.admin_referrals where id = v_rid) = 'expired'
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('H · K3 pending_expiry_days 0 is honoured: it lapses, nobody paid, view expired', v_res);

  begin
    perform pg_temp.kr_set('referral.pending_expiry_days', '30'::jsonb);
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    perform pg_temp.kr_as(pg_temp.kr_ctx('invitee'));
    v_mine := public.customer_my_referral();
    perform pg_temp.kr_as(null);
    v_res := 'apply said expires ' || coalesce(v_ap ->> 'expires_at', 'null') || ', invitee reads ' || coalesce(v_mine ->> 'expires_at', 'null')
          || ', view ' || coalesce((select expires_at::text from public.admin_referrals where id = v_rid), 'null');
    v_id := pg_temp.kr_deliver();
    v_res := v_res || ' | delivered: ' || pg_temp.kr_line(v_rid) ||
      case when (v_ap ->> 'expires_at') is not null and (v_mine ->> 'expires_at') is not null
                and pg_temp.kr_credits(v_rid, 'invitee') = v_rew_i
                and (select status::text from public.referrals where id = v_rid) = 'credited'
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('I · K3 pending_expiry_days 30: the lapse date is told, and a delivery inside it pays', v_res);

  -- J. The minimum's fallback is gone: a missing row pays nothing and says so ----
  begin
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    delete from public.admin_settings where key = 'referral.min_order_kobo';
    v_id := pg_temp.kr_deliver();
    select a.after ->> 'setting' into v_seam from public.audit_log a
     where a.entity_id = v_rid and a.action = 'referral.setting_invalid' limit 1;
    v_res := 'order ' || (select status::text from public.orders where id = v_id) || ', audit setting '
          || coalesce(v_seam, 'none') || ' | ' || pg_temp.kr_line(v_rid) ||
      case when (select status::text from public.orders where id = v_id) = 'delivered'
                and v_seam = 'referral.min_order_kobo'
                and pg_temp.kr_credits(v_rid, 'referrer') = 0 and pg_temp.kr_credits(v_rid, 'invitee') = 0
                and (select status::text from public.referrals where id = v_rid) = 'pending'
                and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('J · referral.min_order_kobo row missing: no fallback, nothing paid, the delivery still settles', v_res);

  -- K. Never raises: a malformed rule costs the payment, not the delivery ----------
  begin
    v_ap := pg_temp.kr_apply();
    v_rid := (v_ap ->> 'referral_id')::uuid;
    perform pg_temp.kr_set('referral.qualifying_order_types', '"vendor_order"'::jsonb);
    perform pg_temp.kr_set('referral.max_earnings_per_user_kobo', '"lots"'::jsonb);
    v_id := pg_temp.kr_deliver();
    v_res := 'order ' || (select status::text from public.orders where id = v_id) || ' | ' || pg_temp.kr_line(v_rid) ||
      case when (select status::text from public.orders where id = v_id) = 'delivered'
                and (select status::text from public.referrals where id = v_rid) = 'pending'
                and pg_temp.kr_credits(v_rid, 'invitee') = 0 and pg_temp.kr_balanced(v_id)
           then ' — PASS' else ' — FAIL' end;
    raise exception 'kr_rollback';
  exception when others then
    if sqlerrm <> 'kr_rollback' then v_res := 'raised ' || sqlerrm || ' — FAIL'; end if;
    perform pg_temp.kr_as(null);
  end;
  insert into kr_results(step, detail) values ('K · a malformed qualifying_order_types and cap: the delivery settles, the referral waits', v_res);
end
$kr$;

-- ----------------------------------------------------------------------------
-- L. Access, as the database role a signed-in customer really has
-- ----------------------------------------------------------------------------
do $acc$
declare
  v_inv uuid := pg_temp.kr_ctx('invitee');
  v_err text;
  v_res text := '';
  v_ok  boolean := true;
begin
  perform pg_temp.kr_as(v_inv);
  set local role authenticated;
  begin perform public.settle__referral(gen_random_uuid()); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := 'settle__referral as a customer: ' || v_err;
  v_ok := v_ok and v_err = '42501';
  begin perform count(*) from public.admin_referrals; v_err := 'read ' || (select count(*) from public.admin_referrals);
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; admin_referrals as a customer: ' || v_err;
  v_ok := v_ok and v_err = 'read 0';
  begin v_err := coalesce(public.customer_my_referral()::text, 'null');
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; customer_my_referral: ' || left(v_err, 20);
  reset role;
  perform pg_temp.kr_as(null);
  set local role anon;
  begin perform public.customer_apply_referral_code('X'); v_err := 'allowed';
  exception when others then v_err := sqlstate; end;
  v_res := v_res || '; anon applies a code: ' || v_err;
  v_ok := v_ok and v_err = '42501';
  reset role;
  insert into kr_results(step, detail) values ('L · access under set local role', v_res ||
    case when v_ok then ' — PASS' else ' — FAIL' end);
end
$acc$;

select n, step, detail from kr_results order by n;
