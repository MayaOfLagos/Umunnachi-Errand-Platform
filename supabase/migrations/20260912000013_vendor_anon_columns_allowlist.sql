-- Security: 20260912000012 did not work. This is the fix that does.
-- ============================================================================
-- 000012 wrote `revoke select (commission_pct, owner_id) on public.vendors
-- from anon` and it changed nothing at all. Verified after applying:
--
--   has_table_privilege('anon','public.vendors','SELECT')                   -> true
--   has_column_privilege('anon','public.vendors','commission_pct','SELECT') -> true
--   anon GET /vendors?select=name,commission_pct                            -> 200
--
-- A column-level REVOKE does nothing against a table-wide SELECT grant.
-- Postgres holds the two separately, and the table-wide grant continues to
-- authorise every column. The column revoke only bites if the grant was
-- itself column-level. So the shape has to be inverted: revoke the table
-- grant, then grant an explicit allowlist back.
--
-- This is the same lesson the money build learned twice over -- a revoke that
-- forgets PUBLIC, and a view that cannot launder function EXECUTE -- and the
-- same remedy: prove it as the real role afterwards instead of trusting that
-- the statement did what it reads like.
--
-- WHAT IS BEING HIDDEN, and why it matters: `commission_pct` is null for a
-- vendor on the platform default and a number for one who negotiated, so the
-- column publishes exactly who got a better deal. Measured live on the anon
-- key that ships in the app bundle: Mama Chika's Store 8.5, Chidera Pharmacy
-- 12, everyone else null. `owner_id` linked every business to a user id.
--
-- SCOPE. `anon` only. `authenticated` keeps the table grant, because
-- `admin_vendors` and a dozen other admin views are `security_invoker` and an
-- admin is `authenticated`; column privileges are role-based and ignore RLS,
-- so revoking there breaks the admin console. Closing that half means making
-- those views definer-gated, which deserves its own verification. Tracked in
-- docs/checkout-build/06-FINDINGS.md. This closes the leak that needs no
-- account at all -- the scrapeable one.
-- ============================================================================

set local search_path = public;

revoke select on public.vendors from anon;

-- The catalogue, and nothing else. Every column a customer's shop page, the
-- category pages, search and `customer_vendors` actually read. Adding a column
-- to `vendors` will NOT add it here, which is the point: a new column is
-- private until somebody decides otherwise.
grant select (
  id, name, slug, tagline, category,
  market_id, village_id, location, phone, status,
  logo_url, logo_path, cover_url, display_name, preferences,
  rating_avg, ratings_count, min_order_kobo,
  opens_at, closes_at, is_verified, is_featured,
  created_at, updated_at
) on public.vendors to anon;

-- Deliberately NOT granted to anon:
--   owner_id                                     links a business to a user
--   commission_pct                               the negotiated rate
--   bank_name, bank_account_number,
--   bank_account_name                            deprecated and always null,
--                                                but a regression in the
--                                                20260908000003 trigger must
--                                                not become a public
--                                                disclosure of bank details
--   verified_at, suspended_reason                internal moderation state
