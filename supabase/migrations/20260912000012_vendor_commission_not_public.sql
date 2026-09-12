-- Security: a vendor's negotiated commission rate is not public information.
-- ============================================================================
-- `vendors_public_read` grants row access to `anon` for every open or closed
-- vendor, and RLS is row-level — it does not restrict columns. So an
-- unauthenticated request carrying only the anon key that ships in the app
-- bundle returned this:
--
--   anon GET /rest/v1/vendors?select=name,commission_pct  ->  200
--     Mama Chika's Store   commission_pct: 8.5
--     Chidera Pharmacy     commission_pct: 12
--     (null elsewhere — null means "platform default")
--
-- A null is the 10% default and a number is a NEGOTIATED rate, so the column
-- publishes exactly which vendors talked their way to a better deal and which
-- are paying above the odds. Vendors can read each other's. Measured on the
-- live project on 2026-09-12.
--
-- `owner_id` went with it, linking every business to a user id.
--
-- Precedent: 20260908000003 found this same shape for bank details — "lets
-- anon and every signed-in user read the whole vendors row" — and moved them
-- to vendor_bank_accounts. It listed commission_pct as something an owner
-- could WRITE and closed that by dropping vendors_owner_update. It never
-- addressed reading it, which is what this migration does.
--
-- WHAT THIS DOES NOT FIX, deliberately. `authenticated` keeps the column,
-- because `admin_vendors` is a `security_invoker` view that selects
-- `v.commission_pct`, and an admin is `authenticated` — revoking it here
-- would break the admin console, since column privileges are role-based and
-- ignore RLS. Closing that half means making the admin view definer-gated in
-- the pattern 20260911000001 established, which is a change to admin access
-- that deserves its own verification rather than a line at the end of an
-- unrelated migration. Tracked in docs/checkout-build/06-FINDINGS.md.
--
-- So: this closes the fully public, scrapeable leak that needs no account at
-- all. It does not close the one visible to a signed-in user.
-- ============================================================================

set local search_path = public;

-- The negotiated rate, and the owner link.
revoke select (commission_pct, owner_id) on public.vendors from anon;

-- Defence in depth. These three are DEPRECATED and always null — 20260908000003
-- moved the real values into vendor_bank_accounts and left a trigger that keeps
-- any future write out of here. Revoking them anyway costs nothing and means a
-- regression in that trigger cannot become a public disclosure of bank details.
revoke select (bank_name, bank_account_number, bank_account_name)
  on public.vendors from anon;

comment on column public.vendors.commission_pct is
  'The vendor-specific override; null means the platform default from '
  'admin_settings.pricing.vendor_commission_pct. NOT public — revoked from anon '
  'in 20260912000012, because a null-vs-number column publishes which vendors '
  'negotiated. Read it through vendor_billing_resolve (the vendor''s own) or '
  'admin_vendors (an admin''s), never by selecting the table as a client.';
