-- Admin-control P2: the secret guard matches a credential word, not `key`.
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260918000030_secret_guard_at_a_word_boundary.sql \
--     scripts/qa/ac-p2-secret-guard.test.sql
--
-- Writes one setting as the QA admin and rolls it back. Never run outside
-- `migration-dry-run.mjs`, which supplies the `begin`, the `rollback` and
-- `qa.dry_run`.

do $guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$guard$;

create temp table p2_out (n int, check_name text, ok boolean, detail text) on commit drop;

-- 1. The expression, key by key.
insert into p2_out
select 1, 'guard: ' || k, public.admin__secret_shaped_key(k) = want, format('%s -> %s (want %s)', k, public.admin__secret_shaped_key(k), want)
from (values
  ('billing.feature_keys', false),
  ('billing.vendor_feature_keys', false),
  ('billing.runner_feature_keys', false),
  ('auth.otp_sms_template', false),
  ('support.response_time_text', false),
  ('admin.support_email', false),
  ('payments.paystack_secret_key', true),
  ('paystack.secret', true),
  ('webhook_secrets', true),
  ('smtp.host', true),
  ('mail.smtp_password', true),
  ('auth.api_key', true),
  ('x.access_token', true),
  ('termii-api-key', true),
  ('x.apikey', true),
  ('keys.count', false),
  ('termii.api_keys', true)
) t(k, want);

-- 2. No live key is refused that was not refused before, except the three lists.
insert into p2_out
select 2, 'live keys the new guard refuses', count(*) = 0, coalesce(string_agg(key, ', '), 'none')
from public.admin_settings where public.admin__secret_shaped_key(key);

-- 3-5. As the QA admin, through the RPC.
do $t$
declare
  v_admin uuid := (select u.id from auth.users u where u.email = 'qa-admin@errand.test');
  v_res   jsonb;
  v_err   text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  begin
    v_res := public.admin_update_setting('billing.vendor_feature_keys', '["orders"]'::jsonb, 'qa');
    v_err := 'applied';
  exception when others then v_err := sqlerrm;
  end;
  insert into p2_out values (3, 'a feature list is read-only, not a credential', v_err = 'setting_read_only', v_err);

  begin
    v_res := public.admin_update_setting('payments.paystack_secret_key', '"x"'::jsonb, 'qa');
    v_err := 'applied';
  exception when others then v_err := sqlerrm;
  end;
  insert into p2_out values (4, 'a secret-shaped key is still refused', v_err = 'secret_shaped_key', v_err);

  v_res := public.admin_update_setting('orders.max_items_per_order', '41'::jsonb, 'qa');
  insert into p2_out values (5, 'an ordinary key still applies', v_res ->> 'status' = 'applied', v_res::text);
end
$t$;

-- 6. Not callable by a signed-in non-admin: the helpers are internal.
insert into p2_out
select 6, 'helpers not executable by ' || r, not has_function_privilege(r, 'public.admin__secret_shaped_key(text)', 'EXECUTE')
          and not has_function_privilege(r, 'public.admin__read_only_setting(text)', 'EXECUTE'), r
from unnest(array['anon', 'authenticated']) r;

select n, check_name, ok, detail from p2_out order by n, check_name;
