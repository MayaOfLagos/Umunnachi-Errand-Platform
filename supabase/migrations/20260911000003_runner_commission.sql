-- Money build 3/8 — runner commission (Chidi)
-- ============================================================================
-- docs/money-build/02-CONTRACT.md §3 (seam 2), §4 (runner_commission_resolve),
-- §6 (two settings). 04-TASKS/chidi.md.
--
-- WHAT THIS MIGRATION IS FOR. Errand takes 100% of the delivery fee and gives
-- 100% of it to the rider. This file is the lever that changes that, and the
-- three rules that make a rider accept it:
--
--   1. THE CAP IS THE POINT. A flat 10% on a 10 km run takes ₦900 from a rider
--      who earned it the hard way. ₦200 is what riders repeat to each other,
--      and long trips are the hardest to fill anyway. The cap costs Errand
--      margin on exactly the trips where margin matters least.
--   2. THE DEDUCTION IS DISCLOSED BEFORE ACCEPTANCE. `runner_trip_earnings`
--      and the two offer views carry the line — fee, commission, net — onto
--      the offer card. A rider who sees it trusts it; a rider who works it out
--      with a calculator never trusts you again (pre-mortem 5.6).
--   3. THE TIP IS NEVER TOUCHED. Structurally, not by discipline: seam 2 is
--      handed `_runner_fee_kobo` and cannot see `tip_kobo` at all.
--
-- AND ZERO IS INVISIBLE. The platform owner has not decided whether to charge
-- at launch. `pricing.runner_commission_pct = 0` is a complete no-op: the
-- rounding produces 0, `record_platform_ledger` writes nothing at 0, Obiora's
-- `commission.charged` audit row is gated on `> 0`, and every disclosure
-- carries `show_commission = false` so no "0%" badge can appear anywhere. A
-- rider on a zero-rate platform sees no evidence the machinery exists.
--
-- WHAT THIS MIGRATION DOES NOT DO. It does not touch `runner_confirm_delivery`
-- (Obiora's, ADR-003), does not touch `apply_wallet_transaction`, and does not
-- weaken `order_settlement_check`. It replaces the BODY of seam 2 and nothing
-- else in the settlement path.
--
-- THE ORDERING PROBLEM, AND WHO SOLVED IT. Amaka's plan tables arrive in
-- `20260911000004`, after this file. `runner_commission_resolve` therefore
-- reads `runner_billing_overrides` and `runner_subscriptions` through
-- `to_regclass` + dynamic SQL: it answers correctly today without them and
-- starts reading them the moment they exist, with no edit here and no
-- `create or replace` from Amaka. One owner for the money resolver. Settled in
-- 07-REQUESTS.md and recorded in 06-LOG.md.
--
-- Integer kobo throughout. `numeric` only for the percentage, and it is
-- rounded exactly ONCE, in `runner__commission_amount`, which is the only
-- place in the codebase that multiplies a fee by a rate.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. Settings (contract §6)
-- ----------------------------------------------------------------------------
-- Both ship at the contract's defaults: 10% capped at ₦200. Both are private —
-- a rider learns their own rate from the disclosure, not from a public settings
-- endpoint, because a rider on an override would otherwise read the platform
-- default and believe they had been overcharged.

insert into public.admin_settings (key, value, description, is_public) values
  ('pricing.runner_commission_pct', '10.0'::jsonb,
   'What share of the runner''s fee Errand keeps on each delivered trip. Applies to riders with no override and no active plan. Computed on runner_fee_kobo only -- never on the tip, which always reaches the rider in full. Set it to 0 and the whole mechanism disappears: no deduction, no ledger row, and no commission line anywhere in the rider app.',
   false),
  ('pricing.runner_commission_max_kobo', '20000'::jsonb,
   'The most Errand will take from one trip, whatever the percentage works out to. This is the number riders repeat to each other, and it is what makes a long run worth taking: at 10% a 10 km trip would cost the rider ~₦900, and this caps it at ₦200. A negative value means no cap at all.',
   false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. Per-runner override columns (mirroring vendors.commission_pct)
-- ----------------------------------------------------------------------------
-- `vendors.commission_pct` is a nullable per-vendor rate that
-- `vendor_billing_resolve` consults below the plan and above the platform
-- default. These are its runner equivalent, and they are what makes the three
-- billing states reachable TODAY -- `runner_billing_overrides` does not exist
-- until 20260911000004.
--
-- `commission_exempt` is separate from a 0.00 rate on purpose. "This rider pays
-- nothing" is a decision an admin makes about a person; "this rider pays 0%" is
-- a number a plan can outrank. Resolution treats them differently and §4 of the
-- header comment on runner_commission_resolve says how.

alter table public.runners
  add column if not exists commission_pct      numeric(5,2)
    check (commission_pct is null or commission_pct between 0 and 100),
  add column if not exists commission_max_kobo bigint
    check (commission_max_kobo is null or commission_max_kobo >= 0),
  add column if not exists commission_exempt   boolean not null default false,
  add column if not exists commission_note     text,
  add column if not exists commission_set_by   uuid references public.profiles(id) on delete set null,
  add column if not exists commission_set_at   timestamptz;

comment on column public.runners.commission_pct is
  'Per-rider commission rate, the runner equivalent of vendors.commission_pct. Null means "no opinion" and resolution falls through to the plan, then to pricing.runner_commission_pct. Ranked BELOW an active plan, exactly as the vendor column is.';
comment on column public.runners.commission_max_kobo is
  'Per-rider cap that goes with commission_pct. Null means "use pricing.runner_commission_max_kobo".';
comment on column public.runners.commission_exempt is
  'This rider is not charged commission at all. Outranks a plan, because an exemption is a decision about a person and a plan rate is only a number.';

-- Belt and braces. `runners_self_update` (20260905000006) is a `for update`
-- policy with no WITH CHECK, so the only thing standing between a rider and
-- their own commission rate is the absence of an UPDATE grant. There is no such
-- grant today -- verified against the linked project -- and this makes sure
-- that stays true for these six columns specifically if one is ever added.
revoke update (commission_pct, commission_max_kobo, commission_exempt,
               commission_note, commission_set_by, commission_set_at)
  on public.runners from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. The arithmetic — the ONE place a fee is multiplied by a rate
-- ----------------------------------------------------------------------------
-- round(fee × pct/100) ONCE, then least(that, cap), then clamp into [0, fee].
-- Rounding after the cap, or capping a pre-rounded percentage of a pre-rounded
-- percentage, is how a ledger ends up a kobo out and unreconcilable.
--
-- `least(x, null)` is x in Postgres -- least/greatest ignore nulls -- so a null
-- cap means uncapped with no branch. That is deliberate and is the reason a
-- negative `pricing.runner_commission_max_kobo` (resolved to null) reads as
-- "no cap at all" rather than "cap of zero".

create or replace function public.runner__commission_amount(
  _fee_kobo  bigint,
  _rate_pct  numeric,
  _cap_kobo  bigint
)
returns bigint
language sql
immutable
security definer
set search_path = public
as $fn$
  select greatest(
    0::bigint,
    least(
      greatest(coalesce(_fee_kobo, 0), 0)::bigint,          -- never more than the fee
      least(
        round(
          greatest(coalesce(_fee_kobo, 0), 0)::numeric
          * least(greatest(coalesce(_rate_pct, 0), 0), 100)
          / 100.0
        )::bigint,                                           -- the single rounding
        case when _cap_kobo is null then null else greatest(_cap_kobo, 0) end
      )
    )
  );
$fn$;

comment on function public.runner__commission_amount(bigint, numeric, bigint) is
  'The commission arithmetic, and the only place a fee is multiplied by a rate: round(fee * pct/100) once, then the cap, then clamped into [0, fee]. A null cap means uncapped.';

-- ----------------------------------------------------------------------------
-- 4. runner_commission_resolve — the single source of truth for the rate
-- ----------------------------------------------------------------------------
-- Contract §4, frozen signature. `settle__runner_commission` calls this and
-- nothing else, and Amaka's richer `runner_billing_resolve` must agree with it
-- on `fee_pct` and `cap_kobo` for every runner.
--
-- PRECEDENCE (contract §4, read against vendor_billing_resolve):
--
--   1. runner_billing_overrides.mode = 'exempt'   -> 0%, no cap    source 'exempt'
--      OR runners.commission_exempt
--   2. runner_billing_overrides.custom_fee_pct    -> that %        source 'override'
--         cap = custom_max_kobo ?? platform default
--   3. an active plan                             -> plan rate     source 'plan'
--         cap = plan.commission_max_kobo ?? platform default
--   4. runners.commission_pct                     -> that %        source 'override'
--         cap = runners.commission_max_kobo ?? platform default
--   5. otherwise                                  -> the default   source 'default'
--
-- Two readings of §4 that are worth stating out loud:
--
-- * EXEMPT OUTRANKS A PLAN; A PER-RIDER RATE DOES NOT. Step 1 sits above the
--   plan and step 4 sits below it, and they are both "an override". An
--   exemption is a decision about a person and must not be silently undone by
--   the rider buying a plan; a per-rider rate is a number, and a plan the rider
--   is paying for every month is a newer and more specific statement than a
--   column somebody set in March. This is also what stops the worst outcome in
--   the slice: a rider on Runner Pro at ₦5,000/month still being charged 10%
--   because of a stale column.
--
-- * A LAPSED SUBSCRIPTION FALLS TO THE DEFAULT, NEVER TO 0. Only 'trialing',
--   'active' and 'past_due' count as live, with `billing.runner_grace_days`
--   deciding when past_due becomes expired -- the same effective-status ladder
--   `vendor_billing_resolve` uses, which took two corrections to get right.
--   An admin who FORCED a plan through `runner_billing_overrides.plan_id` is
--   the exception: a forced plan applies with no subscription row at all,
--   because forcing it is the whole point of the field.
--
-- BEFORE AMAKA'S MIGRATION: both her tables are read through `to_regclass` and
-- dynamic SQL, and every column is pulled out of `to_jsonb(row)` rather than
-- named in the query text. So a column that does not exist yet reads as null
-- instead of failing to parse, and this function needs no edit when 000004
-- lands. The two names it does depend on are the table names and the
-- `runner_id` column on each.
--
-- WHO MAY CALL IT: the rider themselves, an admin, the service role, or a
-- context with no JWT at all (a migration, the QA harness, and settlement
-- itself -- `security definer` changes the database role, not `auth.uid()`, so
-- inside `runner_confirm_delivery` the caller is still the rider). Anybody else
-- gets `forbidden`: one rider must not be able to read another's rate.

create or replace function public.runner_commission_resolve(_runner_id uuid)
returns table (
  runner_id     uuid,
  mode          text,
  rate_pct      numeric,
  cap_kobo      bigint,
  source        text,
  plan_id       uuid,
  plan_code     text,
  override_note text
)
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid        uuid := auth.uid();
  v_jwt_role   text;
  v_r          record;

  v_def_pct    numeric;
  v_def_cap    bigint;
  v_def_mode   text;
  v_grace      int;

  v_ovr        jsonb;
  v_ovr_mode   text;
  v_ovr_pct    numeric;
  v_ovr_cap    bigint;
  v_ovr_plan   uuid;
  v_ovr_note   text;

  v_sub        jsonb;
  v_has_sub    boolean := false;
  v_raw        text;
  v_period_end timestamptz;
  v_cancel_end boolean := false;
  v_status     text := 'none';

  v_plan       jsonb;
  v_plan_id    uuid;
  v_plan_code  text;
  v_plan_pct   numeric;
  v_plan_cap   bigint;
  v_plan_live  boolean := false;

  v_mode       text;
  v_pct        numeric;
  v_cap        bigint;
  v_src        text;
begin
  if _runner_id is null then
    return;
  end if;

  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;

  if not (v_uid is null
          or v_jwt_role = 'service_role'
          or v_uid = _runner_id
          or public.has_role(v_uid, 'admin')) then
    raise exception 'forbidden' using errcode = '42501',
      detail = 'A commission rate is readable by the rider it belongs to and by an admin.';
  end if;

  select r.user_id, r.commission_pct, r.commission_max_kobo,
         r.commission_exempt, r.commission_note
    into v_r
  from public.runners r
  where r.user_id = _runner_id;

  -- Not a rider. No rows rather than an exception: settlement's seam turns an
  -- empty answer into zero commission, which is the safe direction.
  if not found then
    return;
  end if;

  -- platform defaults -------------------------------------------------------
  v_def_pct := least(greatest(coalesce(public.pricing__setting_num('pricing.runner_commission_pct', 10.0), 10.0), 0), 100);
  v_def_cap := round(coalesce(public.pricing__setting_num('pricing.runner_commission_max_kobo', 20000), 20000))::bigint;
  if v_def_cap < 0 then
    v_def_cap := null;   -- a negative cap is the "no cap at all" escape hatch
  end if;

  v_def_mode := coalesce(nullif(public.billing__setting_text('billing.runner_default_mode', 'platform_pct'), ''), 'platform_pct');

  begin
    v_grace := coalesce(nullif(public.billing__setting_text('billing.runner_grace_days', '3'), '')::int, 3);
  exception when others then
    v_grace := 3;
  end;

  -- Amaka's override table (20260911000004), if it is there yet --------------
  if to_regclass('public.runner_billing_overrides') is not null then
    begin
      execute 'select to_jsonb(b) from public.runner_billing_overrides b where b.runner_id = $1'
        into v_ovr using _runner_id;
    exception when others then
      v_ovr := null;   -- a table shaped differently from the contract must not
                       -- take a delivery down; it reads as "no override"
    end;
  end if;

  if v_ovr is not null then
    v_ovr_mode := nullif(v_ovr ->> 'mode', '');
    v_ovr_pct  := nullif(v_ovr ->> 'custom_fee_pct', '')::numeric;
    v_ovr_cap  := nullif(v_ovr ->> 'custom_max_kobo', '')::bigint;
    v_ovr_plan := nullif(v_ovr ->> 'plan_id', '')::uuid;
    v_ovr_note := nullif(v_ovr ->> 'note', '');
  end if;

  -- Amaka's subscription table, same treatment ------------------------------
  -- Most relevant row first: anything not cancelled/expired, then newest.
  if to_regclass('public.runner_subscriptions') is not null then
    begin
      execute $q$
        select to_jsonb(t)
        from public.runner_subscriptions t
        where t.runner_id = $1
        order by (t.status::text not in ('cancelled', 'expired')) desc, t.created_at desc
        limit 1
      $q$ into v_sub using _runner_id;
    exception when others then
      v_sub := null;
    end;
  end if;

  if v_sub is not null then
    v_has_sub    := true;
    v_raw        := nullif(v_sub ->> 'status', '');
    v_period_end := nullif(v_sub ->> 'current_period_end', '')::timestamptz;
    v_cancel_end := coalesce((v_sub ->> 'cancel_at_period_end')::boolean, false);

    v_status := case
      when v_raw is null then 'none'
      when v_raw in ('active', 'trialing') and v_period_end is not null and v_period_end < now() then
        case when v_cancel_end then 'cancelled'
             when v_period_end + make_interval(days => v_grace) < now() then 'expired'
             else 'past_due' end
      when v_raw = 'past_due' and v_period_end is not null
           and v_period_end + make_interval(days => v_grace) < now() then 'expired'
      else v_raw
    end;
  end if;

  -- the plan, whether held or forced ----------------------------------------
  v_plan_id := coalesce(v_ovr_plan, nullif(v_sub ->> 'plan_id', '')::uuid);

  if v_plan_id is not null then
    select to_jsonb(p) into v_plan from public.subscription_plans p where p.id = v_plan_id;
    if v_plan is not null then
      v_plan_code := nullif(v_plan ->> 'code', '');
      v_plan_pct  := nullif(v_plan ->> 'commission_pct', '')::numeric;
      -- `commission_max_kobo` arrives with 000004. Reading it out of to_jsonb
      -- means "the column is not there yet" and "the plan has no cap" are the
      -- same null, and both fall through to the platform cap below.
      v_plan_cap  := nullif(v_plan ->> 'commission_max_kobo', '')::bigint;
    end if;
  end if;

  v_plan_live := v_plan_pct is not null
                 and (v_ovr_plan is not null or v_status in ('trialing', 'active', 'past_due'));

  v_mode := coalesce(v_ovr_mode, case when v_has_sub then 'subscription' end, v_def_mode);

  -- the ladder ---------------------------------------------------------------
  if coalesce(v_ovr_mode = 'exempt', false) or coalesce(v_r.commission_exempt, false) then
    v_src := 'exempt';   v_pct := 0;            v_cap := null;
    v_mode := 'exempt';
  elsif v_ovr_pct is not null then
    v_src := 'override'; v_pct := v_ovr_pct;    v_cap := coalesce(v_ovr_cap, v_def_cap);
  elsif v_plan_live then
    v_src := 'plan';     v_pct := v_plan_pct;   v_cap := coalesce(v_plan_cap, v_def_cap);
  elsif v_r.commission_pct is not null then
    v_src := 'override'; v_pct := v_r.commission_pct;
    v_cap := coalesce(v_r.commission_max_kobo, v_def_cap);
  else
    v_src := 'default';  v_pct := v_def_pct;    v_cap := v_def_cap;
  end if;

  v_pct := least(greatest(coalesce(v_pct, 0), 0), 100);
  if v_cap is not null and v_cap < 0 then
    v_cap := null;
  end if;

  return query
  select
    _runner_id,
    v_mode,
    v_pct,
    v_cap,
    v_src,
    -- The plan is reported only when it is the plan that SET the rate. Obiora
    -- writes this straight into the ledger note and the `commission.charged`
    -- audit row; naming a plan that did not set the rate would be a lie in an
    -- audit trail.
    case when v_src = 'plan' then v_plan_id   end,
    case when v_src = 'plan' then v_plan_code end,
    coalesce(v_ovr_note, v_r.commission_note);
end;
$fn$;

comment on function public.runner_commission_resolve(uuid) is
  'Contract §4. The single source of truth for what commission rate a rider pays: exempt -> override % -> active plan -> per-rider % -> pricing.runner_commission_pct, with the cap resolved alongside it. Reads Amaka''s runner_billing_overrides / runner_subscriptions through to_regclass, so it is correct before and after 20260911000004. plan_id/plan_code are non-null only when the plan is what set the rate. Codes: forbidden (a rate is readable by its own rider and by admins). Returns no rows for a user who is not a runner.';

-- ----------------------------------------------------------------------------
-- 5. runner__commission_on — resolver + arithmetic, in one answer
-- ----------------------------------------------------------------------------
-- Internal (contract §7). The seam and every disclosure go through this, so
-- the number on the offer card and the number deducted at settlement cannot
-- drift apart -- they are the same function call with the same fee.

create or replace function public.runner__commission_on(_runner_id uuid, _fee_kobo bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_r        record;
  v_fee      bigint := greatest(coalesce(_fee_kobo, 0), 0);
  v_amount   bigint := 0;
  v_uncapped bigint := 0;
begin
  if _runner_id is null then
    return jsonb_build_object(
      'commission_kobo', 0, 'rate_pct', 0, 'cap_kobo', null,
      'source', 'none', 'plan_code', null, 'plan_id', null, 'mode', null,
      'fee_kobo', v_fee, 'net_kobo', v_fee,
      'uncapped_kobo', 0, 'capped', false, 'show_commission', false,
      'override_note', null);
  end if;

  select * into v_r from public.runner_commission_resolve(_runner_id);

  if not found then
    return jsonb_build_object(
      'commission_kobo', 0, 'rate_pct', 0, 'cap_kobo', null,
      'source', 'none', 'plan_code', null, 'plan_id', null, 'mode', null,
      'fee_kobo', v_fee, 'net_kobo', v_fee,
      'uncapped_kobo', 0, 'capped', false, 'show_commission', false,
      'override_note', null);
  end if;

  -- What the percentage alone would have taken, for "the cap saved you ₦700".
  v_uncapped := round(v_fee::numeric * v_r.rate_pct / 100.0)::bigint;
  v_amount   := public.runner__commission_amount(v_fee, v_r.rate_pct, v_r.cap_kobo);

  return jsonb_build_object(
    'commission_kobo',  v_amount,
    'rate_pct',         v_r.rate_pct,
    'cap_kobo',         v_r.cap_kobo,
    'source',           v_r.source,
    'plan_code',        v_r.plan_code,
    'plan_id',          v_r.plan_id,
    'mode',             v_r.mode,
    'fee_kobo',         v_fee,
    'net_kobo',         v_fee - v_amount,
    'uncapped_kobo',    v_uncapped,
    'capped',           v_r.cap_kobo is not null and v_uncapped > v_amount,
    -- The whole of "zero is invisible" is this one boolean. Nothing renders a
    -- rate, a badge or a line when it is false.
    'show_commission',  v_amount > 0,
    'override_note',    v_r.override_note
  );
end;
$fn$;

comment on function public.runner__commission_on(uuid, bigint) is
  'Internal. The resolved rate applied to a fee: { commission_kobo, rate_pct, cap_kobo, source, plan_code, plan_id, mode, fee_kobo, net_kobo, uncapped_kobo, capped, show_commission, override_note }. The one call behind both seam 2 and every rider-facing disclosure, so the offer card and the settlement cannot disagree.';

-- ----------------------------------------------------------------------------
-- 6. Seam 2 — settle__runner_commission (contract §3)
-- ----------------------------------------------------------------------------
-- Replaces Obiora's zero-returning stub. Same signature, same five-key return
-- shape, still `stable`: the seam computes, it does not write. The ledger row
-- and the `commission.charged` audit row are Obiora's, written by
-- `runner_confirm_delivery` from this answer, and both are already gated on a
-- non-zero commission.
--
-- `_order_id` is deliberately unused, and that is the structural guarantee
-- behind "commission is never taken from a tip": this function is handed the
-- rider's fee and is given no way to reach `orders.tip_kobo` from it. Anybody
-- who later adds a lookup here to "improve" the answer is removing that
-- guarantee -- don't.
--
-- Obiora clamps the answer to [0, runner_fee] at the call site before crediting
-- anything. `runner__commission_amount` clamps to the same interval already, so
-- the two agree; the clamp there is his defence against a seam, not a licence
-- for this one to be loose.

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
declare
  v jsonb;
begin
  v := public.runner__commission_on(_runner_id, _runner_fee_kobo);

  return jsonb_build_object(
    'commission_kobo', coalesce((v ->> 'commission_kobo')::bigint, 0),
    'rate_pct',        coalesce((v ->> 'rate_pct')::numeric, 0),
    'cap_kobo',        nullif(v ->> 'cap_kobo', '')::bigint,
    'source',          coalesce(v ->> 'source', 'none'),
    'plan_code',       v ->> 'plan_code'
  );
end;
$fn$;

comment on function public.settle__runner_commission(uuid, uuid, bigint) is
  'Seam 2 (Chidi). What Errand keeps from this rider''s fee on this trip: { commission_kobo, rate_pct, cap_kobo, source, plan_code }. Resolves the rate through runner_commission_resolve and nothing else, rounds once and applies the cap. _order_id is unused on purpose -- the seam is handed the fee and cannot reach the tip.';

-- ----------------------------------------------------------------------------
-- 7. The disclosure (pre-mortem 5.6) — before the rider accepts
-- ----------------------------------------------------------------------------
-- "Fee ₦900 · Errand 10% −₦90 · You ₦810", on the offer card, before
-- acceptance. The fee comes from seam 1, exactly as settlement will resolve it,
-- so the figure on the card is the figure that gets paid.
--
-- `security definer` so it can call `settle__resolve_runner_fee` and
-- `runner__commission_on`, both of which are internal; granted to
-- `authenticated` so the two rider views can use it (a Postgres view does not
-- launder function EXECUTE -- see 08-FINDINGS). Guarded self-or-admin inside,
-- so being granted to `authenticated` gives a rider their own numbers and
-- nobody else's.

create or replace function public.runner_trip_earnings(_order_id uuid, _runner_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_o      public.orders%rowtype;
  v_uid    uuid := auth.uid();
  v_role   text;
  v_runner uuid;
  v_fee    bigint;
  v_tip    bigint;
  v        jsonb;
begin
  if _order_id is null then
    return null;
  end if;

  select * into v_o from public.orders o where o.id = _order_id;
  if not found then
    return null;
  end if;

  v_runner := coalesce(_runner_id, v_o.runner_id, v_uid);
  if v_runner is null then
    return null;
  end if;

  begin
    v_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_role := '';
  end;

  if not (v_uid is null
          or v_role = 'service_role'
          or v_uid = v_runner
          or public.has_role(v_uid, 'admin')) then
    raise exception 'forbidden' using errcode = '42501',
      detail = 'A trip''s earnings breakdown belongs to the rider carrying it.';
  end if;

  -- Seam 1, not a private copy of its arithmetic. If Obiora ever changes what
  -- a rider is paid, the offer card changes with it in the same commit.
  v_fee := greatest(coalesce(public.settle__resolve_runner_fee(_order_id), 0), 0);
  v_tip := greatest(coalesce(v_o.tip_kobo, 0), 0);

  v := public.runner__commission_on(v_runner, v_fee);

  return v
    || jsonb_build_object(
         'order_id',     _order_id,
         'ref',          v_o.ref,
         'runner_id',    v_runner,
         'tip_kobo',     v_tip,
         'net_fee_kobo', (v ->> 'net_kobo')::bigint,
         -- What actually lands in the wallet: the net fee plus the whole tip.
         -- 100% of every tip reaches the rider, always (contract §4.4).
         'payout_kobo',  (v ->> 'net_kobo')::bigint + v_tip
       );
end;
$fn$;

comment on function public.runner_trip_earnings(uuid, uuid) is
  'What this trip actually pays this rider, before they accept it: fee (seam 1), commission, net fee, tip and payout, plus rate_pct / cap_kobo / capped / source / plan_code and show_commission. show_commission is false when the deduction is zero -- render nothing at all in that case, not a 0% badge. Readable by the rider it concerns, by admins and by the service role.';

-- A hypothetical fee, for the surfaces that have no order in hand: an earnings
-- estimator, a plan comparison, "what would I keep on a ₦1,200 run". Resolves
-- the caller itself (contract §7) and never takes a runner id from a client.
create or replace function public.runner_commission_preview(_fee_kobo bigint, _tip_kobo bigint default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_id  uuid := public.runner__resolve();
  v_tip bigint := greatest(coalesce(_tip_kobo, 0), 0);
  v     jsonb;
begin
  v := public.runner__commission_on(v_id, _fee_kobo);
  return v
    || jsonb_build_object(
         'runner_id',    v_id,
         'tip_kobo',     v_tip,
         'net_fee_kobo', (v ->> 'net_kobo')::bigint,
         'payout_kobo',  (v ->> 'net_kobo')::bigint + v_tip
       );
end;
$fn$;

comment on function public.runner_commission_preview(bigint, bigint) is
  'The commission line for a hypothetical fee, for the calling rider. Same shape as runner_trip_earnings without order_id/ref. Codes: no_runner.';

-- ----------------------------------------------------------------------------
-- 8. The two rider views carry the line
-- ----------------------------------------------------------------------------
-- Both views are recreated from their 20260909000001 definitions with the
-- disclosure columns APPENDED -- no existing column is renamed, retyped or
-- reordered, so `select *` in the runner PWA keeps working and picks the new
-- fields up for free.
--
-- `earnings_kobo` is left exactly as it was (delivery fee + tip, the gross).
-- It is not this migration's to redefine, and quietly changing what an existing
-- column means is how two surfaces end up showing different money. KELECHI:
-- render `payout_kobo`, not `earnings_kobo`. Raised in 07-REQUESTS.md.
--
-- The disclosure is on the ACTIVE DELIVERY view as well as the offer view. The
-- task only asked for the offer card, but a card that says ₦900 followed by a
-- wallet row that says "₦900 less ₦90 commission" is the arithmetic-discovery
-- problem pre-mortem 5.6 exists to prevent, just twenty minutes later. Logged
-- in 08-FINDINGS.

create or replace view public.runner_pending_offers
with (security_invoker = true) as
  select
    f.id,
    f.order_id,
    f.runner_id,
    f.status,
    f.offered_at,
    f.expires_at,
    greatest(0, extract(epoch from (f.expires_at - now())))::int as seconds_left,
    f.distance_meters                             as offer_distance_meters,
    f.attempt_number,
    f.radius_km,
    b.ref                                         as order_ref,
    b.type                                        as order_type,
    b.status                                      as order_status,
    b.vendor_id,
    b.pickup_name,
    b.pickup_address,
    b.pickup_lat,
    b.pickup_lng,
    b.dropoff_label,
    b.dropoff_address,
    b.dropoff_lat,
    b.dropoff_lng,
    b.village_name,
    b.items_count,
    b.units_count,
    b.items_summary,
    b.distance_meters                             as trip_distance_meters,
    b.delivery_fee_kobo,
    b.tip_kobo,
    b.earnings_kobo,
    b.notes_for_runner,
    b.placed_at,
    b.ready_at,
    -- appended: the commission line, before acceptance
    d.runner_fee_kobo,
    d.commission_kobo,
    d.net_fee_kobo,
    d.payout_kobo,
    d.commission_rate_pct,
    d.commission_cap_kobo,
    d.commission_capped,
    d.commission_source,
    d.commission_plan_code,
    d.show_commission
  from public.runner_offers f
  left join lateral public.runner_order_brief(f.order_id) b on true
  left join lateral (
    select
      (t.j ->> 'fee_kobo')::bigint            as runner_fee_kobo,
      (t.j ->> 'commission_kobo')::bigint     as commission_kobo,
      (t.j ->> 'net_fee_kobo')::bigint        as net_fee_kobo,
      (t.j ->> 'payout_kobo')::bigint         as payout_kobo,
      (t.j ->> 'rate_pct')::numeric           as commission_rate_pct,
      nullif(t.j ->> 'cap_kobo', '')::bigint  as commission_cap_kobo,
      (t.j ->> 'capped')::boolean             as commission_capped,
      t.j ->> 'source'                        as commission_source,
      t.j ->> 'plan_code'                     as commission_plan_code,
      coalesce((t.j ->> 'show_commission')::boolean, false) as show_commission
    from public.runner_trip_earnings(f.order_id, f.runner_id) as t(j)
  ) d on true
  where f.status = 'pending'
    and f.expires_at > now()
    and (f.runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

comment on view public.runner_pending_offers is
  'Live offers the caller may still answer, newest first by expiry. seconds_left is server-side truth; the countdown ring should re-sync to it rather than drift on the client. runner_fee_kobo / commission_kobo / net_fee_kobo / payout_kobo are the disclosure (pre-mortem 5.6) and must be on the card BEFORE the rider accepts; show_commission is false when there is no deduction, and the card must then show no commission line and no rate at all. payout_kobo, not earnings_kobo, is what the rider will actually receive.';

revoke all on public.runner_pending_offers from anon;
grant select on public.runner_pending_offers to authenticated, service_role;

create or replace view public.runner_active_delivery
with (security_invoker = true) as
  select
    o.id                                          as order_id,
    o.runner_id,
    b.ref,
    b.type                                        as order_type,
    o.status,
    case
      when o.status = 'runner_accepted'           then 'to_pickup'
      else 'to_dropoff'
    end                                           as step,
    b.vendor_id,
    b.vendor_name,
    b.vendor_phone,
    b.pickup_name,
    b.pickup_address,
    b.pickup_lat,
    b.pickup_lng,
    b.customer_id,
    b.customer_name,
    b.customer_phone,
    b.dropoff_label,
    b.dropoff_address,
    b.dropoff_lat,
    b.dropoff_lng,
    b.village_name,
    b.items_count,
    b.units_count,
    b.items_summary,
    b.distance_meters,
    b.delivery_fee_kobo,
    b.tip_kobo,
    b.earnings_kobo,
    b.total_kobo,
    b.notes_for_runner,
    b.requires_otp,
    o.eta_minutes,
    b.placed_at,
    b.ready_at,
    b.accepted_at,
    b.picked_up_at,
    greatest(0, extract(epoch from (now() - coalesce(o.accepted_at, o.placed_at))))::int as elapsed_seconds,
    -- appended: the same commission line the offer card showed, unchanged
    d.runner_fee_kobo,
    d.commission_kobo,
    d.net_fee_kobo,
    d.payout_kobo,
    d.commission_rate_pct,
    d.commission_cap_kobo,
    d.commission_capped,
    d.commission_source,
    d.commission_plan_code,
    d.show_commission
  from public.orders o
  left join lateral public.runner_order_brief(o.id) b on true
  left join lateral (
    select
      (t.j ->> 'fee_kobo')::bigint            as runner_fee_kobo,
      (t.j ->> 'commission_kobo')::bigint     as commission_kobo,
      (t.j ->> 'net_fee_kobo')::bigint        as net_fee_kobo,
      (t.j ->> 'payout_kobo')::bigint         as payout_kobo,
      (t.j ->> 'rate_pct')::numeric           as commission_rate_pct,
      nullif(t.j ->> 'cap_kobo', '')::bigint  as commission_cap_kobo,
      (t.j ->> 'capped')::boolean             as commission_capped,
      t.j ->> 'source'                        as commission_source,
      t.j ->> 'plan_code'                     as commission_plan_code,
      coalesce((t.j ->> 'show_commission')::boolean, false) as show_commission
    from public.runner_trip_earnings(o.id, o.runner_id) as t(j)
  ) d on true
  where o.status in ('runner_accepted', 'picked_up', 'en_route')
    and o.runner_id is not null
    and (o.runner_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

comment on view public.runner_active_delivery is
  'The live order for the caller, if any. step is to_pickup (ride to the stall, then confirm the pickup code) or to_dropoff (ride to the customer, then confirm the OTP + photo). pickup_code and the OTP hash are deliberately absent — the rider types those in. The commission columns are the same figures the offer card showed before acceptance, so the number never changes under the rider; payout_kobo is what reaches the wallet.';

revoke all on public.runner_active_delivery from anon;
grant select on public.runner_active_delivery to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 9. Grants (contract §7)
-- ----------------------------------------------------------------------------
-- The `runner\_%` grant loop in 20260909000001 ran once, at that migration's
-- time, and does not reach anything created here. Every function below is
-- granted explicitly.
--
-- Double underscore means not for clients. `runner_commission_resolve` is a
-- single underscore and IS granted to `authenticated`, exactly as
-- `vendor_billing_resolve` is: it is a resolver with a self-or-admin guard
-- inside, not an RPC that acts, and Amaka's read model and Uche's admin pages
-- both need it.

revoke all on function public.runner__commission_amount(bigint, numeric, bigint) from public, anon, authenticated;
revoke all on function public.runner__commission_on(uuid, bigint)                 from public, anon, authenticated;
revoke all on function public.settle__runner_commission(uuid, uuid, bigint)        from public, anon, authenticated;
revoke all on function public.runner_commission_resolve(uuid)                      from public, anon;
revoke all on function public.runner_trip_earnings(uuid, uuid)                     from public, anon;
revoke all on function public.runner_commission_preview(bigint, bigint)            from public, anon;

grant execute on function public.runner__commission_amount(bigint, numeric, bigint) to service_role;
grant execute on function public.runner__commission_on(uuid, bigint)                to service_role;
grant execute on function public.settle__runner_commission(uuid, uuid, bigint)      to service_role;
grant execute on function public.runner_commission_resolve(uuid)                    to authenticated, service_role;
grant execute on function public.runner_trip_earnings(uuid, uuid)                   to authenticated, service_role;
grant execute on function public.runner_commission_preview(bigint, bigint)          to authenticated, service_role;
