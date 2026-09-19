-- A stall's bank details are not catalogue data.
--
-- `20260919000033` closed a real leak: `public.vendors` carried a table-level
-- SELECT grant to `authenticated`, so any signed-in customer could read what
-- commission another stall had negotiated. It was replaced with a column-by-
-- column grant, which is the right shape — but the column list it was built
-- from still carried three columns that no app reads and no customer should
-- ever see:
--
--     bank_account_name, bank_account_number, bank_name
--
-- The row policy `vendors_public_read` exposes every stall whose status is
-- `open` or `closed` to anyone signed in, so those three columns were readable
-- for every trading stall on the platform. `anon` was already correctly
-- excluded from them; `authenticated` was not.
--
-- Nothing breaks. Measured on the shared project before writing this:
--   · no app selects either column anywhere (`apps/**` grep, 0 hits)
--   · all 12 stalls hold NULL in `bank_account_number`
--   · the vendor app's payouts screens read `bank_accounts` instead, and show
--     `account_last4`, never a full number
-- so this closes the hole while it is still empty, rather than after a stall
-- fills it in.
--
-- `service_role` and `postgres` keep their access, which is how payouts and
-- every admin view already read this data.

revoke select (bank_account_name, bank_account_number, bank_name)
    on public.vendors
  from authenticated;

-- The same rule for the future, stated where the next person will hit it:
-- a new column on `public.vendors` reaches `authenticated` only when it is
-- granted by name (the cost the column-by-column grant buys), and a column
-- holding money, bank or contract detail should not be granted at all.
comment on column public.vendors.bank_account_number is
  'Legacy. Real payout destinations live in public.bank_accounts. Never grant this to authenticated or anon: vendors_public_read exposes every trading stall''s row to every signed-in user.';
