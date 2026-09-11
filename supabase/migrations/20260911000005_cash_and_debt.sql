-- Money build 5/8 — cash on delivery and the runner debt ledger (Emeka)
-- ============================================================================
-- docs/money-build/02-CONTRACT.md §1, §2.2, §2.5, §3 (seams 3 and 5), §3.1b, §6.
--
-- WHAT THIS MIGRATION IS FOR. The customer checkout offers "Cash on delivery —
-- Pay runner in cash" and settlement has never been able to see it: `orders`
-- had no `payment_method` column, so `runner_confirm_delivery` credited the
-- vendor and the rider exactly the same way whether the money reached Errand
-- or went into the rider's pocket. On E12702 that would have been the rider
-- keeping ₦12,085 of the customer's cash while Errand credited ₦10,710 it never
-- received.
--
-- This file makes cash safe. It does NOT turn it on:
--   runner.cash_enabled ships FALSE and needs two admins to change
--   (requires_dual_approval), and a trigger on `orders` refuses to write
--   payment_method = 'cash' while it is off, from any path including the
--   service role. Pre-mortem 5.5: build it, seed it, test it, ship the switch
--   in the off position.
--
-- THE SCHEMA FACT THAT SHAPES EVERYTHING (ADR-002). apply_wallet_transaction
-- raises `insufficient_funds` on any row that would take a balance below zero,
-- so runner debt CANNOT be a negative wallet balance. It gets its own ledger,
-- with its own balance trigger mirroring the wallet one. The wallet trigger is
-- not touched: that invariant protects customer funds and every payout path,
-- and relaxing it globally to serve one role was considered and rejected.
--
-- HOW A CASH ORDER SETTLES (contract §3.1b, corrected 2026-09-11):
--   vendor wallet  += vendor_net          they are owed it however the customer paid
--   platform ledger+= platform_take       unchanged
--   runner debt    += total_kobo          all the cash in their pocket
--   runner debt    -= runner_net + tip    their own share of that cash
--   runner wallet   = unchanged           they are already holding it
-- Net debt is `vendor_net + platform_take`, which is what the rider genuinely
-- owes, and the settlement invariant closes because the rider's earnings arrive
-- as `debt_applied` rather than as a wallet credit.
--
-- Step 6 of §3.1 credits the rider's wallet unconditionally and belongs to
-- Obiora, so seam 5 REVERSES that credit rather than skipping it: a matching
-- '-' row of the same tx_type, which nets to zero in settle__components and
-- leaves the rider's wallet history reading "Delivery fee +₦810 · Cash in hand
-- — applied to what you owe −₦810". See 06-LOG.md.
--
-- IDEMPOTENCY. `on conflict (idempotency_key) do nothing` is WRONG on both
-- ledgers: the balance trigger is a BEFORE trigger, so it moves the balance and
-- then the row is discarded — a silent double-debit with no row to show for it.
-- Every money write here pre-checks its key inside the transaction instead.
--
-- NOBODY BUT OBIORA EDITS runner_confirm_delivery. This migration replaces the
-- bodies of seams 3 and 5 and nothing else in the settlement path.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Enums (contract §1)
-- ----------------------------------------------------------------------------

-- `debt_reason` is mine by the contract but 20260911000001 had to create it:
-- seam 5's frozen signature takes it, and a function cannot be created against
-- a type that does not exist (07-REQUESTS.md, Obiora -> Emeka). So this asserts
-- rather than creates — a bare `create type` would fail, and a guarded one
-- would silently accept a database where 000001 never landed.
do $$
begin
  if to_regtype('public.debt_reason') is null then
    raise exception 'debt_reason_missing'
      using errcode = 'P0001',
            detail  = 'public.debt_reason is created in this migration''s predecessor, 20260911000001.',
            hint    = 'Apply 20260911000001_money_foundation.sql first. Migrations apply in numeric order.';
  end if;
end $$;

do $$
begin
  create type public.payment_method as enum ('wallet', 'card', 'transfer', 'cash');
exception when duplicate_object then null;
end $$;

-- Postgres refuses to USE a freshly added enum value inside the transaction
-- that added it, so nothing below may write 'cash'::payment_provider. Nothing
-- does — the value exists for the payment_intents row a future cash-collection
-- flow would write, not for this migration.
alter type public.payment_provider add value if not exists 'cash';

-- ----------------------------------------------------------------------------
-- 2. Settings (contract §6) and the typed readers for them
-- ----------------------------------------------------------------------------
-- runner.cash_enabled is the switch the whole slice hangs off. It ships false,
-- is_public (a rider's app has to know whether cash exists at all before it can
-- decide what to show), and requires_dual_approval — turning cash on is the one
-- change in this build that can lose real money the moment it lands, so it
-- takes two admins exactly like pricing.vendor_commission_pct.

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval) values
  ('runner.cash_enabled', 'false'::jsonb,
   'Master switch for cash on delivery. While this is false no order may be written with payment_method = ''cash'' (a trigger on orders enforces it), no rider is offered a cash order, and the debt machinery sits idle. The flow is built, seeded and tested; the audit''s standing recommendation is that it stays off at launch.',
   true, true),
  ('runner.max_debt_kobo', '500000'::jsonb,
   'The ceiling on what one rider may owe Errand from collected cash. At or above it they cannot go online and cannot be offered another cash order until they repay. Raising it raises how much uncollectable money one rider can walk away with.',
   false, false),
  ('runner.debt_auto_apply_earnings', 'true'::jsonb,
   'When on, a rider''s delivery earnings are applied against what they owe before the money reaches their wallet, so a working rider pays cash debt down without having to think about it. Tips are never applied — they are always the rider''s. Turning this off means debt is only ever cleared by a deliberate repayment.',
   false, false)
on conflict (key) do nothing;

