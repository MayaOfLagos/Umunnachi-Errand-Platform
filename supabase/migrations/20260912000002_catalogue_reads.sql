-- Catalogue reads — what a customer sees when they browse
-- ============================================================================
-- The customer app's home, category, vendor and search pages ran on static
-- fixtures in apps/customer-pwa/src/data/. This migration is what they need
-- from the database instead, and nothing more:
--
--   1. A closed stall is still a stall. `vendors_public_read` was
--      `status = 'open'`, so a vendor who shut for the afternoon vanished from
--      the catalogue entirely and their /vendor/<id> page 404'd. A customer
--      should see them, marked closed, and be unable to order. Suspended and
--      pending_review stay invisible — those are not "closed", they are "not a
--      vendor on Errand right now".
--
--   2. `customer_vendors` — one row per browsable stall, carrying the two
--      things PostgREST cannot compute from the base table: the vendor's
--      coordinates, and how far it is from the caller. Everything else on it is
--      a join the card would otherwise need three round trips for.
--
--   3. `customer_catalogue_items` — menu_items and inventory_items in one
--      shape, so the vendor page and search read one relation instead of
--      merging two in TypeScript in three places.
--
-- What this migration deliberately does NOT do:
--
--   * It does not invent a second definition of "open". The vendor app's
--     `is_open` is `status = 'open'` and nothing else — that is the switch the
--     vendor flips, written through `vendor_set_open`, audited in
--     `vendor_attendance_events`. `opens_at`/`closes_at` are *declared* hours,
--     shown to the customer as information, never used to override the switch.
--     Two rules would drift; see 06-FINDINGS.
--
--   * It does not change the availability rule. `is_available = false` hides an
--     item from customers — that is exactly the promise the vendor app makes
--     ("Switching an item off hides it from customers today without deleting
--     it"). Stock is different: an inventory item can be available and sold
--     out, and that one is shown and not addable.
--
-- Both views are `security_invoker = true`: they narrow and join, they never
-- launder RLS. They call no `public.*` function, so there is no view/EXECUTE
-- trap to spring — `scripts/qa/view-execute-privileges.sql` returns zero rows.
--
-- Every PostGIS call and type below is schema-qualified (`extensions.ST_Y`,
-- `::extensions.geometry`) rather than left to the search_path. Kelechi lost a
-- push to exactly this on 11 Sep: `scripts/qa/migration-dry-run.mjs` inherits
-- `extra_search_path = ["public", "extensions"]` from `supabase/config.toml`
-- and `supabase db push` does not, so an unqualified `::geometry` applies
-- cleanly in the dry run and then fails with `type "geometry" does not exist`.
-- A clean dry run does not prove a clean push.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. A closed stall is still a stall
-- ----------------------------------------------------------------------------

drop policy if exists vendors_public_read on public.vendors;
create policy vendors_public_read on public.vendors
  for select using (status in ('open', 'closed'));

comment on policy vendors_public_read on public.vendors is
  'Customers browse open and closed stalls; a closed one renders as closed and cannot be ordered from. Suspended and pending_review stay invisible.';

-- Items follow the same vendor set. Availability is untouched: an item the
-- vendor switched off is still hidden, which is what the vendor app told them
-- switching it off would do.
drop policy if exists menu_items_public_read on public.menu_items;
create policy menu_items_public_read on public.menu_items
  for select using (
    is_available = true
    and vendor_id in (select id from public.vendors where status in ('open', 'closed'))
  );

drop policy if exists inventory_items_public_read on public.inventory_items;
create policy inventory_items_public_read on public.inventory_items
  for select using (
    is_available = true
    and vendor_id in (select id from public.vendors where status in ('open', 'closed'))
  );

-- The partial indexes behind the old policies only covered `status = 'open'`,
-- so the broadened predicate had no index to sit on.
create index if not exists vendors_browsable_category_idx
  on public.vendors (category)
  where status in ('open', 'closed');

-- ----------------------------------------------------------------------------
-- 2. customer_vendors — the vendor card and the vendor page header
-- ----------------------------------------------------------------------------
--
-- `distance_meters` is measured from the caller's village centre, which is the
-- only location the platform holds for a customer before they pick a drop-off
-- (there is no addresses table until 20260912000003). It is null for a caller
-- with no village, and the card renders without a distance rather than lying.
--
-- Deliberately NOT on this view: `owner_id`, `commission_pct`, `phone`,
-- `suspended_reason`. They are readable from the base table today (see
-- 06-FINDINGS) but nothing the customer app renders needs them, and a view is
-- the right place to stop passing them along.

create or replace view public.customer_vendors
with (security_invoker = true) as
  select
    v.id,
    v.slug,
    v.name,
    -- What the vendor calls the stall today, mirrored from their preferences.
    coalesce(v.display_name, v.name)                   as display_name,
    v.tagline,
    v.category,
    v.status,
    (v.status = 'open')                                as is_open,
    v.is_verified,
    v.is_featured,
    v.rating_avg,
    v.ratings_count,
    v.min_order_kobo,
    v.opens_at,
    v.closes_at,
    v.logo_url,
    v.logo_path,
    v.cover_url,
    v.market_id,
    m.name                                             as market_name,
    v.village_id,
    vil.name                                           as village_name,
    extensions.ST_Y(v.location::extensions.geometry)    as lat,
    extensions.ST_X(v.location::extensions.geometry)    as lng,
    case when me.location is not null
         then extensions.ST_Distance(v.location, me.location)::int
    end                                                as distance_meters,
    coalesce(it.items_count, 0)::int                   as items_count,
    coalesce(it.tags, array[]::text[])                 as tags,
    v.created_at,
    v.updated_at
  from public.vendors v
  left join public.markets  m   on m.id   = v.market_id
  left join public.villages vil on vil.id = v.village_id
  left join lateral (
    -- The caller's own village centre. One row at most; RLS on profiles keeps
    -- this to the caller's own row, so it is null for anon and for a customer
    -- who has not told us where they live.
    select cv.location
    from public.profiles  cp
    join public.villages  cv on cv.id = cp.village_id
    where cp.id = (select auth.uid())
  ) me on true
  left join lateral (
    -- What the stall actually sells, for the card's item count and its three
    -- tag chips. Both sides are RLS-filtered, so an item the vendor switched
    -- off is neither counted nor named. A sold-out shelf item still counts —
    -- it is on the shelf — but it never becomes a tag, because a tag is a
    -- reason to tap the card.
    select count(*)::int as items_count,
           (array_agg(x.name order by x.rank, x.name)
              filter (where x.orderable))[1:3] as tags
    from (
      select mi.name,
             case when mi.is_popular then 0 else 1 end as rank,
             true                                      as orderable
      from public.menu_items mi where mi.vendor_id = v.id
      union all
      select ii.name, 1, ii.stock_qty > 0
      from public.inventory_items ii where ii.vendor_id = v.id
    ) x
  ) it on true;

comment on view public.customer_vendors is
  'One row per browsable stall for the customer catalogue: joined market and village, coordinates, distance from the caller''s village, item count and three tag chips. security_invoker — RLS on vendors decides which stalls appear.';

revoke all on public.customer_vendors from public;
grant select on public.customer_vendors to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. customer_catalogue_items — one shape for a menu and a shop shelf
-- ----------------------------------------------------------------------------
--
-- `can_order` is the single answer to "may this go in a cart?", so the vendor
-- page, search and the cart cannot disagree about it:
--   * the stall has to be open,
--   * the item has to be available (RLS already guarantees it here, kept
--     explicit so the column stays true if that policy ever widens),
--   * and an inventory item has to have stock.
-- A menu item has no stock count — a kitchen either cooks it or switches it off.

create or replace view public.customer_catalogue_items
with (security_invoker = true) as
  with items as (
    select
      'menu'::text                          as kind,
      mi.id,
      mi.vendor_id,
      mi.name,
      mi.description,
      mi.section::text                      as section,
      null::public.inventory_unit           as unit,
      mi.price_kobo,
      mi.is_available,
      null::int                             as stock_qty,
      false                                 as is_out_of_stock,
      mi.image_url,
      mi.image_path,
      mi.is_popular,
      mi.is_spicy,
      mi.is_new,
      mi.display_order
    from public.menu_items mi
    union all
    select
      'inventory'::text,
      ii.id,
      ii.vendor_id,
      ii.name,
      ii.description,
      coalesce(ii.category_tag, 'other'),
      ii.unit,
      ii.price_kobo,
      ii.is_available,
      ii.stock_qty,
      (ii.stock_qty = 0),
      ii.image_url,
      ii.image_path,
      false,
      false,
      false,
      0
    from public.inventory_items ii
  )
  select
    i.kind,
    i.id,
    i.vendor_id,
    v.name                                  as vendor_name,
    v.slug                                  as vendor_slug,
    v.category                              as vendor_category,
    (v.status = 'open')                     as vendor_is_open,
    i.name,
    i.description,
    i.section,
    i.unit,
    i.price_kobo,
    i.is_available,
    i.stock_qty,
    i.is_out_of_stock,
    (v.status = 'open' and i.is_available and not i.is_out_of_stock) as can_order,
    i.image_url,
    i.image_path,
    i.is_popular,
    i.is_spicy,
    i.is_new,
    i.display_order
  from items i
  join public.vendors v on v.id = i.vendor_id;

comment on view public.customer_catalogue_items is
  'menu_items and inventory_items in one shape for the customer catalogue, with can_order as the single answer to "may this go in a cart?". security_invoker — RLS decides what is listed.';

revoke all on public.customer_catalogue_items from public;
grant select on public.customer_catalogue_items to anon, authenticated, service_role;
