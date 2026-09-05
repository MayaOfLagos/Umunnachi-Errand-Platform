-- Extensions
-- ============================================================================
-- Enable PostgreSQL extensions we depend on.
-- ============================================================================

create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists "pgcrypto" with schema extensions;
create extension if not exists "postgis" with schema extensions;
create extension if not exists "citext" with schema extensions;

-- pgsodium: for at-rest encryption of PII (recipient phones, bank accounts).
-- Enabled in Supabase Cloud automatically; noted here for parity.
-- create extension if not exists "pgsodium" with schema pgsodium;
