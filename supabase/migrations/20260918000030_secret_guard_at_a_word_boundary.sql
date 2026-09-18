-- Admin-control build, P2 (audit M5, defect 1).
--
-- admin_update_setting refused any key matching the substring `key`, so the
-- three feature-universe lists (billing.feature_keys, billing.vendor_feature_keys,
-- billing.runner_feature_keys) were treated as credentials: hidden on the
-- settings page, with a red alert telling the admin to delete them and rotate
-- whatever they held. They hold no secret.
--
-- The guard now matches a credential WORD, bounded by the start or end of the
-- key or by one of the separators `.`, `_` or `-`:
--
--   (^|[._-])(api[_-]?keys?|secrets?|tokens?|passwords?|smtp)([._-]|$)
--
-- so `payments.paystack_secret_key`, `smtp.host`, `auth.api_key` and
-- `x.access_token` are still refused, and `billing.feature_keys` or
-- `auth.otp_sms_template` are not. The admin app's mirror (key-meta.ts
-- SECRET_KEY_PATTERN) must use the same expression — Admin-Apps U2.
--
-- The three feature lists stay read-only, as they were (by accident) before: a
-- feature exists only when code enforces it, and removing `orders` from
-- billing.vendor_feature_keys would lock every stall out of its orders. That is
-- now a refusal of its own, `setting_read_only`, rather than a false claim that
-- the list is a credential.

create or replace function public.admin__secret_shaped_key(_key text)
returns boolean
language sql
immutable
set search_path to 'public'
as $$
  select coalesce(_key, '') ~* '(^|[._-])(api[_-]?keys?|secrets?|tokens?|passwords?|smtp)([._-]|$)';
$$;

comment on function public.admin__secret_shaped_key(text) is
  'True when a settings key names a credential word (api_key, secret, token, password, smtp) at a word boundary. admin_update_setting refuses such keys; key-meta.ts SECRET_KEY_PATTERN mirrors the expression.';

revoke all on function public.admin__secret_shaped_key(text) from public, anon, authenticated;
grant execute on function public.admin__secret_shaped_key(text) to service_role;

create or replace function public.admin__read_only_setting(_key text)
returns boolean
language sql
immutable
set search_path to 'public'
as $$
  select _key in ('billing.feature_keys', 'billing.vendor_feature_keys', 'billing.runner_feature_keys');
$$;

comment on function public.admin__read_only_setting(text) is
  'Settings rows no admin may edit: the feature universes. A feature exists only when code enforces it, so these lists change with a migration, never from the settings page.';

revoke all on function public.admin__read_only_setting(text) from public, anon, authenticated;
grant execute on function public.admin__read_only_setting(text) to service_role;

create or replace function public.admin_update_setting(_key text, _value jsonb, _note text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare
  v_setting    public.admin_settings%rowtype;
  v_pending_id uuid;
  v_updated_at timestamptz;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.admin__secret_shaped_key(_key) then raise exception 'secret_shaped_key' using errcode = 'P0001'; end if;
  if public.admin__read_only_setting(_key) then
    raise exception 'setting_read_only' using errcode = 'P0001',
      detail = _key || ' lists the features code enforces. It changes with a migration, not from settings.';
  end if;
  if _value is null then raise exception 'value_required' using errcode = 'P0001'; end if;

  select * into v_setting from public.admin_settings where key = _key for update;
  if not found then raise exception 'setting_not_found' using errcode = 'P0001'; end if;

  if v_setting.value is not distinct from _value then
    return jsonb_build_object('status', 'unchanged', 'key', _key, 'value', v_setting.value);
  end if;

  if v_setting.requires_dual_approval then
    if exists (select 1 from public.admin_settings_pending where key = _key and status = 'pending') then
      raise exception 'pending_exists' using errcode = 'P0001';
    end if;
    insert into public.admin_settings_pending (key, current_value, proposed_value, note, proposed_by)
    values (_key, v_setting.value, _value, _note, auth.uid())
    returning id into v_pending_id;
    perform public.admin__audit('setting_change_proposed', 'admin_settings_pending', v_pending_id,
                                jsonb_build_object('key', _key, 'value', v_setting.value),
                                jsonb_build_object('key', _key, 'value', _value, 'note', _note));
    return jsonb_build_object('status', 'pending', 'pending_id', v_pending_id, 'key', _key,
                              'current_value', v_setting.value, 'proposed_value', _value);
  end if;

  update public.admin_settings
     set value = _value, updated_by = auth.uid()
   where key = _key
   returning updated_at into v_updated_at;

  perform public.admin__audit('setting_updated', 'admin_settings', null,
                              jsonb_build_object('key', _key, 'value', v_setting.value),
                              jsonb_build_object('key', _key, 'value', _value, 'note', _note));
  return jsonb_build_object('status', 'applied', 'key', _key, 'value', _value, 'updated_at', v_updated_at);
end;
$function$;
