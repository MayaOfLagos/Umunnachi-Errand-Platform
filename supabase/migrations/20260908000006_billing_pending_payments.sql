-- Vendor build batch 4 support: checkout attempts.
-- ============================================================================
-- billing-checkout records a `pending` subscription_payments row when it
-- initialises a Paystack transaction (so the admin sees attempts and the
-- return/webhook paths can mark failures). billing_apply_payment used to treat
-- ANY existing row for the reference as "already applied"; it now completes a
-- pending/failed row instead and only short-circuits on a paid one.
-- ============================================================================

set local search_path = public, extensions;

create or replace function public.billing_apply_payment(
  _reference   text,
  _vendor_id   uuid,
  _plan_id     uuid,
  _amount_kobo bigint,
  _paid_at     timestamptz default now(),
  _raw         jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_vendor  public.vendors%rowtype;
  v_plan    public.subscription_plans%rowtype;
  v_sub     public.vendor_subscriptions%rowtype;
  v_pay     public.subscription_payments%rowtype;
  v_start   timestamptz;
  v_end     timestamptz;
  v_len     interval;
begin
  if coalesce(_reference, '') = '' then raise exception 'reference_required' using errcode = 'P0001'; end if;
  select * into v_pay from public.subscription_payments where provider_ref = _reference for update;
  if found and v_pay.status = 'paid' then
    return public.vendor__billing_row(v_pay.vendor_id) || jsonb_build_object('applied', false, 'payment_id', v_pay.id);
  end if;

  select * into v_vendor from public.vendors where id = _vendor_id for update;
  if not found then raise exception 'vendor_not_found' using errcode = 'P0001'; end if;
  select * into v_plan from public.subscription_plans where id = _plan_id;
  if not found then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
  if _amount_kobo is null or _amount_kobo < 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;

  v_len := case when v_plan.interval = 'year' then interval '1 year' else interval '1 month' end;

  select * into v_sub from public.vendor_subscriptions s
   where s.vendor_id = _vendor_id and s.status not in ('cancelled', 'expired') for update;

  if found and v_sub.plan_id = _plan_id then
    v_start := case when v_sub.status in ('active', 'trialing', 'past_due') and v_sub.current_period_end > now() then v_sub.current_period_end else now() end;
    v_end   := v_start + v_len;
    update public.vendor_subscriptions
       set status = 'active', current_period_start = v_start, current_period_end = v_end,
           cancel_at_period_end = false, source = 'self'
     where id = v_sub.id;
  elsif found then
    v_start := now(); v_end := v_start + v_len;
    update public.vendor_subscriptions
       set plan_id = _plan_id, status = 'active', current_period_start = v_start, current_period_end = v_end,
           cancel_at_period_end = false, source = 'self'
     where id = v_sub.id;
  else
    v_start := now(); v_end := v_start + v_len;
    insert into public.vendor_subscriptions (vendor_id, plan_id, status, current_period_start, current_period_end, source)
    values (_vendor_id, _plan_id, 'active', v_start, v_end, 'self')
    returning * into v_sub;
  end if;

  insert into public.subscription_payments (subscription_id, vendor_id, plan_id, amount_kobo, provider, provider_ref, status, period_start, period_end, paid_at, raw)
  values (v_sub.id, _vendor_id, _plan_id, _amount_kobo, coalesce(_raw ->> 'provider', 'paystack'), _reference, 'paid', v_start, v_end, coalesce(_paid_at, now()), _raw)
  on conflict (provider_ref) do update
    set subscription_id = excluded.subscription_id,
        plan_id         = excluded.plan_id,
        amount_kobo     = excluded.amount_kobo,
        status          = 'paid',
        period_start    = excluded.period_start,
        period_end      = excluded.period_end,
        paid_at         = excluded.paid_at,
        raw             = coalesce(public.subscription_payments.raw, '{}'::jsonb) || excluded.raw
  returning * into v_pay;

  perform public.vendor__notify(v_vendor.owner_id, 'subscription_paid',
    v_plan.name || ' plan active',
    case when _amount_kobo > 0 then 'Payment received. ' else '' end || 'Your plan runs until ' || to_char(v_end at time zone 'Africa/Lagos', 'DD Mon YYYY') || '.',
    null, jsonb_build_object('payment_id', v_pay.id, 'plan_id', _plan_id, 'amount_kobo', _amount_kobo), _amount_kobo > 0);
  perform public.vendor__audit(_vendor_id, 'subscription.paid', 'subscription', v_sub.id,
                               jsonb_build_object('reference', _reference, 'plan_code', v_plan.code, 'amount_kobo', _amount_kobo, 'period_start', v_start, 'period_end', v_end));

  return public.vendor__billing_row(_vendor_id) || jsonb_build_object('applied', true, 'payment_id', v_pay.id);
end;
$$;

revoke all on function public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.billing_apply_payment(text, uuid, uuid, bigint, timestamptz, jsonb) to service_role;
