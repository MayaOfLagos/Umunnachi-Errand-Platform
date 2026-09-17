-- =============================================================================
-- scripts/qa/catalogue-reads.test.sql — Chinaza
--
-- Acceptance assertions for 20260912000002. Run inside the dry-run harness,
-- which wraps everything in one transaction that ends in rollback:
--
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260912000002_catalogue_reads.sql \
--     scripts/qa/catalogue-reads.test.sql
--
-- Almost everything here runs as a real signed-in customer through
-- `request.jwt.claims`, not as the superuser the Management API connects with.
-- The whole point of this slice is what a *customer* can see: a dry run as
-- postgres proves the joins and nothing about the access, and that is the trap
-- that bit the money build four times (02-GUIDELINES, "A dry run proves
-- arithmetic, not access").
--
-- Every result lands in one temp table and the last statement selects it,
-- because the harness returns the rows of the final statement only.
--
-- Do not add `begin` or `rollback` here. A stray `commit` writes to the shared
-- project for real.
-- =============================================================================

-- Fix-second build P7: this file writes, so it refuses to run anywhere but
-- `scripts/qa/migration-dry-run.mjs`, which sets `qa.dry_run` inside the
-- transaction it rolls back. Run directly, this raises before anything else
-- and the implicit transaction writes nothing.
do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table qa_fx  (k text primary key, id uuid) on commit drop;
create temp table qa_out (n int, label text, pass boolean, data jsonb) on commit drop;
grant select on qa_fx to authenticated, anon;
grant select, insert on qa_out to authenticated, anon;

-- A customer who has told us which village they live in — `distance_meters`
-- has nothing to measure from otherwise.
insert into qa_fx
select 'customer', p.id
  from public.profiles p
  join public.user_roles ur on ur.user_id = p.id and ur.role = 'customer'
 where p.village_id is not null
 order by p.created_at
 limit 1;

-- One stall in each state the catalogue has an opinion about.
insert into qa_fx select 'open',     id from public.vendors where status = 'open'           order by name limit 1;
insert into qa_fx select 'closed',   id from public.vendors where status = 'closed'          order by name limit 1;
insert into qa_fx select 'suspended',id from public.vendors where status = 'suspended'       order by name limit 1;
insert into qa_fx select 'pending',  id from public.vendors where status = 'pending_review'  order by name limit 1;

insert into qa_out select 0, 'fixtures: a customer with a village and one stall per status',
       count(*) = 5, jsonb_object_agg(k, id) from qa_fx;

-- A shelf item that is on the shelf and sold out. The seed has no such row —
-- its one zero-stock item is also switched off, because the availability
-- trigger flips `is_available` when a *stock update* takes it to zero. A row
-- inserted at zero (a restock that never came, an import) keeps
-- `is_available = true`, so this is the case where "out of stock" is the only
-- thing standing between a customer and an order that cannot be filled. It
-- rolls back with everything else.
insert into public.inventory_items (vendor_id, name, unit, price_kobo, stock_qty, is_available, category_tag)
select v.id, 'QA sold-out shelf item', 'piece', 50000, 0, true, 'household'
  from public.vendors v
 where v.status = 'open' and v.category = 'groceries'
 order by v.name limit 1;

-- 1. Neither view calls a public.* function, so there is no view/EXECUTE trap.
--    (scripts/qa/view-execute-privileges.sql is the catalogue-wide version of
--    this; this one fails loudly right here if someone adds a helper later.)
insert into qa_out
select 1, 'catalogue views call no public.* helper',
       pg_get_viewdef('public.customer_vendors'::regclass, true)          not like '%public.catalogue%'
   and pg_get_viewdef('public.customer_catalogue_items'::regclass, true)  not like '%public.catalogue%'
   and pg_get_viewdef('public.customer_vendors'::regclass, true)          not like '%has_role%'
   and pg_get_viewdef('public.customer_catalogue_items'::regclass, true)  not like '%has_role%',
       jsonb_build_object('both_security_invoker',
         (select bool_and(c.reloptions @> array['security_invoker=true'])
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public'
             and c.relname in ('customer_vendors', 'customer_catalogue_items')));

-- 2. `authenticated` and `anon` may actually SELECT both views.
insert into qa_out
select 2, 'authenticated and anon may select both views',
       bool_and(has_table_privilege(r, v, 'SELECT')),
       jsonb_agg(jsonb_build_object('role', r, 'view', v, 'select', has_table_privilege(r, v, 'SELECT')))
  from unnest(array['authenticated','anon']) r,
       unnest(array['public.customer_vendors','public.customer_catalogue_items']) v;

-- =============================================================================
-- As a real signed-in customer, under RLS, from here on.
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claims',
       json_build_object('sub', (select id from qa_fx where k = 'customer'),
                         'role', 'authenticated')::text, true);

-- 3. A closed stall is still a stall: visible, and visibly closed.
insert into qa_out
select 3, 'the closed stall is listed and reads as closed',
       count(*) = 1 and bool_and(not is_open) and bool_and(status = 'closed'),
       jsonb_agg(jsonb_build_object('name', name, 'status', status, 'is_open', is_open))
  from public.customer_vendors
 where id = (select id from qa_fx where k = 'closed');

-- 4. Suspended and pending_review are not "closed", they are not on Errand.
insert into qa_out
select 4, 'suspended and pending_review stalls stay invisible',
       count(*) = 0,
       jsonb_build_object('leaked', coalesce(jsonb_agg(name), '[]'::jsonb))
  from public.customer_vendors
 where id in (select id from qa_fx where k in ('suspended', 'pending'));

