-- Dispatch offer attribution across re-dispatch runs
-- ============================================================================
-- Offers were joined to attempts on (order_id, attempt_number) alone, so after
-- admin_redispatch_order a second run's attempt 1 also picked up the first
-- run's attempt-1 offers (admin_dispatch_attempts.offers_count over-counted;
-- admin_dispatch_offers rows appeared under both attempts).
--
-- Fix: runner_offers.dispatch_event_id links an offer to the attempt row that
-- produced it. dispatch-order stamps it (and now keeps ONE row per attempt:
-- inserted as 'searching', updated to accepted / all_declined / all_expired);
-- the seed stamps it too. Existing rows are backfilled to the attempt row of
-- the same order + attempt_number nearest in time to the offer, and the views
-- keep that nearest-row rule as a fallback for any row still unlinked.
-- ============================================================================

set local search_path = public, extensions;

alter table public.runner_offers
  add column if not exists dispatch_event_id uuid references public.dispatch_events(id) on delete set null;

create index if not exists runner_offers_dispatch_event_idx
  on public.runner_offers (dispatch_event_id) where dispatch_event_id is not null;

comment on column public.runner_offers.dispatch_event_id is
  'The dispatch_events row (attempt) that produced this offer. Null only for legacy rows; views fall back to the nearest same-attempt row.';

-- Backfill: nearest attempt row of the same order + attempt_number
update public.runner_offers ro
   set dispatch_event_id = (
     select d.id
     from public.dispatch_events d
     where d.order_id = ro.order_id and d.attempt_number = ro.attempt_number
     order by abs(extract(epoch from (d.created_at - ro.offered_at))) asc, d.created_at asc
     limit 1
   )
 where ro.dispatch_event_id is null;

-- admin_dispatch_offers: same columns as before + attempt_id (resolved link) at the end
create or replace view public.admin_dispatch_offers
with (security_invoker = true) as
  select
    ro.id,
    ro.order_id,
    o.ref                                   as order_ref,
    ro.attempt_number,
    ro.radius_km,
    ro.runner_id,
    p.display_name                          as runner_name,
    p.phone                                 as runner_phone,
    rn.rating_avg                           as runner_rating,
    rs.status                               as runner_status,
    ro.status,
    ro.distance_meters,
    ro.offered_at,
    ro.responded_at,
    ro.expires_at,
    case when ro.responded_at is not null
         then (extract(epoch from (ro.responded_at - ro.offered_at)) * 1000)::int end as response_ms,
    coalesce(ro.dispatch_event_id, near.id) as attempt_id
  from public.runner_offers ro
  join public.orders o              on o.id = ro.order_id
  join public.profiles p            on p.id = ro.runner_id
  left join public.runners rn       on rn.user_id = ro.runner_id
  left join public.runner_status rs on rs.user_id = ro.runner_id
  left join lateral (
    select d.id
    from public.dispatch_events d
    where ro.dispatch_event_id is null
      and d.order_id = ro.order_id and d.attempt_number = ro.attempt_number
    order by abs(extract(epoch from (d.created_at - ro.offered_at))) asc, d.created_at asc
    limit 1
  ) near on true;

grant select on public.admin_dispatch_offers to authenticated, service_role;

-- admin_dispatch_attempts: offers_count counts offers attributed to THIS attempt row
create or replace view public.admin_dispatch_attempts
with (security_invoker = true) as
  select
    d.id,
    d.order_id,
    o.ref                                   as order_ref,
    o.status                                as order_status,
    v.name                                  as vendor_name,
    vil.name                                as village_name,
    d.attempt_number,
    d.radius_km,
    d.candidates_count,
    d.outcome,
    d.winner_runner_id,
    w.display_name                          as winner_name,
    d.duration_ms,
    coalesce(oc.offers_count, 0)::int       as offers_count,
    d.created_at
  from public.dispatch_events d
  join public.orders o          on o.id = d.order_id
  left join public.vendors v    on v.id = o.vendor_id
  left join public.villages vil on vil.id = o.delivery_village_id
  left join public.profiles w   on w.id = d.winner_runner_id
  left join lateral (
    select count(*) as offers_count
    from public.admin_dispatch_offers x
    where x.attempt_id = d.id
  ) oc on true;

grant select on public.admin_dispatch_attempts to authenticated, service_role;
