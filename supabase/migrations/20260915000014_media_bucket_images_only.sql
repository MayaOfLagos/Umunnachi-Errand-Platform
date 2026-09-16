-- The public media bucket accepts images only (fix-first build, F12)
-- ============================================================================
-- Lifecycle agent. docs/fix-first-build/01-CONTRACT.md F12;
-- docs/glovo-lessons/02-vendor-onboarding-plan.md "Fix first" F12.
--
-- 20260908000005:40 created `vendor-media` public, with image/gif and
-- image/svg+xml in the allowlist. Insert is open to any vendor for their own
-- folder; read is open to everyone. An SVG is a document that runs script,
-- served from our storage origin, uploaded by any vendor account and embedded
-- as a product image in the customer app.
--
-- Be honest about the size of it: that origin is cross-origin to every PWA, so
-- this is a trusted-host and phishing problem, not session theft. It is also
-- free to close. Nobody has exploited it because no stall has uploaded a photo
-- yet, which makes now -- before the first seventy product photos land -- the
-- cheapest possible moment.
--
-- Counted on the live database immediately before this migration was written:
-- 14 objects in vendor-media, every one of them image/png, 0 svg and 0 gif. The
-- bucket update does not retro-reject stored objects, so that count is what
-- makes this a narrowing and not a deletion. A do-block below re-counts and
-- refuses to narrow the bucket if an svg or gif has appeared since.
--
-- MEDIA_ACCEPT in apps/vendor-pwa/src/components/catalog/media.ts is narrowed
-- in the same commit: a wider client turns a narrowing into a silent upload
-- failure at the end of a 3G upload.
-- ============================================================================

set local search_path = public, extensions;

do $$
declare
  v_total int;
  v_bad   int;
begin
  select count(*),
         count(*) filter (
           where lower(coalesce(metadata ->> 'mimetype', '')) in ('image/svg+xml', 'image/gif'))
    into v_total, v_bad
    from storage.objects
   where bucket_id = 'vendor-media';

  raise notice 'F12: vendor-media holds % object(s), % of them svg or gif', v_total, v_bad;

  if v_bad > 0 then
    raise exception 'F12 stopped: vendor-media already holds % svg/gif object(s). Narrowing the bucket would leave them served from our origin while nothing could replace them. Decide what happens to them first.', v_bad
      using errcode = 'P0001';
  end if;
end $$;

update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'vendor-media';

do $$
declare
  v_types text[];
begin
  select allowed_mime_types into v_types from storage.buckets where id = 'vendor-media';
  if v_types is distinct from array['image/jpeg', 'image/png', 'image/webp'] then
    raise exception 'F12: vendor-media allowed_mime_types is %', v_types;
  end if;
end $$;

insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
values (
  null, 'bucket_changed', 'bucket', null,
  jsonb_build_object('id', 'vendor-media',
                     'allowed_mime_types',
                     jsonb_build_array('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml')),
  jsonb_build_object('id', 'vendor-media',
                     'allowed_mime_types', jsonb_build_array('image/jpeg', 'image/png', 'image/webp'),
                     'migration', '20260915000014', 'build', 'fix-first', 'item', 'F12',
                     'why', 'a public bucket any vendor can write must not serve script-bearing documents')
);
