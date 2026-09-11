-- Money build 1/8 — ledger & settlement core (Obiora)
-- ============================================================================
-- docs/money-build/02-CONTRACT.md §1, §2.1, §2.5, §3, §3.1, §3.2.
--
-- WHAT THIS MIGRATION IS FOR. Errand has never recorded a kobo of its own
-- income: the platform's take was the arithmetic residue between what the
-- customer paid and what settlement credited out, and no row anywhere named
-- it. This file gives the platform an account (`platform_ledger`), gives the
-- runner's pay a column of its own (`orders.runner_fee_kobo`), rewrites
-- `runner_confirm_delivery` around five named seams, and adds the invariant
-- that makes the whole thing auditable:
--
--   orders.total_kobo == vendor_net + runner_net + tip + platform_take
--                        + debt_recorded + goods_budget
--
-- `public.order_settlement_check(_order_id)` enforces it, is called last and
-- inside the settlement transaction, and is callable standalone so any
-- historical order can be audited. DO NOT WEAKEN IT. If a later slice makes
-- it fail, that slice is wrong.
--
-- THE SIXTH COMPONENT. The contract names five. A custom errand has no vendor
-- and its `subtotal_kobo` is the shopping budget the rider spends on the
-- customer's behalf; it is never credited to anybody (see 08-FINDINGS — that
-- is a real money bug, and not this slice's to fix). `goods_budget` names that
-- money explicitly instead of letting six delivered errands fail a check they
-- could never pass. It is zero for every order that has a vendor.
--
-- THE SEAMS (ADR-003). Three agents change what happens on delivery. None of
-- them shares a function with another:
--   1 settle__resolve_runner_fee   Obiora   real
--   2 settle__runner_commission    Chidi    stubbed here, returns zeros
--   3 settle__payment_mode         Emeka    stubbed here, returns 'digital'
--   4 record_platform_ledger       Obiora   real — the only writer of the table
--   5 settle__runner_debt          Emeka    stubbed here, no-op
-- Chidi and Emeka replace their own seam's body with `create or replace` in
-- their own migration. NOBODY BUT OBIORA EDITS runner_confirm_delivery.
--
-- Integer kobo everywhere. `numeric` only for percentages, rounded once, at
-- the point the money is written.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Enums
-- ----------------------------------------------------------------------------

do $$
begin
  create type public.ledger_source as enum (
    'vendor_commission', 'service_fee', 'runner_commission', 'runner_subscription',
    'vendor_subscription', 'runner_payout_fee', 'runner_incentive', 'refund', 'adjustment'
  );
exception when duplicate_object then null;
end $$;

-- `debt_reason` belongs to EMEKA (contract §1) but seam 5's frozen signature —
-- which this migration must ship a stub for — takes it as a parameter, and a
-- function cannot be created against a type that does not exist yet. So it is
-- created here, guarded. EMEKA: your bare `create type public.debt_reason ...`
-- will fail against this. Use the same guarded block, or drop the create and
-- rely on this one. Raised in 07-REQUESTS.md.
do $$
begin
  create type public.debt_reason as enum (
    'cash_collected', 'repayment', 'earnings_applied', 'write_off', 'adjustment'
  );
exception when duplicate_object then null;
end $$;

-- ----------------------------------------------------------------------------
-- 2. platform_ledger — every kobo Errand earns or pays out (contract §2.1)
-- ----------------------------------------------------------------------------
-- ADR-001: deliberately NOT a wallets row. `profiles.id` references
-- auth.users(id), so a platform wallet would need a synthetic loginable
-- account, and `wallets.balance_kobo >= 0` would make a promotion or a rider
-- incentive — legitimately negative — impossible to record. Here direction
-- lives in the sign of `signed_kobo`; in `wallet_transactions` it lives in
-- `direction` with a `> 0` check on the amount. The two shapes differ on
-- purpose. Do not try to unify them.

create table if not exists public.platform_ledger (
  id                uuid primary key default gen_random_uuid(),
  source            public.ledger_source not null,
  signed_kobo       bigint not null check (signed_kobo <> 0),   -- + earned, - paid out
  currency          public.currency not null default 'NGN',
  related_order_id  uuid references public.orders(id) on delete set null,
  related_user_id   uuid references public.profiles(id) on delete set null,  -- who it came from
  related_vendor_id uuid references public.vendors(id) on delete set null,
  note              text,
  metadata          jsonb not null default '{}'::jsonb,
  idempotency_key   text unique,
  created_at        timestamptz not null default now()
);

create index if not exists platform_ledger_created_idx on public.platform_ledger (created_at desc);
create index if not exists platform_ledger_source_idx  on public.platform_ledger (source, created_at desc);
create index if not exists platform_ledger_order_idx   on public.platform_ledger (related_order_id)
  where related_order_id is not null;
create index if not exists platform_ledger_user_idx    on public.platform_ledger (related_user_id)
  where related_user_id is not null;

alter table public.platform_ledger enable row level security;

-- Read: admins. Write: nobody — there is deliberately no insert/update/delete
-- policy, and no insert or update grant even for the service role. Every row is
-- written by record_platform_ledger (security definer, owned by the table
-- owner). The service role keeps `delete` so `pnpm db:seed:demo --reset` can
-- wipe demo data; it is the only non-function path that touches this table.
drop policy if exists platform_ledger_admin_read on public.platform_ledger;
create policy platform_ledger_admin_read on public.platform_ledger
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

revoke all on public.platform_ledger from public, anon, authenticated;
grant select on public.platform_ledger to authenticated;
grant select, delete on public.platform_ledger to service_role;

comment on table public.platform_ledger is
  'Every kobo Errand earns or pays out. signed_kobo carries direction (+ earned, - paid out) and the running total may go negative, which is correct for promotions, rider incentives and refunds (ADR-001). Written only by public.record_platform_ledger.';
comment on column public.platform_ledger.related_user_id is
  'Who the money came from (or went to): the vendor owner for vendor_commission, the customer for service_fee, the rider for runner_commission.';

-- ----------------------------------------------------------------------------
-- 3. The writer (contract §3, seam 4)
-- ----------------------------------------------------------------------------
-- platform__write is the private implementation; it takes a created_at so the
-- historical backfill can date its rows from the delivery instead of stamping
-- 209 orders' worth of income onto the day the migration ran. The frozen
-- 7-argument record_platform_ledger is the seam everybody else calls.

