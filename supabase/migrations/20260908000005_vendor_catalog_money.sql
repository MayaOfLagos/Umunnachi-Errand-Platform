-- Vendor build batch 3: catalogue, money, payouts, bank accounts, storage.
-- ============================================================================
-- Contract: docs/vendor-build/02-CONTRACT.md §Catalogue, §Money and the
-- vendor bank / payout RPCs of §Billing.
--
-- Catalogue RPCs are gated by `menu` / `inventory` (vendor__require_feature),
-- payout RPCs by `payouts`. Every mutation audits. Money views are invoker
-- views on the owner's own rows (wallets / wallet_transactions / payouts are
-- keyed by the owner's user id, so their self-read policies already apply).
--
-- Storage: bucket `vendor-media` (public read; owners write under
-- <vendor_id>/…) and `vendor-kyc` (private; owners read/write their folder;
-- admins read everything). Folder ownership is checked by
-- vendor_owns_folder(name), which the storage policies call.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Settings and columns
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('payouts.min_amount_kobo', '100000'::jsonb, 'Smallest payout a vendor or runner may request (₦1,000).', true),
  ('payouts.max_open_per_user', '1'::jsonb,   'How many pending/processing payouts a user may have at once.', false)
on conflict (key) do nothing;

alter table public.menu_items      add column if not exists image_path text;
alter table public.inventory_items add column if not exists image_path text;
comment on column public.menu_items.image_path      is 'Object path in the vendor-media bucket (<vendor_id>/…). image_url stays for externally hosted images.';
comment on column public.inventory_items.image_path is 'Object path in the vendor-media bucket (<vendor_id>/…).';

alter table public.payouts add column if not exists bank_account_id uuid references public.vendor_bank_accounts(id) on delete set null;
create index if not exists payouts_bank_account_idx on public.payouts (bank_account_id) where bank_account_id is not null;

