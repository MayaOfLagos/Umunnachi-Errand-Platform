-- Settlement charges the rate the stall's billing page shows.
-- ============================================================================
-- Fix-first build, F6 (vendor plan `docs/glovo-lessons/02-vendor-onboarding-plan.md`),
-- which is four-sides Q17 as well; the contract picks F6's approach and says why.
--
-- Delivery settlement has resolved the vendor's rate inline since
-- `20260911000001`:
--
--   v_commission := coalesce(v_vendor.commission_pct,
--                            'pricing.vendor_commission_pct', 10.0);
--
-- The cascade we actually sell -- exempt, then a custom override, then the
-- subscription plan, then the vendor's own rate, then the platform default --
-- lives in `vendor_billing_resolve` and settlement has never called it. So a
-- stall paying 15,000 naira a month for Pro is charged the 10% default anyway,
-- and an ops person who sets a stall to `exempt` by hand has changed nothing
-- about the money while the stall's own screen says "No commission — exempt".
--
-- Live on 2026-09-16: pro active — Chef Obinna's Grill, Mama Ngozi Kitchen;
-- pro trialing — Oyeagu Provisions; starter active — Iya Basira Amala, Mama
-- Chika's Store, Uche Suya Spot; exempt — Eke Market Fresh; custom 6% — Nkwo
-- Farm Produce. Eight stalls whose billing page and whose settlement disagree.
--
-- WHY NOT JUST CALL `vendor_billing_resolve`
--
-- Its final predicate is
--
--   (auth.jwt() ->> 'role') is distinct from 'anon'
--   and (auth.uid() is null or v.owner_id = auth.uid() or has_role(auth.uid(),'admin'))
--
-- and settlement runs as the RUNNER: `runner_confirm_delivery` is the caller and
-- `auth.uid()` is the rider's. The resolver would return ZERO ROWS, `fee_pct`
-- would come back null, and a naive coalesce-to-zero would hand every stall in
-- Umunnachi a 0% rate with a perfectly balanced settlement check and no error
-- anywhere. A test run as an admin would pass while the bug was live. So the
-- CASE moves into an internal with no auth predicate, `vendor_billing_resolve`
-- reads it, and the two can never drift.
--
-- BACK-PAY: NONE (supervisor decision, `00-BRIEF.md` decision 2, repeated in
-- `docs/money-build/07-REQUESTS.md`). Every subscription and every order on this
-- project is demo seed data and Paystack has only ever run in test mode, so no
-- real stall has been overcharged. Settlement charges the resolved rate from
-- this migration forward and nothing is recomputed.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The cascade, with no auth predicate
-- ----------------------------------------------------------------------------
-- The CTEs and the two CASE expressions are `vendor_billing_resolve`'s, moved
-- and not rewritten. One row for a vendor that exists, no rows for one that does
-- not -- the same shape the resolver's `from v` gives it.

