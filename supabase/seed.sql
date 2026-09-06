-- Seed data
-- ============================================================================
-- Villages + markets from the mockups. Coordinates from
-- errand app/Errand-app-UI-UX-resumed (7).html (Google Maps integration).
--
-- Runs on local `db reset` / `start`. On the hosted project it does NOT run
-- with a plain `db push` — use `supabase db push --include-seed`.
-- PostGIS lives in the `extensions` schema on Supabase, hence the search_path.
-- ============================================================================

set local search_path = public, extensions;

-- Villages (5)
insert into public.villages (name, location) values
  ('Ozzuh',    st_point(6.9012, 6.1889)::geography),
  ('Mgbuke',   st_point(6.9145, 6.1751)::geography),
  ('Umueze',   st_point(6.9089, 6.1823)::geography),
  ('Nkwelle',  st_point(6.9210, 6.1698)::geography),
  ('Nagbana',  st_point(6.9058, 6.1934)::geography)
on conflict (name) do nothing;

-- Markets (4). village_id linked by name lookup so seed is order-independent.
insert into public.markets (village_id, name, location, opens_at, closes_at) values
  ((select id from public.villages where name = 'Ozzuh'),   'Eke Umunnachi', st_point(6.9298, 6.1654)::geography, '06:00', '18:00'),
  ((select id from public.villages where name = 'Mgbuke'),  'Afor Igwe',     st_point(6.9155, 6.1745)::geography, '06:00', '18:00'),
  ((select id from public.villages where name = 'Umueze'),  'Oyeagu',        st_point(6.9095, 6.1820)::geography, '06:00', '18:00'),
  ((select id from public.villages where name = 'Nkwelle'), 'Nkwo',          st_point(6.9215, 6.1700)::geography, '06:00', '18:00')
on conflict (name) do nothing;
