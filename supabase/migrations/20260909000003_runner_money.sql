-- Runner build batch 3: trips, wallet, payouts, bank accounts.
-- ============================================================================
-- Contract: docs/runner-build/03-CONTRACT.md §2 (payout and bank-account RPCs)
-- and §4 (runner_trips, runner_wallet_summary, runner_wallet_ledger).
--
-- Everything mirrors the vendor equivalents in 20260908000003 / 20260908000005,
-- including the fund-reservation behaviour that trips people up:
--
--   Requesting a payout DEBITS THE WALLET IMMEDIATELY (a '-' `payout` ledger
--   row) and creates a `pending` payout. Admin marks it paid; a failure or a
--   cancel writes a compensating '+' row (`payout reversed` / `payout
--   cancelled`) rather than editing the original, because the ledger is
--   append-only. So `runner_wallet_summary.balance_kobo` ALREADY excludes open
--   payouts — never subtract `pending_payouts_kobo` from it a second time.
--
-- Security, mirroring the vendor fix in 20260908000003: `runners.bank_name`,
-- `bank_account_number` and `bank_account_name` are moved into
-- `runner_bank_accounts` (owner + admin read, writes by RPC / the bank-resolve
-- function only), the legacy columns are nulled, and a trigger keeps any future
-- write out of them. They were never anon-readable the way the vendor ones
-- were, but they were sitting in a row that `runners_self_update` let the rider
-- rewrite until batch 1 dropped that policy.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. runner_bank_accounts
-- ----------------------------------------------------------------------------

create table if not exists public.runner_bank_accounts (
  id             uuid primary key default gen_random_uuid(),
  runner_id      uuid not null references public.runners(user_id) on delete cascade,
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
  unique (runner_id, account_number)
);

comment on table public.runner_bank_accounts is
  'Payout destinations per runner. Created unverified by runner_add_bank_account; marked verified by the bank-resolve Edge Function after Paystack confirms the name. Owner + admin read; never public.';

create index if not exists runner_bank_accounts_runner_idx on public.runner_bank_accounts (runner_id, created_at desc);
create unique index if not exists runner_bank_accounts_one_default on public.runner_bank_accounts (runner_id) where is_default;

alter table public.runner_bank_accounts enable row level security;

drop policy if exists runner_bank_accounts_owner_read on public.runner_bank_accounts;
create policy runner_bank_accounts_owner_read on public.runner_bank_accounts
  for select to authenticated
  using (runner_id = (select auth.uid()));

drop policy if exists runner_bank_accounts_admin_read on public.runner_bank_accounts;
create policy runner_bank_accounts_admin_read on public.runner_bank_accounts
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_bank_accounts from anon;
revoke insert, update, delete, truncate on public.runner_bank_accounts from authenticated;
grant select on public.runner_bank_accounts to authenticated;
grant all on public.runner_bank_accounts to service_role;

-- Move what is in runners.bank_* today, then keep those columns empty.
create or replace function public.runners_move_bank_details()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.bank_account_number is not null and new.bank_account_number ~ '^[0-9]{6,20}$' then
    insert into public.runner_bank_accounts (runner_id, bank_name, account_number, account_name, verified, is_default, provider_raw)
    values (new.user_id, new.bank_name, new.bank_account_number, new.bank_account_name, false,
            not exists (select 1 from public.runner_bank_accounts b where b.runner_id = new.user_id and b.is_default),
            jsonb_build_object('source', 'legacy_runners_columns'))
    on conflict (runner_id, account_number) do nothing;
  end if;
  new.bank_name := null;
  new.bank_account_number := null;
  new.bank_account_name := null;
  return new;
end;
$$;

drop trigger if exists runners_move_bank_details on public.runners;
create trigger runners_move_bank_details
  before insert or update of bank_name, bank_account_number, bank_account_name on public.runners
  for each row execute function public.runners_move_bank_details();

insert into public.runner_bank_accounts (runner_id, bank_name, account_number, account_name, verified, is_default, provider_raw)
select r.user_id, r.bank_name, r.bank_account_number, r.bank_account_name, false, true,
       jsonb_build_object('source', 'legacy_runners_columns', 'migrated_at', now())