-- ----------------------------------------------------------------------------
-- 1. Storage buckets and policies
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vendor-media', 'vendor-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vendor-kyc', 'vendor-kyc', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- True when the object's first folder is a vendor the caller owns.
create or replace function public.vendor_owns_folder(_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_first text := (storage.foldername(_name))[1];
begin
  if auth.uid() is null or v_first is null then return false; end if;
  if v_first !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return exists (select 1 from public.vendors v where v.id = v_first::uuid and v.owner_id = auth.uid());
end;
$$;

revoke all on function public.vendor_owns_folder(text) from public, anon;
grant execute on function public.vendor_owns_folder(text) to authenticated, service_role;

drop policy if exists "vendor-media public read" on storage.objects;
create policy "vendor-media public read" on storage.objects
  for select using (bucket_id = 'vendor-media');

drop policy if exists "vendor-media owner insert" on storage.objects;
create policy "vendor-media owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'vendor-media' and public.vendor_owns_folder(name));

drop policy if exists "vendor-media owner update" on storage.objects;
create policy "vendor-media owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'vendor-media' and public.vendor_owns_folder(name))
  with check (bucket_id = 'vendor-media' and public.vendor_owns_folder(name));

drop policy if exists "vendor-media owner delete" on storage.objects;
create policy "vendor-media owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'vendor-media' and public.vendor_owns_folder(name));

drop policy if exists "vendor-media admin all" on storage.objects;
create policy "vendor-media admin all" on storage.objects
  for all to authenticated
  using (bucket_id = 'vendor-media' and public.has_role((select auth.uid()), 'admin'))
  with check (bucket_id = 'vendor-media' and public.has_role((select auth.uid()), 'admin'));

drop policy if exists "vendor-kyc owner read" on storage.objects;
create policy "vendor-kyc owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'vendor-kyc' and (public.vendor_owns_folder(name) or public.has_role((select auth.uid()), 'admin')));

drop policy if exists "vendor-kyc owner insert" on storage.objects;
create policy "vendor-kyc owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'vendor-kyc' and public.vendor_owns_folder(name));

drop policy if exists "vendor-kyc owner update" on storage.objects;
create policy "vendor-kyc owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'vendor-kyc' and public.vendor_owns_folder(name))
  with check (bucket_id = 'vendor-kyc' and public.vendor_owns_folder(name));

drop policy if exists "vendor-kyc owner delete" on storage.objects;
create policy "vendor-kyc owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'vendor-kyc' and (public.vendor_owns_folder(name) or public.has_role((select auth.uid()), 'admin')));

-- ----------------------------------------------------------------------------
-- 2. Catalogue views
-- ----------------------------------------------------------------------------

create or replace view public.vendor_menu
with (security_invoker = true) as
  with items as (
    select
      'menu'::text                 as kind,
      mi.id, mi.vendor_id, mi.name, mi.name_ig, mi.description,
      mi.section::text             as section,
      null::public.inventory_unit  as unit,
      mi.price_kobo, mi.is_available,
      null::int                    as stock_qty,
      null::int                    as low_stock_threshold,
      false                        as is_low_stock,
      false                        as is_out_of_stock,
      mi.image_url, mi.image_path,
      mi.is_popular, mi.is_spicy, mi.is_new, mi.display_order,
      mi.created_at, mi.updated_at
    from public.menu_items mi
    union all
    select
      'inventory'::text,
      ii.id, ii.vendor_id, ii.name, ii.name_ig, ii.description,
      ii.category_tag,
      ii.unit,
      ii.price_kobo, ii.is_available,
      ii.stock_qty,
      ii.low_stock_threshold,
      (ii.stock_qty <= ii.low_stock_threshold),
      (ii.stock_qty = 0),
      ii.image_url, ii.image_path,
      false, false, false, 0,
      ii.created_at, ii.updated_at
    from public.inventory_items ii
  )
  select
    i.*,
    coalesce(s.orders_30d, 0)::int          as orders_30d,
    coalesce(s.units_30d, 0)::int           as units_30d,
    s.last_ordered_at
  from items i
  join public.vendors v on v.id = i.vendor_id
  left join lateral (
    select count(distinct oi.order_id) as orders_30d,
           sum(oi.qty)                 as units_30d,
           max(o.placed_at)            as last_ordered_at
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.source_id = i.id
      and o.vendor_id = i.vendor_id
      and o.placed_at >= now() - interval '30 days'
      and o.status not in ('created', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  ) s on true
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_menu from anon;
grant select on public.vendor_menu to authenticated, service_role;

create or replace view public.vendor_inventory_events
with (security_invoker = true) as
  select
    e.id,
    e.item_id,
    i.vendor_id,
    i.name                                  as item_name,
    i.unit,
    e.type,
    e.qty_delta,
    e.qty_after,
    e.related_order                         as order_id,
    o.ref                                   as order_ref,
    e.note,
    e.actor_id,
    (e.actor_id = v.owner_id)               as by_owner,
    e.created_at
  from public.inventory_events e
  join public.inventory_items i on i.id = e.item_id
  join public.vendors v on v.id = i.vendor_id
  left join public.orders o on o.id = e.related_order
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_inventory_events from anon;
grant select on public.vendor_inventory_events to authenticated, service_role;

create or replace view public.vendor_ratings
with (security_invoker = true) as
  select
    r.id,
    r.rated_vendor_id                       as vendor_id,
    r.order_id,
    o.ref                                   as order_ref,
    o.placed_at                             as order_placed_at,
    r.rater_id                              as customer_id,
    c.display_name                          as customer_name,
    r.stars,
    r.tags,
    r.comment,
    it.items_summary,
    r.created_at
  from public.ratings r
  join public.vendors v on v.id = r.rated_vendor_id
  join public.orders o on o.id = r.order_id
  left join lateral public.order_party(r.order_id, r.rater_id) c on true
  left join lateral (
    select string_agg(i.qty::text || '× ' || i.name, ', ' order by i.created_at, i.id) as items_summary
    from public.order_items i where i.order_id = r.order_id
  ) it on true
  where r.rated_vendor_id is not null
    and (v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_ratings from anon;
grant select on public.vendor_ratings to authenticated, service_role;

create or replace view public.vendor_ratings_summary
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    v.rating_avg,
    v.ratings_count,
    coalesce(s.avg_30d, 0)::numeric(3,2)    as avg_30d,
    coalesce(s.count_30d, 0)::int           as count_30d,
    coalesce(s.avg_prev_30d, 0)::numeric(3,2) as avg_prev_30d,
    coalesce(s.stars_5, 0)::int             as stars_5,
    coalesce(s.stars_4, 0)::int             as stars_4,
    coalesce(s.stars_3, 0)::int             as stars_3,
    coalesce(s.stars_2, 0)::int             as stars_2,
    coalesce(s.stars_1, 0)::int             as stars_1,
    coalesce(t.tags, '[]'::jsonb)           as tag_counts,
    s.last_rated_at
  from public.vendors v
  left join lateral (
    select
      round(avg(r.stars) filter (where r.created_at >= now() - interval '30 days'), 2) as avg_30d,
      count(*) filter (where r.created_at >= now() - interval '30 days')                as count_30d,
      round(avg(r.stars) filter (where r.created_at >= now() - interval '60 days' and r.created_at < now() - interval '30 days'), 2) as avg_prev_30d,
      count(*) filter (where r.stars = 5) as stars_5,
      count(*) filter (where r.stars = 4) as stars_4,
      count(*) filter (where r.stars = 3) as stars_3,
      count(*) filter (where r.stars = 2) as stars_2,
      count(*) filter (where r.stars = 1) as stars_1,
      max(r.created_at) as last_rated_at
    from public.ratings r where r.rated_vendor_id = v.id
  ) s on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('tag', x.tag, 'count', x.n) order by x.n desc, x.tag) as tags
    from (select t as tag, count(*) as n from public.ratings r, unnest(r.tags) t where r.rated_vendor_id = v.id group by t) x
  ) t on true
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_ratings_summary from anon;
grant select on public.vendor_ratings_summary to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Money views
-- ----------------------------------------------------------------------------

create or replace view public.vendor_wallet_summary
with (security_invoker = true) as
  select
    v.id                                    as vendor_id,
    v.owner_id                              as wallet_id,
    coalesce(w.balance_kobo, 0)::bigint     as balance_kobo,
    coalesce(po.pending_kobo, 0)::bigint    as pending_payouts_kobo,
    coalesce(po.pending_count, 0)::int      as pending_payouts_count,
    coalesce(e.today_kobo, 0)::bigint       as earnings_today_kobo,
    coalesce(e.week_kobo, 0)::bigint        as earnings_this_week_kobo,
    coalesce(e.prev_week_kobo, 0)::bigint   as earnings_prev_week_kobo,
    coalesce(e.month_kobo, 0)::bigint       as earnings_this_month_kobo,
    coalesce(e.all_time_kobo, 0)::bigint    as earnings_all_time_kobo,
    coalesce(e.tips_all_time_kobo, 0)::bigint as tips_all_time_kobo,
    coalesce(po.paid_kobo, 0)::bigint       as paid_out_all_time_kobo,
    coalesce(po.paid_count, 0)::int         as payouts_paid_count,
    e.last_earning_at,
    po.last_payout,
    ba.default_bank_account,
    coalesce(ba.bank_accounts_count, 0)::int as bank_accounts_count,
    cfg.min_payout_kobo,
    (coalesce(w.balance_kobo, 0) >= cfg.min_payout_kobo and coalesce(po.pending_count, 0) < cfg.max_open) as can_request_payout
  from public.vendors v
  left join public.wallets w on w.user_id = v.owner_id
  cross join lateral (
    select coalesce((select (s.value #>> '{}')::bigint from public.admin_settings s where s.key = 'payouts.min_amount_kobo'), 100000) as min_payout_kobo,
           coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = 'payouts.max_open_per_user'), 1) as max_open
  ) cfg
  left join lateral (
    select
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip') and (t.created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date) as today_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip') and t.created_at >= date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') as week_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip')
                                   and t.created_at >= (date_trunc('week', now() at time zone 'Africa/Lagos') - interval '7 days') at time zone 'Africa/Lagos'
                                   and t.created_at <  date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') as prev_week_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip') and t.created_at >= date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') as month_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip')) as all_time_kobo,
      sum(t.amount_kobo) filter (where t.type = 'tip') as tips_all_time_kobo,
      max(t.created_at) filter (where t.type in ('earning', 'tip')) as last_earning_at
    from public.wallet_transactions t
    where t.wallet_id = v.owner_id and t.direction = '+' and t.status = 'completed'
  ) e on true
  left join lateral (
    select
      sum(p.amount_kobo) filter (where p.status in ('pending', 'processing')) as pending_kobo,
      count(*) filter (where p.status in ('pending', 'processing'))           as pending_count,
      sum(p.amount_kobo) filter (where p.status = 'paid')                     as paid_kobo,
      count(*) filter (where p.status = 'paid')                               as paid_count,
      (select jsonb_build_object('id', x.id, 'amount_kobo', x.amount_kobo, 'status', x.status, 'requested_at', x.requested_at, 'paid_at', x.paid_at,
                                 'bank_name', x.destination_bank, 'account_last4', right(x.destination_account_number, 4))
       from public.payouts x where x.user_id = v.owner_id order by x.requested_at desc limit 1) as last_payout
    from public.payouts p where p.user_id = v.owner_id
  ) po on true
  left join lateral (
    select
      (select jsonb_build_object('id', b.id, 'bank_code', b.bank_code, 'bank_name', b.bank_name, 'account_last4', b.account_last4,
                                 'account_name', b.account_name, 'verified', b.verified)
       from public.vendor_bank_accounts b where b.vendor_id = v.id order by b.is_default desc, b.created_at desc limit 1) as default_bank_account,
      (select count(*) from public.vendor_bank_accounts b where b.vendor_id = v.id) as bank_accounts_count
  ) ba on true
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_wallet_summary from anon;
grant select on public.vendor_wallet_summary to authenticated, service_role;

