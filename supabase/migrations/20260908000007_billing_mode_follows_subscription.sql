-- Billing: a vendor who holds a subscription is in subscription mode.
-- ============================================================================
-- mode was override.mode ?? billing.default_mode. With the platform default
-- (platform_pct) a vendor who paid for a plan through billing-checkout would
-- still resolve to platform_pct and get none of the plan's features. Now:
--
--   mode = override.mode
--       ?? 'subscription' when the vendor has ANY subscription row
--          (live or terminal — an expired Pro reads as lapsed, with the way back)
--       ?? billing.default_mode
--
-- Same function signature and return table as 20260908000004, so the views
-- (vendor_billing_state, admin_vendor_billing) and vendor__entitlements are
-- unchanged.
-- ============================================================================

set local search_path = public, extensions;

create or replace function public.vendor_billing_resolve(_vendor_id uuid)
returns table (
  vendor_id            uuid,
  mode                 text,
  default_mode         text,
  override_mode        text,
  override_fee_pct     numeric,
  override_plan_id     uuid,
  override_note        text,
  override_set_by      uuid,
  override_set_at      timestamptz,
  plan_id              uuid,
  plan_code            text,
  plan_name            text,
  plan_price_kobo      bigint,
  plan_interval        text,
  plan_features        text[],
  plan_commission_pct  numeric,
  subscription_id      uuid,
  raw_status           text,
  status               text,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  cancel_at_period_end boolean,
  subscription_source  text,
  grace_days           int,
  grace_ends_at        timestamptz,
  in_grace             boolean,
  lapsed               boolean,
  exempt               boolean,
  subscription_required boolean,
  fee_pct              numeric,
  fee_source           text,
  days_left            int
)
language sql
stable
security definer
set search_path = public
as $$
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
    end,
    case when eff.current_period_end is not null then greatest(0, ceil(extract(epoch from (eff.current_period_end - now())) / 86400.0))::int end
  from v
  cross join cfg
  cross join eff
  cross join m
  left join o on true
  left join public.subscription_plans p on p.id = m.plan_id
  where (auth.jwt() ->> 'role') is distinct from 'anon'
    and (auth.uid() is null or v.owner_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
$$;

revoke all on function public.vendor_billing_resolve(uuid) from public, anon;
grant execute on function public.vendor_billing_resolve(uuid) to authenticated, service_role;
