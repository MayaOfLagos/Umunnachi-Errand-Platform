-- =============================================================================
-- 20260911000008_runner_money_surfaces.sql — Kelechi
--
-- Everything the other seven slices built, made readable by the rider whose
-- money it is. This file adds no new lever and moves no money that was not
-- already moving; it exists because a deduction a rider has to work out with a
-- calculator is a deduction they will never trust (pre-mortem 5.6).
--
-- Five reads and one write:
--
--   runner_earnings_summary()   fee / commission / tips, per window, from what
--                               was actually recorded — platform_ledger is
--                               admin-only, so a rider cannot see their own
--                               commission total without this.
--   runner_plan_breakeven()     "you did 41 trips; on Plus you'd have kept
--                               ₦1,640 more", computed per trip with the cap
--                               applied, from real delivered orders.
--   runner_score_state()        the score breakdown plus the one thing it does
--                               not carry: when the new-rider grace ends.
--   runner_payout_options()     what a payout costs, before one is requested.
--   runner_request_payout(3)    the same payout, with an explicit speed and a
--                               fee that is charged only when it was shown.
--
-- Plus three views gain settled-truth money columns. The rule Chidi set and
-- this file keeps: an existing column never quietly changes meaning. New
-- columns are appended, and the UI moves to them.
--
-- Depends on: 000001 (platform_ledger, record_platform_ledger), 000003
-- (runner__commission_on, runner__commission_amount), 000004 (runner plans,
-- runner__billing_state, runner_has_feature), 000006 (score_breakdown,
-- runner__grade_floor, score__setting_int).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Settings
-- -----------------------------------------------------------------------------
-- Contract §6 allocates exactly one key to this slice. It is the master switch
-- for same-minute withdrawal: a plan entitlement decides *who* may use it, this
-- decides whether it exists at all, so it can be turned off for everybody in one
-- place when a provider is down without touching anyone's subscription.

insert into public.admin_settings (key, value, description, is_public)
values (
  'payouts.instant_enabled',
  'true'::jsonb,
  'Whether same-minute (instant) payouts are offered at all. A rider also needs the instant_payout entitlement from their plan; this switch turns the option off for everybody at once, for example while the payout provider is down. Next-day payouts are never affected — they are in runner__never_gated() and cannot be withheld.',
  false
)
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2. A payout remembers which speed it was and what it cost
-- -----------------------------------------------------------------------------
-- Both default to the behaviour that exists today, so every historical payout
-- reads as a free standard one, which is exactly what it was.