create or replace view public.vendor_wallet_ledger
with (security_invoker = true) as
  select
    t.id,
    v.id                                    as vendor_id,
    t.wallet_id,
    t.type,
    t.status,
    t.direction,
    t.amount_kobo,
    case when t.status = 'completed' then (case t.direction when '+' then t.amount_kobo else -t.amount_kobo end) else 0 end as signed_kobo,
    t.balance_after,
    t.related_order_id                      as order_id,
    o.ref                                   as order_ref,
    t.related_payout_id                     as payout_id,
    p.status                                as payout_status,
    t.note,
    case
      when t.type = 'earning'  then 'Order earnings'
      when t.type = 'tip'      then 'Tip'
      when t.type = 'payout' and t.direction = '-' then 'Payout'
      when t.type = 'payout' and t.direction = '+' then 'Payout returned'
      when t.type = 'refund'   then 'Refund'
      when t.type = 'adjustment' and t.direction = '+' then 'Adjustment (credit)'
      when t.type = 'adjustment' then 'Adjustment (debit)'
      else initcap(replace(t.type::text, '_', ' '))
    end                                     as label,
    t.created_at
  from public.wallet_transactions t
  join public.vendors v on v.owner_id = t.wallet_id
  left join public.orders o on o.id = t.related_order_id
  left join public.payouts p on p.id = t.related_payout_id
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_wallet_ledger from anon;
grant select on public.vendor_wallet_ledger to authenticated, service_role;

