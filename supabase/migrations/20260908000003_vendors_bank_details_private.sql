-- Security: vendor bank details out of the public vendors row; no direct
-- owner updates on vendors.
-- ============================================================================
-- vendors_public_read (status = 'open') lets anon and every signed-in user
-- read the whole vendors row of an open vendor — including bank_name,
-- bank_account_number and bank_account_name. And vendors_owner_update let an
-- owner PATCH any column of their own row (is_verified, is_featured,
-- commission_pct, status while suspended, …).
--
-- Fix, additive and safe for `select *` readers (the customer app):
--   1. vendor_bank_accounts (the contract's table, brought forward from
--      batch 3): owner + admin read, writes only via the bank-resolve
--      function (service role) and vendor_remove_bank_account (batch 3).
--   2. Existing vendors.bank_* values are copied into it as unverified
--      legacy accounts, then nulled. The columns stay (nullable, empty) so
--      nothing that selects them breaks; a trigger moves any future write
--      into vendor_bank_accounts and keeps the columns null.
--   3. vendors_owner_update is dropped — every owner mutation is an RPC.
--      (vendors_admin_all keeps admin server actions working.)
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. vendor_bank_accounts
-- ----------------------------------------------------------------------------

create table if not exists public.vendor_bank_accounts (
  id             uuid primary key default gen_random_uuid(),
  vendor_id      uuid not null references public.vendors(id) on delete cascade,
  bank_code      text,
  bank_name      text,
  account_number text not null check (account_number ~ '^[0-9]{6,20}$'),
  account_last4  text generated always as (right(account_number, 4)) stored,
  account_name   text,
  verified       boolean not null default false,
  verified_at    timestamptz,
  provider_raw   jsonb,
  is_default     boolean not null default false,
  created_at     timestamptz not null default now(),
  unique (vendor_id, account_number)
);

comment on table public.vendor_bank_accounts is
  'Payout destinations per vendor. Written by the bank-resolve Edge Function (service role) after Paystack verification; owners read; never public.';

create index if not exists vendor_bank_accounts_vendor_idx on public.vendor_bank_accounts (vendor_id, created_at desc);
create unique index if not exists vendor_bank_accounts_one_default on public.vendor_bank_accounts (vendor_id) where is_default;

alter table public.vendor_bank_accounts enable row level security;

drop policy if exists vendor_bank_accounts_owner_read on public.vendor_bank_accounts;
create policy vendor_bank_accounts_owner_read on public.vendor_bank_accounts
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

drop policy if exists vendor_bank_accounts_admin_read on public.vendor_bank_accounts;
create policy vendor_bank_accounts_admin_read on public.vendor_bank_accounts
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.vendor_bank_accounts from anon;
revoke insert, update, delete, truncate on public.vendor_bank_accounts from authenticated;
grant select on public.vendor_bank_accounts to authenticated;
grant all on public.vendor_bank_accounts to service_role;

-- ----------------------------------------------------------------------------
-- 2. Move legacy values, keep the columns empty from now on
-- ----------------------------------------------------------------------------

create or replace function public.vendors_move_bank_details()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.bank_account_number is not null and new.bank_account_number ~ '^[0-9]{6,20}$' then
    insert into public.vendor_bank_accounts (vendor_id, bank_name, account_number, account_name, verified, is_default, provider_raw)
    values (new.id, new.bank_name, new.bank_account_number, new.bank_account_name, false,
            not exists (select 1 from public.vendor_bank_accounts b where b.vendor_id = new.id and b.is_default),
            jsonb_build_object('source', 'legacy_vendors_columns'))
    on conflict (vendor_id, account_number) do nothing;
  end if;
  new.bank_name := null;
  new.bank_account_number := null;
  new.bank_account_name := null;
  return new;
end;
$$;

drop trigger if exists vendors_move_bank_details on public.vendors;
create trigger vendors_move_bank_details
  before insert or update of bank_name, bank_account_number, bank_account_name on public.vendors
  for each row execute function public.vendors_move_bank_details();

-- One-off copy of what is there today, then null it (fires the trigger, which
-- also nulls; the update touches every row that still has a number).
insert into public.vendor_bank_accounts (vendor_id, bank_name, account_number, account_name, verified, is_default, provider_raw)
select v.id, v.bank_name, v.bank_account_number, v.bank_account_name, false, true,
       jsonb_build_object('source', 'legacy_vendors_columns', 'migrated_at', now())
from public.vendors v
where v.bank_account_number is not null
  and v.bank_account_number ~ '^[0-9]{6,20}$'
  and not exists (select 1 from public.vendor_bank_accounts b where b.vendor_id = v.id)
on conflict (vendor_id, account_number) do nothing;

update public.vendors
   set bank_name = null, bank_account_number = null, bank_account_name = null
 where bank_name is not null or bank_account_number is not null or bank_account_name is not null;

comment on column public.vendors.bank_account_number is 'DEPRECATED — always null. Bank details live in vendor_bank_accounts; any write is moved there by trigger.';
comment on column public.vendors.bank_account_name   is 'DEPRECATED — always null. See vendor_bank_accounts.';
comment on column public.vendors.bank_name           is 'DEPRECATED — always null. See vendor_bank_accounts.';

-- ----------------------------------------------------------------------------
-- 3. Owners mutate through RPCs only
-- ----------------------------------------------------------------------------

drop policy if exists vendors_owner_update on public.vendors;