alter table public.payouts
  add column if not exists speed text not null default 'standard',
  add column if not exists fee_kobo bigint not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'payouts_speed_check') then
    alter table public.payouts
      add constraint payouts_speed_check check (speed in ('standard', 'instant'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payouts_fee_kobo_check') then
    alter table public.payouts
      add constraint payouts_fee_kobo_check check (fee_kobo >= 0);
  end if;
end $$;

comment on column public.payouts.speed is
  'standard (next day / same day, always free) or instant (same minute, plan-priced).';
comment on column public.payouts.fee_kobo is
  'What the rider was charged for this payout, in kobo. Always 0 on a standard payout, and always a figure the rider saw before confirming.';

-- -----------------------------------------------------------------------------
-- 3. Settled-truth money on the rider's own views
-- -----------------------------------------------------------------------------

-- 3a. runner_trips — the money columns, appended.
--
-- `earnings_kobo` stays the gross, unchanged, for the same reason Chidi kept it:
-- quietly redefining a column is how two screens end up showing different money.
-- The rider-facing figure is `payout_kobo`.
--
-- For a delivered trip the commission is read from `platform_ledger`, not
-- recomputed from today's rate — a trip settled last month at 0% must not
-- redraw itself at 10% because the platform default changed since. For a trip
-- that has not settled yet it is the preview from the live resolver, which is
-- the same number the offer card showed.
create or replace view public.runner_trips
with (security_invoker = true) as
 SELECT o.id AS order_id,
    o.runner_id,
    o.ref,
    o.type AS order_type,
    o.status,
        CASE
            WHEN o.status = 'delivered'::order_status THEN 'delivered'::text
            WHEN o.status = 'disputed'::order_status THEN 'disputed'::text
            WHEN o.status = ANY (ARRAY['runner_accepted'::order_status, 'picked_up'::order_status, 'en_route'::order_status]) THEN 'active'::text
            ELSE 'cancelled'::text
        END AS outcome,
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
    o.delivery_fee_kobo AS fee_kobo,
    o.tip_kobo,
    o.delivery_fee_kobo + o.tip_kobo AS earnings_kobo,
    o.total_kobo AS order_total_kobo,
    o.placed_at,
    o.accepted_at,
    o.picked_up_at,
    o.delivered_at,
    o.cancelled_at,
    COALESCE(o.delivered_at, o.cancelled_at, o.accepted_at, o.placed_at) AS happened_at,
    (o.delivered_at AT TIME ZONE 'Africa/Lagos'::text)::date AS delivered_on,
        CASE
            WHEN o.picked_up_at IS NOT NULL AND o.delivered_at IS NOT NULL THEN GREATEST(0::numeric, EXTRACT(epoch FROM o.delivered_at - o.picked_up_at))::integer
            ELSE NULL::integer
        END AS ride_seconds,
    rt.stars AS rating,
    rt.comment AS rating_comment,
    rt.tags AS rating_tags,
    o.delivery_photo_path IS NOT NULL AS has_proof_photo,
    o.delivery_photo_path,
    -- appended by 20260911000008 -------------------------------------------
    COALESCE(o.runner_fee_kobo, o.delivery_fee_kobo) AS runner_fee_kobo,
    m.commission_kobo,
    GREATEST(COALESCE(o.runner_fee_kobo, o.delivery_fee_kobo) + COALESCE(o.tip_kobo, 0) - m.commission_kobo, 0::bigint) AS payout_kobo,
    m.commission_kobo > 0 AS show_commission
   FROM orders o
     LEFT JOIN LATERAL runner_order_brief(o.id) b(order_id, ref, type, status, vendor_id, vendor_name, vendor_phone, pickup_name, pickup_address, pickup_lat, pickup_lng, customer_id, customer_name, customer_phone, dropoff_label, dropoff_address, dropoff_lat, dropoff_lng, village_id, village_name, items_count, units_count, items_summary, distance_meters, delivery_fee_kobo, tip_kobo, total_kobo, earnings_kobo, notes_for_runner, requires_otp, placed_at, ready_at, accepted_at, picked_up_at, delivered_at) ON true
     LEFT JOIN LATERAL ( SELECT x.stars,
            x.comment,
            x.tags
           FROM ratings x
          WHERE x.order_id = o.id AND x.rated_user_id = o.runner_id
          ORDER BY x.created_at DESC
         LIMIT 1) rt ON true
     -- A delivered trip reads its commission from what was recorded; anything
     -- still in flight reads the live preview. `runner_trip_earnings` is the
     -- definer Chidi granted to `authenticated` — a security_invoker view does
     -- NOT launder EXECUTE, so calling `runner__commission_on` here would give
     -- every rider a permission error (Obiora, 08-FINDINGS.md).
     LEFT JOIN LATERAL ( SELECT
            CASE
              WHEN o.status = 'delivered'::order_status
                THEN COALESCE((SELECT sum(pl.signed_kobo) FROM platform_ledger pl
                                WHERE pl.related_order_id = o.id
                                  AND pl.source = 'runner_commission'::ledger_source), 0::bigint)
              WHEN o.status = ANY (ARRAY['runner_accepted'::order_status, 'picked_up'::order_status, 'en_route'::order_status])
                THEN COALESCE((runner_trip_earnings(o.id, o.runner_id) ->> 'commission_kobo')::bigint, 0::bigint)
              ELSE 0::bigint
            END AS commission_kobo) m ON true
  WHERE o.runner_id IS NOT NULL AND (o.runner_id = (( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role));

comment on view public.runner_trips is
  'A rider''s trips. `earnings_kobo` is the gross fee plus tip and is kept for compatibility; `payout_kobo` is what the rider actually keeps and is the figure rider surfaces render.';

-- 3b. runner_today — today's earnings, net of what Errand took.
--
-- Same problem as the trip list, one screen earlier: `earnings_today_kobo` sums
-- `delivery_fee_kobo + tip_kobo` straight off `orders`, so the first thing a
-- rider sees in the morning was the figure before the deduction.
create or replace view public.runner_today
with (security_invoker = true) as
 SELECT r.user_id AS runner_id,
    p.display_name AS name,
    p.phone,
    r.vehicle_type,
    r.plate_number,
    COALESCE(rs.status, 'offline'::runner_availability) AS status,
    COALESCE(rs.status, 'offline'::runner_availability) = ANY (ARRAY['online'::runner_availability, 'on_delivery'::runner_availability]) AS is_online,
    COALESCE(rs.status, 'offline'::runner_availability) = 'on_delivery'::runner_availability AS is_on_delivery,
    r.suspended_at IS NOT NULL AS is_suspended,
    r.suspended_at,
    r.suspended_reason,
    r.verified_at IS NOT NULL AS is_verified,
    r.verified_at,
    rs.online_since,
        CASE
            WHEN rs.online_since IS NOT NULL THEN GREATEST(0::numeric, EXTRACT(epoch FROM now() - rs.online_since))::integer
            ELSE NULL::integer
        END AS online_seconds,
    rs.last_seen_at,
    r.rating_avg,
    r.ratings_count,
    r.trips_count,
    r.preferences,
    COALESCE(td.trips_today, 0) AS trips_today,
    COALESCE(td.fees_today_kobo, 0::bigint) AS fees_today_kobo,
    COALESCE(td.tips_today_kobo, 0::bigint) AS tips_today_kobo,
    COALESCE(td.earnings_today_kobo, 0::bigint) AS earnings_today_kobo,
    COALESCE(wk.trips_week, 0) AS trips_this_week,
    COALESCE(wk.earnings_week_kobo, 0::bigint) AS earnings_this_week_kobo,
    COALESCE(w.balance_kobo, 0::bigint) AS balance_kobo,
    ao.id AS active_order_id,
    ao.ref AS active_order_ref,
    ao.status AS active_order_status,
    COALESCE(po.pending_offers, 0) AS pending_offers_count,
    po.next_offer_id,
    po.next_offer_expires_at,
    -- Schema-qualified, and this is not pedantry: `pg_get_viewdef` prints these
    -- bare because the session that read them had `extensions` on its
    -- search_path, and so does `migration-dry-run.mjs`. `supabase db push` does
    -- not, so the unqualified form applies cleanly in the dry run and fails the
    -- real push with `type "geometry" does not exist`. Written up in
    -- 08-FINDINGS.md.
    extensions.st_y(ll.location::extensions.geometry) AS last_lat,
    extensions.st_x(ll.location::extensions.geometry) AS last_lng,
    ll.recorded_at AS location_recorded_at,
    p.village_id,
    vil.name AS village_name,
    market_day() AS market_day,
    r.created_at AS joined_at,
    -- appended by 20260911000008 -------------------------------------------
    COALESCE(td.commission_today_kobo, 0::bigint) AS commission_today_kobo,
    GREATEST(COALESCE(td.earnings_today_kobo, 0::bigint) - COALESCE(td.commission_today_kobo, 0::bigint), 0::bigint) AS paid_today_kobo,
    COALESCE(wk.commission_week_kobo, 0::bigint) AS commission_this_week_kobo,
    GREATEST(COALESCE(wk.earnings_week_kobo, 0::bigint) - COALESCE(wk.commission_week_kobo, 0::bigint), 0::bigint) AS paid_this_week_kobo,
    r.debt_kobo,
    r.score,
    r.grade,
    runner_effective_grade(r.user_id) AS effective_grade
   FROM runners r
     JOIN profiles p ON p.id = r.user_id
     LEFT JOIN runner_status rs ON rs.user_id = r.user_id
     LEFT JOIN wallets w ON w.user_id = r.user_id
     LEFT JOIN villages vil ON vil.id = p.village_id
     LEFT JOIN LATERAL ( SELECT o.id,
            o.ref,
            o.status
           FROM orders o
          WHERE o.runner_id = r.user_id AND (o.status = ANY (ARRAY['runner_accepted'::order_status, 'picked_up'::order_status, 'en_route'::order_status]))
          ORDER BY o.accepted_at DESC NULLS LAST, o.placed_at DESC
         LIMIT 1) ao ON true
     LEFT JOIN LATERAL ( SELECT count(*)::integer AS trips_today,
            sum(o.delivery_fee_kobo)::bigint AS fees_today_kobo,
            sum(o.tip_kobo)::bigint AS tips_today_kobo,
            sum(o.delivery_fee_kobo + o.tip_kobo)::bigint AS earnings_today_kobo,
            COALESCE(sum((SELECT sum(pl.signed_kobo) FROM platform_ledger pl
                           WHERE pl.related_order_id = o.id
                             AND pl.source = 'runner_commission'::ledger_source)), 0::bigint) AS commission_today_kobo
           FROM orders o
          WHERE o.runner_id = r.user_id AND o.status = 'delivered'::order_status AND (o.delivered_at AT TIME ZONE 'Africa/Lagos'::text)::date = (now() AT TIME ZONE 'Africa/Lagos'::text)::date) td ON true
     LEFT JOIN LATERAL ( SELECT count(*)::integer AS trips_week,
            sum(o.delivery_fee_kobo + o.tip_kobo)::bigint AS earnings_week_kobo,
            COALESCE(sum((SELECT sum(pl.signed_kobo) FROM platform_ledger pl
                           WHERE pl.related_order_id = o.id
                             AND pl.source = 'runner_commission'::ledger_source)), 0::bigint) AS commission_week_kobo
           FROM orders o
          WHERE o.runner_id = r.user_id AND o.status = 'delivered'::order_status AND o.delivered_at >= (date_trunc('week'::text, (now() AT TIME ZONE 'Africa/Lagos'::text)) AT TIME ZONE 'Africa/Lagos'::text)) wk ON true
     LEFT JOIN LATERAL ( SELECT count(*)::integer AS pending_offers,
            (array_agg(f.id ORDER BY f.expires_at))[1] AS next_offer_id,
            min(f.expires_at) AS next_offer_expires_at
           FROM runner_offers f
          WHERE f.runner_id = r.user_id AND f.status = 'pending'::offer_status AND f.expires_at > now()) po ON true
     LEFT JOIN LATERAL ( SELECT l.location,
            l.recorded_at
           FROM runner_locations l
          WHERE l.user_id = r.user_id
          ORDER BY l.recorded_at DESC
         LIMIT 1) ll ON true
  WHERE r.user_id = (( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role);

comment on view public.runner_today is
  'The rider''s own instrument panel. `earnings_today_kobo` is the gross and is kept for compatibility; `paid_today_kobo` is what reached them.';

-- 3c. runner_payouts — the speed and the fee, so history shows what was charged.
create or replace view public.runner_payouts
with (security_invoker = true) as
 SELECT p.id,
    p.user_id AS runner_id,
    p.amount_kobo,
    p.currency,
    p.provider,
    p.status,
    p.destination_bank AS bank_name,
    "right"(p.destination_account_number, 4) AS account_last4,
    p.destination_account_name AS account_name,
    p.runner_bank_account_id AS bank_account_id,
    p.external_ref,
    p.failure_reason,
    p.status = 'pending'::payout_status AS is_cancellable,
    p.requested_at,
    p.processed_at,
    p.paid_at,
    p.period_start,
    p.period_end,
    p.updated_at,
    -- appended by 20260911000008 -------------------------------------------
    p.speed,
    p.fee_kobo
   FROM payouts p
     JOIN runners r ON r.user_id = p.user_id
  WHERE p.user_id = (( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role);

-- 3d. runner_wallet_ledger — name the payout fee.
--
-- A `spend` row against a payout would otherwise label itself "Spend", which
-- tells a rider nothing about a charge they agreed to two taps earlier. One
-- extra branch; everything else is verbatim from 20260911000005.
create or replace view public.runner_wallet_ledger
with (security_invoker = true) as
 SELECT t.id,
    t.wallet_id AS runner_id,
    t.type,
    t.status,
    t.direction,
    t.amount_kobo,
        CASE
            WHEN t.status = 'completed'::tx_status THEN
            CASE t.direction
                WHEN '+'::bpchar THEN t.amount_kobo
                ELSE - t.amount_kobo
            END
            ELSE 0::bigint
        END AS signed_kobo,
    t.balance_after,
    t.related_order_id AS order_id,
    o.ref AS order_ref,
    t.related_payout_id AS payout_id,
    p.status AS payout_status,
    t.note,
        CASE
            WHEN t.type = 'earning'::tx_type AND t.direction = '-'::bpchar THEN 'Applied to what you owe'::text
            WHEN t.type = 'tip'::tx_type AND t.direction = '-'::bpchar THEN 'Applied to what you owe'::text
            WHEN t.type = 'earning'::tx_type THEN 'Delivery fee'::text
            WHEN t.type = 'tip'::tx_type THEN 'Tip'::text
            WHEN t.type = 'payout'::tx_type AND t.direction = '-'::bpchar THEN 'Withdrawal'::text
            WHEN t.type = 'payout'::tx_type AND t.direction = '+'::bpchar THEN 'Withdrawal returned'::text
            WHEN t.type = 'spend'::tx_type AND t.related_payout_id IS NOT NULL THEN 'Instant payout fee'::text
            WHEN t.type = 'refund'::tx_type THEN 'Refund'::text
            WHEN t.type = 'referral_credit'::tx_type THEN 'Referral reward'::text
            WHEN t.type = 'adjustment'::tx_type AND t.direction = '+'::bpchar THEN 'Adjustment (credit)'::text
            WHEN t.type = 'adjustment'::tx_type THEN 'Adjustment (debit)'::text
            ELSE initcap(replace(t.type::text, '_'::text, ' '::text))
        END AS label,
    t.created_at
   FROM wallet_transactions t
     JOIN runners r ON r.user_id = t.wallet_id
     LEFT JOIN orders o ON o.id = t.related_order_id
     LEFT JOIN payouts p ON p.id = t.related_payout_id
  WHERE t.wallet_id = (( SELECT auth.uid() AS uid)) OR has_role(( SELECT auth.uid() AS uid), 'admin'::app_role);

-- -----------------------------------------------------------------------------
-- 4. runner_earnings_summary — fee, commission and tips, per window
-- -----------------------------------------------------------------------------
-- `platform_ledger` is admin-only by RLS (contract §2.1), which is right: it is
-- Errand's books. But it means a rider cannot read the one number this whole
-- build is about — what Errand took from them. This is the definer read that
-- gives them exactly their own rows and nothing else.
--
-- Everything comes from what was recorded, never from today's rate applied
-- backwards.

-- A window with no trips must still be an object rather than a missing key: the
-- screen renders zeroes, and a null would render "—" where the honest answer is
-- ₦0. Declared first so the function below can call it.
create or replace function public.runner__empty_earnings_window()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('trips', 0, 'fee_kobo', 0, 'commission_kobo', 0,
                            'tips_kobo', 0, 'payout_kobo', 0);
$$;

create or replace function public.runner_earnings_summary(_runner_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id    uuid := public.runner__whose(_runner_id);
  v_rate  record;
  v_out   jsonb;
  v_day   timestamptz := (date_trunc('day', (now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos');
  v_week  timestamptz := (date_trunc('week', (now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos');
  v_pweek timestamptz := v_week - interval '7 days';
  v_month timestamptz := (date_trunc('month', (now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos');
begin
  select * into v_rate from public.runner_commission_resolve(v_id);

  with t as (
    select o.delivered_at,
           coalesce(o.runner_fee_kobo, o.delivery_fee_kobo)::bigint as fee_kobo,
           coalesce(o.tip_kobo, 0)::bigint                          as tip_kobo,
           coalesce((select sum(pl.signed_kobo) from public.platform_ledger pl
                      where pl.related_order_id = o.id
                        and pl.source = 'runner_commission'), 0)::bigint as commission_kobo
      from public.orders o
     where o.runner_id = v_id
       and o.status = 'delivered'
       and o.delivered_at is not null
  ), w as (
    select 'today'::text as win, * from t where delivered_at >= v_day
    union all select 'week',      * from t where delivered_at >= v_week
    union all select 'prev_week', * from t where delivered_at >= v_pweek and delivered_at < v_week
    union all select 'month',     * from t where delivered_at >= v_month
    union all select 'all_time',  * from t
  )
  select jsonb_object_agg(g.win, g.obj) into v_out
    from (
      select w.win,
             jsonb_build_object(
               'trips',           count(*),
               'fee_kobo',        coalesce(sum(w.fee_kobo), 0),
               'commission_kobo', coalesce(sum(w.commission_kobo), 0),
               'tips_kobo',       coalesce(sum(w.tip_kobo), 0),
               'payout_kobo',     greatest(coalesce(sum(w.fee_kobo + w.tip_kobo - w.commission_kobo), 0), 0)
             ) as obj
        from w group by w.win
    ) g;

  v_out := coalesce(v_out, '{}'::jsonb);
  v_out := jsonb_build_object(
    'today',     coalesce(v_out -> 'today',     public.runner__empty_earnings_window()),
    'week',      coalesce(v_out -> 'week',      public.runner__empty_earnings_window()),
    'prev_week', coalesce(v_out -> 'prev_week', public.runner__empty_earnings_window()),
    'month',     coalesce(v_out -> 'month',     public.runner__empty_earnings_window()),
    'all_time',  coalesce(v_out -> 'all_time',  public.runner__empty_earnings_window())
  );

  return v_out || jsonb_build_object(
    'runner_id', v_id,
    'rate', jsonb_build_object(
      -- The zero-rate case is one boolean, exactly as Chidi built it on the
      -- offer views: false means render nothing at all, not "0%".
      'show_commission', coalesce(v_rate.rate_pct, 0) > 0,
      'rate_pct',        v_rate.rate_pct,
      'cap_kobo',        v_rate.cap_kobo,
      'source',          v_rate.source,
      'plan_code',       v_rate.plan_code,
      'override_note',   v_rate.override_note
    )
  );
end;
$$;

comment on function public.runner_earnings_summary(uuid) is
  'A rider''s own earnings split into fee, commission and tips for today, this week, last week, this month and all time, read from what settlement actually recorded.';

-- -----------------------------------------------------------------------------
-- 5. runner_plan_breakeven — the sentence that converts, in their own numbers
-- -----------------------------------------------------------------------------
-- Design §4.3: "You did 41 trips last month — Plus would have earned you ₦1,640
-- more." The trap in computing it is the cap. The saving is NOT
-- `trips × fee × rate_difference`: each trip is `least(fee × pct, cap)` under
-- both plans, and on a long trip the cap binds under one and not the other. So
-- this walks the real orders one at a time through `runner__commission_amount`,
-- the same function settlement uses, and sums the answers.
--
-- A rider with no delivered trips in the window gets `has_history: false` and no
-- figures at all. A fabricated number here is worse than silence — the whole
-- reason this line converts is that a rider can check it against their own trip
-- list.

create or replace function public.runner_plan_breakeven(
  _runner_id uuid default null,
  _days      int  default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id      uuid := public.runner__whose(_runner_id);
  v_days    int  := greatest(1, least(coalesce(_days, 30), 365));
  v_from    timestamptz := now() - make_interval(days => v_days);
  v_rate    record;
  v_st      record;
  v_trips   int  := 0;
  v_fee     bigint := 0;
  v_tips    bigint := 0;
  v_cur_comm bigint := 0;
  v_cur_price bigint := 0;
  v_options jsonb := '[]'::jsonb;
  v_best    jsonb := null;
  v_pl      record;
  v_comm    bigint;
  v_kept    bigint;
  v_net     bigint;
  v_cur_net bigint;
  v_delta   bigint;
  v_is_cur  boolean;
begin
  select * into v_rate from public.runner_commission_resolve(v_id);
  select * into v_st   from public.runner__billing_state(v_id);
  v_cur_price := coalesce(v_st.plan_price_kobo, 0);

  select count(*)::int,
         coalesce(sum(coalesce(o.runner_fee_kobo, o.delivery_fee_kobo)), 0),
         coalesce(sum(coalesce(o.tip_kobo, 0)), 0),
         coalesce(sum(public.runner__commission_amount(
                        coalesce(o.runner_fee_kobo, o.delivery_fee_kobo),
                        coalesce(v_rate.rate_pct, 0),
                        v_rate.cap_kobo)), 0)
    into v_trips, v_fee, v_tips, v_cur_comm
    from public.orders o
   where o.runner_id = v_id
     and o.status = 'delivered'
     and o.delivered_at >= v_from;

  if v_trips = 0 then
    return jsonb_build_object(
      'runner_id',    v_id,
      'window_days',  v_days,
      'window_from',  v_from,
      'has_history',  false,
      'trips',        0,
      'current',      jsonb_build_object(
                        'plan_code',  v_st.plan_code,
                        'plan_name',  v_st.plan_name,
                        'price_kobo', v_cur_price,
                        'rate_pct',   v_rate.rate_pct,
                        'cap_kobo',   v_rate.cap_kobo,
                        'source',     v_rate.source),
      'options',      '[]'::jsonb,
      'best',         null);
  end if;

  -- What the rider actually keeps today, minus what their plan costs.
  v_cur_net := (v_fee - v_cur_comm + v_tips) - v_cur_price;

  for v_pl in
    select pl.id, pl.code, pl.name, pl.price_kobo, pl.commission_pct, pl.commission_max_kobo,
           pl.payout_speed, pl.payout_fee_kobo, pl.dispatch_boost, pl.features, pl.sort_order
      from public.subscription_plans pl
     where pl.audience = 'runner' and pl.is_active
     order by pl.sort_order, pl.price_kobo
  loop
    select coalesce(sum(public.runner__commission_amount(
                          coalesce(o.runner_fee_kobo, o.delivery_fee_kobo),
                          coalesce(v_pl.commission_pct, 0),
                          v_pl.commission_max_kobo)), 0)
      into v_comm
      from public.orders o
     where o.runner_id = v_id
       and o.status = 'delivered'
       and o.delivered_at >= v_from;

    v_kept  := v_fee - v_comm + v_tips;
    v_net   := v_kept - coalesce(v_pl.price_kobo, 0);
    v_delta := v_net - v_cur_net;

    -- A rider with no subscription row is not on "no plan" as far as the screen
    -- is concerned — they are on the free one, and marking all three as
    -- alternatives would offer them an upgrade to what they already have.
    v_is_cur := v_pl.id is not distinct from v_st.plan_id
                or (v_st.plan_id is null and coalesce(v_pl.price_kobo, 0) = 0);

    v_options := v_options || jsonb_build_object(
      'plan_id',         v_pl.id,
      'code',            v_pl.code,
      'name',            v_pl.name,
      'price_kobo',      coalesce(v_pl.price_kobo, 0),
      'rate_pct',        v_pl.commission_pct,
      'cap_kobo',        v_pl.commission_max_kobo,
      'commission_kobo', v_comm,
      'kept_kobo',       v_kept,
      'net_kobo',        v_net,
      'delta_kobo',      v_delta,
      'is_current',      v_is_cur);

    if not v_is_cur and v_delta > 0
       and (v_best is null or v_delta > (v_best ->> 'delta_kobo')::bigint) then
      v_best := jsonb_build_object(
        'plan_id',    v_pl.id,
        'code',       v_pl.code,
        'name',       v_pl.name,
        'price_kobo', coalesce(v_pl.price_kobo, 0),
        'delta_kobo', v_delta);
    end if;
  end loop;

  return jsonb_build_object(
    'runner_id',       v_id,
    'window_days',     v_days,
    'window_from',     v_from,
    'has_history',     true,
    'trips',           v_trips,
    'fee_kobo',        v_fee,
    'tips_kobo',       v_tips,
    'current',         jsonb_build_object(
                         'plan_id',         v_st.plan_id,
                         'plan_code',       v_st.plan_code,
                         'plan_name',       v_st.plan_name,
                         'price_kobo',      v_cur_price,
                         'rate_pct',        v_rate.rate_pct,
                         'cap_kobo',        v_rate.cap_kobo,
                         'source',          v_rate.source,
                         'commission_kobo', v_cur_comm,
                         'kept_kobo',       v_fee - v_cur_comm + v_tips,
                         'net_kobo',        v_cur_net),
    'options',         v_options,
    'best',            v_best);
end;
$$;

comment on function public.runner_plan_breakeven(uuid, int) is
  'What each runner plan would have left this rider over their real delivered trips in the window, with the per-trip cap applied exactly as settlement applies it.';

-- -----------------------------------------------------------------------------
-- 6. runner_score_state — the breakdown, plus when the grace ends
-- -----------------------------------------------------------------------------
-- `runners.score_breakdown` (Ngozi, 000006) already carries every component with
-- its working, and a rider can read their own row. Two things it does not carry,
-- both needed to make the grace do any work:
--
--   * **when the grace ends.** `score.new_runner_grace_days` and
--     `score.min_trips_for_grade` are not public settings, so the rider cannot
--     resolve the date themselves. A grace nobody can see the end of is the same
--     as no grace.
--   * **lifetime trips against the floor**, which is the other half of the
--     condition (`runner__grade_floor` floors on EITHER the window or the trips).

create or replace function public.runner_score_state(_runner_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id        uuid := public.runner__whose(_runner_id);
  v_r         public.runners%rowtype;
  v_grace     int := public.score__setting_int('score.new_runner_grace_days', 30);
  v_min       int := public.score__setting_int('score.min_trips_for_grade', 20);
  v_ends      timestamptz;
  v_by_window boolean;
  v_by_trips  boolean;
  v_effective public.runner_grade;
begin
  select * into v_r from public.runners r where r.user_id = v_id;
  if not found then
    raise exception 'no_runner' using errcode = 'P0001';
  end if;

  v_effective := public.runner_effective_grade(v_id);
  v_ends      := case when v_r.first_online_at is not null
                      then v_r.first_online_at + make_interval(days => v_grace) end;
  v_by_window := v_r.first_online_at is null or v_ends > now();
  v_by_trips  := coalesce(v_r.trips_count, 0) < v_min;

  return jsonb_build_object(
    'runner_id',        v_id,
    'score',            v_r.score,
    'grade',            v_r.grade,
    'effective_grade',  v_effective,
    'computed_at',      v_r.score_computed_at,
    'breakdown',        coalesce(v_r.score_breakdown, '{}'::jsonb),
    'trips_count',      coalesce(v_r.trips_count, 0),
    'rating_avg',       v_r.rating_avg,
    'ratings_count',    v_r.ratings_count,
    'first_online_at',  v_r.first_online_at,
    'grace', jsonb_build_object(
      'applied',        v_effective <> v_r.grade and (v_by_window or v_by_trips)
                          and v_r.grade_override is null,
      'grade',          'silver',
      'grace_days',     v_grace,
      'min_trips',      v_min,
      'ends_at',        v_ends,
      'by_window',      v_by_window,
      'by_trips',       v_by_trips,
      'trips_to_go',    greatest(v_min - coalesce(v_r.trips_count, 0), 0)),
    'override', case when v_r.grade_override is not null
                      and (v_r.grade_override_until is null or v_r.grade_override_until > now())
                     then jsonb_build_object('grade', v_r.grade_override,
                                             'until', v_r.grade_override_until)
                end);
end;
$$;

comment on function public.runner_score_state(uuid) is
  'A rider''s score, its five components, the grade dispatch actually ranks them on, and the new-rider grace window with the date it ends.';

-- -----------------------------------------------------------------------------
-- 7. Payouts: instant vs next-day, with the fee stated first
-- -----------------------------------------------------------------------------

-- 7a. What a payout would cost, before one is requested.
create or replace function public.runner_payout_options(_runner_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id      uuid := public.runner__whose(_runner_id);
  v_st      record;
  v_bal     bigint;
  v_min     bigint := coalesce((select (s.value #>> '{}')::bigint from public.admin_settings s
                                 where s.key = 'payouts.min_amount_kobo'), 100000);
  v_on      boolean := coalesce((select (s.value #>> '{}')::boolean from public.admin_settings s
                                  where s.key = 'payouts.instant_enabled'), true);
  v_feature boolean;
  v_fee     bigint;
begin
  select * into v_st from public.runner__billing_state(v_id);
  select coalesce(w.balance_kobo, 0) into v_bal from public.wallets w where w.user_id = v_id;
  v_bal := coalesce(v_bal, 0);
  v_feature := public.runner_has_feature(v_id, 'instant_payout');
  v_fee := coalesce(v_st.plan_payout_fee_kobo, 0);

  return jsonb_build_object(
    'runner_id',         v_id,
    'balance_kobo',      v_bal,
    'min_amount_kobo',   v_min,
    -- The standard payout: whatever speed the plan gives, always free, and
    -- never withheld — payouts are in runner__never_gated().
    'standard', jsonb_build_object(
      'speed',     coalesce(v_st.plan_payout_speed, 'next_day'),
      'fee_kobo',  0,
      'available', true),
    'instant', jsonb_build_object(
      'available',  v_on and v_feature,
      'enabled',    v_on,
      'entitled',   v_feature,
      'fee_kobo',   case when v_on and v_feature then v_fee else null end,
      -- Which sentence a disabled instant option gets. Never a bare "no".
      'reason',     case
                      when not v_on then 'switched_off'
                      when not v_feature then 'needs_plan'
                      else null
                    end),
    'plan', case when v_st.plan_id is not null
                 then jsonb_build_object('id', v_st.plan_id, 'code', v_st.plan_code,
                                         'name', v_st.plan_name)
            end);
end;
$$;

comment on function public.runner_payout_options(uuid) is
  'The payout speeds open to this rider and what each costs, so the fee is on screen before anything is confirmed.';

-- 7b. The payout itself, now with a speed.
--
-- The two-argument version is dropped rather than left beside this one: two
-- overloads differing only by a defaulted argument make every two-argument call
-- ambiguous, and PostgREST would pick one by luck. The runner PWA is the only
-- caller (`apps/runner-pwa/src/app/(runner)/payouts/_lib/actions.ts`) and moves
-- to the new signature in the same commit.
drop function if exists public.runner_request_payout(bigint, uuid);

create or replace function public.runner_request_payout(
  _amount_kobo     bigint,
  _bank_account_id uuid,
  _speed           text default 'standard'
)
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
  v_speed    text   := lower(coalesce(nullif(trim(_speed), ''), 'standard'));
  v_opts     jsonb;
  v_fee      bigint := 0;
  v_lands    text;
begin
  perform public.runner__require_active(v_id);
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  if v_speed not in ('standard', 'instant') then
    raise exception 'bad_payout_speed' using errcode = 'P0001', detail = v_speed;
  end if;

  if _amount_kobo is null or _amount_kobo < v_min then
    raise exception 'amount_below_minimum' using errcode = 'P0001', detail = v_min::text;
  end if;

  select * into v_bank from public.runner_bank_accounts b where b.id = _bank_account_id and b.runner_id = v_id;
  if not found then raise exception 'bank_account_not_found' using errcode = 'P0001'; end if;
  if not v_bank.verified then raise exception 'bank_account_unverified' using errcode = 'P0001'; end if;

  select count(*) into v_open from public.payouts p where p.user_id = v_id and p.status in ('pending', 'processing');
  if v_open >= v_max_open then raise exception 'payout_in_progress' using errcode = 'P0001', detail = v_open::text; end if;

  -- The fee is resolved here, from the plan, and never taken from the client.
  -- A rider who was shown ₦0 and charged ₦50 is the exact failure this whole
  -- slice exists to prevent.
  v_opts := public.runner_payout_options(v_id);
  if v_speed = 'instant' then
    if not coalesce((v_opts #>> '{instant,available}')::boolean, false) then
      raise exception 'instant_not_available' using errcode = 'P0001',
        detail = coalesce(v_opts #>> '{instant,reason}', 'unavailable');
    end if;
    v_fee := coalesce((v_opts #>> '{instant,fee_kobo}')::bigint, 0);
  end if;

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_id for update;
  if coalesce(v_balance, 0) < _amount_kobo + v_fee then
    raise exception 'insufficient_funds' using errcode = 'P0001', detail = coalesce(v_balance, 0)::text;
  end if;

  insert into public.payouts (user_id, amount_kobo, currency, provider, destination_bank,
                              destination_account_number, destination_account_name, status,
                              runner_bank_account_id, requested_at, speed, fee_kobo)
  values (v_id, _amount_kobo, 'NGN', 'paystack', coalesce(v_bank.bank_name, v_bank.bank_code, 'Bank'),
          v_bank.account_number, coalesce(v_bank.account_name, v_name, 'Runner'), 'pending',
          v_bank.id, now(), v_speed, v_fee)
  returning * into v_payout;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
  values (v_id, 'payout', '-', 'completed', _amount_kobo, 0, v_payout.id,
          'Withdrawal to ' || coalesce(v_bank.bank_name, 'bank') || ' ••••' || v_bank.account_last4,
          auth.uid(), 'payout-request:' || v_payout.id::text);

  if v_fee > 0 then
    -- Two rows in two ledgers, exactly as contract §3.1 step 6 does it for
    -- commission: the rider's wallet loses the fee, and Errand records earning
    -- it. `record_platform_ledger` is the only writer of platform_ledger.
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
    values (v_id, 'spend', '-', 'completed', v_fee, 0, v_payout.id,
            'Instant payout fee', auth.uid(), 'payout-fee:' || v_payout.id::text);

    perform public.record_platform_ledger(
      'runner_payout_fee', v_fee, null, v_id, null,
      'Instant payout fee on payout ' || v_payout.id::text,
      'platform:runner_payout_fee:' || v_payout.id::text);
  end if;

  perform public.runner__audit(v_id,
    case when v_speed = 'instant' then 'payout.instant' else 'payout.requested' end,
    'payout', v_payout.id,
    jsonb_build_object('amount_kobo', _amount_kobo, 'speed', v_speed, 'fee_kobo', v_fee,
                       'bank_name', v_bank.bank_name, 'account_last4', v_bank.account_last4,
                       'bank_account_id', v_bank.id));

  v_lands := case v_speed
               when 'instant' then 'It should land within a few minutes.'
               else case coalesce(v_opts #>> '{standard,speed}', 'next_day')
                      when 'same_day' then 'It usually lands the same working day.'
                      when 'instant'  then 'It should land within a few minutes.'
                      else 'It usually lands the next working day.'
                    end
             end;

  perform public.runner__notify(v_id, 'payout_requested',
    'Withdrawal requested',
    '₦' || to_char(_amount_kobo / 100.0, 'FM999,999,990.00') || ' is on its way to '
      || coalesce(v_bank.bank_name, 'your bank') || ' ••••' || v_bank.account_last4
      || '. ' || v_lands
      || case when v_fee > 0
              then ' The ₦' || to_char(v_fee / 100.0, 'FM999,999,990.00') || ' instant fee came out of your wallet.'
              else '' end,
    null, jsonb_build_object('payout_id', v_payout.id, 'speed', v_speed, 'fee_kobo', v_fee), false);

  return public.runner__payout_row(v_payout.id) || jsonb_build_object('speed', v_speed, 'fee_kobo', v_fee);
end;
$$;

comment on function public.runner_request_payout(bigint, uuid, text) is
  'Request a payout at a named speed. The fee is resolved from the rider''s plan here, never taken from the client, and is 0 on every standard payout.';

-- -----------------------------------------------------------------------------
-- 8. Grants
-- -----------------------------------------------------------------------------
-- Rider-callable reads and the one write. `runner__empty_earnings_window` is a
-- private helper: double underscore means not for clients (contract §7).

revoke all on function public.runner__empty_earnings_window() from public, anon, authenticated;

revoke all on function public.runner_earnings_summary(uuid) from public, anon;
revoke all on function public.runner_plan_breakeven(uuid, int) from public, anon;
revoke all on function public.runner_score_state(uuid) from public, anon;
revoke all on function public.runner_payout_options(uuid) from public, anon;
revoke all on function public.runner_request_payout(bigint, uuid, text) from public, anon;

grant execute on function public.runner_earnings_summary(uuid) to authenticated, service_role;
grant execute on function public.runner_plan_breakeven(uuid, int) to authenticated, service_role;
grant execute on function public.runner_score_state(uuid) to authenticated, service_role;
grant execute on function public.runner_payout_options(uuid) to authenticated, service_role;
grant execute on function public.runner_request_payout(bigint, uuid, text) to authenticated, service_role;
grant execute on function public.runner__empty_earnings_window() to service_role;