from public.runners r
where r.bank_account_number is not null
  and r.bank_account_number ~ '^[0-9]{6,20}$'
  and not exists (select 1 from public.runner_bank_accounts b where b.runner_id = r.user_id)
on conflict (runner_id, account_number) do nothing;

update public.runners
   set bank_name = null, bank_account_number = null, bank_account_name = null
 where bank_name is not null or bank_account_number is not null or bank_account_name is not null;

comment on column public.runners.bank_account_number is 'DEPRECATED — always null. Bank details live in runner_bank_accounts; any write is moved there by trigger.';
comment on column public.runners.bank_account_name   is 'DEPRECATED — always null. See runner_bank_accounts.';
comment on column public.runners.bank_name           is 'DEPRECATED — always null. See runner_bank_accounts.';

-- payouts already links a vendor_bank_accounts row; runners need their own.
alter table public.payouts
  add column if not exists runner_bank_account_id uuid references public.runner_bank_accounts(id) on delete set null;

create index if not exists payouts_runner_bank_account_idx
  on public.payouts (runner_bank_account_id) where runner_bank_account_id is not null;

comment on column public.payouts.runner_bank_account_id is
  'The runner_bank_accounts row this payout is going to. Mutually exclusive with bank_account_id (which is the vendor side).';

-- ----------------------------------------------------------------------------
-- 2. Views
-- ----------------------------------------------------------------------------

