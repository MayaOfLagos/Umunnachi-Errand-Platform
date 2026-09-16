-- No minimum-basket wall by default (fix-first build, F11)
-- ============================================================================
-- Lifecycle agent. docs/fix-first-build/01-CONTRACT.md F11 and brief decision 5;
-- docs/glovo-lessons/02-vendor-onboarding-plan.md "Fix first" F11.
--
-- Three floors stacked. The table default was 100000 (20260905000005:37),
-- admin_create_vendor coalesced to the same (20260907000002:461) and the admin
-- field is optional, so every stall ops created got a 1,000 naira floor without
-- anyone choosing it. On top of that the platform category floor was
-- {"food":100000,"groceries":200000,"pharmacy":100000} (20260907000001:65) and
-- the pricing engine takes the stricter of the two (20260911000002:462), both
-- raising `below_minimum_basket`. A customer buying 600 naira of tomatoes and
-- pepper from a grocery stall hit a 2,000 naira wall and left, and nobody ever
-- learned why. `other` had no key at all.
--
-- After this file every floor is zero, including a new `other` key. The
-- delivery fee (600 naira minimum, 20260911000002:426) already makes a small
-- order economic. The floor stays a live ops lever: a category map that can be
-- raised per category, and a per-stall column its owner and ops can still set.
--
-- No refusal changes: `below_minimum_basket` still raises when a floor is set
-- above a basket. It simply has no floor to raise against by default.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The per-stall floor
-- ----------------------------------------------------------------------------

alter table public.vendors alter column min_order_kobo set default 0;

comment on column public.vendors.min_order_kobo is
  'This stall''s own minimum basket, in kobo. Zero by default (F11, 20260915000013) -- a floor is a deliberate choice, not something a stall inherits. The pricing engine takes the stricter of this and pricing.min_order_kobo for the category.';

do $$
declare
  v_moved int;
  v_kobo  bigint;
begin
  select count(*), coalesce(sum(min_order_kobo), 0) into v_moved, v_kobo
    from public.vendors where min_order_kobo <> 0;

  update public.vendors set min_order_kobo = 0 where min_order_kobo <> 0;

  raise notice 'F11: % stall(s) had a floor, % kobo in total, all now zero', v_moved, v_kobo;

  if exists (select 1 from public.vendors where min_order_kobo <> 0) then
    raise exception 'F11: a stall still has a non-zero floor';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. The platform category floor, with the `other` key it never had
-- ----------------------------------------------------------------------------

update public.admin_settings
   set value = '{"food":0,"groceries":0,"pharmacy":0,"other":0}'::jsonb,
       description = 'Minimum basket per category, in kobo. Zero everywhere by default (F11): the delivery fee already makes a small order economic. Raise a category here when ops decides a floor is worth losing orders for.',
       updated_at = now()
 where key = 'pricing.min_order_kobo';

do $$
declare
  v jsonb;
begin
  select value into v from public.admin_settings where key = 'pricing.min_order_kobo';
  if v is null then raise exception 'F11: pricing.min_order_kobo is missing'; end if;
  if not (v ? 'food' and v ? 'groceries' and v ? 'pharmacy' and v ? 'other') then
    raise exception 'F11: pricing.min_order_kobo is missing a category: %', v;
  end if;
  if exists (select 1 from jsonb_each_text(v) where value::numeric <> 0) then
    raise exception 'F11: pricing.min_order_kobo is not all zero: %', v;
  end if;
end $$;

insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
values (
  null, 'setting_changed', 'setting', null,
  jsonb_build_object('key', 'pricing.min_order_kobo',
                     'value', '{"food":100000,"groceries":200000,"pharmacy":100000}'::jsonb),
  jsonb_build_object('key', 'pricing.min_order_kobo',
                     'value', '{"food":0,"groceries":0,"pharmacy":0,"other":0}'::jsonb,
                     'migration', '20260915000013', 'build', 'fix-first', 'item', 'F11')
);

-- ----------------------------------------------------------------------------
-- 3. admin_create_vendor coalesces to zero
-- ----------------------------------------------------------------------------
-- Unchanged from 20260915000010 apart from that one coalesce.

create or replace function public.admin_create_vendor(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid;
  v_slug   text;
  v_base   text;
  v_n      int := 1;
  v_owner  uuid := (_payload ->> 'owner_id')::uuid;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  if coalesce(_payload ->> 'name', '') = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
  if v_owner is null or not exists (select 1 from public.profiles where id = v_owner) then
    raise exception 'owner_not_found' using errcode = 'P0001';
  end if;
  if _payload ->> 'category' is null then raise exception 'category_required' using errcode = 'P0001'; end if;
  if _payload ->> 'lat' is null or _payload ->> 'lng' is null then raise exception 'location_required' using errcode = 'P0001'; end if;

  -- A stall being created has no approved KYC, so it cannot be created open.
  if _payload ->> 'status' = 'open' then
    raise exception 'kyc_not_approved' using errcode = 'P0001', detail = 'not_started',
      hint = 'A new stall starts hidden (pending review). Approve its KYC first; approval moves it to closed and its owner opens it.';
  end if;

  v_base := public.admin__slugify(_payload ->> 'name');
  if v_base = '' then v_base := 'vendor'; end if;
  v_slug := v_base;
  while exists (select 1 from public.vendors where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n::text;
  end loop;

  insert into public.vendors
    (owner_id, name, slug, tagline, category, market_id, village_id, location, phone, status,
     opens_at, closes_at, min_order_kobo)
  values
    (v_owner,
     _payload ->> 'name',
     v_slug,
     _payload ->> 'tagline',
     (_payload ->> 'category')::public.vendor_category,
     (_payload ->> 'market_id')::uuid,
     (_payload ->> 'village_id')::uuid,
     ST_SetSRID(ST_MakePoint((_payload ->> 'lng')::float8, (_payload ->> 'lat')::float8), 4326)::geography,
     _payload ->> 'phone',
     coalesce((_payload ->> 'status')::public.vendor_status, 'pending_review'),
     (_payload ->> 'opens_at')::time,
     (_payload ->> 'closes_at')::time,
     -- F11: a stall a form did not ask about has no floor.
     coalesce((_payload ->> 'min_order_kobo')::bigint, 0))
  returning id into v_id;

  insert into public.user_roles (user_id, role) values (v_owner, 'vendor_owner') on conflict do nothing;

  select to_jsonb(x) into v_row from public.admin_vendors x where x.id = v_id;
  perform public.admin__audit('vendor_created', 'vendor', v_id, null, v_row);
  return v_row;
end;
$$;

revoke all on function public.admin_create_vendor(jsonb) from public, anon;
grant execute on function public.admin_create_vendor(jsonb) to authenticated, service_role;