create or replace view public.vendor_payouts
with (security_invoker = true) as
  select
    p.id,
    v.id                                    as vendor_id,
    p.user_id,
    p.amount_kobo,
    p.currency,
    p.provider,
    p.status,
    p.destination_bank                      as bank_name,
    right(p.destination_account_number, 4)  as account_last4,
    p.destination_account_name              as account_name,
    p.bank_account_id,
    p.external_ref,
    p.failure_reason,
    p.requested_at,
    p.processed_at,
    p.paid_at,
    p.period_start,
    p.period_end,
    p.updated_at
  from public.payouts p
  join public.vendors v on v.owner_id = p.user_id
  where v.owner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

revoke all on public.vendor_payouts from anon;
grant select on public.vendor_payouts to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Catalogue RPCs
-- ----------------------------------------------------------------------------

create or replace function public.vendor__menu_row(_id uuid, _kind text)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select to_jsonb(x) from public.vendor_menu x where x.id = _id and x.kind = _kind;
$$;

create or replace function public.vendor_upsert_menu_item(_payload jsonb, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.vendor__resolve(_vendor_id);
  v_item    uuid := (_payload ->> 'id')::uuid;
  v_before  jsonb;
  v_row     jsonb;
  v_name    text;
begin
  perform public.vendor__require_feature(v_id, 'menu');
  if _payload is null or jsonb_typeof(_payload) <> 'object' then raise exception 'payload_required' using errcode = 'P0001'; end if;

  if _payload ? 'name' then
    v_name := trim(coalesce(_payload ->> 'name', ''));
    if length(v_name) not between 1 and 80 then raise exception 'invalid_name' using errcode = 'P0001', detail = '1 to 80 characters'; end if;
  end if;
  if _payload ? 'price_kobo' and coalesce((_payload ->> 'price_kobo')::bigint, 0) <= 0 then raise exception 'invalid_price' using errcode = 'P0001'; end if;
  if _payload ? 'section' and (_payload ->> 'section') not in ('starter', 'main', 'side', 'drink', 'dessert', 'combo', 'other') then raise exception 'invalid_section' using errcode = 'P0001'; end if;
  if _payload ? 'image_path' and (_payload ->> 'image_path') is not null and (_payload ->> 'image_path') !~ ('^' || v_id::text || '/[^/].{0,250}$') then
    raise exception 'invalid_image_path' using errcode = 'P0001', detail = 'must be <vendor_id>/<file> inside vendor-media';
  end if;

  if v_item is null then
    if v_name is null then raise exception 'name_required' using errcode = 'P0001'; end if;
    if not (_payload ? 'price_kobo') then raise exception 'price_required' using errcode = 'P0001'; end if;
    insert into public.menu_items
      (vendor_id, name, name_ig, description, section, price_kobo, image_url, image_path, is_available, is_popular, is_spicy, is_new, display_order)
    values
      (v_id, v_name, _payload ->> 'name_ig', _payload ->> 'description',
       coalesce((_payload ->> 'section')::public.menu_section, 'main'),
       (_payload ->> 'price_kobo')::bigint,
       _payload ->> 'image_url', _payload ->> 'image_path',
       coalesce((_payload ->> 'is_available')::boolean, true),
       coalesce((_payload ->> 'is_popular')::boolean, false),
       coalesce((_payload ->> 'is_spicy')::boolean, false),
       coalesce((_payload ->> 'is_new')::boolean, false),
       coalesce((_payload ->> 'display_order')::int, (select coalesce(max(display_order), 0) + 1 from public.menu_items where vendor_id = v_id)))
    returning id into v_item;
  else
    select to_jsonb(x) into v_before from public.vendor_menu x where x.id = v_item and x.kind = 'menu' and x.vendor_id = v_id;
    if v_before is null then raise exception 'item_not_found' using errcode = 'P0001'; end if;
    update public.menu_items m
       set name          = case when _payload ? 'name'          then v_name                                       else m.name end,
           name_ig       = case when _payload ? 'name_ig'       then _payload ->> 'name_ig'                       else m.name_ig end,
           description   = case when _payload ? 'description'   then _payload ->> 'description'                   else m.description end,
           section       = case when _payload ? 'section'       then (_payload ->> 'section')::public.menu_section else m.section end,
           price_kobo    = case when _payload ? 'price_kobo'    then (_payload ->> 'price_kobo')::bigint          else m.price_kobo end,
           image_url     = case when _payload ? 'image_url'     then _payload ->> 'image_url'                     else m.image_url end,
           image_path    = case when _payload ? 'image_path'    then _payload ->> 'image_path'                    else m.image_path end,
           is_available  = case when _payload ? 'is_available'  then (_payload ->> 'is_available')::boolean       else m.is_available end,
           is_popular    = case when _payload ? 'is_popular'    then (_payload ->> 'is_popular')::boolean         else m.is_popular end,
           is_spicy      = case when _payload ? 'is_spicy'      then (_payload ->> 'is_spicy')::boolean           else m.is_spicy end,
           is_new        = case when _payload ? 'is_new'        then (_payload ->> 'is_new')::boolean             else m.is_new end,
           display_order = case when _payload ? 'display_order' then (_payload ->> 'display_order')::int          else m.display_order end
     where m.id = v_item and m.vendor_id = v_id;
  end if;

  v_row := public.vendor__menu_row(v_item, 'menu');
  perform public.vendor__audit(v_id, case when v_before is null then 'menu.item_created' else 'menu.item_updated' end, 'menu_item', v_item,
                               jsonb_build_object('name', v_row ->> 'name', 'before', v_before, 'after', v_row,
                                                  'changed', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(_payload) k where k <> 'id')));
  return v_row;