-- Total, type-safe readers: a key edited into the wrong jsonb shape falls back
-- to the default instead of raising halfway through settling an order.
create or replace function public.debt__setting_num(_key text, _default numeric)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare v jsonb;
begin
  select s.value into v from public.admin_settings s where s.key = _key;
  if v is null then return _default; end if;
  begin
    return case jsonb_typeof(v)
             when 'number' then (v #>> '{}')::numeric
             when 'string' then (v #>> '{}')::numeric
             else _default
           end;
  exception when others then
    return _default;
  end;
end;
$fn$;

create or replace function public.debt__setting_bool(_key text, _default boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare v jsonb;
begin
  select s.value into v from public.admin_settings s where s.key = _key;
  if v is null then return _default; end if;
  begin
    return case jsonb_typeof(v)
             when 'boolean' then (v #>> '{}')::boolean
             when 'string'  then (v #>> '{}')::boolean
             else _default
           end;
  exception when others then
    return _default;
  end;
end;
$fn$;

create or replace function public.debt__cash_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$ select public.debt__setting_bool('runner.cash_enabled', false); $fn$;

create or replace function public.debt__ceiling_kobo()
returns bigint
language sql
stable
security definer
set search_path = public
as $fn$ select greatest(0, round(public.debt__setting_num('runner.max_debt_kobo', 500000)))::bigint; $fn$;

create or replace function public.debt__auto_apply()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$ select public.debt__setting_bool('runner.debt_auto_apply_earnings', true); $fn$;

-- The three policy numbers a rider's own app legitimately needs: whether cash
-- exists, what their ceiling is, and whether earnings clear debt automatically.
-- runner.max_debt_kobo is is_public = false (contract §6), so a rider cannot
-- read it off admin_settings — and a ceiling nobody can see is a ceiling nobody
-- can plan around. No double underscore: this one IS for clients.
create or replace function public.runner_cash_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $fn$
  select jsonb_build_object(
    'cash_enabled',        public.debt__cash_enabled(),
    'max_debt_kobo',       public.debt__ceiling_kobo(),
    'auto_apply_earnings', public.debt__auto_apply()
  );
$fn$;

comment on function public.runner_cash_config() is
  'The cash/debt policy a rider''s app needs: { cash_enabled, max_debt_kobo, auto_apply_earnings }. Readable by any signed-in user; contains no secrets and no other rider''s data.';

-- ----------------------------------------------------------------------------
-- 3. orders.payment_method (contract §2.5) and the switch that guards it
-- ----------------------------------------------------------------------------

alter table public.orders
  add column if not exists payment_method public.payment_method not null default 'wallet';

comment on column public.orders.payment_method is
  'How the customer paid. ''cash'' means the rider collects the whole total at the door and owes Errand the vendor''s and platform''s share (runner_debt_ledger). Writing ''cash'' is refused while runner.cash_enabled is false.';

-- Backfill from what was actually written, not from a guess: an order the
-- customer's wallet was debited for was wallet-paid; an order with its own
-- payment intent and no wallet debit was paid at a gateway. Everything else
-- keeps the default. Nothing historical is 'cash' — cash has never been
-- collectable, which is the whole point of this migration.
update public.orders o
   set payment_method = 'card'
 where o.payment_method = 'wallet'
   and not exists (
     select 1 from public.wallet_transactions wt
      where wt.related_order_id = o.id and wt.wallet_id = o.customer_id
        and wt.type = 'spend' and wt.status = 'completed')
   and exists (
     select 1 from public.payment_intents pi
      where pi.order_id = o.id and pi.purpose in ('order_payment', 'diaspora_order'));

create index if not exists orders_payment_method_idx on public.orders (payment_method)
  where payment_method = 'cash';

-- The switch, enforced where it cannot be routed around. Not in an RPC: the
-- checkout that offers cash is still an unwired mock (08-FINDINGS.md), and
-- whoever wires it must not be able to create a cash order by accident from a
-- server action, a seed script or the service role while the switch is off.
create or replace function public.orders__guard_cash_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if new.payment_method = 'cash'
     and (tg_op = 'INSERT' or old.payment_method is distinct from 'cash')
     and not public.debt__cash_enabled() then
    raise exception 'cash_disabled'
      using errcode = 'P0001',
            detail  = 'runner.cash_enabled is false',
            hint    = 'Cash on delivery is switched off. Turn runner.cash_enabled on (it needs two admins) before any order can be paid in cash.';
  end if;
  return new;
end;
$fn$;

drop trigger if exists orders_guard_cash_payment on public.orders;
create trigger orders_guard_cash_payment
  before insert or update of payment_method on public.orders
  for each row execute function public.orders__guard_cash_payment();

comment on trigger orders_guard_cash_payment on public.orders is
  'Refuses payment_method = ''cash'' while runner.cash_enabled is false, from every path including the service role.';

-- ----------------------------------------------------------------------------
-- 4. runner_debt_ledger and the runner columns (contract §2.2)
-- ----------------------------------------------------------------------------

create table if not exists public.runner_debt_ledger (
  id               uuid primary key default gen_random_uuid(),
  runner_id        uuid not null references public.runners(user_id) on delete cascade,
  reason           public.debt_reason not null,
  signed_kobo      bigint not null check (signed_kobo <> 0),   -- + incurred, - cleared
  balance_after    bigint not null,
  related_order_id uuid references public.orders(id) on delete set null,
  note             text,
  actor_id         uuid references public.profiles(id) on delete set null,
  idempotency_key  text unique,
  created_at       timestamptz not null default now()
);

create index if not exists runner_debt_ledger_runner_idx on public.runner_debt_ledger (runner_id, created_at desc);
create index if not exists runner_debt_ledger_order_idx  on public.runner_debt_ledger (related_order_id)
  where related_order_id is not null;
create index if not exists runner_debt_ledger_reason_idx on public.runner_debt_ledger (reason, created_at desc);

alter table public.runners
  add column if not exists debt_kobo        bigint  not null default 0 check (debt_kobo >= 0),
  add column if not exists cash_eligible    boolean not null default false,
  add column if not exists debt_blocked_at  timestamptz;

comment on column public.runners.debt_kobo is
  'What this rider owes Errand from cash they collected. Maintained by the trigger on runner_debt_ledger, exactly as wallets.balance_kobo is maintained by apply_wallet_transaction. Never negative, never written directly.';
comment on column public.runners.cash_eligible is
  'Whether this rider may be offered cash-on-delivery orders. Defaults to FALSE: cash is opt-in per rider, granted by an admin to riders in good standing (admin_set_runner_cash_eligible).';
comment on column public.runners.debt_blocked_at is
  'When this rider''s debt last reached runner.max_debt_kobo. Set and cleared by the debt balance trigger; while it is set they cannot go online.';

-- The balance trigger. Deliberately the same shape as apply_wallet_transaction
-- (20260907000001:255) so the two ledgers behave identically: a row that would
-- take the balance below zero raises instead of writing, and balance_after is
-- stamped by the database rather than trusted from the caller.
create or replace function public.apply_runner_debt_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_balance bigint;
  v_new     bigint;
  v_ceiling bigint;
begin
  select r.debt_kobo into v_balance
  from public.runners r where r.user_id = new.runner_id for update;

  if not found then
    raise exception 'runner_not_found' using errcode = 'P0001', detail = new.runner_id::text;
  end if;

  v_new := coalesce(v_balance, 0) + new.signed_kobo;

  if v_new < 0 then
    raise exception 'debt_underflow'
      using errcode = 'P0001',
            detail  = format('runner %s owes %s, attempted %s', new.runner_id, coalesce(v_balance, 0), new.signed_kobo),
            hint    = 'A rider cannot be repaid past zero. Clamp the amount to runners.debt_kobo before writing.';
  end if;

  v_ceiling := public.debt__ceiling_kobo();

  update public.runners
     set debt_kobo       = v_new,
         debt_blocked_at = case when v_new >= v_ceiling then coalesce(debt_blocked_at, now()) end
   where user_id = new.runner_id;

  new.balance_after := v_new;
  return new;
end;
$fn$;

drop trigger if exists runner_debt_ledger_apply on public.runner_debt_ledger;
create trigger runner_debt_ledger_apply
  before insert on public.runner_debt_ledger
  for each row execute function public.apply_runner_debt_transaction();

comment on trigger runner_debt_ledger_apply on public.runner_debt_ledger is
  'Maintains runners.debt_kobo and debt_blocked_at and stamps balance_after. Mirrors apply_wallet_transaction; raises debt_underflow rather than letting a balance go negative.';

alter table public.runner_debt_ledger enable row level security;

-- A rider reads their own rows; an admin reads all. There is deliberately no
-- insert, update or delete policy and no write grant: every row is written by
-- debt__write (security definer). The service role keeps delete so
-- `pnpm db:seed:demo --reset` can wipe demo data, exactly like platform_ledger.
drop policy if exists runner_debt_ledger_self_read on public.runner_debt_ledger;
create policy runner_debt_ledger_self_read on public.runner_debt_ledger
  for select to authenticated
  using (runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

revoke all on public.runner_debt_ledger from public, anon, authenticated, service_role;
grant select on public.runner_debt_ledger to authenticated;
grant select, delete on public.runner_debt_ledger to service_role;

comment on table public.runner_debt_ledger is
  'What each rider owes Errand from cash collected at the door, and every movement of it. + incurred, - cleared (ADR-002: this cannot be a negative wallet balance because apply_wallet_transaction forbids one). Written only by public.debt__write.';

-- ----------------------------------------------------------------------------
-- 5. debt__write — the only writer of runner_debt_ledger
-- ----------------------------------------------------------------------------
-- Idempotency is a pre-check, NOT `on conflict do nothing`: the balance trigger
-- is a BEFORE trigger, so a discarded row would still have moved debt_kobo. A
-- replay returns the balance that is already there.

create or replace function public.debt__write(
  _runner_id       uuid,
  _reason          public.debt_reason,
  _signed_kobo     bigint,
  _order_id        uuid,
  _note            text,
  _actor_id        uuid,
  _idempotency_key text
)
returns bigint
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_balance bigint;
  v_key     text := nullif(trim(coalesce(_idempotency_key, '')), '');
begin
  if _runner_id is null then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  -- The same row lock the trigger will take, taken first: two concurrent debt
  -- writes for one rider serialise here rather than racing on the balance.
  select r.debt_kobo into v_balance
  from public.runners r where r.user_id = _runner_id for update;

  if not found then
    raise exception 'runner_not_found' using errcode = 'P0001', detail = _runner_id::text;
  end if;

  -- Zero is not an error and is not a row (the check constraint forbids it).
  if _signed_kobo is null or _signed_kobo = 0 then
    return coalesce(v_balance, 0);
  end if;

  if v_key is not null and exists (
       select 1 from public.runner_debt_ledger d where d.idempotency_key = v_key) then
    return coalesce(v_balance, 0);
  end if;

  insert into public.runner_debt_ledger
    (runner_id, reason, signed_kobo, balance_after, related_order_id, note, actor_id, idempotency_key)
  values
    (_runner_id, _reason, _signed_kobo, 0, _order_id,
     nullif(trim(coalesce(_note, '')), ''), _actor_id, v_key)
  returning balance_after into v_balance;

  return v_balance;
end;
$fn$;

comment on function public.debt__write(uuid, public.debt_reason, bigint, uuid, text, uuid, text) is
  'The only permitted writer of runner_debt_ledger. Returns the new debt balance. A duplicate idempotency_key is a silent no-op that still returns the correct balance; a zero amount writes nothing.';

-- ----------------------------------------------------------------------------
-- 6. Seam 3 — settle__payment_mode (contract §3, replaces Obiora's stub)
-- ----------------------------------------------------------------------------

create or replace function public.settle__payment_mode(_order_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_method public.payment_method;
begin
  select o.payment_method into v_method from public.orders o where o.id = _order_id;
  if not found or v_method is null then
    return 'digital';
  end if;
  return case when v_method = 'cash' then 'cash' else 'digital' end;
end;
$fn$;

comment on function public.settle__payment_mode(uuid) is
  'Seam 3 (Emeka). ''cash'' when orders.payment_method is cash, ''digital'' for wallet, card and transfer. An order that does not exist answers ''digital'' — settlement must never treat an unknown order as cash.';

-- ----------------------------------------------------------------------------
-- 7. Seam 5 — settle__runner_debt (contract §3.1b, replaces Obiora's stub)
-- ----------------------------------------------------------------------------
-- Called by runner_confirm_delivery, inside the settlement transaction, after
-- the wallet credits and the platform ledger rows have been written, with
-- `_amount_kobo = vendor_net + platform_take` — what the rider genuinely owes.
--
-- THE CLAIM IS DERIVED, NOT READ. §3.1b says debt += total_kobo. This computes
-- `_amount_kobo + gross earnings credited`, which is identical to total_kobo
-- for every order that has a vendor, and deliberately different on a custom
-- errand: there `subtotal_kobo` is the customer's shopping budget, which the
-- rider spends on the customer's behalf (see `goods_budget` in
-- settle__components). Reading total_kobo literally would bill the rider for
-- the customer's groceries. Deriving from Obiora's figure also keeps ONE
-- authority for what is owed — his, computed from what was actually written.
--
-- THE EARNINGS ARE REVERSED, NOT SKIPPED. §3.1 step 6 credits the rider
-- unconditionally and belongs to Obiora. Matching '-' rows of the same tx_type
-- net runner_net and tip to zero in settle__components, leave the wallet
-- balance where it was, and read honestly in the rider's history.
--
-- It composes with the auto-apply trigger: if the rider already owed money, the
-- trigger fired on the earning credit and moved part of it into the debt ledger
-- before this seam ran. `v_applied` picks that up, so the claim is still the
-- full cash and `debt_applied` still totals runner_net + tip either way.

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
declare
  v_order       public.orders%rowtype;
  v_ref         text;
  v_fee_gross   bigint := 0;   -- what settlement credited as `earning` for this order
  v_tip_gross   bigint := 0;   -- ... and as `tip`
  v_fee_applied bigint := 0;   -- what the auto-apply trigger has already taken back
  v_tip_applied bigint := 0;
  v_outstanding bigint := 0;   -- still sitting in the wallet, to be reversed here
  v_claim       bigint := 0;
  v_balance     bigint := 0;
  v_ceiling     bigint;
  v_key         text;
begin
  if _runner_id is null then
    return 0;
  end if;

  select * into v_order from public.orders o where o.id = _order_id;
  v_ref := coalesce(v_order.ref, 'this order');

  -- Any reason other than cash_collected is a single movement. Settlement only
  -- ever passes cash_collected; the branch exists so the frozen signature is
  -- honest for every value of the enum rather than silently ignoring four.
  if _reason is distinct from 'cash_collected'::public.debt_reason then
    return public.debt__write(
      _runner_id, _reason,
      case when _reason in ('repayment', 'earnings_applied', 'write_off')
           then -abs(coalesce(_amount_kobo, 0))
           else  abs(coalesce(_amount_kobo, 0)) end,
      _order_id,
      initcap(replace(_reason::text, '_', ' ')) || ' on ' || v_ref,
      null,
      'debt:' || _reason::text || ':' || _order_id::text);
  end if;

  select coalesce(sum(wt.amount_kobo) filter (where wt.type = 'earning' and wt.direction = '+'), 0),
         coalesce(sum(wt.amount_kobo) filter (where wt.type = 'tip'     and wt.direction = '+'), 0),
         coalesce(sum(wt.amount_kobo) filter (where wt.type = 'earning' and wt.direction = '-'), 0),
         coalesce(sum(wt.amount_kobo) filter (where wt.type = 'tip'     and wt.direction = '-'), 0)
    into v_fee_gross, v_tip_gross, v_fee_applied, v_tip_applied
  from public.wallet_transactions wt
  where wt.related_order_id = _order_id
    and wt.wallet_id = _runner_id
    and wt.status = 'completed';

  v_outstanding := greatest(0, v_fee_gross - v_fee_applied) + greatest(0, v_tip_gross - v_tip_applied);
  v_claim       := greatest(0, coalesce(_amount_kobo, 0)) + v_fee_gross + v_tip_gross;

  -- 1. the whole of the cash the rider is holding
  v_balance := public.debt__write(
    _runner_id, 'cash_collected', v_claim, _order_id,
    'Cash collected from the customer on ' || v_ref, null,
    'debt:cash:' || _order_id::text);

  -- 2. reverse the wallet credits settlement just made, so the rider is not
  --    paid twice for money that is already in their hand
  if greatest(0, v_fee_gross - v_fee_applied) > 0 then
    v_key := 'debt-cash-fee:' || _order_id::text;
    if not exists (select 1 from public.wallet_transactions t where t.idempotency_key = v_key) then
      insert into public.wallet_transactions
        (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
      values (_runner_id, 'earning', '-', 'completed', v_fee_gross - v_fee_applied, 0, _order_id,
              'Cash in hand — applied to what you owe', v_key);
    end if;
  end if;

  if greatest(0, v_tip_gross - v_tip_applied) > 0 then
    v_key := 'debt-cash-tip:' || _order_id::text;
    if not exists (select 1 from public.wallet_transactions t where t.idempotency_key = v_key) then
      insert into public.wallet_transactions
        (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
      values (_runner_id, 'tip', '-', 'completed', v_tip_gross - v_tip_applied, 0, _order_id,
              'Tip in hand — applied to what you owe', v_key);
    end if;
  end if;

  -- 3. and take the rider's own share of the cash back off what they owe
  if v_outstanding > 0 then
    v_balance := public.debt__write(
      _runner_id, 'earnings_applied', -v_outstanding, _order_id,
      'Your earnings on ' || v_ref || ' — you kept them in cash', null,
      'debt:earnings:' || _order_id::text);
  end if;

  perform public.runner__audit(_runner_id, 'debt.incurred', 'order', _order_id,
    jsonb_build_object('order_ref', v_ref,
                       'cash_collected_kobo', v_claim,
                       'earnings_applied_kobo', v_outstanding + v_fee_applied + v_tip_applied,
                       'net_debt_kobo', greatest(0, coalesce(_amount_kobo, 0)),
                       'debt_balance_kobo', v_balance));

  v_ceiling := public.debt__ceiling_kobo();

  if v_balance >= v_ceiling then
    perform public.runner__notify(_runner_id, 'debt_ceiling_reached',
      'You have reached the cash limit',
      'You are holding ₦' || to_char(v_balance / 100.0, 'FM999,999,990.00')
        || ' of Errand''s money. Pay it in from your wallet to go back online — nothing else about your account changes.',
      _order_id, jsonb_build_object('debt_kobo', v_balance, 'max_debt_kobo', v_ceiling), true);
  end if;

  return v_balance;
end;
$fn$;

comment on function public.settle__runner_debt(uuid, uuid, bigint, public.debt_reason) is
  'Seam 5 (Emeka). On cash_collected: books the whole cash the rider is holding, reverses the wallet credits settlement just made for that order, and applies the rider''s own share against the debt — leaving exactly _amount_kobo owed (contract §3.1b). Returns the new debt balance. Idempotent: a second call writes nothing and returns the same balance.';

-- ----------------------------------------------------------------------------
-- 8. Auto-apply — earnings clear debt before they are spendable
-- ----------------------------------------------------------------------------
-- runner_confirm_delivery only calls seam 5 for a cash order, so a DIGITAL
-- order has no seam at all, and editing settlement is forbidden (ADR-003).
-- This is an `after insert` trigger on wallet_transactions instead: it runs
-- inside the settlement transaction, so "one transaction" still holds, and it
-- is ordered credit-then-apply rather than apply-then-credit. The net effect is
-- identical and nothing outside the transaction can see the intermediate
-- balance.
--
-- `earning` only, never `tip`. Tips are never a lever (01-DESIGN.md §4.4) and a
-- rider whose tip is swallowed by a debt is a rider you lose. The cash path in
-- seam 5 is the one exception, and only because the rider is physically holding
-- the tip already.

create or replace function public.runner__auto_apply_debt()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_debt  bigint;
  v_apply bigint;
  v_key   text;
  v_new   bigint;
begin
  if new.status <> 'completed' or new.direction <> '+' or new.type <> 'earning' then
    return null;
  end if;

  select r.debt_kobo into v_debt from public.runners r where r.user_id = new.wallet_id;
  if not found or coalesce(v_debt, 0) <= 0 then
    return null;
  end if;

  if not public.debt__auto_apply() then
    return null;
  end if;

  v_apply := least(new.amount_kobo, v_debt);
  if v_apply <= 0 then
    return null;
  end if;

  v_key := 'debt-auto:' || new.id::text;
  if exists (select 1 from public.wallet_transactions t where t.idempotency_key = v_key) then
    return null;
  end if;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
  values (new.wallet_id, 'earning', '-', 'completed', v_apply, 0, new.related_order_id,
          'Applied to what you owe Errand', v_key);

  v_new := public.debt__write(new.wallet_id, 'earnings_applied', -v_apply, new.related_order_id,
    'Earnings applied to what you owe', null, 'debt:auto:' || new.id::text);

  perform public.runner__audit(new.wallet_id, 'debt.repaid', 'order', new.related_order_id,
    jsonb_build_object('source', 'auto_apply', 'amount_kobo', v_apply,
                       'earning_kobo', new.amount_kobo, 'debt_balance_kobo', v_new));

  if v_new = 0 then
    perform public.runner__notify(new.wallet_id, 'debt_cleared',
      'You are all square with Errand',
      'Your last earnings cleared what you owed. Everything you earn from here goes straight to your wallet.',
      new.related_order_id, jsonb_build_object('debt_kobo', 0), false);
  end if;

  return null;
end;
$fn$;

drop trigger if exists wallet_transactions_auto_apply_debt on public.wallet_transactions;
create trigger wallet_transactions_auto_apply_debt
  after insert on public.wallet_transactions
  for each row execute function public.runner__auto_apply_debt();

comment on trigger wallet_transactions_auto_apply_debt on public.wallet_transactions is
  'Applies a runner''s delivery earnings against runner_debt_ledger before the money is spendable, while runner.debt_auto_apply_earnings is on. Earnings only — never tips. Fires on nothing else: the guard exits on the first line for every vendor, customer, tip, payout and debit row.';

-- ----------------------------------------------------------------------------
-- 9. Repayment — runner_repay_debt
-- ----------------------------------------------------------------------------
-- There is deliberately no separate "top up and repay" RPC. Funding a wallet is
-- the existing Paystack path; repayment is always wallet -> debt afterwards, so
-- there is exactly one place money leaves a rider's wallet for a debt and one
-- row to audit.
--
-- And deliberately NO runner__require_active: a suspended rider must still be
-- able to pay what they owe. Refusing that is how a debt becomes permanent.
--
-- No platform_ledger row either, and that is not an oversight: the platform's
-- take was recorded at settlement. A repayment moves money from one Errand
-- liability (the rider's wallet balance) to another (the debt) — recording it
-- as income again would count the same money twice.

create or replace function public.runner_repay_debt(_amount_kobo bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_id      uuid := public.runner__resolve();
  v_amount  bigint := coalesce(_amount_kobo, 0);
  v_debt    bigint;
  v_balance bigint;
  v_tx      uuid;
  v_new     bigint;
  v_ceiling bigint := public.debt__ceiling_kobo();
begin
  select r.debt_kobo into v_debt from public.runners r where r.user_id = v_id for update;

  if v_amount <= 0 then
    raise exception 'bad_amount' using errcode = 'P0001', detail = v_amount::text,
      hint = 'Repay a positive number of kobo.';
  end if;

  if coalesce(v_debt, 0) <= 0 then
    raise exception 'no_debt' using errcode = 'P0001',
      hint = 'This rider owes nothing.';
  end if;

  if v_amount > v_debt then
    raise exception 'amount_exceeds_debt' using errcode = 'P0001', detail = v_debt::text,
      hint = 'Repay at most what is owed. runner_debt_summary.max_repayable_kobo is the safe number to send.';
  end if;

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_id for update;
  if coalesce(v_balance, 0) < v_amount then
    raise exception 'insufficient_funds' using errcode = 'P0001', detail = coalesce(v_balance, 0)::text,
      hint = 'Top the wallet up first; repayment always comes out of the wallet balance.';
  end if;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, note, actor_id, idempotency_key)
  values (v_id, 'adjustment', '-', 'completed', v_amount, 0,
          'Paid in to Errand against cash you collected', auth.uid(),
          'debt-repay:' || gen_random_uuid()::text)
  returning id into v_tx;

  v_new := public.debt__write(v_id, 'repayment', -v_amount, null,
    'Paid in from wallet', v_id, 'debt:repay:' || v_tx::text);

  perform public.runner__audit(v_id, 'debt.repaid', 'runner', v_id,
    jsonb_build_object('source', 'wallet', 'amount_kobo', v_amount,
                       'wallet_tx_id', v_tx, 'debt_balance_kobo', v_new,
                       'debt_before_kobo', v_debt));

  if v_new = 0 then
    perform public.runner__notify(v_id, 'debt_cleared',
      'You are all square with Errand',
      'You have paid off everything you owed. Go online whenever you are ready.',
      null, jsonb_build_object('debt_kobo', 0), false);
  elsif v_debt >= v_ceiling and v_new < v_ceiling then
    perform public.runner__notify(v_id, 'debt_unblocked',
      'You can go online again',
      'You still owe ₦' || to_char(v_new / 100.0, 'FM999,999,990.00')
        || ', but you are back under the limit. Go online on Today when you are ready.',
      null, jsonb_build_object('debt_kobo', v_new, 'max_debt_kobo', v_ceiling), false);
  end if;

  return public.runner__debt_row(v_id);
end;
$fn$;

comment on function public.runner_repay_debt(bigint) is
  'Pay down what this rider owes Errand, out of their wallet balance. Codes: no_runner, bad_amount, no_debt, amount_exceeds_debt (detail = what is owed, in kobo), insufficient_funds (detail = the wallet balance, in kobo). Returns the runner_debt_summary row. A suspended rider may still repay, on purpose.';

-- ----------------------------------------------------------------------------
-- 10. Admin — write-off and cash eligibility
-- ----------------------------------------------------------------------------

create or replace function public.admin_write_off_runner_debt(
  _runner_id   uuid,
  _amount_kobo bigint,
  _reason      text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_reason  text := nullif(trim(coalesce(_reason, '')), '');
  v_amount  bigint := coalesce(_amount_kobo, 0);
  v_debt    bigint;
  v_new     bigint;
  v_before  jsonb;
  v_key     text := gen_random_uuid()::text;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select r.debt_kobo into v_debt from public.runners r where r.user_id = _runner_id for update;
  if not found then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  if v_reason is null then
    raise exception 'reason_required' using errcode = 'P0001',
      hint = 'A write-off is money Errand will never collect. Say why.';
  end if;

  if v_amount <= 0 then
    raise exception 'bad_amount' using errcode = 'P0001', detail = v_amount::text;
  end if;

  if v_amount > coalesce(v_debt, 0) then
    raise exception 'amount_exceeds_debt' using errcode = 'P0001', detail = coalesce(v_debt, 0)::text;
  end if;

  v_before := public.runner__debt_row(_runner_id);

  v_new := public.debt__write(_runner_id, 'write_off', -v_amount, null, v_reason, auth.uid(),
                              'debt:write_off:' || v_key);

  -- An uncollectable debt is a real cost, and without a row Errand's recorded
  -- income keeps money it never received — the same argument Obiora makes about
  -- refunds in 08-FINDINGS.md. related_order_id is null on purpose: a platform
  -- row tied to an order would unbalance order_settlement_check for it.
  perform public.record_platform_ledger(
    'adjustment', -v_amount, null, _runner_id, null,
    'Runner debt written off: ' || v_reason,
    'platform:debt_write_off:' || v_key);

  perform public.admin__audit('debt.written_off', 'runner', _runner_id, v_before,
    jsonb_build_object('amount_kobo', v_amount, 'reason', v_reason,
                       'debt_before_kobo', coalesce(v_debt, 0), 'debt_after_kobo', v_new));

  perform public.runner__audit(_runner_id, 'debt.written_off', 'runner', _runner_id,
    jsonb_build_object('amount_kobo', v_amount, 'reason', v_reason, 'debt_balance_kobo', v_new));

  perform public.runner__notify(_runner_id, 'debt_written_off',
    'Errand has cleared ₦' || to_char(v_amount / 100.0, 'FM999,999,990.00') || ' of what you owed',
    case when v_new = 0
         then 'You owe nothing now. ' || v_reason
         else 'You still owe ₦' || to_char(v_new / 100.0, 'FM999,999,990.00') || '. ' || v_reason end,
    null, jsonb_build_object('amount_kobo', v_amount, 'debt_kobo', v_new), false);

  return public.runner__debt_row(_runner_id);
end;
$fn$;

comment on function public.admin_write_off_runner_debt(uuid, bigint, text) is
  'Clear part or all of what a rider owes, with a reason. Writes a debt.written_off audit row and a negative platform_ledger row (source adjustment, no order) so the write-off shows up as the cost it is. Codes: forbidden, runner_not_found, reason_required, bad_amount, amount_exceeds_debt (detail = what is owed).';

create or replace function public.admin_set_runner_cash_eligible(
  _runner_id uuid,
  _eligible  boolean,
  _note      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_note   text := nullif(trim(coalesce(_note, '')), '');
  v_before jsonb;
  v_was    boolean;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if _eligible is null then
    raise exception 'bad_amount' using errcode = 'P0001', detail = 'eligible is required';
  end if;

  select r.cash_eligible into v_was from public.runners r where r.user_id = _runner_id for update;
  if not found then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  v_before := public.runner__debt_row(_runner_id);

  update public.runners set cash_eligible = _eligible where user_id = _runner_id;

  perform public.admin__audit('runner.cash_eligible_set', 'runner', _runner_id, v_before,
    jsonb_build_object('cash_eligible', _eligible, 'was', v_was, 'note', v_note));

  perform public.runner__audit(_runner_id, 'runner.cash_eligible_set', 'runner', _runner_id,
    jsonb_build_object('cash_eligible', _eligible, 'was', v_was, 'note', v_note));

  if v_was is distinct from _eligible then
    perform public.runner__notify(_runner_id,
      case when _eligible then 'cash_enabled_for_you' else 'cash_disabled_for_you' end,
      case when _eligible then 'You can take cash orders' else 'Cash orders are off for you' end,
      case when _eligible
           then 'When a customer pays cash you collect the whole amount at the door, and Errand''s share comes out of your next earnings automatically.'
           else coalesce(v_note, 'You will only be offered orders that are already paid for.') end,
      null, jsonb_build_object('cash_eligible', _eligible), false);
  end if;

  return public.runner__debt_row(_runner_id);
end;
$fn$;

comment on function public.admin_set_runner_cash_eligible(uuid, boolean, text) is
  'Turn cash-on-delivery orders on or off for one rider. Cash is opt-in per rider and defaults to off. Codes: forbidden, runner_not_found. Returns the runner_debt_summary row.';

-- ----------------------------------------------------------------------------
-- 11. The ceiling — three defences, one shared rule
-- ----------------------------------------------------------------------------
-- Pre-mortem 5.5: riders accumulate debt, stop working, and the ledger fills
-- with money that will never arrive. The ceiling is the defence that stops one
-- rider walking away with an unbounded amount of Errand's cash.

create or replace function public.runner__require_under_debt_ceiling(_runner_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_debt    bigint;
  v_ceiling bigint := public.debt__ceiling_kobo();
begin
  select r.debt_kobo into v_debt from public.runners r where r.user_id = _runner_id;
  if coalesce(v_debt, 0) > 0 and v_ceiling > 0 and coalesce(v_debt, 0) >= v_ceiling then
    raise exception 'debt_ceiling'
      using errcode = 'P0001',
            detail  = v_debt::text,
            hint    = 'You are holding ₦' || to_char(v_debt / 100.0, 'FM999,999,990.00')
                      || ' of Errand''s money from cash orders, which is the limit. Pay it in from your wallet to go back online.';
  end if;
end;
$fn$;

comment on function public.runner__require_under_debt_ceiling(uuid) is
  'Raises debt_ceiling (detail = what is owed, in kobo; hint = the sentence to show) when a rider is at or above runner.max_debt_kobo. Called when a rider tries to start a shift.';

-- True when this rider may be given this order. Every non-cash order answers
-- true, so while cash is off this costs one payment_method lookup and changes
-- nothing. Stable, so it is safe in the dispatch query's where clause.
create or replace function public.runner__can_take_order(_runner_id uuid, _order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select case
           when coalesce((select o.payment_method from public.orders o where o.id = _order_id),
                         'wallet'::public.payment_method) <> 'cash'::public.payment_method
             then true
           else public.debt__cash_enabled()
                and coalesce((select r.cash_eligible from public.runners r where r.user_id = _runner_id), false)
                and coalesce((select r.debt_kobo    from public.runners r where r.user_id = _runner_id), 0)
                    < public.debt__ceiling_kobo()
         end;
$fn$;

comment on function public.runner__can_take_order(uuid, uuid) is
  'Whether this rider may be offered this order. Always true for a digital order; for a cash order it needs runner.cash_enabled, runners.cash_eligible and debt below runner.max_debt_kobo. Used by find_dispatch_candidates and by the accept path.';

create or replace function public.runner__require_can_take_order(_runner_id uuid, _order_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_method  public.payment_method;
  v_elig    boolean;
  v_debt    bigint;
  v_ceiling bigint := public.debt__ceiling_kobo();
begin
  select o.payment_method into v_method from public.orders o where o.id = _order_id;
  if coalesce(v_method, 'wallet'::public.payment_method) <> 'cash'::public.payment_method then
    return;
  end if;

  if not public.debt__cash_enabled() then
    raise exception 'cash_disabled' using errcode = 'P0001',
      detail = 'runner.cash_enabled is false',
      hint   = 'Cash on delivery is switched off for the whole platform.';
  end if;

  select r.cash_eligible, r.debt_kobo into v_elig, v_debt
  from public.runners r where r.user_id = _runner_id;

  if not coalesce(v_elig, false) then
    raise exception 'cash_not_allowed' using errcode = 'P0001',
      detail = 'not_eligible',
      hint   = 'Errand has not switched cash orders on for this rider yet.';
  end if;

  if v_ceiling > 0 and coalesce(v_debt, 0) >= v_ceiling then
    raise exception 'debt_ceiling' using errcode = 'P0001',
      detail = coalesce(v_debt, 0)::text,
      hint   = 'You are already holding ₦' || to_char(coalesce(v_debt, 0) / 100.0, 'FM999,999,990.00')
               || ' of Errand''s money. Pay it in before taking another cash order.';
  end if;
end;
$fn$;

-- The invariant, in the one place a later migration cannot quietly delete.
-- 20260911000006 replaces runner_set_status and runner_respond_to_offer, and a
-- straight `create or replace` from main would take the guards below out with
-- it (raised with Ngozi in 07-REQUESTS.md). This trigger survives that.
--
-- It deliberately exempts on_delivery -> online, which is the transition
-- runner_confirm_delivery makes when a rider finishes a job: blocking there
-- would roll back a completed delivery because of a debt balance, which is the
-- wrong trade by a long way. The ceiling stops a rider STARTING a shift.
create or replace function public.runner_status__guard_debt_ceiling()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if new.status = 'online'
     and (tg_op = 'INSERT' or old.status is distinct from 'online')
     and coalesce(old.status, 'offline'::public.runner_availability) <> 'on_delivery'::public.runner_availability then
    perform public.runner__require_under_debt_ceiling(new.user_id);
  end if;
  return new;
end;
$fn$;

drop trigger if exists runner_status_guard_debt_ceiling on public.runner_status;
create trigger runner_status_guard_debt_ceiling
  before insert or update of status on public.runner_status
  for each row execute function public.runner_status__guard_debt_ceiling();

comment on trigger runner_status_guard_debt_ceiling on public.runner_status is
  'A rider at or above runner.max_debt_kobo cannot go online. Exempts on_delivery -> online, which is how runner_confirm_delivery hands a rider back their shift at the end of a job.';

-- ----------------------------------------------------------------------------
-- 12. The three call sites (existing functions, one line added to each)
-- ----------------------------------------------------------------------------
-- These are NOT money-build functions and belong to no slice; they are copied
-- verbatim from what is live and carry exactly one new line each, marked
-- `-- EMEKA`. NGOZI: 20260911000006 replaces all three — please carry the
-- marked lines across (07-REQUESTS.md).

create or replace function public.runner_set_status(_status text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_id       uuid := public.runner__resolve();
  v_current  public.runner_availability;
  v_order    public.orders%rowtype;
  v_verified timestamptz;
  v_require  boolean;
  v_next     public.runner_availability;
begin
  if _status not in ('online', 'offline') then
    raise exception 'bad_status' using errcode = 'P0001', detail = coalesce(_status, '');
  end if;

  perform public.runner__require_active(v_id);

  insert into public.runner_status (user_id, status, last_seen_at)
  values (v_id, 'offline', now())
  on conflict (user_id) do nothing;

  select rs.status into v_current from public.runner_status rs where rs.user_id = v_id for update;
  v_order := public.runner__active_order(v_id);

  if _status = 'online' then
    -- EMEKA (20260911000005): a rider holding too much of Errand's cash cannot
    -- start a shift until they pay it in. Raises debt_ceiling, detail = kobo owed.
    perform public.runner__require_under_debt_ceiling(v_id);

    select coalesce((s.value)::boolean, true) into v_require
    from public.admin_settings s where s.key = 'runner.require_verified_to_go_online';
    if coalesce(v_require, true) then
      select r.verified_at into v_verified from public.runners r where r.user_id = v_id;
      if v_verified is null then
        raise exception 'runner_not_verified' using errcode = 'P0001',
          detail = 'Errand support has not verified this rider yet';
      end if;
    end if;
    -- A rider mid-delivery stays on_delivery; the flag that matters is "reachable".
    v_next := case when v_order.id is not null then 'on_delivery'::public.runner_availability
                   else 'online'::public.runner_availability end;
  else
    if v_order.id is not null then
      raise exception 'active_order' using errcode = 'P0001', detail = v_order.ref;
    end if;
    v_next := 'offline'::public.runner_availability;
  end if;

  update public.runner_status
     set status       = v_next,
         last_seen_at = now(),
         online_since = case
           when v_next = 'offline' then null
           when online_since is null then now()
           else online_since
         end
   where user_id = v_id;

  if v_current is distinct from v_next then
    perform public.runner__audit(v_id, case when _status = 'online' then 'shift.online' else 'shift.offline' end,
                                 'runner', v_id,
                                 jsonb_build_object('from', v_current, 'to', v_next));
  end if;

  return public.runner__today_row(v_id);
end;
$fn$;

comment on function public.runner_set_status(text) is
  'Go online or offline. Codes: bad_status, no_runner, runner_suspended (detail = reason), debt_ceiling (detail = what is owed in kobo), runner_not_verified, active_order (detail = order ref). Returns the runner_today row.';

create or replace function public.runner_respond_to_offer(_offer_id uuid, _action text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_id      uuid := public.runner__resolve();
  v_offer   public.runner_offers%rowtype;
  v_order   public.orders%rowtype;
  v_active  public.orders%rowtype;
  v_vendor  public.vendors%rowtype;
  v_name    text;
  v_won     int;
begin
  if _action not in ('accept', 'decline') then
    raise exception 'bad_action' using errcode = 'P0001', detail = coalesce(_action, '');
  end if;

  select * into v_offer from public.runner_offers f
   where f.id = _offer_id and f.runner_id = v_id
   for update;
  if not found then raise exception 'offer_not_found' using errcode = 'P0001'; end if;

  if v_offer.status <> 'pending' then
    if v_offer.status = 'expired' then
      raise exception 'offer_expired' using errcode = 'P0001';
    end if;
    raise exception 'offer_taken' using errcode = 'P0001', detail = v_offer.status::text;
  end if;

  if v_offer.expires_at <= now() then
    update public.runner_offers set status = 'expired', responded_at = now() where id = _offer_id;
    raise exception 'offer_expired' using errcode = 'P0001';
  end if;

  if _action = 'decline' then
    update public.runner_offers set status = 'declined', responded_at = now() where id = _offer_id;
    perform public.runner__audit(v_id, 'offer.declined', 'offer', _offer_id,
      jsonb_build_object('order_id', v_offer.order_id, 'distance_meters', v_offer.distance_meters,
                         'attempt_number', v_offer.attempt_number,
                         'response_ms', (extract(epoch from (now() - v_offer.offered_at)) * 1000)::int));
    return jsonb_build_object('offer_id', _offer_id, 'order_id', v_offer.order_id, 'status', 'declined', 'active_delivery', null);
  end if;

  -- accept ------------------------------------------------------------------
  perform public.runner__require_active(v_id);

  -- EMEKA (20260911000005): a cash order needs runner.cash_enabled, this
  -- rider's cash_eligible flag and debt under the ceiling. A digital order is
  -- unaffected. Raises cash_disabled / cash_not_allowed / debt_ceiling.
  perform public.runner__require_can_take_order(v_id, v_offer.order_id);

  v_active := public.runner__active_order(v_id);
  if v_active.id is not null then
    raise exception 'already_on_delivery' using errcode = 'P0001', detail = v_active.ref;
  end if;

  select * into v_order from public.orders o where o.id = v_offer.order_id for update;
  if not found then raise exception 'offer_not_found' using errcode = 'P0001'; end if;
  if v_order.runner_id is not null or v_order.status not in ('ready_for_pickup', 'runner_offered') then
    update public.runner_offers set status = 'expired', responded_at = now() where id = _offer_id;
    raise exception 'offer_taken' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  update public.runner_offers
     set status = 'accepted', responded_at = now()
   where id = _offer_id and status = 'pending';
  get diagnostics v_won = row_count;
  if v_won = 0 then raise exception 'offer_taken' using errcode = 'P0001'; end if;

  perform public.advance_order_to_runner_accepted(v_order.id, v_id);

  -- everyone else on this order loses their offer
  update public.runner_offers
     set status = 'expired', responded_at = now()
   where order_id = v_order.id and id <> _offer_id and status = 'pending';

  -- close the dispatch attempt that produced this offer, for the admin monitor
  update public.dispatch_events d
     set outcome = 'accepted', winner_runner_id = v_id
   where d.id = v_offer.dispatch_event_id and d.outcome not in ('accepted');

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  perform public.runner__notify(v_order.customer_id, 'runner_assigned',
    coalesce(v_name, 'A runner') || ' is on the way',
    'Order ' || v_order.ref || ' has a runner. They are riding to '
      || coalesce(v_vendor.name, 'the pickup point') || ' now.',
    v_order.id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);

  if v_vendor.owner_id is not null then
    perform public.runner__notify(v_vendor.owner_id, 'runner_assigned',
      'A runner is coming for ' || v_order.ref,
      coalesce(v_name, 'A runner') || ' accepted the job. Have the order packed and the pickup code ready.',
      v_order.id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);
  end if;

  perform public.runner__audit(v_id, 'offer.accepted', 'offer', _offer_id,
    jsonb_build_object('order_id', v_order.id, 'order_ref', v_order.ref,
                       'distance_meters', v_offer.distance_meters,
                       'attempt_number', v_offer.attempt_number,
                       'earnings_kobo', v_order.delivery_fee_kobo + v_order.tip_kobo,
                       'response_ms', (extract(epoch from (now() - v_offer.offered_at)) * 1000)::int));

  return jsonb_build_object(
    'offer_id', _offer_id,
    'order_id', v_order.id,
    'status', 'accepted',
    'active_delivery', public.runner__active_row(v_id)
  );
end;
$fn$;

comment on function public.runner_respond_to_offer(uuid, text) is
  'Accept or decline an offer. Codes: bad_action, offer_not_found, offer_expired, offer_taken, no_runner, runner_suspended, already_on_delivery, and on a cash order cash_disabled / cash_not_allowed (detail = not_eligible) / debt_ceiling (detail = what is owed).';

-- Same signature, same columns (Ngozi appends grade and dispatch_rank in
-- 20260911000006). One predicate added: a rider who may not take THIS order is
-- not a candidate for it.
create or replace function public.find_dispatch_candidates(
  _order_id                   uuid,
  _radius_meters              int,
  _location_freshness_seconds int,
  _exclude_runners            uuid[],
  _limit                      int
)
returns table (
  user_id         uuid,
  distance_meters int,
  rating_avg      numeric,
  trips_count     int
)
language sql stable
set search_path = public, extensions
as $fn$
  with order_pickup as (
    select pickup_location from public.orders where id = _order_id
  ),
  latest_location as (
    -- Latest fresh location per runner
    select distinct on (loc.user_id)
      loc.user_id,
      loc.location,
      loc.recorded_at
    from public.runner_locations loc
    where loc.recorded_at > now() - make_interval(secs => _location_freshness_seconds)
    order by loc.user_id, loc.recorded_at desc
  ),
  active as (
    -- Runners already on a job
    select distinct runner_id
    from public.orders
    where runner_id is not null
      and status in ('runner_accepted', 'picked_up', 'en_route')
  ),
  declined as (
    -- Runners who've already turned down this order
    select runner_id
    from public.runner_offers
    where order_id = _order_id and status in ('declined', 'expired')
  )
  select
    r.user_id,
    ST_Distance(ll.location, op.pickup_location)::int as distance_meters,
    r.rating_avg,
    r.trips_count
  from public.runners r
  join public.runner_status rs on rs.user_id = r.user_id
  join latest_location ll on ll.user_id = r.user_id
  cross join order_pickup op
  where rs.status = 'online'
    and ST_DWithin(ll.location, op.pickup_location, _radius_meters)
    and r.user_id != all (coalesce(_exclude_runners, array[]::uuid[]))
    and r.user_id not in (select runner_id from active)
    and r.user_id not in (select runner_id from declined)
    -- EMEKA (20260911000005): never offer a cash order to a rider who is not
    -- cash-eligible or is already at the debt ceiling. Always true otherwise.
    and public.runner__can_take_order(r.user_id, _order_id)
  order by distance_meters asc, r.rating_avg desc, r.trips_count desc
  limit _limit;
$fn$;

comment on function public.find_dispatch_candidates(uuid, int, int, uuid[], int) is
  'Nearby online runners eligible for this order. Cash orders are only offered to riders Errand has switched cash on for, who are under the debt ceiling.';

-- ----------------------------------------------------------------------------
-- 13. Read models — the rider's, and the admin's
-- ----------------------------------------------------------------------------

create or replace view public.runner_debt_summary
with (security_invoker = true) as
  select
    r.user_id                                                     as runner_id,
    r.debt_kobo::bigint                                           as debt_kobo,
    cfg.max_debt_kobo,
    (cfg.max_debt_kobo > 0 and r.debt_kobo >= cfg.max_debt_kobo)  as over_ceiling,
    r.debt_blocked_at,
    r.cash_eligible,
    cfg.cash_enabled,
    cfg.auto_apply_earnings,
    coalesce(w.balance_kobo, 0)::bigint                           as wallet_balance_kobo,
    least(r.debt_kobo, coalesce(w.balance_kobo, 0))::bigint       as max_repayable_kobo,
    (r.debt_kobo > 0 and coalesce(w.balance_kobo, 0) > 0)         as can_repay,
    case
      when r.debt_kobo <= 0                  then 'no_debt'
      when coalesce(w.balance_kobo, 0) <= 0  then 'no_balance'
    end                                                           as repay_blocked_reason,
    coalesce(d.incurred_kobo, 0)::bigint                          as incurred_kobo,
    coalesce(d.applied_kobo, 0)::bigint                           as applied_kobo,
    coalesce(d.repaid_kobo, 0)::bigint                            as repaid_kobo,
    coalesce(d.written_off_kobo, 0)::bigint                       as written_off_kobo,
    coalesce(d.cash_orders_count, 0)::int                         as cash_orders_count,
    d.last_activity_at,
    case
      when r.debt_kobo <= 0 then 'You are all square with Errand.'
      when cfg.max_debt_kobo > 0 and r.debt_kobo >= cfg.max_debt_kobo then
        'You are holding ₦' || to_char(r.debt_kobo / 100.0, 'FM999,999,990.00')
        || ' of Errand''s money, which is the limit. Pay it in from your wallet to go back online.'
      when cfg.auto_apply_earnings then
        'You are holding ₦' || to_char(r.debt_kobo / 100.0, 'FM999,999,990.00')
        || ' of Errand''s money from cash orders. Your earnings clear it as you ride.'
      else
        'You are holding ₦' || to_char(r.debt_kobo / 100.0, 'FM999,999,990.00')
        || ' of Errand''s money from cash orders. Pay it in from your wallet when you can.'
    end                                                           as headline
  from public.runners r
  left join public.wallets w on w.user_id = r.user_id
  cross join lateral (
    select (c.j ->> 'cash_enabled')::boolean        as cash_enabled,
           (c.j ->> 'max_debt_kobo')::bigint        as max_debt_kobo,
           (c.j ->> 'auto_apply_earnings')::boolean as auto_apply_earnings
    from (select public.runner_cash_config() as j) c
  ) cfg
  left join lateral (
    select
      sum(x.signed_kobo) filter (where x.reason = 'cash_collected')                      as incurred_kobo,
      -sum(x.signed_kobo) filter (where x.reason = 'earnings_applied')                   as applied_kobo,
      -sum(x.signed_kobo) filter (where x.reason = 'repayment')                          as repaid_kobo,
      -sum(x.signed_kobo) filter (where x.reason = 'write_off')                          as written_off_kobo,
      count(*) filter (where x.reason = 'cash_collected')                                as cash_orders_count,
      max(x.created_at)                                                                  as last_activity_at
    from public.runner_debt_ledger x where x.runner_id = r.user_id
  ) d on true
  where r.user_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

comment on view public.runner_debt_summary is
  'One row per rider: what they owe Errand from collected cash, the ceiling, whether they can repay and from what. Hide every debt surface when debt_kobo = 0. repay_blocked_reason picks the sentence under a disabled button, exactly like runner_wallet_summary.payout_blocked_reason.';

revoke all on public.runner_debt_summary from anon;
grant select on public.runner_debt_summary to authenticated, service_role;

create or replace view public.runner_debt_entries
with (security_invoker = true) as
  select
    d.id,
    d.runner_id,
    d.reason,
    case d.reason
      when 'cash_collected'   then 'Cash you collected'
      when 'earnings_applied' then 'Your earnings applied'
      when 'repayment'        then 'You paid in'
      when 'write_off'        then 'Cleared by Errand'
      else 'Adjustment'
    end                                     as label,
    d.signed_kobo,
    d.balance_after,
    d.related_order_id                      as order_id,
    o.ref                                   as order_ref,
    d.note,
    d.created_at
  from public.runner_debt_ledger d
  left join public.orders o on o.id = d.related_order_id
  where d.runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin');

comment on view public.runner_debt_entries is
  'Every movement of what the caller owes Errand, newest first by created_at. signed_kobo is + incurred, - cleared; balance_after is what was owed after that row.';

revoke all on public.runner_debt_entries from anon;
grant select on public.runner_debt_entries to authenticated, service_role;

create or replace function public.runner__debt_row(_runner_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $fn$
  select to_jsonb(x) from public.runner_debt_summary x where x.runner_id = _runner_id;
$fn$;

create or replace view public.admin_runner_debt
with (security_invoker = true) as
  select
    r.user_id                                             as runner_id,
    p.display_name,
    p.phone,
    r.debt_kobo::bigint                                   as debt_kobo,
    r.cash_eligible,
    r.debt_blocked_at,
    (r.suspended_at is not null)                          as suspended,
    coalesce(w.balance_kobo, 0)::bigint                   as wallet_balance_kobo,
    least(r.debt_kobo, coalesce(w.balance_kobo, 0))::bigint as recoverable_now_kobo,
    coalesce(d.incurred_kobo, 0)::bigint                  as incurred_kobo,
    coalesce(d.applied_kobo, 0)::bigint                   as applied_kobo,
    coalesce(d.repaid_kobo, 0)::bigint                    as repaid_kobo,
    coalesce(d.written_off_kobo, 0)::bigint               as written_off_kobo,
    coalesce(d.rows_count, 0)::int                        as ledger_rows,
    coalesce(d.cash_orders_count, 0)::int                 as cash_orders_count,
    d.first_activity_at,
    d.last_activity_at
  from public.runners r
  join public.profiles p on p.id = r.user_id
  left join public.wallets w on w.user_id = r.user_id
  left join lateral (
    select
      sum(x.signed_kobo) filter (where x.reason = 'cash_collected')    as incurred_kobo,
      -sum(x.signed_kobo) filter (where x.reason = 'earnings_applied') as applied_kobo,
      -sum(x.signed_kobo) filter (where x.reason = 'repayment')        as repaid_kobo,
      -sum(x.signed_kobo) filter (where x.reason = 'write_off')        as written_off_kobo,
      count(*)                                                         as rows_count,
      count(*) filter (where x.reason = 'cash_collected')              as cash_orders_count,
      min(x.created_at)                                                as first_activity_at,
      max(x.created_at)                                                as last_activity_at
    from public.runner_debt_ledger x where x.runner_id = r.user_id
  ) d on true
  where public.has_role((select auth.uid()), 'admin')
    and (r.debt_kobo > 0 or r.cash_eligible or d.rows_count > 0);

comment on view public.admin_runner_debt is
  'Every rider who owes Errand money, has ever owed it, or is allowed to take cash. recoverable_now_kobo is what a repayment could take from their wallet today; the difference between debt_kobo and that is what is only collectable by them riding.';

revoke all on public.admin_runner_debt from anon;
grant select on public.admin_runner_debt to authenticated, service_role;

-- The rider's wallet ledger gains two labels, because without them the
-- offsetting rows this migration writes read as "Delivery fee" with a minus
-- sign. Two lines in a case expression; the rest of the view is untouched.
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
      when t.type = 'earning' and t.direction = '-' then 'Applied to what you owe'
      when t.type = 'tip'     and t.direction = '-' then 'Applied to what you owe'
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
  'Every wallet movement for the caller, newest first by created_at. amount_kobo is an unsigned magnitude — colour and sum signed_kobo, never amount_kobo. A negative earning or tip is money moved to the debt ledger, not money taken away: it only happens on a cash order or auto-apply.';

revoke all on public.runner_wallet_ledger from anon;
grant select on public.runner_wallet_ledger to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 14. Grants (contract §7)
-- ----------------------------------------------------------------------------
-- Double underscore means not for clients. runner_cash_config and
-- runner_repay_debt are the only two things here a browser may call, plus the
-- two admin_* functions.

revoke all on function public.debt__setting_num(text, numeric) from public, anon, authenticated;
revoke all on function public.debt__setting_bool(text, boolean) from public, anon, authenticated;
revoke all on function public.debt__cash_enabled() from public, anon, authenticated;
revoke all on function public.debt__ceiling_kobo() from public, anon, authenticated;
revoke all on function public.debt__auto_apply() from public, anon, authenticated;
revoke all on function public.debt__write(uuid, public.debt_reason, bigint, uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.settle__payment_mode(uuid) from public, anon, authenticated;
revoke all on function public.settle__runner_debt(uuid, uuid, bigint, public.debt_reason) from public, anon, authenticated;
revoke all on function public.runner__require_under_debt_ceiling(uuid) from public, anon, authenticated;
revoke all on function public.runner__can_take_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.runner__require_can_take_order(uuid, uuid) from public, anon, authenticated;
revoke all on function public.runner__debt_row(uuid) from public, anon, authenticated;
revoke all on function public.runner__auto_apply_debt() from public, anon, authenticated;
revoke all on function public.orders__guard_cash_payment() from public, anon, authenticated;
revoke all on function public.runner_status__guard_debt_ceiling() from public, anon, authenticated;
revoke all on function public.apply_runner_debt_transaction() from public, anon, authenticated;
revoke all on function public.runner_cash_config() from public, anon;
revoke all on function public.runner_repay_debt(bigint) from public, anon;
revoke all on function public.admin_write_off_runner_debt(uuid, bigint, text) from public, anon;
revoke all on function public.admin_set_runner_cash_eligible(uuid, boolean, text) from public, anon;

grant execute on function public.debt__setting_num(text, numeric) to service_role;
grant execute on function public.debt__setting_bool(text, boolean) to service_role;
grant execute on function public.debt__cash_enabled() to service_role;
grant execute on function public.debt__ceiling_kobo() to service_role;
grant execute on function public.debt__auto_apply() to service_role;
grant execute on function public.debt__write(uuid, public.debt_reason, bigint, uuid, text, uuid, text) to service_role;
grant execute on function public.settle__payment_mode(uuid) to service_role;
grant execute on function public.settle__runner_debt(uuid, uuid, bigint, public.debt_reason) to service_role;
-- find_dispatch_candidates is `language sql` with no definer, so the dispatch
-- Edge Function (service role) is the caller that needs this one.
grant execute on function public.runner__can_take_order(uuid, uuid) to service_role;
grant execute on function public.runner__require_under_debt_ceiling(uuid) to service_role;
grant execute on function public.runner__require_can_take_order(uuid, uuid) to service_role;
grant execute on function public.runner__debt_row(uuid) to service_role;
grant execute on function public.runner_cash_config() to authenticated, service_role;
grant execute on function public.runner_repay_debt(bigint) to authenticated, service_role;
grant execute on function public.admin_write_off_runner_debt(uuid, bigint, text) to authenticated, service_role;
grant execute on function public.admin_set_runner_cash_eligible(uuid, boolean, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 15. Demo data (contract §"Real seeded data end to end")
-- ----------------------------------------------------------------------------
-- Three riders the admin console and the rider app need something to show for:
-- one carrying real debt and still working, one blocked at the ceiling, and one
-- switched on for cash with a clean slate.
--
-- It seeds by REPLAYING THE REAL PATH, not by writing rows: it marks a settled
-- order as cash and calls seam 5 exactly as runner_confirm_delivery would, then
-- re-runs order_settlement_check on it. Demo data that was manufactured by a
-- different code path proves nothing about the code path that matters.
--
-- Deliberately NOT called by this migration — demo data belongs to
-- `pnpm db:seed:demo`, which calls it (scripts/seed-demo.mjs). Idempotent: a
-- second call finds cash orders already there and does nothing.
--
-- It turns runner.cash_enabled on inside its own transaction and puts it back
-- before returning, so the guard trigger stays absolute and the switch is off
-- again the moment it commits. The assertion at the end is not decoration.

create or replace function public.debt__seed_demo()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_was       boolean := public.debt__cash_enabled();
  v_ceiling   bigint  := public.debt__ceiling_kobo();
  v_riders    uuid[];
  v_rider     uuid;
  v_target    bigint;
  v_debt      bigint;
  v_balance   bigint;
  v_earn      bigint;
  v_owed      bigint;
  v_orders    int := 0;
  v_out       jsonb := '[]'::jsonb;
  o           record;
  c           jsonb;
  i           int;
begin
  if exists (select 1 from public.orders where payment_method = 'cash') then
    return jsonb_build_object('skipped', true, 'reason', 'cash orders already seeded');
  end if;

  -- Riders who have actually delivered something, the demo rider first so the
  -- account in .qa/runner-credentials.json is the one with a debt surface to
  -- look at. Deterministic, like the rest of the seed.
  select array_agg(x.runner_id order by x.is_demo desc, x.delivered desc, x.runner_id)
    into v_riders
  from (
    select o2.runner_id,
           count(*) as delivered,
           (p.phone = '+2348020000003') as is_demo
    from public.orders o2
    join public.runners r on r.user_id = o2.runner_id
    join public.profiles p on p.id = o2.runner_id
    where o2.status = 'delivered'
    group by o2.runner_id, p.phone
    having count(*) >= 2
  ) x;

  if v_riders is null or array_length(v_riders, 1) < 3 then
    return jsonb_build_object('skipped', true, 'reason', 'needs three riders with delivered orders');
  end if;

  update public.admin_settings set value = 'true'::jsonb where key = 'runner.cash_enabled';

  -- rider 1 carries real debt and keeps working; rider 2 is over the ceiling.
  for i in 1..2 loop
    v_rider  := v_riders[i];
    v_target := case i when 1 then 250000 else v_ceiling + 100000 end;

    for o in
      select ord.id, ord.ref
      from public.orders ord
      where ord.runner_id = v_rider and ord.status = 'delivered' and ord.vendor_id is not null
      order by ord.delivered_at desc
    loop
      select r.debt_kobo into v_debt from public.runners r where r.user_id = v_rider;
      exit when coalesce(v_debt, 0) >= v_target;

      c := public.settle__components(o.id);
      v_earn := (c ->> 'runner_net_kobo')::bigint + (c ->> 'tip_kobo')::bigint;
      v_owed := (c ->> 'vendor_net_kobo')::bigint + (c ->> 'platform_take_kobo')::bigint;

      -- Seam 5 reverses the rider's credit for this order, so their wallet has
      -- to be able to give it back. A rider who has already withdrawn the money
      -- cannot have this order retold as cash; skip it and try an older one.
      select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_rider;
      continue when coalesce(v_balance, 0) < v_earn or v_owed <= 0;

      update public.orders set payment_method = 'cash' where id = o.id;
      perform public.settle__runner_debt(o.id, v_rider, v_owed, 'cash_collected');
      perform public.order_settlement_check(o.id);

      v_orders := v_orders + 1;
    end loop;

    update public.runners set cash_eligible = true where user_id = v_rider;

    select r.debt_kobo into v_debt from public.runners r where r.user_id = v_rider;
    v_out := v_out || jsonb_build_object(
      'runner_id', v_rider,
      'role', case i when 1 then 'carrying debt' else 'blocked at the ceiling' end,
      'debt_kobo', coalesce(v_debt, 0),
      'blocked', coalesce(v_debt, 0) >= v_ceiling);
  end loop;

  -- rider 3: allowed to take cash, owes nothing.
  v_rider := v_riders[3];
  update public.runners set cash_eligible = true where user_id = v_rider;
  v_out := v_out || jsonb_build_object(
    'runner_id', v_rider, 'role', 'cash-eligible and clear',
    'debt_kobo', (select r.debt_kobo from public.runners r where r.user_id = v_rider),
    'blocked', false);

  update public.admin_settings
     set value = case when v_was then 'true' else 'false' end::jsonb
   where key = 'runner.cash_enabled';

  if public.debt__cash_enabled() <> v_was then
    raise exception 'cash_switch_left_on'
      using errcode = 'P0001',
            hint = 'debt__seed_demo failed to restore runner.cash_enabled. Nothing has been committed.';
  end if;

  return jsonb_build_object(
    'seeded', true,
    'cash_orders', v_orders,
    'max_debt_kobo', v_ceiling,
    'cash_enabled_after', public.debt__cash_enabled(),
    'riders', v_out);
end;
$fn$;

comment on function public.debt__seed_demo() is
  'Demo data for the cash slice: one rider carrying debt, one blocked at the ceiling, one cash-eligible and clear. Replays real settled orders through seam 5 and re-checks each one, rather than writing ledger rows by hand. Idempotent. Called by scripts/seed-demo.mjs, never by a migration.';

revoke all on function public.debt__seed_demo() from public, anon, authenticated;
grant execute on function public.debt__seed_demo() to service_role;