-- Trip history. One row per order the rider carried, delivered or not, with
-- what they earned and what the customer said about it.
create or replace view public.runner_trips
with (security_invoker = true) as
  select
    o.id                                    as order_id,
    o.runner_id,
    o.ref,
    o.type                                  as order_type,
    o.status,
    case
      when o.status = 'delivered'                                     then 'delivered'
      when o.status = 'disputed'                                      then 'disputed'
      when o.status in ('runner_accepted', 'picked_up', 'en_route')    then 'active'
      else 'cancelled'
    end                                     as outcome,
    b.vendor_id,
    b.vendor_name,
    b.pickup_name,
    b.pickup_address,
    b.customer_name,
    b.dropoff_label,
    b.dropoff_address,
    b.village_name,
    b.items_count,
    b.units_count,
    b.items_summary,
    o.distance_meters,
    o.delivery_fee_kobo                     as fee_kobo,
    o.tip_kobo,
    (o.delivery_fee_kobo + o.tip_kobo)::bigint as earnings_kobo,
    o.total_kobo                            as order_total_kobo,
    o.placed_at,
    o.accepted_at,
    o.picked_up_at,
    o.delivered_at,
    o.cancelled_at,
    coalesce(o.delivered_at, o.cancelled_at, o.accepted_at, o.placed_at) as happened_at,
    (o.delivered_at at time zone 'Africa/Lagos')::date as delivered_on,
    case when o.picked_up_at is not null and o.delivered_at is not null
         then greatest(0, extract(epoch from (o.delivered_at - o.picked_up_at)))::int end as ride_seconds,
    rt.stars                                as rating,
    rt.comment                              as rating_comment,
    rt.tags                                 as rating_tags,
    (o.delivery_photo_path is not null)     as has_proof_photo,
    o.delivery_photo_path
  from public.orders o
  left join lateral public.runner_order_brief(o.id) b on true
  left join lateral (
    select x.stars, x.comment, x.tags
    from public.ratings x
    where x.order_id = o.id and x.rated_user_id = o.runner_id
    order by x.created_at desc limit 1
  ) rt on true
  where o.runner_id is not null
    and (o.runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

comment on view public.runner_trips is
  'Every order the caller has carried. `outcome` buckets into delivered / active / disputed / cancelled for the Trips tabs; `happened_at` is the one column to sort by.';

revoke all on public.runner_trips from anon;
grant select on public.runner_trips to authenticated, service_role;

-- Wallet headline. Read `balance_kobo` as spendable: open payouts are already
-- out of it (see the header).
create or replace view public.runner_wallet_summary
with (security_invoker = true) as
  select
    r.user_id                               as runner_id,
    r.user_id                               as wallet_id,
    coalesce(w.balance_kobo, 0)::bigint     as balance_kobo,
    coalesce(w.balance_kobo, 0)::bigint     as available_kobo,
    coalesce(po.pending_kobo, 0)::bigint    as pending_payouts_kobo,
    coalesce(po.pending_count, 0)::int      as pending_payouts_count,
    coalesce(e.today_kobo, 0)::bigint       as earnings_today_kobo,
    coalesce(e.week_kobo, 0)::bigint        as earnings_this_week_kobo,
    coalesce(e.prev_week_kobo, 0)::bigint   as earnings_prev_week_kobo,
    coalesce(e.month_kobo, 0)::bigint       as earnings_this_month_kobo,
    coalesce(e.all_time_kobo, 0)::bigint    as earnings_all_time_kobo,
    coalesce(e.fees_all_time_kobo, 0)::bigint as fees_all_time_kobo,
    coalesce(e.tips_all_time_kobo, 0)::bigint as tips_all_time_kobo,
    coalesce(po.paid_kobo, 0)::bigint       as paid_out_all_time_kobo,
    coalesce(po.paid_count, 0)::int         as payouts_paid_count,
    e.last_earning_at,
    po.last_payout,
    ba.default_bank_account,
    coalesce(ba.bank_accounts_count, 0)::int    as bank_accounts_count,
    coalesce(ba.verified_accounts_count, 0)::int as verified_bank_accounts_count,
    cfg.min_payout_kobo,
    (coalesce(w.balance_kobo, 0) >= cfg.min_payout_kobo
      and coalesce(po.pending_count, 0) < cfg.max_open
      and coalesce(ba.verified_accounts_count, 0) > 0) as can_request_payout,
    case
      when coalesce(ba.verified_accounts_count, 0) = 0            then 'no_verified_account'
      when coalesce(po.pending_count, 0) >= cfg.max_open          then 'payout_in_progress'
      when coalesce(w.balance_kobo, 0) < cfg.min_payout_kobo      then 'below_minimum'
    end                                     as payout_blocked_reason
  from public.runners r
  left join public.wallets w on w.user_id = r.user_id
  cross join lateral (
    select coalesce((select (s.value #>> '{}')::bigint from public.admin_settings s where s.key = 'payouts.min_amount_kobo'), 100000) as min_payout_kobo,
           coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = 'payouts.max_open_per_user'), 1) as max_open
  ) cfg
  left join lateral (
    select
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip') and (t.created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date) as today_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip') and t.created_at >= date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') as week_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip')
                                   and t.created_at >= (date_trunc('week', now() at time zone 'Africa/Lagos') - interval '7 days') at time zone 'Africa/Lagos'
                                   and t.created_at <  date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') as prev_week_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip') and t.created_at >= date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') as month_kobo,
      sum(t.amount_kobo) filter (where t.type in ('earning', 'tip'))  as all_time_kobo,
      sum(t.amount_kobo) filter (where t.type = 'earning')            as fees_all_time_kobo,
      sum(t.amount_kobo) filter (where t.type = 'tip')                as tips_all_time_kobo,
      max(t.created_at) filter (where t.type in ('earning', 'tip'))   as last_earning_at
    from public.wallet_transactions t
    where t.wallet_id = r.user_id and t.direction = '+' and t.status = 'completed'
  ) e on true
  left join lateral (
    select
      sum(p.amount_kobo) filter (where p.status in ('pending', 'processing')) as pending_kobo,
      count(*) filter (where p.status in ('pending', 'processing'))           as pending_count,
      sum(p.amount_kobo) filter (where p.status = 'paid')                     as paid_kobo,
      count(*) filter (where p.status = 'paid')                               as paid_count,
      (select jsonb_build_object('id', x.id, 'amount_kobo', x.amount_kobo, 'status', x.status,
                                 'requested_at', x.requested_at, 'paid_at', x.paid_at,
                                 'bank_name', x.destination_bank, 'account_last4', right(x.destination_account_number, 4))
       from public.payouts x where x.user_id = r.user_id order by x.requested_at desc limit 1) as last_payout
    from public.payouts p where p.user_id = r.user_id
  ) po on true
  left join lateral (
    select
      (select jsonb_build_object('id', b.id, 'bank_code', b.bank_code, 'bank_name', b.bank_name,
                                 'account_last4', b.account_last4, 'account_name', b.account_name,
                                 'verified', b.verified, 'is_default', b.is_default)
       from public.runner_bank_accounts b where b.runner_id = r.user_id
       order by b.is_default desc, b.verified desc, b.created_at desc limit 1) as default_bank_account,
      (select count(*) from public.runner_bank_accounts b where b.runner_id = r.user_id) as bank_accounts_count,
      (select count(*) from public.runner_bank_accounts b where b.runner_id = r.user_id and b.verified) as verified_accounts_count
  ) ba on true
  where r.user_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