-- 5. Distance is measured, not invented — and it is measured from the caller.
insert into qa_out
select 5, 'every listed stall carries a plausible distance from the caller',
       count(*) > 0
   and count(*) filter (where distance_meters is null) = 0
   and bool_and(distance_meters between 0 and 200000),
       jsonb_build_object('vendors', count(*),
                          'min_m', min(distance_meters), 'max_m', max(distance_meters))
  from public.customer_vendors;

-- 6. The card's own numbers come off the vendor row, not off a fixture.
insert into qa_out
select 6, 'rating, min order, market and village are joined through',
       count(*) > 0
   and count(*) filter (where market_name is null)  = 0
   and count(*) filter (where village_name is null) = 0
   -- F11 (20260915000013) took every floor to zero: the assertion is that the
   -- card carries a real number, not that the number blocks anybody.
   and count(*) filter (where min_order_kobo is null or min_order_kobo < 0) = 0
   and bool_and(lat between 4 and 14 and lng between 2 and 15),   -- Nigeria
       jsonb_agg(jsonb_build_object('name', name, 'market', market_name, 'village', village_name,
                                    'rating', rating_avg, 'min_kobo', min_order_kobo,
                                    'items', items_count, 'tags', tags)
                 order by name)
  from public.customer_vendors;

-- 7. can_order is the single answer, and it says no for all three reasons.
insert into qa_out
select 7, 'can_order is false for a closed stall and for a sold-out shelf item',
       count(*) filter (where not vendor_is_open and can_order) = 0
   and count(*) filter (where is_out_of_stock  and can_order) = 0
   and count(*) filter (where not is_available and can_order) = 0
   and count(*) filter (where can_order) > 0,
       jsonb_build_object('items', count(*),
                          'orderable', count(*) filter (where can_order),
                          'blocked_closed', count(*) filter (where not vendor_is_open),
                          'blocked_stock',  count(*) filter (where is_out_of_stock))
  from public.customer_catalogue_items;

-- 7b. The one that matters for the Add button: a sold-out shelf item is
--     *listed* (so the customer can see it is a thing this shop sells) and is
--     not orderable. Hiding it would be a lie of omission; letting it into a
--     cart would be a lie the vendor has to apologise for.
insert into qa_out
select 12, 'a sold-out shelf item is listed, flagged, and not orderable',
       count(*) = 1 and bool_and(is_out_of_stock) and bool_and(not can_order) and bool_and(is_available),
       jsonb_agg(jsonb_build_object('name', name, 'stock', stock_qty,
                                    'available', is_available, 'out_of_stock', is_out_of_stock,
                                    'can_order', can_order))
  from public.customer_catalogue_items
 where name = 'QA sold-out shelf item';

-- 8. An item the vendor switched off stays switched off — this migration did
--    not quietly widen the availability rule while widening the vendor one.
insert into qa_out
select 8, 'items switched off by their vendor are still hidden',
       count(*) = 0,
       jsonb_build_object('leaked', coalesce(jsonb_agg(name), '[]'::jsonb))
  from public.customer_catalogue_items
 where not is_available;

-- 9. Every listed item belongs to a listed stall, so no page can show an item
--    whose vendor page 404s.
insert into qa_out
select 9, 'every listed item has a listed vendor',
       count(*) = 0,
       jsonb_build_object('orphans', coalesce(jsonb_agg(name), '[]'::jsonb))
  from public.customer_catalogue_items i
 where not exists (select 1 from public.customer_vendors v where v.id = i.vendor_id);

-- 10. Both kinds of stall are represented: a kitchen's menu and a shop's shelf
--     arrive in one shape.
insert into qa_out
select 10, 'menu items and inventory items arrive in one shape',
       count(*) filter (where kind = 'menu') > 0
   and count(*) filter (where kind = 'inventory') > 0
   and count(*) filter (where price_kobo <= 0) = 0,
       jsonb_build_object('menu', count(*) filter (where kind = 'menu'),
                          'inventory', count(*) filter (where kind = 'inventory'),
                          'sections', (select jsonb_agg(distinct section) from public.customer_catalogue_items))
  from public.customer_catalogue_items;

-- 11. The closed stall's menu is browsable — that is the whole reason to show
--     a closed stall at all — and none of it is orderable.
insert into qa_out
select 11, 'the closed stall''s menu is browsable and none of it is orderable',
       count(*) > 0 and count(*) filter (where can_order) = 0,
       jsonb_build_object('items', count(*), 'orderable', count(*) filter (where can_order))
  from public.customer_catalogue_items
 where vendor_id = (select id from qa_fx where k = 'closed');

-- =============================================================================
-- As a signed-out visitor.
-- =============================================================================
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

-- 12. Signed out, the catalogue still reads — with no distance, because there
--     is nobody to measure from. It must not error and must not guess.
insert into qa_out
select 13, 'anon browses the catalogue with no distance and no crash',
       count(*) > 0 and count(*) filter (where distance_meters is not null) = 0,
       jsonb_build_object('vendors', count(*),
                          'with_distance', count(*) filter (where distance_meters is not null))
  from public.customer_vendors;

reset role;
-- `data` is cast to text because the harness prints columns through
-- JSON.stringify of a row object, and a jsonb column comes back as
-- "[object Object]" — which is a very long way to say nothing.
select n, label, case when pass then 'PASS' else 'FAIL' end as result, data::text as data
  from qa_out order by n;