create or replace function public.vendor__fee_pct(_vendor_id uuid)
returns table (fee_pct numeric, fee_source text)
language sql
stable
security definer
set search_path = public
as $fn$
  with cfg as (
    select
      public.billing__setting_text('billing.default_mode', 'platform_pct')                        as default_mode,
      coalesce(public.billing__setting_text('billing.grace_days', '3')::int, 3)                    as grace_days,
      coalesce(public.billing__setting_text('pricing.vendor_commission_pct', '10')::numeric, 10)   as platform_pct
  ),
  v as (
    select x.id, x.owner_id, x.commission_pct from public.vendors x where x.id = _vendor_id
  ),
  o as (
    select * from public.vendor_billing_overrides b where b.vendor_id = _vendor_id
  ),
  s as (
    select * from public.vendor_subscriptions t
    where t.vendor_id = _vendor_id
    order by (t.status not in ('cancelled', 'expired')) desc, t.created_at desc
    limit 1
  ),
  eff as (
    select
      s.id, s.plan_id,
      case
        when s.id is null then 'none'
        when s.status in ('active', 'trialing') and s.current_period_end < now() then
          case when s.cancel_at_period_end then 'cancelled'
               when s.current_period_end + make_interval(days => cfg.grace_days) < now() then 'expired'
               else 'past_due' end
        when s.status = 'past_due' and s.current_period_end + make_interval(days => cfg.grace_days) < now() then 'expired'
        else s.status::text
      end as status
    from cfg left join s on true
  ),
  m as (
    select
      coalesce(o.mode, case when eff.id is not null then 'subscription' end, cfg.default_mode) as mode,
      coalesce(o.plan_id, eff.plan_id)   as plan_id
    from cfg, eff left join o on true
  )
  select
    case
      when o.mode = 'exempt'                                                   then 0
      when o.mode = 'custom_pct' and o.custom_fee_pct is not null              then o.custom_fee_pct
      when m.mode = 'subscription' and p.commission_pct is not null
           and eff.status in ('trialing', 'active', 'past_due')                then p.commission_pct
      when v.commission_pct is not null                                        then v.commission_pct
      else cfg.platform_pct
    end,
    case
      when o.mode = 'exempt'                                                   then 'exempt'
      when o.mode = 'custom_pct' and o.custom_fee_pct is not null              then 'override'
      when m.mode = 'subscription' and p.commission_pct is not null
           and eff.status in ('trialing', 'active', 'past_due')                then 'plan'
      when v.commission_pct is not null                                        then 'vendor'
      else 'platform'
    end
  from v
  cross join cfg
  cross join eff
  cross join m
  left join o on true
  left join public.subscription_plans p on p.id = m.plan_id;
$fn$;

comment on function public.vendor__fee_pct(uuid) is
  'The vendor commission cascade -- exempt, custom override, subscription plan, the stall''s own rate, the platform default -- with NO auth predicate, so settlement can read it while running as the runner (fix-first F6). vendor_billing_resolve reads this function for its own fee_pct and fee_source, so the rate a stall is shown and the rate it is charged cannot drift. Internal: execute is revoked from public, anon and authenticated; the public, owner-and-admin-gated reader is vendor_billing_resolve.';