comment on view public.runner_wallet_summary is
  'Balance, earnings by period, payout state and the default bank account. balance_kobo is already net of open payouts — do not subtract pending_payouts_kobo again. payout_blocked_reason tells the Wallet page which sentence to show under a disabled button.';

revoke all on public.runner_wallet_summary from anon;
grant select on public.runner_wallet_summary to authenticated, service_role;

create or replace view public.runner_wallet_ledger
with (security_invoker = true) as
  select
    t.id,
    t.wallet_id                             as runner_id,
    t.type,
    t.status,
    t.direction,
    t.amount_kobo,
    case when t.status = 'completed'
         then (case t.direction when '+' then t.amount_kobo else -t.amount_kobo end)
         else 0 end                         as signed_kobo,
    t.balance_after,
    t.related_order_id                      as order_id,
    o.ref                                   as order_ref,
    t.related_payout_id                     as payout_id,
    p.status                                as payout_status,
    t.note,
    case
      when t.type = 'earning'                       then 'Delivery fee'
      when t.type = 'tip'                           then 'Tip'
      when t.type = 'payout'  and t.direction = '-' then 'Withdrawal'
      when t.type = 'payout'  and t.direction = '+' then 'Withdrawal returned'
      when t.type = 'refund'                        then 'Refund'
      when t.type = 'referral_credit'               then 'Referral reward'
      when t.type = 'adjustment' and t.direction = '+' then 'Adjustment (credit)'
      when t.type = 'adjustment'                    then 'Adjustment (debit)'
      else initcap(replace(t.type::text, '_', ' '))
    end                                     as label,
    t.created_at
  from public.wallet_transactions t
  join public.runners r         on r.user_id = t.wallet_id
  left join public.orders o     on o.id = t.related_order_id
  left join public.payouts p    on p.id = t.related_payout_id
  where t.wallet_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

comment on view public.runner_wallet_ledger is
  'Every wallet movement for the caller, newest first by created_at. amount_kobo is an unsigned magnitude — colour and sum signed_kobo, never amount_kobo.';

revoke all on public.runner_wallet_ledger from anon;
grant select on public.runner_wallet_ledger to authenticated, service_role;

create or replace view public.runner_payouts
with (security_invoker = true) as
  select
    p.id,
    p.user_id                               as runner_id,
    p.amount_kobo,
    p.currency,
    p.provider,
    p.status,
    p.destination_bank                      as bank_name,
    right(p.destination_account_number, 4)  as account_last4,
    p.destination_account_name              as account_name,
    p.runner_bank_account_id                as bank_account_id,
    p.external_ref,
    p.failure_reason,
    (p.status = 'pending')                  as is_cancellable,
    p.requested_at,
    p.processed_at,
    p.paid_at,
    p.period_start,
    p.period_end,
    p.updated_at
  from public.payouts p
  join public.runners r on r.user_id = p.user_id
  where p.user_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

comment on view public.runner_payouts is
  'The caller''s withdrawals. Only a `pending` payout can still be cancelled (is_cancellable); once admin marks it processing the money is moving.';

revoke all on public.runner_payouts from anon;
grant select on public.runner_payouts to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Bank-account RPCs
-- ----------------------------------------------------------------------------