create or replace function public.platform__write(
  _source          public.ledger_source,
  _signed_kobo     bigint,
  _order_id        uuid,
  _user_id         uuid,
  _vendor_id       uuid,
  _note            text,
  _idempotency_key text,
  _created_at      timestamptz default null,
  _metadata        jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id  uuid;
  v_key text := nullif(trim(coalesce(_idempotency_key, '')), '');
begin
  -- A zero take is not an error and is not a row: the table's own check
  -- constraint forbids signed_kobo = 0, and settlement must not blow up
  -- because a commission rounded to nothing.
  if _signed_kobo is null or _signed_kobo = 0 then
    return null;
  end if;

  insert into public.platform_ledger
    (source, signed_kobo, related_order_id, related_user_id, related_vendor_id,
     note, metadata, idempotency_key, created_at)
  values
    (_source, _signed_kobo, _order_id, _user_id, _vendor_id,
     nullif(trim(coalesce(_note, '')), ''), coalesce(_metadata, '{}'::jsonb),
     v_key, coalesce(_created_at, now()))
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  -- Re-running settlement must be a silent no-op that returns the row already
  -- there, never an error and never a second row.
  if v_id is null and v_key is not null then
    select pl.id into v_id from public.platform_ledger pl where pl.idempotency_key = v_key;
  end if;

  return v_id;
end;
$fn$;

create or replace function public.record_platform_ledger(
  _source          public.ledger_source,
  _signed_kobo     bigint,
  _order_id        uuid,
  _user_id         uuid,
  _vendor_id       uuid,
  _note            text,
  _idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
begin
  return public.platform__write(_source, _signed_kobo, _order_id, _user_id, _vendor_id,
                                _note, _idempotency_key, now(), '{}'::jsonb);
end;
$fn$;

comment on function public.record_platform_ledger(public.ledger_source, bigint, uuid, uuid, uuid, text, text) is
  'The only permitted writer of platform_ledger (contract §3, seam 4). signed_kobo carries direction. A duplicate idempotency_key is a silent no-op returning the existing row id. A zero amount writes nothing and returns null.';

-- ----------------------------------------------------------------------------
-- 4. orders.runner_fee_kobo (contract §2.5, ADR-005)
-- ----------------------------------------------------------------------------
-- One column cannot be both the customer's price and the rider's pay. Split
-- now, seeded equal, so free-delivery promotions, rain pay and market-day
-- uplift never need another migration on a live money table.

alter table public.orders
  add column if not exists runner_fee_kobo bigint not null default 0 check (runner_fee_kobo >= 0);

update public.orders set runner_fee_kobo = delivery_fee_kobo where runner_fee_kobo = 0;

comment on column public.orders.runner_fee_kobo is
  'What the rider is paid for this delivery. delivery_fee_kobo is what the customer was charged. Equal today; the pricing engine may diverge them, and settlement records the difference to platform_ledger so the settlement invariant still holds.';

-- ----------------------------------------------------------------------------
-- 5. The seams (contract §3)
-- ----------------------------------------------------------------------------

-- Seam 1 · OBIORA. What the rider is paid. Falls back to the customer's
-- delivery fee when runner_fee_kobo has not been set, so an order created
-- before the pricing engine lands still pays exactly what it pays today.
create or replace function public.settle__resolve_runner_fee(_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $fn$
  select case
           when coalesce(o.runner_fee_kobo, 0) > 0 then o.runner_fee_kobo
           else coalesce(o.delivery_fee_kobo, 0)
         end
  from public.orders o
  where o.id = _order_id;
$fn$;

comment on function public.settle__resolve_runner_fee(uuid) is
  'Seam 1 (Obiora). The rider''s gross pay for this delivery: runner_fee_kobo, falling back to delivery_fee_kobo when it is zero.';

-- Seam 2 · stub by OBIORA, implemented by CHIDI in 20260911000003.
-- Returning zero commission is not a placeholder — it is exactly today's
-- behaviour, so the system is whole and correct the moment this lands.
-- CHIDI: replace the BODY only, with `create or replace function` in your own
-- migration, keeping this signature and this return shape. Resolve the rate
-- through public.runner_commission_resolve and nothing else.
create or replace function public.settle__runner_commission(
  _order_id        uuid,
  _runner_id       uuid,
  _runner_fee_kobo bigint
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
begin
  return jsonb_build_object(
    'commission_kobo', 0,
    'rate_pct',        0,
    'cap_kobo',        null,
    'source',          'none',
    'plan_code',       null
  );
end;
$fn$;

comment on function public.settle__runner_commission(uuid, uuid, bigint) is
  'Seam 2 (stub by Obiora, implemented by CHIDI). Returns { commission_kobo, rate_pct, cap_kobo, source, plan_code }. The stub returns zero commission, which is exactly the behaviour before this build.';

-- Seam 3 · stub by OBIORA, implemented by EMEKA in 20260911000005.
-- `orders.payment_method` does not exist until Emeka's migration, so the stub
-- answers 'digital' — which is what every order in the system is today, and
-- what every order stays until runner.cash_enabled is turned on.
-- EMEKA: replace the BODY only.
create or replace function public.settle__payment_mode(_order_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $fn$
begin
  return 'digital';
end;
$fn$;

comment on function public.settle__payment_mode(uuid) is
  'Seam 3 (stub by Obiora, implemented by EMEKA). Returns ''digital'' or ''cash''. The stub always returns ''digital''.';

-- Seam 5 · stub by OBIORA, implemented by EMEKA in 20260911000005.
-- No debt ledger exists yet, so this is a no-op returning a zero balance.
-- EMEKA: replace the BODY only. Read the note in 07-REQUESTS.md before you do
-- — the arithmetic in contract §3.1 step 7 does not balance against §3.2 as
-- written, and order_settlement_check will tell you so.
create or replace function public.settle__runner_debt(
  _order_id    uuid,
  _runner_id   uuid,
  _amount_kobo bigint,
  _reason      public.debt_reason
)
returns bigint
language plpgsql
security definer
set search_path = public
as $fn$
begin
  return 0;
end;
$fn$;

comment on function public.settle__runner_debt(uuid, uuid, bigint, public.debt_reason) is
  'Seam 5 (stub by Obiora, implemented by EMEKA). Records runner debt and returns the new debt balance. The stub is a no-op returning 0.';

-- How much of THIS order's payout was diverted into the debt ledger instead of
-- reaching a wallet. Written with to_regclass + dynamic SQL so it compiles and
-- runs correctly before Emeka's table exists (it answers 0) and starts telling
-- the truth the moment it does, with no edit here.
--
-- `cash_collected` rows are deliberately excluded. They are a CLAIM against the
-- rider, not a destination for the customer's money: under cash the vendor is
-- still credited and the platform take is still recorded, so counting the claim
-- as well would double the order. Rows that move this order's earnings into the
-- debt ledger (`earnings_applied`) ARE a destination and are counted.
create or replace function public.settle__debt_applied(_order_id uuid)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v bigint;
begin
  if to_regclass('public.runner_debt_ledger') is null then
    return 0;
  end if;
  execute $q$
    select coalesce(sum(-d.signed_kobo), 0)::bigint
    from public.runner_debt_ledger d
    where d.related_order_id = $1
      and d.reason <> 'cash_collected'
  $q$ into v using _order_id;
  return coalesce(v, 0);
end;
$fn$;

comment on function public.settle__debt_applied(uuid) is
  'How much of this order''s payout landed in runner_debt_ledger instead of a wallet. Excludes cash_collected, which is a claim against the rider rather than a destination for the customer''s money. Returns 0 until the debt ledger exists.';

-- ----------------------------------------------------------------------------
-- 6. The invariant (contract §3.2)
-- ----------------------------------------------------------------------------
-- settle__components is the ONE place the settlement arithmetic lives. Both
-- order_settlement_check and the admin_settlement_recon view read it, so the
-- check and the console can never drift apart.
--
-- It reads what was ACTUALLY written, never what should have been written: the
-- vendor's net comes from the vendor's wallet row, not from re-applying today's
-- commission_pct to a two-month-old order. That is what makes the check usable
-- as a historical audit.
--
-- Volatile on purpose. It is called from inside runner_confirm_delivery after
-- the ledger rows have been inserted in the same transaction, and a fresh
-- snapshot on every call is worth more than the planner's help.

create or replace function public.settle__components(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_o        public.orders%rowtype;
  v_owner    uuid;
  v_uid      uuid := auth.uid();
  v_jwt_role text;
  v_vendor   bigint := 0;
  v_runner   bigint := 0;
  v_tip      bigint := 0;
  v_platform bigint := 0;
  v_debt     bigint := 0;
  v_goods    bigint := 0;
  v_acct     bigint;
begin
  select * into v_o from public.orders o where o.id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;

  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;

  -- Admins, the service role, the migration/QA context (no JWT at all) and the
  -- three parties to the order. A money breakdown of an order is not secret
  -- from the people whose money it is — the rider is shown his commission
  -- before he accepts (pre-mortem 5.6) and the service fee is on the
  -- customer's receipt — but it is secret from everybody else.
  if not (v_uid is null
          or v_jwt_role = 'service_role'
          or public.has_role(v_uid, 'admin')
          or v_uid = v_o.customer_id
          or v_uid = v_o.runner_id
          or v_uid = v_owner) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_owner is not null then
    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_vendor
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'earning'
      and wt.wallet_id = v_owner;
  end if;

  if v_o.runner_id is not null then
    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_runner
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'earning'
      and wt.wallet_id = v_o.runner_id;

    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_tip
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'tip'
      and wt.wallet_id = v_o.runner_id;
  end if;

  select coalesce(sum(pl.signed_kobo), 0) into v_platform
  from public.platform_ledger pl
  where pl.related_order_id = _order_id;

  v_debt  := public.settle__debt_applied(_order_id);

  -- The shopping budget on a custom errand: the customer's money, spent on the
  -- customer's behalf, never anybody's income. Zero whenever there is a vendor.
  v_goods := case when v_o.vendor_id is null then coalesce(v_o.subtotal_kobo, 0) else 0 end;

  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods;

  return jsonb_build_object(
    'order_id',            _order_id,
    'ref',                 v_o.ref,
    'status',              v_o.status::text,
    'total_kobo',          coalesce(v_o.total_kobo, 0),
    'subtotal_kobo',       coalesce(v_o.subtotal_kobo, 0),
    'delivery_fee_kobo',   coalesce(v_o.delivery_fee_kobo, 0),
    'runner_fee_kobo',     coalesce(v_o.runner_fee_kobo, 0),
    'service_fee_kobo',    coalesce(v_o.service_fee_kobo, 0),
    'order_tip_kobo',      coalesce(v_o.tip_kobo, 0),
    'vendor_net_kobo',     v_vendor,
    'runner_net_kobo',     v_runner,
    'tip_kobo',            v_tip,
    'platform_take_kobo',  v_platform,
    'debt_recorded_kobo',  v_debt,
    'goods_budget_kobo',   v_goods,
    'accounted_kobo',      v_acct,
    'drift_kobo',          coalesce(v_o.total_kobo, 0) - v_acct,
    'balanced',            coalesce(v_o.total_kobo, 0) = v_acct
  );
end;
$fn$;

comment on function public.settle__components(uuid) is
  'The settlement arithmetic for one order, read from what was actually written. The single source of truth behind order_settlement_check and admin_settlement_recon. Readable by admins, the service role and the three parties to the order.';

create or replace function public.order_settlement_check(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_o public.orders%rowtype;
  v_c jsonb;
begin
  select * into v_o from public.orders o where o.id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  -- Cancelled, disputed, in flight: nothing has been settled, so there is
  -- nothing to balance. Skipping is not passing and says so.
  if v_o.status <> 'delivered' then
    return jsonb_build_object(
      'skipped',  true,
      'order_id', _order_id,
      'ref',      v_o.ref,
      'status',   v_o.status::text
    );
  end if;

  v_c := public.settle__components(_order_id);

  if not coalesce((v_c ->> 'balanced')::boolean, false) then
    raise exception 'settlement_imbalance'
      using errcode = 'P0001',
            detail = format(
              'order %s (%s): total %s <> vendor_net %s + runner_net %s + tip %s + platform_take %s + debt_recorded %s + goods_budget %s = %s (drift %s)',
              v_o.ref, _order_id,
              v_c ->> 'total_kobo', v_c ->> 'vendor_net_kobo', v_c ->> 'runner_net_kobo',
              v_c ->> 'tip_kobo', v_c ->> 'platform_take_kobo', v_c ->> 'debt_recorded_kobo',
              v_c ->> 'goods_budget_kobo', v_c ->> 'accounted_kobo', v_c ->> 'drift_kobo'),
            hint = 'Every kobo the customer was charged must land in a wallet, the platform ledger or the debt ledger. Do not weaken this check, do not move it outside the transaction and do not wrap it in an exception handler.';
  end if;

  return v_c;
end;
$fn$;

comment on function public.order_settlement_check(uuid) is
  'Contract §3.2. Raises settlement_imbalance (detail names every component) when a delivered order''s money does not add up to orders.total_kobo. Returns {"skipped": true} for anything not delivered. Called last and inside the settlement transaction; also callable standalone to audit any historical order.';

-- ----------------------------------------------------------------------------
-- 7. runner_confirm_delivery — the single settlement point (contract §3.1)
-- ----------------------------------------------------------------------------
-- Everything above the `-- money` line is the delivery loop exactly as the
-- runner build shipped it: OTP, proof photo, status, events, notifications,
-- audit. Nothing there changed except where noted.
--
-- Below it is contract §3.1, in that order, in one transaction (a plpgsql
-- function is one transaction by construction), with the exact idempotency-key
-- strings from the table in §3.1.
--
-- IDEMPOTENCY, TWICE OVER. A second call is rejected at the status guard
-- (`bad_status`, the order is already `delivered`) before a single row is
-- written. Underneath that, every money row carries a unique idempotency key,
-- so even a call that somehow got past the guard would abort on the unique
-- index rather than pay anybody twice.
--
-- NOBODY BUT OBIORA EDITS THIS FUNCTION. If you need settlement to behave
-- differently, change your seam.

create or replace function public.runner_confirm_delivery(_order_id uuid, _otp text default null, _photo_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_id           uuid := public.runner__resolve();
  v_order        public.orders%rowtype;
  v_vendor       public.vendors%rowtype;
  v_name         text;
  v_otp          text := regexp_replace(coalesce(_otp, ''), '[^0-9]', '', 'g');
  v_photo        text := nullif(trim(coalesce(_photo_path, '')), '');
  v_need_photo   boolean;
  v_commission   numeric;
  v_vendor_net   bigint := 0;
  v_vendor_take  bigint := 0;
  v_service_fee  bigint := 0;
  v_fee          bigint;          -- the rider's GROSS pay (seam 1)
  v_net_fee      bigint;          -- what actually reaches the wallet
  v_tip          bigint;
  v_mode         text;
  v_comm_row     jsonb;
  v_comm         bigint := 0;
  v_margin       bigint := 0;
  v_take         bigint := 0;
  v_debt         bigint := 0;
  v_now          timestamptz := now();
  v_balance      bigint;
begin
  v_order := public.runner__lock_order(_order_id);

  if v_order.status not in ('picked_up', 'en_route') then
    raise exception 'bad_status' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  select coalesce((s.value)::boolean, true) into v_need_photo
  from public.admin_settings s where s.key = 'runner.delivery_photo_required';

  if coalesce(v_need_photo, true) and v_photo is null then
    raise exception 'photo_required' using errcode = 'P0001';
  end if;

  -- Keep the regex bound under 255: Postgres rejects a larger repetition count
  -- at RUN time, not at CREATE FUNCTION time.
  if v_photo is not null and v_photo !~ ('^' || v_id::text || '/[^/].{0,200}$') then
    raise exception 'invalid_photo_path' using errcode = 'P0001',
      detail = 'must be <runner_id>/<file> inside the runner-media bucket';
  end if;

  if v_order.delivery_otp_hash is not null then
    perform public.runner__guard_attempts(v_id, _order_id, 'delivery.wrong_otp');
    if v_otp = '' or extensions.crypt(v_otp, v_order.delivery_otp_hash) <> v_order.delivery_otp_hash then
      -- See the note on runner__guard_attempts: an audit row written here would
      -- be rolled back by the raise. runner_log_event('delivery.wrong_otp')
      -- from the client is what records it.
      raise exception 'wrong_otp' using errcode = 'P0001';
    end if;
  end if;

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  -- §3.1 step 1 — what the rider is paid, and the tip.
  v_fee         := coalesce(public.settle__resolve_runner_fee(_order_id), 0);
  v_tip         := coalesce(v_order.tip_kobo, 0);
  v_service_fee := coalesce(v_order.service_fee_kobo, 0);

  -- §3.1 step 2 — how the customer paid.
  v_mode := coalesce(public.settle__payment_mode(_order_id), 'digital');

  -- §3.1 step 3 — the rider's commission.
  v_comm_row := public.settle__runner_commission(_order_id, v_id, v_fee);
  -- Clamped, not trusted. A seam is a place another agent's code runs inside
  -- the money path; a commission larger than the fee or smaller than nothing
  -- would credit a negative amount and trip the wallet's own guard with a
  -- confusing error. Clamp here, where the intent is obvious.
  v_comm    := greatest(0::bigint, least(v_fee, coalesce((v_comm_row ->> 'commission_kobo')::bigint, 0)));
  v_net_fee := v_fee - v_comm;

  update public.orders
     set status              = 'delivered',
         delivered_at        = v_now,
         delivery_photo_path = coalesce(v_photo, delivery_photo_path),
         eta_minutes         = null
   where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'delivered', v_id,
          jsonb_build_object('photo', v_photo, 'otp_checked', v_order.delivery_otp_hash is not null,
                             'fee_kobo', v_fee, 'tip_kobo', v_tip,
                             'commission_kobo', v_comm, 'payment_mode', v_mode));

  -- money -------------------------------------------------------------------
  -- §3.1 step 4 — the vendor, unchanged, and the commission Errand keeps.
  -- Commission is charged on the SUBTOTAL, not the order total: the delivery
  -- fee is the rider's money and the service fee is already the platform's.
  if v_vendor.id is not null then
    v_commission := coalesce(v_vendor.commission_pct,
                             (select (s.value #>> '{}')::numeric from public.admin_settings s where s.key = 'pricing.vendor_commission_pct'),
                             10.0);
    v_vendor_net  := round(coalesce(v_order.subtotal_kobo, 0) * (1 - v_commission / 100.0));
    v_vendor_take := coalesce(v_order.subtotal_kobo, 0) - v_vendor_net;

    if v_vendor_net > 0 then
      insert into public.wallet_transactions
        (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
      values (v_vendor.owner_id, 'earning', '+', 'completed', v_vendor_net, 0, _order_id,
              'Order earnings (' || rtrim(rtrim(to_char(v_commission, 'FM999999990.00'), '0'), '.') || '% commission)',
              'vendor-earning:' || _order_id::text);
    end if;

    perform public.record_platform_ledger(
      'vendor_commission', v_vendor_take, _order_id, v_vendor.owner_id, v_vendor.id,
      'Vendor commission on ' || v_order.ref,
      'platform:vendor_commission:' || _order_id::text);
  end if;

  -- §3.1 step 5 — the customer's service fee.
  perform public.record_platform_ledger(
    'service_fee', v_service_fee, _order_id, v_order.customer_id, v_order.vendor_id,
    'Service fee on ' || v_order.ref,
    'platform:service_fee:' || _order_id::text);

  -- §3.1 step 6 — the rider. The NET reaches the wallet and the commission is
  -- recorded against the platform. Two rows in two ledgers, never a debit
  -- against a wallet that never held the gross.
  if v_net_fee > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (v_id, 'earning', '+', 'completed', v_net_fee, 0, _order_id,
            case when v_comm > 0
                 then 'Delivery fee ₦' || to_char(v_fee / 100.0, 'FM999,999,990.00')
                      || ' less Errand commission ₦' || to_char(v_comm / 100.0, 'FM999,999,990.00')
                 else 'Delivery fee' end,
            'runner-fee:' || _order_id::text);
  end if;

  -- Tips are never a lever. 100% of every tip reaches the rider, always.
  if v_tip > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (v_id, 'tip', '+', 'completed', v_tip, 0, _order_id, 'Tip', 'runner-tip:' || _order_id::text);
  end if;

  perform public.record_platform_ledger(
    'runner_commission', v_comm, _order_id, v_id, v_order.vendor_id,
    'Runner commission on ' || v_order.ref
      || coalesce(' (' || nullif(v_comm_row ->> 'rate_pct', '') || '%)', ''),
    'platform:runner_commission:' || _order_id::text);

  -- The spread between what the customer was charged for delivery and what the
  -- rider is paid. Zero today, because ADR-005 ships the two equal. The moment
  -- the pricing engine diverges them this is the difference, and without a row
  -- for it the settlement invariant would fail on the first discounted
  -- delivery. Positive is margin Errand keeps; negative is Errand topping the
  -- rider up (rain pay, market-day uplift), which is a runner incentive.
  v_margin := coalesce(v_order.delivery_fee_kobo, 0) - v_fee;
  if v_margin > 0 then
    perform public.record_platform_ledger(
      'adjustment', v_margin, _order_id, v_order.customer_id, v_order.vendor_id,
      'Delivery margin on ' || v_order.ref,
      'platform:delivery_margin:' || _order_id::text);
  elsif v_margin < 0 then
    perform public.record_platform_ledger(
      'runner_incentive', v_margin, _order_id, v_id, v_order.vendor_id,
      'Delivery top-up on ' || v_order.ref,
      'platform:delivery_margin:' || _order_id::text);
  end if;

  v_take := v_vendor_take + v_service_fee + v_comm + v_margin;

  -- §3.1 step 7 — cash on delivery: the rider collected the customer's whole
  -- payment, so he owes Errand the vendor's share and the platform's.
  if v_mode = 'cash' then
    v_debt := coalesce(public.settle__runner_debt(_order_id, v_id, v_vendor_net + v_take, 'cash_collected'), 0);
  end if;

  -- the rider is free again -------------------------------------------------
  update public.runner_status
     set status = case when status = 'suspended' then status else 'online' end,
         last_seen_at = v_now
   where user_id = v_id;

  update public.runners set trips_count = trips_count + 1 where user_id = v_id;

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_id;

  -- who hears about it ------------------------------------------------------
  perform public.runner__notify(v_order.customer_id, 'delivered',
    'Order ' || v_order.ref || ' delivered',
    coalesce(v_name, 'Your runner') || ' marked it delivered. Rate the trip so other riders know.',
    _order_id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);

  if v_vendor.owner_id is not null then
    perform public.runner__notify(v_vendor.owner_id, 'order_delivered',
      'Order ' || v_order.ref || ' delivered',
      '₦' || to_char(v_vendor_net / 100.0, 'FM999,999,990.00') || ' has been added to your wallet.',
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'earning_kobo', v_vendor_net), false);
  end if;

  perform public.runner__audit(v_id, 'delivery.completed', 'order', _order_id,
    jsonb_build_object('order_ref', v_order.ref, 'fee_kobo', v_fee, 'tip_kobo', v_tip,
                       'commission_kobo', v_comm, 'net_fee_kobo', v_net_fee,
                       'earnings_kobo', v_net_fee + v_tip, 'vendor_net_kobo', v_vendor_net,
                       'platform_take_kobo', v_take, 'payment_mode', v_mode, 'debt_kobo', v_debt,
                       'photo_path', v_photo, 'otp_checked', v_order.delivery_otp_hash is not null,
                       'ride_seconds', greatest(0, extract(epoch from (v_now - coalesce(v_order.picked_up_at, v_order.accepted_at, v_order.placed_at))))::int));

  if v_comm > 0 then
    perform public.runner__audit(v_id, 'commission.charged', 'order', _order_id,
      jsonb_build_object('order_ref', v_order.ref, 'fee_kobo', v_fee, 'commission_kobo', v_comm,
                         'rate_pct', v_comm_row ->> 'rate_pct', 'cap_kobo', v_comm_row ->> 'cap_kobo',
                         'source', v_comm_row ->> 'source', 'plan_code', v_comm_row ->> 'plan_code'));
  end if;

  -- §3.1 step 8 — last, and inside the transaction. If the money does not add
  -- up, everything above this line is rolled back.
  perform public.order_settlement_check(_order_id);

  return jsonb_build_object(
    'order_id',        _order_id,
    'ref',             v_order.ref,
    'status',          'delivered',
    'fee_kobo',        v_fee,
    'commission_kobo', v_comm,
    'net_fee_kobo',    v_net_fee,
    'tip_kobo',        v_tip,
    'earnings_kobo',   v_net_fee + v_tip,
    'balance_kobo',    coalesce(v_balance, 0),
    'payment_mode',    v_mode,
    'debt_kobo',       v_debt,
    'delivered_at',    v_now,
    'today',           public.runner__today_row(v_id)
  );
end;
$fn$;

comment on function public.runner_confirm_delivery(uuid, text, text) is
  'Close a delivery: OTP (when the order carries one), proof photo, then the money — contract §3.1, one transaction, five seams, order_settlement_check last. Codes: no_runner, not_your_order, bad_status (detail = current status), photo_required, invalid_photo_path, wrong_otp, too_many_attempts, settlement_imbalance. Returns { order_id, ref, status, fee_kobo, commission_kobo, net_fee_kobo, tip_kobo, earnings_kobo, balance_kobo, payment_mode, debt_kobo, delivered_at, today }. earnings_kobo is what reached the wallet (net of commission); fee_kobo is the gross the rider was promised.';

-- ----------------------------------------------------------------------------
-- 8. Reconciliation — wallets, platform ledger, and every settled order
-- ----------------------------------------------------------------------------
-- wallet_recon_* checked exactly one thing: that a wallet's balance matches the
-- sum of its completed transactions. It cannot see platform_ledger at all
-- (ADR-001 said so, and said extending recon was not optional), and nothing
-- anywhere checked that a delivered order's money added up. Both now run in the
-- same recon pass, against the same run id, so one button answers "is the money
-- right?" rather than "is one of the three ledgers right?".

alter table public.wallet_recon_runs
  add column if not exists platform_rows     int    not null default 0,
  add column if not exists platform_net_kobo bigint not null default 0,
  add column if not exists orders_checked    int    not null default 0,
  add column if not exists orders_unbalanced int    not null default 0;

-- Only the orders that FAILED are stored. wallet_recon_results keeps a row per
-- wallet because wallets are a bounded set; delivered orders are not, and a
-- recon run that wrote 207 rows today and 40,000 rows next year would be a
-- table nobody reads. A passing order leaves no trace but the counter.
create table if not exists public.settlement_recon_results (
  run_id         uuid not null references public.wallet_recon_runs(id) on delete cascade,
  order_id       uuid not null references public.orders(id) on delete cascade,
  total_kobo     bigint not null,
  accounted_kobo bigint not null,
  drift_kobo     bigint not null,
  components     jsonb not null default '{}'::jsonb,
  checked_at     timestamptz not null default now(),
  primary key (run_id, order_id)
);

create index if not exists settlement_recon_results_order_idx
  on public.settlement_recon_results (order_id, checked_at desc);

alter table public.settlement_recon_results enable row level security;

drop policy if exists settlement_recon_results_admin_all on public.settlement_recon_results;
create policy settlement_recon_results_admin_all on public.settlement_recon_results
  for all to authenticated
  using (public.has_role((select auth.uid()), 'admin'))
  with check (public.has_role((select auth.uid()), 'admin'));

grant all on public.settlement_recon_results to authenticated, service_role;

comment on table public.settlement_recon_results is
  'Delivered orders that failed order_settlement_check during a reconciliation run. A run that finds nothing writes nothing here.';

-- Per-source totals: which lever earned what. Sign-aware, because ADR-001
-- allows the platform balance to go negative.
create or replace view public.admin_platform_ledger_recon
with (security_invoker = true) as
  select
    pl.source::text                                                        as source,
    count(*)::int                                                          as rows_count,
    coalesce(sum(pl.signed_kobo), 0)::bigint                               as net_kobo,
    coalesce(sum(pl.signed_kobo) filter (where pl.signed_kobo > 0), 0)::bigint as earned_kobo,
    coalesce(sum(pl.signed_kobo) filter (where pl.signed_kobo < 0), 0)::bigint as paid_out_kobo,
    min(pl.created_at)                                                     as first_at,
    max(pl.created_at)                                                     as last_at
  from public.platform_ledger pl
  group by pl.source;

revoke all on public.admin_platform_ledger_recon from public, anon;
grant select on public.admin_platform_ledger_recon to authenticated, service_role;

-- Every delivered order, broken into its components, with the invariant
-- evaluated. The arithmetic is settle__components and nothing else, so this
-- view and order_settlement_check can never disagree.
create or replace view public.admin_settlement_recon
with (security_invoker = true) as
  select
    o.id                                        as order_id,
    o.ref,
    o.type::text                                as order_type,
    o.vendor_id,
    o.runner_id,
    o.delivered_at,
    (c.j ->> 'total_kobo')::bigint              as total_kobo,
    (c.j ->> 'vendor_net_kobo')::bigint         as vendor_net_kobo,
    (c.j ->> 'runner_net_kobo')::bigint         as runner_net_kobo,
    (c.j ->> 'tip_kobo')::bigint                as tip_kobo,
    (c.j ->> 'platform_take_kobo')::bigint      as platform_take_kobo,
    (c.j ->> 'debt_recorded_kobo')::bigint      as debt_recorded_kobo,
    (c.j ->> 'goods_budget_kobo')::bigint       as goods_budget_kobo,
    (c.j ->> 'accounted_kobo')::bigint          as accounted_kobo,
    (c.j ->> 'drift_kobo')::bigint              as drift_kobo,
    (c.j ->> 'balanced')::boolean               as balanced,
    c.j                                         as components
  from public.orders o
  cross join lateral (select public.settle__components(o.id) as j) c
  where o.status = 'delivered';

revoke all on public.admin_settlement_recon from public, anon;
grant select on public.admin_settlement_recon to authenticated, service_role;

comment on view public.admin_settlement_recon is
  'Every delivered order with its settlement broken into components and the invariant evaluated. Reads settle__components, the same arithmetic order_settlement_check enforces.';

-- ----------------------------------------------------------------------------
-- 9. The historical backfill
-- ----------------------------------------------------------------------------
-- Every order already delivered earned Errand a vendor commission and a service
-- fee, and no row anywhere recorded either. Without this the admin revenue page
-- opens empty on day one and the platform's whole history starts at zero.
--
-- The vendor commission is derived as `subtotal - what the vendor was actually
-- credited`, never by re-applying today's commission_pct: a vendor's rate may
-- have changed since, and the point of the backfill is to make the settlement
-- check pass on the order as it was settled, not as it would be settled now.
--
-- Idempotent by construction (the contract's idempotency keys plus `on conflict
-- do nothing`), so it is safe to run again after a reseed.

create or replace function public.platform__backfill_ledger(_limit int default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  r            record;
  v_vendor_net bigint;
  v_take       bigint;
  v_before     int;
  v_after      int;
  v_orders     int := 0;
begin
  select count(*) into v_before from public.platform_ledger;

  for r in
    select o.id, o.ref, o.vendor_id, o.customer_id,
           coalesce(o.subtotal_kobo, 0)    as subtotal_kobo,
           coalesce(o.service_fee_kobo, 0) as service_fee_kobo,
           coalesce(o.delivered_at, o.placed_at) as settled_at,
           v.owner_id
    from public.orders o
    left join public.vendors v on v.id = o.vendor_id
    where o.delivered_at is not null
    order by o.delivered_at
    limit _limit
  loop
    v_orders := v_orders + 1;

    if r.vendor_id is not null then
      select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
        into v_vendor_net
      from public.wallet_transactions wt
      where wt.related_order_id = r.id
        and wt.status = 'completed'
        and wt.type = 'earning'
        and wt.wallet_id = r.owner_id;

      v_take := r.subtotal_kobo - coalesce(v_vendor_net, 0);

      perform public.platform__write(
        'vendor_commission', v_take, r.id, r.owner_id, r.vendor_id,
        'Vendor commission on ' || r.ref,
        'platform:vendor_commission:' || r.id::text,
        r.settled_at,
        jsonb_build_object('backfill', true, 'subtotal_kobo', r.subtotal_kobo,
                           'vendor_net_kobo', coalesce(v_vendor_net, 0)));
    end if;

    perform public.platform__write(
      'service_fee', r.service_fee_kobo, r.id, r.customer_id, r.vendor_id,
      'Service fee on ' || r.ref,
      'platform:service_fee:' || r.id::text,
      r.settled_at,
      jsonb_build_object('backfill', true));
  end loop;

  select count(*) into v_after from public.platform_ledger;

  return jsonb_build_object(
    'orders_scanned', v_orders,
    'rows_before',    v_before,
    'rows_after',     v_after,
    'rows_written',   v_after - v_before
  );
end;
$fn$;

comment on function public.platform__backfill_ledger(int) is
  'Writes the vendor commission and service fee that every already-settled order earned but never recorded. Idempotent: safe to run again after a reseed. Service role only; admins call admin_platform_ledger_backfill.';

create or replace function public.admin_platform_ledger_backfill()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_out jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_out := public.platform__backfill_ledger(null::int);
  perform public.admin__audit('platform_ledger.backfilled', 'platform_ledger', null, null, v_out);
  return v_out;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 10. The admin-facing check, and the extended recon run
-- ----------------------------------------------------------------------------

-- Reports rather than raises: an admin auditing a broken order wants to see the
-- components, not a 500. An imbalance writes a settlement.imbalance audit row,
-- which is the only place that action can be recorded — order_settlement_check
-- itself raises, and a raise rolls its own audit insert back.
create or replace function public.admin_order_settlement_check(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_o public.orders%rowtype;
  v_c jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_o from public.orders o where o.id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  if v_o.status <> 'delivered' then
    return jsonb_build_object('skipped', true, 'order_id', _order_id,
                              'ref', v_o.ref, 'status', v_o.status::text);
  end if;

  v_c := public.settle__components(_order_id);

  if not coalesce((v_c ->> 'balanced')::boolean, false) then
    perform public.admin__audit('settlement.imbalance', 'order', _order_id, null, v_c);
  end if;

  return v_c;
end;
$fn$;

comment on function public.admin_order_settlement_check(uuid) is
  'Audit one order''s settlement from the admin console. Same arithmetic as order_settlement_check, but reports an imbalance (and audits it) instead of raising.';

create or replace function public.admin_wallet_recon_run()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_run     uuid;
  v_now     timestamptz := now();
  v_pl_rows int := 0;
  v_pl_net  bigint := 0;
  v_orders  int := 0;
  v_bad     int := 0;
  v_out     jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  insert into public.wallet_recon_runs (ran_at, ran_by, scope, wallets_checked, wallets_with_drift, total_abs_drift_kobo)
  select v_now, auth.uid(), 'all', count(*), count(*) filter (where x.has_drift), coalesce(sum(abs(x.drift_kobo)), 0)
  from public.admin_wallet_recon x
  returning id into v_run;

  insert into public.wallet_recon_results (run_id, wallet_id, balance_kobo, computed_kobo, drift_kobo, checked_at)
  select v_run, x.wallet_id, x.balance_kobo, x.computed_kobo, x.drift_kobo, v_now
  from public.admin_wallet_recon x;

  -- platform ledger
  select count(*), coalesce(sum(pl.signed_kobo), 0) into v_pl_rows, v_pl_net
  from public.platform_ledger pl;

  -- every delivered order's settlement
  select count(*) into v_orders from public.orders o where o.status = 'delivered';

  insert into public.settlement_recon_results (run_id, order_id, total_kobo, accounted_kobo, drift_kobo, components, checked_at)
  select v_run, x.order_id, x.total_kobo, x.accounted_kobo, x.drift_kobo, x.components, v_now
  from public.admin_settlement_recon x
  where not x.balanced;
  get diagnostics v_bad = row_count;

  update public.wallet_recon_runs
     set platform_rows     = v_pl_rows,
         platform_net_kobo = v_pl_net,
         orders_checked    = v_orders,
         orders_unbalanced = v_bad
   where id = v_run;

  select jsonb_build_object('run_id', r.id, 'ran_at', r.ran_at,
                            'wallets_checked', r.wallets_checked,
                            'wallets_with_drift', r.wallets_with_drift,
                            'total_abs_drift_kobo', r.total_abs_drift_kobo,
                            'platform_rows', r.platform_rows,
                            'platform_net_kobo', r.platform_net_kobo,
                            'orders_checked', r.orders_checked,
                            'orders_unbalanced', r.orders_unbalanced)
    into v_out
  from public.wallet_recon_runs r where r.id = v_run;

  perform public.admin__audit('wallet_recon.run', 'wallet_recon_run', v_run, null, v_out);

  if v_bad > 0 then
    perform public.admin__audit('settlement.imbalance', 'wallet_recon_run', v_run, null,
      (select jsonb_agg(to_jsonb(s)) from public.settlement_recon_results s where s.run_id = v_run));
  end if;

  return v_out;
end;
$fn$;

comment on function public.admin_wallet_recon_run() is
  'One reconciliation pass over all three ledgers: wallet balance drift, platform ledger totals, and order_settlement_check on every delivered order. Orders that fail land in settlement_recon_results and raise a settlement.imbalance audit row.';

-- ----------------------------------------------------------------------------
-- 11. Run the backfill
-- ----------------------------------------------------------------------------

do $$
declare
  v jsonb;
begin
  v := public.platform__backfill_ledger(null::int);
  raise notice 'platform_ledger backfill: %', v;
end $$;

-- ----------------------------------------------------------------------------
-- 12. Grants
-- ----------------------------------------------------------------------------
-- Contract §7: `settle__*` and `platform__*` are internal. Nothing under a
-- double underscore is reachable from a browser. record_platform_ledger is the
-- seam other migrations call and is not client-callable either — it writes
-- money, and no client ever needs to. order_settlement_check is service-role
-- and internal; the console uses admin_order_settlement_check.
--
-- settle__components is the one exception, granted to `authenticated`, because
-- the admin_settlement_recon view runs with the invoker's privileges. It
-- carries its own authorisation (admin, service role, or a party to the order).

revoke all on function public.platform__write(public.ledger_source, bigint, uuid, uuid, uuid, text, text, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.record_platform_ledger(public.ledger_source, bigint, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.settle__resolve_runner_fee(uuid) from public, anon, authenticated;
revoke all on function public.settle__runner_commission(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.settle__payment_mode(uuid) from public, anon, authenticated;
revoke all on function public.settle__runner_debt(uuid, uuid, bigint, public.debt_reason) from public, anon, authenticated;
revoke all on function public.settle__debt_applied(uuid) from public, anon, authenticated;
revoke all on function public.settle__components(uuid) from public, anon, authenticated;
revoke all on function public.order_settlement_check(uuid) from public, anon, authenticated;
revoke all on function public.platform__backfill_ledger(int) from public, anon, authenticated;
revoke all on function public.admin_platform_ledger_backfill() from public, anon;
revoke all on function public.admin_order_settlement_check(uuid) from public, anon;
revoke all on function public.admin_wallet_recon_run() from public, anon;

grant execute on function public.platform__write(public.ledger_source, bigint, uuid, uuid, uuid, text, text, timestamptz, jsonb) to service_role;
grant execute on function public.record_platform_ledger(public.ledger_source, bigint, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.settle__resolve_runner_fee(uuid) to service_role;
grant execute on function public.settle__runner_commission(uuid, uuid, bigint) to service_role;
grant execute on function public.settle__payment_mode(uuid) to service_role;
grant execute on function public.settle__runner_debt(uuid, uuid, bigint, public.debt_reason) to service_role;
grant execute on function public.settle__debt_applied(uuid) to service_role;
grant execute on function public.settle__components(uuid) to authenticated, service_role;
grant execute on function public.order_settlement_check(uuid) to service_role;
grant execute on function public.platform__backfill_ledger(int) to service_role;
grant execute on function public.admin_platform_ledger_backfill() to authenticated, service_role;
grant execute on function public.admin_order_settlement_check(uuid) to authenticated, service_role;
grant execute on function public.admin_wallet_recon_run() to authenticated, service_role;

-- runner_confirm_delivery keeps the grants the runner build gave it.
revoke all on function public.runner_confirm_delivery(uuid, text, text) from public, anon;
grant execute on function public.runner_confirm_delivery(uuid, text, text) to authenticated, service_role;

-- ============================================================================
-- CORRECTIONS, folded in by the supervisor on 2026-09-11.
--
-- These were found by probing the live project after this migration was
-- pushed, and applied to it by hand. They are folded into this file rather
-- than shipped as a later migration for two reasons: a file numbered above
-- the rest of the build's queue is one stray `db push` from taking the head
-- of that queue, and the repo must not describe a schema the database does
-- not have. This version is already recorded as applied, so editing it does
-- not re-run it; a rebuilt environment gets the corrected file from the top.
--
-- 1. The revoke never named service_role. Supabase's default privileges
--    grant it everything on a new table, so the table was born writable by
--    the service role and the revoke above never touched it. Probed: a
--    service-role POST returned 201 before this, 403 after.
-- 2. A view does not launder function EXECUTE. admin_settlement_recon forced
--    settle__components open to `authenticated`, which let a rider read the
--    vendor's net on their own trip out of a view named admin_*. The fix is
--    an admin-gated wrapper, with the real function locked behind it.
-- ============================================================================

-- --- 1. grants ---------------------------------------------------------------

-- platform_ledger: admins read through RLS, the service role reads and may wipe
-- demo data for a reseed, and NOTHING may insert or update. Every row comes from
-- public.record_platform_ledger.
revoke all on public.platform_ledger from public, anon, authenticated, service_role;
grant select on public.platform_ledger to authenticated;
grant select, delete on public.platform_ledger to service_role;

-- settlement_recon_results: admins (through RLS) and the service role. anon has
-- no business here at all.
revoke all on public.settlement_recon_results from public, anon;
grant all on public.settlement_recon_results to authenticated, service_role;

-- --- 2. the admin-gated components wrapper -----------------------------------

create or replace function public.admin__settlement_components(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_jwt_role text;
  v_uid      uuid := auth.uid();
begin
  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;
  if not (v_uid is null or v_jwt_role = 'service_role' or public.has_role(v_uid, 'admin')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public.settle__components(_order_id);
end;
$fn$;

comment on function public.admin__settlement_components(uuid) is
  'Admin-gated wrapper over settle__components. Exists because a view does not launder function EXECUTE: admin_settlement_recon needs a function the invoker may call, and settle__components must stay unreachable from a browser.';

-- Same columns in the same order as 20260911000001 shipped, so `create or
-- replace view` is legal. Only the function call changes.
create or replace view public.admin_settlement_recon
with (security_invoker = true) as
  select
    o.id                                        as order_id,
    o.ref,
    o.type::text                                as order_type,
    o.vendor_id,
    o.runner_id,
    o.delivered_at,
    (c.j ->> 'total_kobo')::bigint              as total_kobo,
    (c.j ->> 'vendor_net_kobo')::bigint         as vendor_net_kobo,
    (c.j ->> 'runner_net_kobo')::bigint         as runner_net_kobo,
    (c.j ->> 'tip_kobo')::bigint                as tip_kobo,
    (c.j ->> 'platform_take_kobo')::bigint      as platform_take_kobo,
    (c.j ->> 'debt_recorded_kobo')::bigint      as debt_recorded_kobo,
    (c.j ->> 'goods_budget_kobo')::bigint       as goods_budget_kobo,
    (c.j ->> 'accounted_kobo')::bigint          as accounted_kobo,
    (c.j ->> 'drift_kobo')::bigint              as drift_kobo,
    (c.j ->> 'balanced')::boolean               as balanced,
    c.j                                         as components
  from public.orders o
  cross join lateral (select public.admin__settlement_components(o.id) as j) c
  where o.status = 'delivered';

revoke all on public.admin_settlement_recon from public, anon;
grant select on public.admin_settlement_recon to authenticated, service_role;

revoke all on function public.settle__components(uuid) from public, anon, authenticated;
grant execute on function public.settle__components(uuid) to service_role;

revoke all on function public.admin__settlement_components(uuid) from public, anon;
grant execute on function public.admin__settlement_components(uuid) to authenticated, service_role;