end;
$$;

create or replace function public.vendor_set_menu_availability(_id uuid, _available boolean, _kind text default 'menu', _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.vendor__resolve(_vendor_id);
  v_before jsonb;
  v_row    jsonb;
begin
  if _kind not in ('menu', 'inventory') then raise exception 'bad_kind' using errcode = 'P0001'; end if;
  perform public.vendor__require_feature(v_id, _kind);
  if _available is null then raise exception 'available_required' using errcode = 'P0001'; end if;

  select to_jsonb(x) into v_before from public.vendor_menu x where x.id = _id and x.kind = _kind and x.vendor_id = v_id;
  if v_before is null then raise exception 'item_not_found' using errcode = 'P0001'; end if;

  if _kind = 'menu' then
    update public.menu_items set is_available = _available where id = _id and vendor_id = v_id;
  else
    if _available and (v_before ->> 'stock_qty')::int = 0 then raise exception 'out_of_stock' using errcode = 'P0001', detail = 'restock first'; end if;
    update public.inventory_items set is_available = _available where id = _id and vendor_id = v_id;
  end if;

  v_row := public.vendor__menu_row(_id, _kind);
  perform public.vendor__audit(v_id, case when _available then 'menu.item_available' else 'menu.item_unavailable' end,
                               case when _kind = 'menu' then 'menu_item' else 'inventory_item' end, _id,
                               jsonb_build_object('name', v_row ->> 'name', 'available', _available));
  return v_row;
end;
$$;

create or replace function public.vendor_delete_menu_item(_id uuid, _kind text default 'menu', _vendor_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.vendor__resolve(_vendor_id);
  v_before jsonb;
begin
  if _kind not in ('menu', 'inventory') then raise exception 'bad_kind' using errcode = 'P0001'; end if;
  perform public.vendor__require_feature(v_id, _kind);

  select to_jsonb(x) into v_before from public.vendor_menu x where x.id = _id and x.kind = _kind and x.vendor_id = v_id;
  if v_before is null then raise exception 'item_not_found' using errcode = 'P0001'; end if;

  if _kind = 'menu' then
    delete from public.menu_items where id = _id and vendor_id = v_id;
  else
    delete from public.inventory_items where id = _id and vendor_id = v_id;
  end if;

  perform public.vendor__audit(v_id, 'menu.item_deleted', case when _kind = 'menu' then 'menu_item' else 'inventory_item' end, _id,
                               jsonb_build_object('name', v_before ->> 'name', 'before', v_before));
end;
$$;

create or replace function public.vendor_upsert_inventory_item(_payload jsonb, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.vendor__resolve(_vendor_id);
  v_item    uuid := (_payload ->> 'id')::uuid;
  v_before  jsonb;
  v_row     jsonb;
  v_name    text;
  v_old_qty int;
  v_new_qty int;
begin
  perform public.vendor__require_feature(v_id, 'inventory');
  if _payload is null or jsonb_typeof(_payload) <> 'object' then raise exception 'payload_required' using errcode = 'P0001'; end if;

  if _payload ? 'name' then
    v_name := trim(coalesce(_payload ->> 'name', ''));
    if length(v_name) not between 1 and 80 then raise exception 'invalid_name' using errcode = 'P0001', detail = '1 to 80 characters'; end if;
  end if;
  if _payload ? 'price_kobo' and coalesce((_payload ->> 'price_kobo')::bigint, 0) <= 0 then raise exception 'invalid_price' using errcode = 'P0001'; end if;
  if _payload ? 'stock_qty' and coalesce((_payload ->> 'stock_qty')::int, 0) < 0 then raise exception 'invalid_stock' using errcode = 'P0001'; end if;
  if _payload ? 'low_stock_threshold' and coalesce((_payload ->> 'low_stock_threshold')::int, 0) < 0 then raise exception 'invalid_threshold' using errcode = 'P0001'; end if;
  if _payload ? 'unit' and not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'inventory_unit' and e.enumlabel = _payload ->> 'unit') then
    raise exception 'invalid_unit' using errcode = 'P0001';
  end if;
  if _payload ? 'image_path' and (_payload ->> 'image_path') is not null and (_payload ->> 'image_path') !~ ('^' || v_id::text || '/[^/].{0,250}$') then
    raise exception 'invalid_image_path' using errcode = 'P0001', detail = 'must be <vendor_id>/<file> inside vendor-media';
  end if;

  if v_item is null then
    if v_name is null then raise exception 'name_required' using errcode = 'P0001'; end if;
    if not (_payload ? 'price_kobo') then raise exception 'price_required' using errcode = 'P0001'; end if;
    if not (_payload ? 'unit') then raise exception 'unit_required' using errcode = 'P0001'; end if;
    v_new_qty := coalesce((_payload ->> 'stock_qty')::int, 0);
    insert into public.inventory_items
      (vendor_id, name, name_ig, description, unit, price_kobo, stock_qty, low_stock_threshold, image_url, image_path, is_available, category_tag)
    values
      (v_id, v_name, _payload ->> 'name_ig', _payload ->> 'description',
       (_payload ->> 'unit')::public.inventory_unit,
       (_payload ->> 'price_kobo')::bigint,
       v_new_qty,
       coalesce((_payload ->> 'low_stock_threshold')::int, 5),
       _payload ->> 'image_url', _payload ->> 'image_path',
       coalesce((_payload ->> 'is_available')::boolean, v_new_qty > 0),
       _payload ->> 'category_tag')
    returning id into v_item;
    if v_new_qty > 0 then
      insert into public.inventory_events (item_id, type, qty_delta, qty_after, actor_id, note)
      values (v_item, 'restock', v_new_qty, v_new_qty, auth.uid(), 'Opening stock');
    end if;
  else
    select to_jsonb(x) into v_before from public.vendor_menu x where x.id = v_item and x.kind = 'inventory' and x.vendor_id = v_id;
    if v_before is null then raise exception 'item_not_found' using errcode = 'P0001'; end if;
    v_old_qty := (v_before ->> 'stock_qty')::int;
    update public.inventory_items i
       set name                = case when _payload ? 'name'                then v_name                                        else i.name end,
           name_ig             = case when _payload ? 'name_ig'             then _payload ->> 'name_ig'                        else i.name_ig end,
           description         = case when _payload ? 'description'         then _payload ->> 'description'                    else i.description end,
           unit                = case when _payload ? 'unit'                then (_payload ->> 'unit')::public.inventory_unit  else i.unit end,
           price_kobo          = case when _payload ? 'price_kobo'          then (_payload ->> 'price_kobo')::bigint           else i.price_kobo end,
           stock_qty           = case when _payload ? 'stock_qty'           then (_payload ->> 'stock_qty')::int               else i.stock_qty end,
           low_stock_threshold = case when _payload ? 'low_stock_threshold' then (_payload ->> 'low_stock_threshold')::int     else i.low_stock_threshold end,
           image_url           = case when _payload ? 'image_url'           then _payload ->> 'image_url'                      else i.image_url end,
           image_path          = case when _payload ? 'image_path'          then _payload ->> 'image_path'                     else i.image_path end,
           is_available        = case when _payload ? 'is_available'        then (_payload ->> 'is_available')::boolean        else i.is_available end,
           category_tag        = case when _payload ? 'category_tag'        then _payload ->> 'category_tag'                   else i.category_tag end
     where i.id = v_item and i.vendor_id = v_id
     returning stock_qty into v_new_qty;
    if _payload ? 'stock_qty' and v_new_qty is distinct from v_old_qty then
      insert into public.inventory_events (item_id, type, qty_delta, qty_after, actor_id, note)
      values (v_item, 'adjustment', v_new_qty - v_old_qty, v_new_qty, auth.uid(), coalesce(_payload ->> 'stock_note', 'Edited stock count'));
    end if;
  end if;

  v_row := public.vendor__menu_row(v_item, 'inventory');
  perform public.vendor__audit(v_id, case when v_before is null then 'inventory.item_created' else 'inventory.item_updated' end, 'inventory_item', v_item,
                               jsonb_build_object('name', v_row ->> 'name', 'before', v_before, 'after', v_row,
                                                  'changed', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(_payload) k where k <> 'id')));
  return v_row;
end;
$$;

-- Stock movement. _type defaults to restock (delta > 0) / waste (delta < 0);
-- pass 'adjustment', 'return' or 'sale' to say otherwise.
create or replace function public.vendor_adjust_stock(_id uuid, _delta int, _reason text default null, _type public.inventory_event_type default null, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.vendor__resolve(_vendor_id);
  v_item   public.inventory_items%rowtype;
  v_type   public.inventory_event_type;
  v_after  int;
  v_row    jsonb;
begin
  perform public.vendor__require_feature(v_id, 'inventory');
  if _delta is null or _delta = 0 then raise exception 'delta_required' using errcode = 'P0001'; end if;

  select * into v_item from public.inventory_items i where i.id = _id and i.vendor_id = v_id for update;
  if not found then raise exception 'item_not_found' using errcode = 'P0001'; end if;

  v_after := v_item.stock_qty + _delta;
  if v_after < 0 then raise exception 'stock_below_zero' using errcode = 'P0001', detail = v_item.stock_qty::text; end if;

  v_type := coalesce(_type, case when _delta > 0 then 'restock'::public.inventory_event_type else 'waste'::public.inventory_event_type end);

  update public.inventory_items set stock_qty = v_after where id = _id;   -- trigger flips is_available at 0 / from 0
  insert into public.inventory_events (item_id, type, qty_delta, qty_after, actor_id, note)
  values (_id, v_type, _delta, v_after, auth.uid(), nullif(trim(coalesce(_reason, '')), ''));

  v_row := public.vendor__menu_row(_id, 'inventory');
  perform public.vendor__audit(v_id, 'inventory.stock_adjusted', 'inventory_item', _id,
                               jsonb_build_object('name', v_item.name, 'type', v_type, 'delta', _delta, 'before', v_item.stock_qty, 'after', v_after, 'reason', _reason));
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Money RPCs
-- ----------------------------------------------------------------------------

create or replace function public.vendor__payout_row(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select to_jsonb(x) from public.vendor_payouts x where x.id = _id;
$$;

-- Reserves the funds now (a '-' payout row), like the existing payout flow;
-- admin_mark_payout releases them with a compensating '+' row on failure.
create or replace function public.vendor_request_payout(_amount_kobo bigint, _bank_account_id uuid, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.vendor__resolve(_vendor_id);
  v_vendor  public.vendors%rowtype;
  v_bank    public.vendor_bank_accounts%rowtype;
  v_balance bigint;
  v_min     bigint := coalesce((select (s.value #>> '{}')::bigint from public.admin_settings s where s.key = 'payouts.min_amount_kobo'), 100000);
  v_max_open int   := coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = 'payouts.max_open_per_user'), 1);
  v_open    int;
  v_payout  public.payouts%rowtype;
begin
  perform public.vendor__require_feature(v_id, 'payouts');
  select * into v_vendor from public.vendors where id = v_id;
  if _amount_kobo is null or _amount_kobo < v_min then raise exception 'amount_below_minimum' using errcode = 'P0001', detail = v_min::text; end if;

  select * into v_bank from public.vendor_bank_accounts b where b.id = _bank_account_id and b.vendor_id = v_id;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;
  if not v_bank.verified then raise exception 'bank_account_unverified' using errcode = 'P0001'; end if;

  select count(*) into v_open from public.payouts p where p.user_id = v_vendor.owner_id and p.status in ('pending', 'processing');
  if v_open >= v_max_open then raise exception 'payout_in_progress' using errcode = 'P0001', detail = v_open::text; end if;

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_vendor.owner_id for update;
  if coalesce(v_balance, 0) < _amount_kobo then raise exception 'insufficient_funds' using errcode = 'P0001', detail = coalesce(v_balance, 0)::text; end if;

  insert into public.payouts (user_id, amount_kobo, currency, provider, destination_bank, destination_account_number, destination_account_name, status, bank_account_id, requested_at)
  values (v_vendor.owner_id, _amount_kobo, 'NGN', 'paystack', coalesce(v_bank.bank_name, v_bank.bank_code, 'Bank'), v_bank.account_number, coalesce(v_bank.account_name, v_vendor.name), 'pending', v_bank.id, now())
  returning * into v_payout;

  insert into public.wallet_transactions (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
  values (v_vendor.owner_id, 'payout', '-', 'completed', _amount_kobo, 0, v_payout.id,
          'Payout to ' || coalesce(v_bank.bank_name, 'bank') || ' ••••' || v_bank.account_last4, auth.uid(), 'payout-request:' || v_payout.id::text);

  perform public.vendor__audit(v_id, 'payout.requested', 'payout', v_payout.id,
                               jsonb_build_object('amount_kobo', _amount_kobo, 'bank_name', v_bank.bank_name, 'account_last4', v_bank.account_last4, 'bank_account_id', v_bank.id));
  return public.vendor__payout_row(v_payout.id);
end;
$$;

create or replace function public.vendor_cancel_payout(_id uuid, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.vendor__resolve(_vendor_id);
  v_vendor public.vendors%rowtype;
  v_payout public.payouts%rowtype;
  v_debit  public.wallet_transactions%rowtype;
begin
  select * into v_vendor from public.vendors where id = v_id;
  select * into v_payout from public.payouts p where p.id = _id and p.user_id = v_vendor.owner_id for update;
  if not found then raise exception 'payout_not_found' using errcode = 'P0001'; end if;
  if v_payout.status <> 'pending' then raise exception 'wrong_state' using errcode = 'P0001', detail = v_payout.status::text; end if;

  update public.payouts set status = 'cancelled', failure_reason = 'Cancelled by vendor', processed_at = now() where id = _id;

  select * into v_debit from public.wallet_transactions t
   where t.related_payout_id = _id and t.direction = '-' and t.status = 'completed'
   order by t.created_at desc limit 1;
  if found and not exists (select 1 from public.wallet_transactions t where t.related_payout_id = _id and t.direction = '+' and t.status = 'completed') then
    insert into public.wallet_transactions (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
    values (v_debit.wallet_id, 'payout', '+', 'completed', v_debit.amount_kobo, 0, _id, 'payout cancelled', auth.uid(), 'payout-reversal:' || v_debit.id::text);
  end if;

  perform public.vendor__audit(v_id, 'payout.cancelled', 'payout', _id, jsonb_build_object('amount_kobo', v_payout.amount_kobo));
  return public.vendor__payout_row(_id);
end;
$$;

create or replace function public.vendor_remove_bank_account(_id uuid, _vendor_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id   uuid := public.vendor__resolve(_vendor_id);
  v_bank public.vendor_bank_accounts%rowtype;
  v_next uuid;
begin
  select * into v_bank from public.vendor_bank_accounts b where b.id = _id and b.vendor_id = v_id for update;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;
  if exists (select 1 from public.payouts p where p.bank_account_id = _id and p.status in ('pending', 'processing')) then
    raise exception 'bank_account_in_use' using errcode = 'P0001', detail = 'a payout to it is still open';
  end if;

  delete from public.vendor_bank_accounts where id = _id;

  if v_bank.is_default then
    select b.id into v_next from public.vendor_bank_accounts b where b.vendor_id = v_id order by b.verified desc, b.created_at desc limit 1;
    if v_next is not null then update public.vendor_bank_accounts set is_default = true where id = v_next; end if;
  end if;

  perform public.vendor__audit(v_id, 'bank_account.removed', 'bank_account', _id,
                               jsonb_build_object('bank_name', v_bank.bank_name, 'account_last4', v_bank.account_last4, 'was_default', v_bank.is_default));
end;
$$;

create or replace function public.vendor_set_default_bank_account(_id uuid, _vendor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id   uuid := public.vendor__resolve(_vendor_id);
  v_bank public.vendor_bank_accounts%rowtype;
begin
  select * into v_bank from public.vendor_bank_accounts b where b.id = _id and b.vendor_id = v_id;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;
  update public.vendor_bank_accounts set is_default = false where vendor_id = v_id and is_default and id <> _id;
  update public.vendor_bank_accounts set is_default = true where id = _id;
  perform public.vendor__audit(v_id, 'bank_account.default_set', 'bank_account', _id,
                               jsonb_build_object('bank_name', v_bank.bank_name, 'account_last4', v_bank.account_last4));
  return (select to_jsonb(b) - 'account_number' from public.vendor_bank_accounts b where b.id = _id);
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Grants and realtime
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'vendor\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'vendor\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['payouts', 'wallet_transactions', 'inventory_items', 'menu_items']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