create or replace function public.runner__bank_row(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select to_jsonb(b) - 'account_number'
  from public.runner_bank_accounts b where b.id = _id;
$$;

-- Adds an UNVERIFIED destination. Verification is the bank-resolve Edge
-- Function's job (it needs the Paystack secret, which is tier 3 by the
-- three-tier rule); this exists so a rider can still record an account when
-- Paystack is not configured, and so the row has an owner before any money
-- looks at it.
create or replace function public.runner_add_bank_account(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.runner__resolve();
  v_number  text := regexp_replace(coalesce(_payload ->> 'account_number', ''), '\s', '', 'g');
  v_code    text := nullif(trim(coalesce(_payload ->> 'bank_code', '')), '');
  v_bank    text := nullif(trim(coalesce(_payload ->> 'bank_name', '')), '');
  v_name    text := nullif(trim(coalesce(_payload ->> 'account_name', '')), '');
  v_default boolean := coalesce((_payload ->> 'make_default')::boolean, false);
  v_count   int;
  v_row     public.runner_bank_accounts%rowtype;
begin
  if v_number !~ '^[0-9]{10}$' then
    raise exception 'invalid_account_number' using errcode = 'P0001', detail = 'Nigerian account numbers are 10 digits';
  end if;
  if v_code is not null and v_code !~ '^[0-9]{1,10}$' then
    raise exception 'invalid_bank_code' using errcode = 'P0001';
  end if;
  if v_bank is null and v_code is null then
    raise exception 'invalid_bank_code' using errcode = 'P0001', detail = 'pick a bank';
  end if;
  if v_name is not null and length(v_name) > 120 then
    raise exception 'invalid_account_name' using errcode = 'P0001', detail = '120';
  end if;

  select count(*) into v_count from public.runner_bank_accounts b where b.runner_id = v_id;
  if v_count >= 5 then
    raise exception 'too_many_bank_accounts' using errcode = 'P0001', detail = '5';
  end if;
  if exists (select 1 from public.runner_bank_accounts b where b.runner_id = v_id and b.account_number = v_number) then
    raise exception 'bank_account_exists' using errcode = 'P0001';
  end if;

  v_default := v_default or v_count = 0;
  if v_default then
    update public.runner_bank_accounts set is_default = false where runner_id = v_id and is_default;
  end if;

  insert into public.runner_bank_accounts (runner_id, bank_code, bank_name, account_number, account_name, verified, is_default)
  values (v_id, v_code, v_bank, v_number, v_name, false, v_default)
  returning * into v_row;

  perform public.runner__audit(v_id, 'bank_account.added', 'bank_account', v_row.id,
    jsonb_build_object('bank_name', v_bank, 'bank_code', v_code, 'account_last4', v_row.account_last4, 'is_default', v_default));

  return public.runner__bank_row(v_row.id);
end;
$$;

comment on function public.runner_add_bank_account(jsonb) is
  'Record a payout destination, UNVERIFIED. Payload: { bank_code, bank_name, account_number, account_name?, make_default? }. Codes: invalid_account_number, invalid_bank_code, invalid_account_name, bank_account_exists, too_many_bank_accounts (max 5). Verification is POST bank-resolve { subject: "runner", bank_code, account_number }.';

-- Marks an account verified. ADMIN / SERVICE ROLE ONLY: the only thing that may
-- assert "Paystack says this account belongs to this name" is the code that
-- actually asked Paystack — the bank-resolve Edge Function calls this with the
-- service key. A rider calling it gets `forbidden`, which is the point.
create or replace function public.runner_verify_bank_account(
  _id           uuid,
  _account_name text default null,
  _bank_name    text default null,
  _provider_raw jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.runner_bank_accounts%rowtype;
begin
  if auth.uid() is not null and not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_row from public.runner_bank_accounts b where b.id = _id for update;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;

  update public.runner_bank_accounts
     set verified     = true,
         verified_at  = now(),
         account_name = coalesce(nullif(trim(coalesce(_account_name, '')), ''), account_name),
         bank_name    = coalesce(nullif(trim(coalesce(_bank_name, '')), ''), bank_name),
         provider_raw = coalesce(_provider_raw, provider_raw)
   where id = _id
  returning * into v_row;

  perform public.runner__audit(v_row.runner_id, 'bank_account.verified', 'bank_account', _id,
    jsonb_build_object('bank_name', v_row.bank_name, 'account_last4', v_row.account_last4,
                       'account_name', v_row.account_name, 'is_default', v_row.is_default));

  return public.runner__bank_row(_id);
end;
$$;

comment on function public.runner_verify_bank_account(uuid, text, text, jsonb) is
  'Mark a runner bank account verified. Service role or admin only (a rider gets forbidden) — only the caller that actually asked Paystack may assert this. Called by the bank-resolve Edge Function.';

create or replace function public.runner_remove_bank_account(_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id   uuid := public.runner__resolve();
  v_bank public.runner_bank_accounts%rowtype;
  v_next uuid;
begin
  select * into v_bank from public.runner_bank_accounts b where b.id = _id and b.runner_id = v_id for update;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;
  if exists (select 1 from public.payouts p where p.runner_bank_account_id = _id and p.status in ('pending', 'processing')) then
    raise exception 'bank_account_in_use' using errcode = 'P0001', detail = 'a withdrawal to it is still open';
  end if;

  delete from public.runner_bank_accounts where id = _id;

  if v_bank.is_default then
    select b.id into v_next from public.runner_bank_accounts b
     where b.runner_id = v_id order by b.verified desc, b.created_at desc limit 1;
    if v_next is not null then update public.runner_bank_accounts set is_default = true where id = v_next; end if;
  end if;

  perform public.runner__audit(v_id, 'bank_account.removed', 'bank_account', _id,
    jsonb_build_object('bank_name', v_bank.bank_name, 'account_last4', v_bank.account_last4, 'was_default', v_bank.is_default));
end;
$$;

comment on function public.runner_remove_bank_account(uuid) is
  'Delete one of the caller''s payout destinations. Codes: bank_account_not_found, bank_account_in_use (a pending/processing payout points at it). Promotes another account to default when the removed one was it.';

create or replace function public.runner_set_default_bank_account(_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id   uuid := public.runner__resolve();
  v_bank public.runner_bank_accounts%rowtype;
begin
  select * into v_bank from public.runner_bank_accounts b where b.id = _id and b.runner_id = v_id;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;
  update public.runner_bank_accounts set is_default = false where runner_id = v_id and is_default and id <> _id;
  update public.runner_bank_accounts set is_default = true where id = _id;
  perform public.runner__audit(v_id, 'bank_account.default_set', 'bank_account', _id,
    jsonb_build_object('bank_name', v_bank.bank_name, 'account_last4', v_bank.account_last4));
  return public.runner__bank_row(_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Payout RPCs
-- ----------------------------------------------------------------------------

create or replace function public.runner__payout_row(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select to_jsonb(x) from public.runner_payouts x where x.id = _id;
$$;

-- Reserves the funds now (a '-' payout row) exactly like vendor_request_payout;
-- admin_mark_payout / runner_cancel_payout release them with a compensating
-- '+' row rather than editing the original.
create or replace function public.runner_request_payout(_amount_kobo bigint, _bank_account_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id       uuid := public.runner__resolve();
  v_name     text;
  v_bank     public.runner_bank_accounts%rowtype;
  v_balance  bigint;
  v_min      bigint := coalesce((select (s.value #>> '{}')::bigint from public.admin_settings s where s.key = 'payouts.min_amount_kobo'), 100000);
  v_max_open int    := coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = 'payouts.max_open_per_user'), 1);
  v_open     int;
  v_payout   public.payouts%rowtype;
begin
  perform public.runner__require_active(v_id);
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  if _amount_kobo is null or _amount_kobo < v_min then
    raise exception 'amount_below_minimum' using errcode = 'P0001', detail = v_min::text;
  end if;

  select * into v_bank from public.runner_bank_accounts b where b.id = _bank_account_id and b.runner_id = v_id;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;
  if not v_bank.verified then raise exception 'bank_account_unverified' using errcode = 'P0001'; end if;

  select count(*) into v_open from public.payouts p where p.user_id = v_id and p.status in ('pending', 'processing');
  if v_open >= v_max_open then raise exception 'payout_in_progress' using errcode = 'P0001', detail = v_open::text; end if;

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_id for update;
  if coalesce(v_balance, 0) < _amount_kobo then
    raise exception 'insufficient_funds' using errcode = 'P0001', detail = coalesce(v_balance, 0)::text;
  end if;

  insert into public.payouts (user_id, amount_kobo, currency, provider, destination_bank,
                              destination_account_number, destination_account_name, status,
                              runner_bank_account_id, requested_at)
  values (v_id, _amount_kobo, 'NGN', 'paystack', coalesce(v_bank.bank_name, v_bank.bank_code, 'Bank'),
          v_bank.account_number, coalesce(v_bank.account_name, v_name, 'Runner'), 'pending', v_bank.id, now())
  returning * into v_payout;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
  values (v_id, 'payout', '-', 'completed', _amount_kobo, 0, v_payout.id,
          'Withdrawal to ' || coalesce(v_bank.bank_name, 'bank') || ' ••••' || v_bank.account_last4,
          auth.uid(), 'payout-request:' || v_payout.id::text);

  perform public.runner__audit(v_id, 'payout.requested', 'payout', v_payout.id,
    jsonb_build_object('amount_kobo', _amount_kobo, 'bank_name', v_bank.bank_name,
                       'account_last4', v_bank.account_last4, 'bank_account_id', v_bank.id));

  perform public.runner__notify(v_id, 'payout_requested',
    'Withdrawal requested',
    '₦' || to_char(_amount_kobo / 100.0, 'FM999,999,990.00') || ' is on its way to '
      || coalesce(v_bank.bank_name, 'your bank') || ' ••••' || v_bank.account_last4
      || '. It usually lands the same working day.',
    null, jsonb_build_object('payout_id', v_payout.id), false);

  return public.runner__payout_row(v_payout.id);
end;
$$;

comment on function public.runner_request_payout(bigint, uuid) is
  'Withdraw to a verified bank account. Debits the wallet immediately and creates a pending payout. Codes: no_runner, runner_suspended, amount_below_minimum (detail = the minimum in kobo), bank_account_not_found, bank_account_unverified, payout_in_progress (detail = how many are open), insufficient_funds (detail = the balance). Returns the runner_payouts row.';

create or replace function public.runner_cancel_payout(_payout_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.runner__resolve();
  v_payout public.payouts%rowtype;
  v_debit  public.wallet_transactions%rowtype;
begin
  select * into v_payout from public.payouts p where p.id = _payout_id and p.user_id = v_id for update;
  if not found then raise exception 'payout_not_found' using errcode = 'P0001'; end if;
  if v_payout.status <> 'pending' then
    raise exception 'wrong_state' using errcode = 'P0001', detail = v_payout.status::text;
  end if;

  update public.payouts
     set status = 'cancelled', failure_reason = 'Cancelled by runner', processed_at = now()
   where id = _payout_id;

  select * into v_debit from public.wallet_transactions t
   where t.related_payout_id = _payout_id and t.direction = '-' and t.status = 'completed'
   order by t.created_at desc limit 1;

  if found and not exists (
    select 1 from public.wallet_transactions t
    where t.related_payout_id = _payout_id and t.direction = '+' and t.status = 'completed'
  ) then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
    values (v_debit.wallet_id, 'payout', '+', 'completed', v_debit.amount_kobo, 0, _payout_id,
            'payout cancelled', auth.uid(), 'payout-reversal:' || v_debit.id::text);
  end if;

  perform public.runner__audit(v_id, 'payout.cancelled', 'payout', _payout_id,
    jsonb_build_object('amount_kobo', v_payout.amount_kobo));

  return public.runner__payout_row(_payout_id);
end;
$$;

comment on function public.runner_cancel_payout(uuid) is
  'Cancel a still-pending withdrawal and put the money back. Codes: payout_not_found, wrong_state (detail = current status). The refund is a new compensating ledger row; the original debit is never edited.';

-- ----------------------------------------------------------------------------
-- 5. Grants
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'runner\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'runner\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;
