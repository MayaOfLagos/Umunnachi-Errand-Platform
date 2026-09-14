-- The rider can see the errand budget, and what they have already recorded.
-- ============================================================================
-- runner_record_errand_spend exists and is guarded, but runner_active_delivery
-- carried order_type and nothing else about the errand — so no rider could see
-- the budget they are spending against, and the app had nothing to render.
--
-- Left join: these are null on a vendor order, which is every order but a
-- handful, and the view must not start dropping rows.
-- ============================================================================

set local search_path = public, extensions;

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
    d.show_commission,
    -- Errand goods. The rider has to see what the customer authorised and what
    -- they have already recorded, because the spend step refuses above budget
    -- and refuses twice. Null on a vendor order.
    ce.budget_kobo         as errand_budget_kobo,
    ce.reimbursement_kobo  as errand_spent_kobo,
    ce.receipt_path        as errand_receipt_path,
    ce.description         as errand_description
  from public.orders o
  left join public.custom_errand_details ce on ce.order_id = o.id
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
