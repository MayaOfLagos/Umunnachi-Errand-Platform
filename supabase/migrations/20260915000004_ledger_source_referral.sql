-- `referral` is a thing Errand pays for, so the ledger needs a word for it.
-- ============================================================================
-- Care build, contract §5c. One line, and it is a migration of its own for a
-- Postgres reason rather than a tidiness one: `alter type ... add value` may
-- run inside a transaction block, but the new value cannot be USED in the same
-- transaction that added it. `supabase db push` runs each migration file as one
-- transaction, so `settle__referral` writing a `referral` ledger row has to be
-- in a later file than this. Splitting them is the whole point of the split.
--
-- `docs/money-build/08-FINDINGS.md` closes on the general version of this:
-- "an enum value with no writer is a revenue line nobody is reporting". The
-- writer arrives in `20260915000006`, four minutes after this.
-- ============================================================================

alter type public.ledger_source add value if not exists 'referral';