revoke all on function public.vendor__fee_pct(uuid) from public, anon, authenticated;
grant execute on function public.vendor__fee_pct(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 2. The public resolver reads the internal
-- ----------------------------------------------------------------------------
-- Identical signature, identical columns, identical auth predicate. The only
-- change is that `fee_pct` and `fee_source` now come from `vendor__fee_pct`
-- instead of being a second copy of the same CASE.

create or replace function public.vendor_billing_resolve(_vendor_id uuid)
returns table (
  vendor_id uuid, mode text, default_mode text, override_mode text, override_fee_pct numeric,
  override_plan_id uuid, override_note text, override_set_by uuid, override_set_at timestamptz,
  plan_id uuid, plan_code text, plan_name text, plan_price_kobo bigint, plan_interval text,
  plan_features text[], plan_commission_pct numeric, subscription_id uuid, raw_status text,
  status text, current_period_start timestamptz, current_period_end timestamptz,
  cancel_at_period_end boolean, subscription_source text, grace_days integer,
  grace_ends_at timestamptz, in_grace boolean, lapsed boolean, exempt boolean,
  subscription_required boolean, fee_pct numeric, fee_source text, days_left integer
)
language sql
stable
security definer
set search_path = public
as $fn$
  with cfg as (
    select
      public.billing__setting_text('billing.default_mode', 'platform_pct')                       as default_mode,
      coalesce(public.billing__setting_text('billing.grace_days', '3')::int, 3)                  as grace_days,
      coalesce(public.billing__setting_text('billing.subscription_required', 'false')::boolean, false) as subscription_required,
      coalesce(public.billing__setting_text('pricing.vendor_commission_pct', '10')::numeric, 10)  as platform_pct
  ),
  v as (
    select x.id, x.owner_id, x.commission_pct from public.vendors x where x.id = _vendor_id
  ),
  o as (
    select * from public.vendor_billing_overrides b where b.vendor_id = _vendor_id
  ),
  s as (
    select * from public.vendor_subscriptions t
    where t.vendor_id = _vendor_id
    order by (t.status not in ('cancelled', 'expired')) desc, t.created_at desc
    limit 1
  ),
  eff as (
    select
      s.id, s.plan_id, s.status::text as raw_status, s.current_period_start, s.current_period_end, s.cancel_at_period_end, s.source,
      case
        when s.id is null then 'none'
        when s.status in ('active', 'trialing') and s.current_period_end < now() then
          case when s.cancel_at_period_end then 'cancelled'
               when s.current_period_end + make_interval(days => cfg.grace_days) < now() then 'expired'
               else 'past_due' end
        when s.status = 'past_due' and s.current_period_end + make_interval(days => cfg.grace_days) < now() then 'expired'
        else s.status::text
      end as status
    from cfg left join s on true
  ),
  m as (
    select
      coalesce(o.mode, case when eff.id is not null then 'subscription' end, cfg.default_mode) as mode,
      coalesce(o.plan_id, eff.plan_id)   as plan_id
    from cfg, eff left join o on true
  )
  select
    v.id,
    m.mode,
    cfg.default_mode,
    o.mode,
    o.custom_fee_pct,
    o.plan_id,
    o.note,
    o.set_by,
    o.set_at,
    p.id,
    p.code,
    p.name,
    p.price_kobo,
    p.interval,
    p.features,
    p.commission_pct,
    eff.id,
    eff.raw_status,
    eff.status,
    eff.current_period_start,
    eff.current_period_end,
    eff.cancel_at_period_end,
    eff.source,
    cfg.grace_days,
    case when eff.current_period_end is not null then eff.current_period_end + make_interval(days => cfg.grace_days) end,
    (eff.status = 'past_due'),
    (m.mode = 'subscription' and (eff.status in ('suspended', 'cancelled', 'expired') or (eff.status = 'none' and cfg.subscription_required))),
    coalesce(o.mode = 'exempt', false),
    cfg.subscription_required,
    -- F6: one definition of the rate, shared with settlement.
    f.fee_pct,
    f.fee_source,
    case when eff.current_period_end is not null then greatest(0, ceil(extract(epoch from (eff.current_period_end - now())) / 86400.0))::int end
  from v
  cross join cfg
  cross join eff
  cross join m
  cross join public.vendor__fee_pct(_vendor_id) f
  left join o on true
  left join public.subscription_plans p on p.id = m.plan_id
  where (auth.jwt() ->> 'role') is distinct from 'anon'
    and (auth.uid() is null or v.owner_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
$fn$;

comment on function public.vendor_billing_resolve(uuid) is
  'The stall''s live billing state: mode, override, plan, effective subscription status, grace, and the effective commission. `fee_pct` and `fee_source` are read from the internal vendor__fee_pct (fix-first F6), which is the same function delivery settlement charges from, so the rate this page shows and the rate the stall is charged are one value. Readable by the stall''s owner, an admin, or an internal context with no JWT.';

-- ----------------------------------------------------------------------------
-- 3. The settlement seam
-- ----------------------------------------------------------------------------
-- Shaped like `settle__runner_commission`: it answers with the money and the
-- provenance and writes nothing.
--
-- Two clamps and one rounding, both because the inputs are admin-written:
-- `custom_fee_pct` has no check constraint, so the rate is clamped to [0, 100]
-- and the commission to [0, subtotal]; and the round happens here, once, at the
-- point the amount is decided, so `runner_confirm_delivery` only subtracts.
--
-- The fallback is the ladder settlement used before F6 -- the stall's own
-- `commission_pct`, then `pricing.vendor_commission_pct`, then 10 -- and never
-- zero, and never a rate higher than the one it was asked for. A resolver that
-- throws must not block a delivery over a billing question (four-sides Q17), so
-- the one exception handler falls back to that ladder and says so in `source`.

create or replace function public.settle__vendor_commission(
  _order_id      uuid,
  _vendor_id     uuid,
  _subtotal_kobo bigint
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_sub    bigint  := greatest(0::bigint, coalesce(_subtotal_kobo, 0));
  v_ladder numeric;
  v_rate   numeric;
  v_source text;
  v_comm   bigint;
begin
  select coalesce(x.commission_pct,
                  (select (s.value #>> '{}')::numeric from public.admin_settings s
                    where s.key = 'pricing.vendor_commission_pct'),
                  10.0)
    into v_ladder
  from public.vendors x where x.id = _vendor_id;
  v_ladder := coalesce(v_ladder, 10.0);

  begin
    select f.fee_pct, f.fee_source into v_rate, v_source
    from public.vendor__fee_pct(_vendor_id) f;
  exception when others then
    v_rate := null; v_source := null;
  end;

  -- A missing rate is a missing ROW, not a zero: `exempt` really does resolve to
  -- 0 and must be honoured as 0. Only null falls back.
  if v_rate is null then
    v_rate   := v_ladder;
    v_source := 'fallback';
  end if;

  v_rate := greatest(0::numeric, least(100::numeric, v_rate));
  v_comm := round(v_sub * v_rate / 100.0)::bigint;
  v_comm := greatest(0::bigint, least(v_sub, v_comm));

  return jsonb_build_object(
    'commission_kobo', v_comm,
    'vendor_net_kobo', v_sub - v_comm,
    'rate_pct',        v_rate,
    'source',          coalesce(v_source, 'platform'),
    'subtotal_kobo',   v_sub
  );
end;
$fn$;

comment on function public.settle__vendor_commission(uuid, uuid, bigint) is
  'Settlement seam (fix-first F6). Answers what Errand keeps from one order''s subtotal and where the rate came from, using vendor__fee_pct -- the same cascade the stall''s billing page shows. Rate clamped to [0,100] and commission to [0, subtotal] because custom_fee_pct is admin-written; rounded once, here. A missing rate falls back to the stall''s own commission_pct, then pricing.vendor_commission_pct, then 10 -- never to zero, and never upward. Writes nothing.';

revoke all on function public.settle__vendor_commission(uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function public.settle__vendor_commission(uuid, uuid, bigint) to service_role;

-- ----------------------------------------------------------------------------
-- 4. Six insertions into runner_confirm_delivery
-- ----------------------------------------------------------------------------
-- Extract with `pg_get_functiondef`, assert every anchor occurs exactly once,
-- replace, assert the result. The function is 260 lines of money and is never
-- retyped by hand. Substring counting rather than `regexp_matches`, because
-- these anchors are full of regex metacharacters.

do $mig$
declare
  v_src text;
  v_new text;
  a1 constant text := '  v_comm_row     jsonb;';
  a2 constant text := '  v_net_fee := v_fee - v_comm;';
  a3 constant text := '''commission_kobo'', v_comm, ''payment_mode'', v_mode));';
  -- Built by concatenation rather than written as a multi-line literal: this
  -- repo checks out with CRLF on Windows, and `pg_get_functiondef` returns LF.
  a4 constant text :=
    '    v_commission := coalesce(v_vendor.commission_pct,' || E'\n' ||
    '                             (select (s.value #>> ''{}'')::numeric from public.admin_settings s where s.key = ''pricing.vendor_commission_pct''),' || E'\n' ||
    '                             10.0);' || E'\n' ||
    '    v_vendor_net  := round(coalesce(v_order.subtotal_kobo, 0) * (1 - v_commission / 100.0));' || E'\n' ||
    '    v_vendor_take := coalesce(v_order.subtotal_kobo, 0) - v_vendor_net;';
  a5 constant text := '''% commission)'',';
  a6 constant text := '''Vendor commission on '' || v_order.ref,';

  function_count int;
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_confirm_delivery';

  if v_src is null then raise exception 'runner_confirm_delivery not found'; end if;

  if v_src like '%settle__vendor_commission%' then
    raise exception 'runner_confirm_delivery already calls settle__vendor_commission';
  end if;
  if v_src not like '%settle__deferred_refunds%' then
    raise exception 'runner_confirm_delivery is missing F4''s settle__deferred_refunds call; 20260915000020 has not been applied or has been reverted';
  end if;

  foreach v_new in array array[a1, a2, a3, a4, a5, a6] loop
    function_count := (length(v_src) - length(replace(v_src, v_new, ''))) / length(v_new);
    if function_count <> 1 then
      raise exception 'runner_confirm_delivery anchor occurs % time(s), expected exactly 1: %', function_count, left(v_new, 60);
    end if;
  end loop;

  v_new := v_src;

  -- (1) two more locals
  v_new := replace(v_new, a1,
    a1 || E'\n' ||
    '  v_fee_row      jsonb;         -- F6: the vendor rate seam''s answer' || E'\n' ||
    '  v_fee_source   text := ''platform'';');

  -- (2) resolve the stall's rate before the `delivered` event, so the event can
  --     carry it. The seam writes nothing, so its position is free.
  v_new := replace(v_new, a2,
    a2 || E'\n' ||
    E'\n' ||
    '  -- F6 -- the rate the stall''s billing page shows, resolved through' || E'\n' ||
    '  -- vendor__fee_pct rather than the bare `vendors.commission_pct` ladder.' || E'\n' ||
    '  -- Resolved here, above the `delivered` event, so the event and the audit' || E'\n' ||
    '  -- record the rate this order settled at and where it came from: "a settled' || E'\n' ||
    '  -- order keeps the rate it settled at" is only auditable if it was written' || E'\n' ||
    '  -- down. The seam is STABLE and writes nothing.' || E'\n' ||
    '  if v_vendor.id is not null then' || E'\n' ||
    '    v_fee_row    := public.settle__vendor_commission(_order_id, v_vendor.id, coalesce(v_order.subtotal_kobo, 0));' || E'\n' ||
    '    v_commission := coalesce((v_fee_row ->> ''rate_pct'')::numeric, 10.0);' || E'\n' ||
    '    v_fee_source := coalesce(v_fee_row ->> ''source'', ''platform'');' || E'\n' ||
    '  end if;');

  -- (3) the delivered event carries fee_pct and fee_source
  v_new := replace(v_new, a3,
    '''commission_kobo'', v_comm, ''payment_mode'', v_mode,' || E'\n' ||
    '                             ''fee_pct'', v_commission, ''fee_source'', v_fee_source));');

  -- (4) the inline ladder becomes a subtraction
  v_new := replace(v_new, a4,
    '    -- F6: resolved above by settle__vendor_commission, which clamped the' || E'\n' ||
    '    -- rate to [0,100] and the commission to [0, subtotal] and rounded once.' || E'\n' ||
    '    v_vendor_take := greatest(0::bigint,' || E'\n' ||
    '                       least(coalesce(v_order.subtotal_kobo, 0),' || E'\n' ||
    '                             coalesce((v_fee_row ->> ''commission_kobo'')::bigint, 0)));' || E'\n' ||
    '    v_vendor_net  := coalesce(v_order.subtotal_kobo, 0) - v_vendor_take;');

  -- (5) the vendor's wallet note says where the rate came from
  v_new := replace(v_new, a5, '''% commission, '' || v_fee_source || '')'',');

  -- (6) so does the ledger note, the way the runner commission's already does
  v_new := replace(v_new, a6,
    '''Vendor commission on '' || v_order.ref' || E'\n' ||
    '        || '' ('' || rtrim(rtrim(to_char(v_commission, ''FM999999990.00''), ''0''), ''.'') || ''%, '' || v_fee_source || '')'',');

  if v_new = v_src then raise exception 'runner_confirm_delivery edit produced no change'; end if;

  execute v_new;

  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'runner_confirm_delivery';

  if v_src not like '%settle__vendor_commission(_order_id, v_vendor.id%'
     or v_src not like '%''fee_pct'', v_commission, ''fee_source'', v_fee_source%'
     or v_src like '%coalesce(v_vendor.commission_pct,%'
     or v_src not like '%settle__deferred_refunds%'
     or (length(v_src) - length(replace(v_src, '  perform public.order_settlement_check(_order_id);', ''))) <> length('  perform public.order_settlement_check(_order_id);')
  then
    raise exception 'runner_confirm_delivery did not come back in the expected shape';
  end if;

  raise notice 'runner_confirm_delivery now settles the vendor commission through settle__vendor_commission';
end $mig$;

-- ----------------------------------------------------------------------------
-- 5. What every stall is charged from here on
-- ----------------------------------------------------------------------------

do $report$
declare
  r record;
begin
  for r in
    select v.name, f.fee_pct, f.fee_source
      from public.vendors v
      cross join lateral public.vendor__fee_pct(v.id) f
     order by f.fee_source, v.name
  loop
    raise notice 'F6 rate: % -> %%% (%)', r.name, r.fee_pct, r.fee_source;
  end loop;
end $report$;
