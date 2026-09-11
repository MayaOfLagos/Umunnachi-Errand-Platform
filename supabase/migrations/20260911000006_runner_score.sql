-- Runner score, grade, and real dispatch priority
-- ============================================================================
-- Ngozi · money build 6 of 8 · docs/money-build/02-CONTRACT.md §2.4, §5, §6
--
-- The question this migration answers, in the platform owner's words: twelve
-- riders are waiting outside a busy eatery and three orders come in — who gets
-- them, and why?
--
-- Before this file the honest answer was "whoever the database returned
-- first". `find_dispatch_candidates` ordered by `distance asc, rating_avg desc,
-- trips_count desc`, and at a hotspot every rider is 50 m away with the same
-- 4.7 stars, so the tie-breaks decided nothing. Worse, `priority_dispatch` — a
-- feature in the Pro plan that vendors pay ₦15,000/month for, that locks on
-- lapse, that both apps render — had never been consulted by dispatch at all.
-- It was a label attached to nothing.
--
-- The answer is ADR-004: money buys rate and speed; performance buys reach.
-- Ranking is, in strict order:
--
--   1. distance band   — nothing crosses it, ever
--   2. grade           — earned, never bought
--   3. plan tie-break  — bounded 0..2, cannot cross a grade, let alone a band
--   4. queue age       — the rider who has waited longest wins
--
--     dispatch_rank := (band * 1000) - grade_points - plan_boost   -- lower wins
--
-- Contract §5 was corrected on 2026-09-11, after the first version of this file
-- was built and three findings came back off it. All three are in here:
--
--   * **Queue age is time since you were last busy, not since you logged on.**
--     `online_since` alone means a rider twelve hours into a shift wins every
--     tie all day — including two minutes after finishing a delivery, against
--     someone who has genuinely been waiting forty. Riders already know the
--     opposite rule from the motor park, and getting it backwards would make
--     the fairest-looking layer the most resented one.
--   * **The bands run to 8 km**, matching `dispatch.radius_expansion_km`. They
--     stopped at 3 km, so on the third attempt — exactly when delivery time is
--     already bad — 3.1 km and 7.9 km ranked as equidistant.
--   * **A rider already holding a live offer is not a candidate.** Two offers
--     to one rider means one expires against them, and this ranking hands the
--     best riders the most simultaneous offers.
--
-- `band * 1000` against a maximum of 30 grade points and 2 boost points is the
-- arithmetic that makes layer 1 absolute. A paying rider one band further away
-- can never beat a closer one; a paying rider can never beat a better rider in
-- the same band. `scripts/qa/dispatch-adr004.mjs` asserts exactly that, and if
-- it ever fails ADR-004 has been broken.
--
-- What is in here
--   0. Settings (contract §6), the enum, the columns (contract §2.4), indexes
--   1. Internal helpers — settings readers, grade points, the new-rider floor
--   2. Seam 6 `dispatch__plan_boost` — a stub for Amaka, guarded so that her
--      implementation (migration 000004, a LOWER number) is never clobbered
--   3. The score: `runner_score_recompute`, `runner_score_recompute_all`
--   4. The grade: `runner_effective_grade` and the admin override RPCs
--   5. `find_dispatch_candidates` v2 — same signature, two appended columns
--   6. Call sites: the delivery trigger, `runner_set_status`,
--      `admin_force_runner_offline`, `runner_respond_to_offer`
--   7. Grants, the nightly cron, the backfill
--
-- What is deliberately NOT in here
--   * `runner_confirm_delivery` is Obiora's (contract §3). The score is
--     recomputed by a trigger on `orders` in section 6 instead of an edit to
--     his function — same transaction, same effect, zero merge conflict.
--   * No widening of the plan boost. If you are reading this because you want
--     a bigger one, read ADR-004 first and then `08-FINDINGS.md`.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0a. Settings (contract §6)
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('score.window_days', '30'::jsonb,
   'The rolling window the runner score is computed over. Everything older than this stops counting, so a bad month can be worked off and a good one cannot be coasted on.', false),
  ('score.new_runner_grace_days', '30'::jsonb,
   'A rider this many days inside their first shift ranks as silver in dispatch, never bronze. Without it a new rider loses every hotspot tie-break, never reaches the trip floor, and quietly stops using the app (pre-mortem 5.3).', false),
  ('score.min_trips_for_grade', '20'::jsonb,
   'Trips in the window needed before a grade above bronze can be earned, and the lifetime trip count under which new-rider grace applies. Stops one perfect first delivery minting a platinum rider.', false),
  ('score.weights', '{"acceptance":25,"completion":25,"on_time":20,"rating":20,"activity":10}'::jsonb,
   'How the 0-100 runner score is split. A component with no data in the window is not scored as zero: it is left out and the remaining weights are scaled up, so a rider is never punished for something we could not measure.', false),
  ('dispatch.grade_points', '{"bronze":0,"silver":10,"gold":20,"platinum":30}'::jsonb,
   'Points a grade is worth in dispatch ranking. The gap between grades must stay well above the plan boost cap of 2, or a paid plan starts outranking a better rider and ADR-004 is broken.', false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 0b. The grade enum (contract §1)
-- ----------------------------------------------------------------------------

do $$
begin
  create type public.runner_grade as enum ('bronze', 'silver', 'gold', 'platinum');
exception
  when duplicate_object then null;
end $$;

comment on type public.runner_grade is
  'Earned dispatch standing. Declared in ascending order on purpose: greatest(grade, ''silver'') is how the new-rider floor is applied, and the ordering is used directly in dispatch ranking.';

-- ----------------------------------------------------------------------------
-- 0c. Columns (contract §2.4)
-- ----------------------------------------------------------------------------

alter table public.runners
  add column if not exists score                int not null default 0 check (score between 0 and 100),
  add column if not exists grade                public.runner_grade not null default 'bronze',
  add column if not exists grade_override       public.runner_grade,
  add column if not exists grade_override_by    uuid references public.profiles(id) on delete set null,
  add column if not exists grade_override_until timestamptz,
  add column if not exists score_computed_at    timestamptz,
  add column if not exists score_breakdown      jsonb not null default '{}'::jsonb,
  add column if not exists first_online_at      timestamptz;

-- Beyond contract §2.4, deliberately: design §4.5 says an admin overrides a
-- grade "with a reason and an expiry", and §2.4 froze the expiry but not the
-- reason. An override nobody can explain six weeks later is an override nobody
-- can defend. Logged in 08-FINDINGS.md.
alter table public.runners
  add column if not exists grade_override_note text;

comment on column public.runners.score is
  'Runner score 0-100 over the rolling score.window_days. Written only by runner_score_recompute.';
comment on column public.runners.grade is
  'The COMPUTED grade. Dispatch uses runner_effective_grade(), which applies the new-rider floor and the admin override on top of this.';
comment on column public.runners.grade_override is
  'Admin override. Replaces the computed grade outright — including the new-rider floor — until grade_override_until passes.';
comment on column public.runners.score_breakdown is
  'The working behind the score: every component with its numerator, denominator, weight and points, plus what the next grade needs. A score a rider cannot act on is a score they will not trust.';
comment on column public.runners.first_online_at is
  'The first time this rider ever went online. Starts the new-rider grace window; stamped by runner_set_status and backfilled at the bottom of this migration.';

alter table public.runner_offers
  add column if not exists decline_reason      text,
  add column if not exists responded_within_ms int;

alter table public.runner_offers
  drop constraint if exists runner_offers_decline_reason_len;
alter table public.runner_offers
  add constraint runner_offers_decline_reason_len
  check (decline_reason is null or length(decline_reason) <= 40);

comment on column public.runner_offers.decline_reason is
  'Why the rider said no. The vocabulary is validated by runner_respond_to_offer rather than by a check constraint, so the picker can grow without a migration. A decline with a reason inside 5 seconds does not count against acceptance rate (design §5.4) — turning down an unsafe trip must not be punished like ignoring the phone.';
comment on column public.runner_offers.responded_within_ms is
  'Milliseconds from offered_at to the rider answering. Null while pending, and for offers that expired unanswered.';

-- online_since already exists (20260909000001) and is already the "Online
-- since" line on Today and in the admin fleet table. `if not exists` keeps
-- contract §2.4 honest without disturbing it.
alter table public.runner_status
  add column if not exists online_since timestamptz;

-- ----------------------------------------------------------------------------
-- 0d. Indexes for the score window and the dispatch ranking
-- ----------------------------------------------------------------------------

-- Acceptance: every offer this rider was sent inside the window.
create index if not exists runner_offers_runner_offered_idx
  on public.runner_offers (runner_id, offered_at desc);

-- Completion / on-time / activity: every order this rider accepted inside it.
create index if not exists orders_runner_accepted_idx
  on public.orders (runner_id, accepted_at desc)
  where runner_id is not null and accepted_at is not null;

-- Rating in window. ratings_runner_idx carries no created_at, so a 30-day
-- slice reads every rating the rider has ever had.
create index if not exists ratings_runner_recent_idx
  on public.ratings (rated_user_id, created_at desc)
  where rated_user_id is not null;

-- ----------------------------------------------------------------------------
-- 1. Internal helpers (score__ / dispatch__ / runner__ — not for clients)
-- ----------------------------------------------------------------------------

create or replace function public.score__setting_int(_key text, _default int)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select (s.value #>> '{}')::int from public.admin_settings s where s.key = _key), _default);
$$;

create or replace function public.score__setting_json(_key text, _default jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.value from public.admin_settings s
      where s.key = _key and jsonb_typeof(s.value) = 'object'),
    _default);
$$;

create or replace function public.score__weights()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.score__setting_json('score.weights',
    '{"acceptance":25,"completion":25,"on_time":20,"rating":20,"activity":10}'::jsonb);
$$;

-- Points a grade is worth in dispatch. Read once per dispatch query, never once
-- per candidate.
create or replace function public.dispatch__grade_points(_grade public.runner_grade)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (public.score__setting_json('dispatch.grade_points',
       '{"bronze":0,"silver":10,"gold":20,"platinum":30}'::jsonb) ->> _grade::text)::int,
    case _grade
      when 'bronze' then 0
      when 'silver' then 10
      when 'gold' then 20
      when 'platinum' then 30
    end);
$$;

comment on function public.dispatch__grade_points(public.runner_grade) is
  'Dispatch points for a grade, from dispatch.grade_points. The gap between adjacent grades (10) is five times the plan boost cap (2), and that ratio is what keeps ADR-004 true.';

-- The new-rider floor, pre-mortem 5.3, in ONE place.
--
-- A rider inside the grace window, or who has never reached the trip floor,
-- ranks as silver and never below. Without it a new rider is bronze, so loses
-- every hotspot tie-break, so gets fewer trips, so never reaches the floor that
-- would lift them out of bronze — and quietly stops using the app. That is the
-- failure mode most likely to go unnoticed, which is exactly why it is a named
-- function called from both `runner_effective_grade` and `runner_score_recompute`
-- rather than a condition copied into two places that will drift apart.
--
-- The trip test uses the LIFETIME count on purpose. Grace is for riders who
-- have not yet had a fair chance; a rider with 400 trips behind them who worked
-- one slow month has had their chance and is graded on the window like everyone
-- else.
create or replace function public.runner__grade_floor(
  _computed        public.runner_grade,
  _first_online_at timestamptz,
  _lifetime_trips  int,
  _grace_days      int,
  _min_trips       int
)
returns public.runner_grade
language sql
stable
as $$
  -- `stable`, not `immutable`: it reads now(). Marking a function immutable
  -- when it is not lets the planner constant-fold it, which for a grace window
  -- means a rider's grade could be decided by a clock reading from whenever the
  -- plan was made.
  select case
    when _first_online_at is null
      or _first_online_at > now() - make_interval(days => _grace_days)
      or coalesce(_lifetime_trips, 0) < _min_trips
    then greatest(_computed, 'silver'::public.runner_grade)
    else _computed
  end;
$$;

comment on function public.runner__grade_floor(public.runner_grade, timestamptz, int, int, int) is
  'The new-rider floor (pre-mortem 5.3): inside the grace window, or under the lifetime trip floor, a rider ranks silver and never bronze.';

-- ----------------------------------------------------------------------------
-- 2. Seam 6 — dispatch__plan_boost (contract §3)
-- ----------------------------------------------------------------------------
--
-- AMAKA: this is yours to implement in 20260911000004_runner_plans.sql. Return
-- the runner's active plan's `dispatch_boost` and clamp it to 0..2. The check
-- constraint on `subscription_plans.dispatch_boost` is the first guard, this
-- function is the second, and `find_dispatch_candidates` clamps again at the
-- call site as the third. Three guards on one number is not paranoia: it is the
-- number that decides whether Errand is pay-to-play, and the grade gap it must
-- never cross is only 10 points wide.
--
-- A lapsed, cancelled, suspended or expired subscription returns 0. Money buys
-- the boost only while the money is actually arriving.
--
-- Created only when absent. Amaka's migration is 000004 and this one is 000006,
-- so a plain `create or replace` here would silently overwrite her working
-- implementation with `select 0` every time the stack is replayed from
-- scratch — dispatch boost dead, and nothing in the logs to say so. See
-- 08-FINDINGS.md.

do $$
begin
  if to_regprocedure('public.dispatch__plan_boost(uuid)') is null then
    execute $fn$
      create function public.dispatch__plan_boost(_runner_id uuid)
      returns int
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        -- STUB (Ngozi, 20260911000006). Replaced by Amaka in 20260911000004.
        select 0;
      $body$;
    $fn$;
  end if;
end $$;

comment on function public.dispatch__plan_boost(uuid) is
  'Seam 6 (contract §3). The runner plan dispatch tie-break: 0..2, never more. Owned by Amaka; Ngozi ships the stub so dispatch does not depend on the plans migration landing first.';

-- ----------------------------------------------------------------------------
-- 3. The score
-- ----------------------------------------------------------------------------
--
-- 0-100 over a rolling window, from the five components in design §4.2.
--
--   acceptance  25   offers accepted / offers answered
--   completion  25   delivered / (delivered + abandoned after accepting)
--   on-time     20   delivered by the ETA quoted when the rider went en route
--   rating      20   the window's average stars, scaled from the 1-5 range
--   activity    10   trips in the window, capped so it cannot be farmed
--
-- Two rules that are easy to get wrong and matter a great deal:
--
-- 1. A component with no data is NOT scored as zero. It is left out and the
--    remaining weights are scaled up. A rider with no ratings yet must not be
--    punished for a rating nobody gave them.
--
-- 2. A decline with a reason inside 5 seconds is excluded from acceptance
--    entirely — not counted as an accept, not counted as a decline. A rider
--    turning down an unsafe trip and a rider ignoring their phone are not the
--    same thing, and scoring them the same teaches riders to let offers expire
--    in silence, which is worse for everyone (design §5.4).

create or replace function public.runner_score_recompute(_runner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  -- A decline this fast, with a reason, is a decision rather than neglect.
  c_fast_decline_ms constant int := 5000;

  v_runner          public.runners%rowtype;
  v_window_days     int;
  v_grace_days      int;
  v_min_trips       int;
  v_platinum_trips  int;
  v_activity_target int;
  v_w               jsonb;
  v_from            timestamptz;
  v_now             timestamptz := now();

  v_off_total       int := 0;
  v_off_accepted    int := 0;
  v_off_fast        int := 0;
  v_done            int := 0;
  v_abandoned       int := 0;
  v_ontime_num      int := 0;
  v_ontime_den      int := 0;
  v_rating_avg      numeric;
  v_rating_count    int := 0;
  v_trips           int := 0;

  v_earned          numeric := 0;
  v_measured        numeric := 0;
  v_components      jsonb := '{}'::jsonb;
  v_score           int := 0;
  v_grade           public.runner_grade;
  v_effective       public.runner_grade;
  v_prev_grade      public.runner_grade;
  v_floored         boolean := false;
  v_floor_reason    text;
  v_breakdown       jsonb;
  v_next            jsonb;

  v_rate            numeric;   -- one component's working
  v_points          numeric;
begin
  select * into v_runner from public.runners r where r.user_id = _runner_id;
  if not found then
    -- Reached from the delivery trigger for an order whose runner row has gone.
    -- Raising here would abort a settlement, so it does not.
    return jsonb_build_object('runner_id', _runner_id, 'skipped', true, 'reason', 'no_runner');
  end if;

  v_window_days     := public.score__setting_int('score.window_days', 30);
  v_grace_days      := public.score__setting_int('score.new_runner_grace_days', 30);
  v_min_trips       := public.score__setting_int('score.min_trips_for_grade', 20);
  -- design §4.2: platinum needs 50 trips in the window. Read from settings when
  -- an operator has added the key, otherwise the published number.
  v_platinum_trips  := public.score__setting_int('score.platinum_min_trips', 50);
  -- Full activity marks at the volume platinum asks for. Capped, so a rider
  -- cannot farm the component by taking every short hop in town.
  v_activity_target := greatest(1, v_platinum_trips);
  v_w               := public.score__weights();
  v_from            := v_now - make_interval(days => v_window_days);
  v_prev_grade      := v_runner.grade;

  -- acceptance ---------------------------------------------------------------
  select
    count(*) filter (
      where f.status in ('accepted', 'declined', 'expired')
        and not (f.status = 'declined'
                 and f.decline_reason is not null
                 and coalesce(f.responded_within_ms, 2147483647) <= c_fast_decline_ms)),
    count(*) filter (where f.status = 'accepted'),
    count(*) filter (
      where f.status = 'declined'
        and f.decline_reason is not null
        and coalesce(f.responded_within_ms, 2147483647) <= c_fast_decline_ms)
    into v_off_total, v_off_accepted, v_off_fast
  from public.runner_offers f
  where f.runner_id = _runner_id
    and f.offered_at >= v_from;

  -- completion, on-time, activity --------------------------------------------
  -- Only orders the rider actually accepted, and only terminal ones. A customer
  -- or a vendor cancelling after acceptance is not the rider abandoning a job,
  -- so it is excluded from both sides rather than counted against them.
  with mine as (
    select o.id, o.status, o.delivered_at
    from public.orders o
    where o.runner_id = _runner_id
      and o.accepted_at >= v_from
      and o.status not in ('runner_accepted', 'picked_up', 'en_route')
  ),
  quoted as (
    -- The ETA quoted when the rider went en route. orders.eta_minutes is
    -- cleared on delivery, so the en_route order_event is the only surviving
    -- record of what the customer was promised.
    select m.delivered_at,
           e.created_at as en_route_at,
           (e.payload ->> 'eta_minutes')::int as eta_minutes
    from mine m
    join lateral (
      select ev.created_at, ev.payload
      from public.order_events ev
      where ev.order_id = m.id and ev.type = 'en_route'
      order by ev.created_at desc
      limit 1
    ) e on true
    where m.delivered_at is not null
  )
  select
    (select count(*) from mine where delivered_at is not null),
    (select count(*) from mine where delivered_at is null and status = 'disputed'),
    (select count(*) from quoted
      where eta_minutes is not null
        and delivered_at <= en_route_at + make_interval(mins => eta_minutes)),
    (select count(*) from quoted where eta_minutes is not null)
    into v_done, v_abandoned, v_ontime_num, v_ontime_den;

  v_trips := v_done;

  -- rating -------------------------------------------------------------------
  select round(avg(g.stars)::numeric, 2), count(*)
    into v_rating_avg, v_rating_count
  from public.ratings g
  where g.rated_user_id = _runner_id
    and g.created_at >= v_from;

  -- No stars inside the window: fall back to the lifetime average the rider
  -- already carries, rather than dropping the component and quietly reweighting
  -- everything else for anyone having a quiet month.
  if v_rating_count = 0 and v_runner.ratings_count > 0 then
    v_rating_avg   := v_runner.rating_avg;
    v_rating_count := v_runner.ratings_count;
  end if;

  -- components ---------------------------------------------------------------
  if v_off_total > 0 then
    v_rate   := v_off_accepted::numeric / v_off_total;
    v_points := round(v_rate * (v_w ->> 'acceptance')::numeric, 2);
    v_earned := v_earned + v_points;
    v_measured := v_measured + (v_w ->> 'acceptance')::numeric;
  else
    v_rate := null; v_points := 0;
  end if;
  v_components := v_components || jsonb_build_object('acceptance', jsonb_build_object(
    'weight', (v_w ->> 'acceptance')::numeric, 'measured', v_off_total > 0,
    'numerator', v_off_accepted, 'denominator', v_off_total,
    'rate', v_rate, 'points', v_points,
    'excluded_fast_declines', v_off_fast,
    'label', case when v_off_total > 0
                  then v_off_accepted || ' of ' || v_off_total || ' offers accepted'
                  else 'No offers yet' end));

  if (v_done + v_abandoned) > 0 then
    v_rate   := v_done::numeric / (v_done + v_abandoned);
    v_points := round(v_rate * (v_w ->> 'completion')::numeric, 2);
    v_earned := v_earned + v_points;
    v_measured := v_measured + (v_w ->> 'completion')::numeric;
  else
    v_rate := null; v_points := 0;
  end if;
  v_components := v_components || jsonb_build_object('completion', jsonb_build_object(
    'weight', (v_w ->> 'completion')::numeric, 'measured', (v_done + v_abandoned) > 0,
    'numerator', v_done, 'denominator', v_done + v_abandoned,
    'rate', v_rate, 'points', v_points,
    'label', case when (v_done + v_abandoned) > 0
                  then v_done || ' of ' || (v_done + v_abandoned) || ' accepted jobs finished'
                  else 'No accepted jobs yet' end));

  if v_ontime_den > 0 then
    v_rate   := v_ontime_num::numeric / v_ontime_den;
    v_points := round(v_rate * (v_w ->> 'on_time')::numeric, 2);
    v_earned := v_earned + v_points;
    v_measured := v_measured + (v_w ->> 'on_time')::numeric;
  else
    v_rate := null; v_points := 0;
  end if;
  v_components := v_components || jsonb_build_object('on_time', jsonb_build_object(
    'weight', (v_w ->> 'on_time')::numeric, 'measured', v_ontime_den > 0,
    'numerator', v_ontime_num, 'denominator', v_ontime_den,
    'rate', v_rate, 'points', v_points,
    'label', case when v_ontime_den > 0
                  then v_ontime_num || ' of ' || v_ontime_den || ' delivered by the time you quoted'
                  else 'No timed deliveries yet' end));

  -- 1-5 scaled to 0-1: one star is zero, five stars is full marks.
  if v_rating_count > 0 and v_rating_avg is not null then
    v_rate   := greatest(0, least(1, (v_rating_avg - 1) / 4.0));
    v_points := round(v_rate * (v_w ->> 'rating')::numeric, 2);
    v_earned := v_earned + v_points;
    v_measured := v_measured + (v_w ->> 'rating')::numeric;
  else
    v_rate := null; v_points := 0;
  end if;
  v_components := v_components || jsonb_build_object('rating', jsonb_build_object(
    'weight', (v_w ->> 'rating')::numeric, 'measured', v_rating_count > 0,
    'numerator', v_rating_avg, 'denominator', 5,
    'rate', v_rate, 'points', v_points, 'ratings_count', v_rating_count,
    'label', case when v_rating_count > 0
                  then v_rating_avg || ' stars from ' || v_rating_count || ' ' ||
                       case when v_rating_count = 1 then 'rating' else 'ratings' end
                  else 'No ratings yet' end));

  if v_trips > 0 then
    v_rate   := least(1, v_trips::numeric / v_activity_target);
    v_points := round(v_rate * (v_w ->> 'activity')::numeric, 2);
    v_earned := v_earned + v_points;
    v_measured := v_measured + (v_w ->> 'activity')::numeric;
  else
    v_rate := null; v_points := 0;
  end if;
  v_components := v_components || jsonb_build_object('activity', jsonb_build_object(
    'weight', (v_w ->> 'activity')::numeric, 'measured', v_trips > 0,
    'numerator', v_trips, 'denominator', v_activity_target,
    'rate', v_rate, 'points', v_points,
    'label', v_trips || ' ' || case when v_trips = 1 then 'trip' else 'trips' end ||
             ' in the last ' || v_window_days || ' days'));

  -- the number ---------------------------------------------------------------
  if v_measured > 0 then
    v_score := greatest(0, least(100, round(100 * v_earned / v_measured)::int));
  else
    v_score := 0;
  end if;

  -- The computed grade (design §4.2). The trip floors count trips in the
  -- WINDOW: the score is a rolling 30 days, so the volume behind it has to be.
  v_grade := (case
    when v_score >= 85 and v_trips >= v_platinum_trips then 'platinum'
    when v_score >= 70 and v_trips >= v_min_trips      then 'gold'
    when v_score >= 50 and v_trips >= v_min_trips      then 'silver'
    else 'bronze'
  end)::public.runner_grade;

  -- What the next grade needs, so the number is something a rider can act on.
  v_next := case v_grade
    when 'platinum' then jsonb_build_object('grade', null)
    when 'gold'     then jsonb_build_object('grade', 'platinum', 'score_needed', 85, 'trips_needed', v_platinum_trips)
    when 'silver'   then jsonb_build_object('grade', 'gold',     'score_needed', 70, 'trips_needed', v_min_trips)
    else                 jsonb_build_object('grade', 'silver',   'score_needed', 50, 'trips_needed', v_min_trips)
  end;

  -- The effective grade: the new-rider floor, then the admin override on top.
  v_effective := public.runner__grade_floor(
    v_grade, v_runner.first_online_at, v_runner.trips_count, v_grace_days, v_min_trips);
  v_floored := v_effective is distinct from v_grade;
  if v_floored then
    v_floor_reason := case
      when v_runner.first_online_at is null
        or v_runner.first_online_at > v_now - make_interval(days => v_grace_days)
      then 'New rider — you rank as silver for your first ' || v_grace_days || ' days'
      else 'New rider — you rank as silver until you have ' || v_min_trips || ' trips'
    end;
  end if;
  if v_runner.grade_override is not null
     and (v_runner.grade_override_until is null or v_runner.grade_override_until > v_now) then
    v_effective := v_runner.grade_override;
  end if;

  v_breakdown := jsonb_build_object(
    'runner_id',       _runner_id,
    'score',           v_score,
    'grade',           v_grade,
    'effective_grade', v_effective,
    'window_days',     v_window_days,
    'window_start',    v_from,
    'computed_at',     v_now,
    'trips_in_window', v_trips,
    'enough_data',     v_measured > 0,
    'measured_weight', v_measured,
    'earned_points',   round(v_earned, 2),
    'components',      v_components,
    'grade_floor',     jsonb_build_object('applied', v_floored, 'reason', v_floor_reason),
    'override',        case when v_runner.grade_override is not null
                            then jsonb_build_object('grade', v_runner.grade_override,
                                                    'until', v_runner.grade_override_until,
                                                    'note',  v_runner.grade_override_note)
                       end,
    'next_grade',      v_next);

  update public.runners
     set score             = v_score,
         grade             = v_grade,
         score_computed_at = v_now,
         score_breakdown   = v_breakdown
   where user_id = _runner_id;

  if v_prev_grade is distinct from v_grade then
    perform public.runner__audit(_runner_id, 'grade.changed', 'runner', _runner_id,
      jsonb_build_object('from', v_prev_grade, 'to', v_grade, 'score', v_score,
                         'trips_in_window', v_trips));
  end if;

  return v_breakdown;
end;
$$;

comment on function public.runner_score_recompute(uuid) is
  'Recompute one runner''s score and grade over the rolling window and store the working in runners.score_breakdown. Called by the delivery trigger and by the nightly cron; never raises on missing data, because it runs inside settlement.';

-- Every runner, nightly. Returns a summary rather than a row each — the detail
-- lives in each rider's score_breakdown.
create or replace function public.runner_score_recompute_all()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_started timestamptz := clock_timestamp();
  v_n       int := 0;
  v_changed int := 0;
  v_before  public.runner_grade;
  r         record;
begin
  for r in select user_id, grade from public.runners order by user_id loop
    v_before := r.grade;
    perform public.runner_score_recompute(r.user_id);
    v_n := v_n + 1;
    if (select g.grade from public.runners g where g.user_id = r.user_id) is distinct from v_before then
      v_changed := v_changed + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'runners', v_n,
    'grades_changed', v_changed,
    'took_ms', round(extract(epoch from (clock_timestamp() - v_started)) * 1000)::int,
    'at', now());
end;
$$;

comment on function public.runner_score_recompute_all() is
  'Nightly rebuild of every runner score and grade. Scheduled as runner-score-nightly at 00:20.';

-- ----------------------------------------------------------------------------
-- 4. The grade
-- ----------------------------------------------------------------------------

-- The grade dispatch actually uses. Kept a single-statement `language sql`
-- function on purpose: the planner can inline it, so calling it per candidate
-- costs one primary-key lookup rather than a function call.
--
-- Precedence, and the order matters:
--   1. an unexpired admin override — the final word, including over the floor,
--      because an admin who deliberately grades a rider down for abuse must not
--      have grace quietly undo it
--   2. the new-rider floor
--   3. the computed grade
create or replace function public.runner_effective_grade(_runner_id uuid)
returns public.runner_grade
language sql
stable
security definer
set search_path = public
as $$
  select case
    when r.grade_override is not null
     and (r.grade_override_until is null or r.grade_override_until > now())
    then r.grade_override
    else public.runner__grade_floor(
           r.grade, r.first_online_at, r.trips_count,
           public.score__setting_int('score.new_runner_grace_days', 30),
           public.score__setting_int('score.min_trips_for_grade', 20))
  end
  from public.runners r
  where r.user_id = _runner_id;
$$;

comment on function public.runner_effective_grade(uuid) is
  'The grade dispatch ranks on: an unexpired admin override, else the computed grade with the new-rider floor applied. find_dispatch_candidates computes the same thing inline for speed; scripts/qa/dispatch-adr004.mjs asserts the two never disagree.';

-- Admin override. Grade is earned and cannot be bought, but it can be corrected:
-- a rider wrongly punished by a bad week of customer ratings, or one being
-- graded down while a complaint is investigated. Both need a reason and both
-- should expire.
create or replace function public.admin_set_runner_grade(
  _runner_id uuid,
  _grade     text,
  _note      text,
  _until     timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_note    text := nullif(trim(coalesce(_note, '')), '');
  v_grade   public.runner_grade;
  v_before  jsonb;
  v_after   jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if _grade is null or _grade not in ('bronze', 'silver', 'gold', 'platinum') then
    raise exception 'bad_grade' using errcode = 'P0001', detail = 'bronze, silver, gold or platinum';
  end if;
  if v_note is null then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  if _until is not null and _until <= now() then
    raise exception 'bad_expiry' using errcode = 'P0001', detail = 'the expiry must be in the future';
  end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  v_grade := _grade::public.runner_grade;
  select jsonb_build_object('grade', r.grade, 'override', r.grade_override,
                            'until', r.grade_override_until, 'note', r.grade_override_note)
    into v_before from public.runners r where r.user_id = _runner_id;

  update public.runners
     set grade_override       = v_grade,
         grade_override_by    = auth.uid(),
         grade_override_until = _until,
         grade_override_note  = v_note
   where user_id = _runner_id;

  select jsonb_build_object('grade', r.grade, 'override', r.grade_override,
                            'until', r.grade_override_until, 'note', r.grade_override_note)
    into v_after from public.runners r where r.user_id = _runner_id;

  perform public.runner__audit(_runner_id, 'grade.overridden', 'runner', _runner_id,
    jsonb_build_object('grade', v_grade, 'until', _until, 'note', v_note,
                       'computed_grade', v_before -> 'grade'));
  perform public.admin__audit('runner_grade_overridden', 'runner', _runner_id, v_before, v_after);

  perform public.runner__notify(_runner_id, 'grade_changed',
    'Your dispatch grade is now ' || initcap(_grade),
    v_note || ' Grade decides which jobs reach you first; it does not change what you earn.',
    null, jsonb_build_object('grade', _grade, 'until', _until), true);

  return jsonb_build_object('runner_id', _runner_id, 'grade', v_grade, 'until', _until,
                            'note', v_note, 'effective_grade', public.runner_effective_grade(_runner_id));
end;
$$;

comment on function public.admin_set_runner_grade(uuid, text, text, timestamptz) is
  'Override a rider''s dispatch grade with a reason and an optional expiry. Admin only. Codes: forbidden, bad_grade, reason_required, bad_expiry, runner_not_found.';

create or replace function public.admin_clear_runner_grade_override(_runner_id uuid, _note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_after  jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.runners r where r.user_id = _runner_id) then
    raise exception 'runner_not_found' using errcode = 'P0001';
  end if;

  select jsonb_build_object('grade', r.grade, 'override', r.grade_override,
                            'until', r.grade_override_until, 'note', r.grade_override_note)
    into v_before from public.runners r where r.user_id = _runner_id;

  update public.runners
     set grade_override       = null,
         grade_override_by    = null,
         grade_override_until = null,
         grade_override_note  = null
   where user_id = _runner_id;

  select jsonb_build_object('grade', r.grade, 'override', r.grade_override,
                            'until', r.grade_override_until, 'note', r.grade_override_note)
    into v_after from public.runners r where r.user_id = _runner_id;

  perform public.runner__audit(_runner_id, 'grade.overridden', 'runner', _runner_id,
    jsonb_build_object('cleared', true, 'note', nullif(trim(coalesce(_note, '')), '')));
  perform public.admin__audit('runner_grade_override_cleared', 'runner', _runner_id, v_before, v_after);

  return jsonb_build_object('runner_id', _runner_id, 'grade', v_after -> 'grade',
                            'effective_grade', public.runner_effective_grade(_runner_id));
end;
$$;

comment on function public.admin_clear_runner_grade_override(uuid, text) is
  'Drop a grade override and go back to the earned grade. Admin only. Codes: forbidden, runner_not_found.';

-- ----------------------------------------------------------------------------
-- 5. find_dispatch_candidates v2
-- ----------------------------------------------------------------------------
--
-- Same five arguments, in the same order, with the same meanings. The
-- `dispatch-order` Edge Function calls this and is NOT being redeployed in this
-- build, so the signature is frozen and the two new columns are appended at the
-- end where an older client simply will not read them.
--
-- The ranking is ADR-004 §4.1, and the arithmetic is the guarantee:
--
--     dispatch_rank = (band * 1000) - grade_points - plan_boost
--
-- grade_points tops out at 30 and plan_boost at 2, so the most a rider can
-- subtract is 32 against a band step of 1000. A band is therefore unreachable
-- by any amount of grade or money. Inside a band the grade gap is 10 and the
-- boost cap is 2, so a paid plan can only ever break a tie between equals — a
-- platinum rider on the free plan (-30) always beats a bronze rider on Runner
-- Pro (-2). That is not an accident of the constants; it is the product
-- decision, and `scripts/qa/dispatch-adr004.mjs` fails the build if it stops
-- being true.
--
-- `drop` then `create`: `create or replace` cannot add columns to a function's
-- return type.

drop function if exists public.find_dispatch_candidates(uuid, int, int, uuid[], int);

create function public.find_dispatch_candidates(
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
  trips_count     int,
  grade           public.runner_grade,
  dispatch_rank   int
)
language sql
stable
-- SECURITY INVOKER, exactly as v1 was, and deliberately not changed while the
-- return type was. As invoker, RLS on runner_locations applies to the caller —
-- and there is no select policy on that table for anyone but an admin, so a
-- signed-in customer calling this learns nothing. As `security definer` it
-- would hand them every rider's distance from any pickup point they can name
-- an order id for. The only caller is the dispatch-order Edge Function on the
-- service-role key, which bypasses RLS anyway, so definer buys nothing and
-- costs that.
set search_path = public, extensions
as $$
  -- `as materialized` on both CTEs is load-bearing, not decoration. Without it
  -- the planner flattens them and pushes the settings lookups and the grade
  -- expression into the sort key, where they are evaluated once per candidate:
  -- 14.2 ms for a 200-rider hotspot instead of 6.8 ms. The plans are in
  -- reports/ngozi.md.
  with settings as materialized (
    -- Read once for the whole query, never per candidate.
    select public.score__setting_json('dispatch.grade_points',
             '{"bronze":0,"silver":10,"gold":20,"platinum":30}'::jsonb) as grade_points,
           public.score__setting_int('score.new_runner_grace_days', 30)  as grace_days,
           public.score__setting_int('score.min_trips_for_grade', 20)    as min_trips
  ),
  order_pickup as (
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
  ),
  holding as (
    -- Runners already deciding on another job (contract §5, correction 3).
    -- `active` above catches a rider carrying an order; this catches the
    -- fifteen seconds before that, which nothing did. Two orders leaving the
    -- same pickup point inside one offer TTL is routine at lunchtime, and
    -- without this they go to the same rider — who can only accept one, so the
    -- other expires against them. Under the old arbitrary ordering that was a
    -- lottery. Under this one the highest-graded rider in a band is
    -- deterministically first for every order from that point, so the best
    -- riders would collect the most simultaneous offers and the most expiries,
    -- and expiries are what acceptance rate punishes hardest. The ranking
    -- would have penalised exactly the riders it exists to reward.
    select distinct runner_id
    from public.runner_offers
    where status = 'pending' and expires_at > now()
  ),
  candidates as materialized (
    select
      r.user_id,
      ST_Distance(ll.location, op.pickup_location)::int as distance_meters,
      r.rating_avg,
      r.trips_count,
      -- The effective grade, inline. Identical to runner_effective_grade(); a
      -- QA assertion checks the two never disagree.
      case
        when r.grade_override is not null
         and (r.grade_override_until is null or r.grade_override_until > now())
        then r.grade_override
        else public.runner__grade_floor(r.grade, r.first_online_at, r.trips_count,
                                        s.grace_days, s.min_trips)
      end as grade,
      -- Clamped at the call site as well as inside the seam: this is the number
      -- that decides whether Errand is pay-to-play (ADR-004).
      least(2, greatest(0, coalesce(public.dispatch__plan_boost(r.user_id), 0))) as boost,
      -- Queue age, from `idle_since` — the LATER of going online and finishing
      -- the last job (contract §5, correction 1). Two minutes off a delivery is
      -- not forty minutes of waiting, and a rider who has been on shift since
      -- six must not keep winning ties against everyone who arrived after them.
      -- Finish a run, go to the back of the queue: the rule every motor park
      -- already runs on.
      coalesce(extract(epoch from (now() - greatest(rs.online_since, lj.at))), 0)::bigint as queue_secs,
      s.grade_points
    from public.runners r
    join public.runner_status rs on rs.user_id = r.user_id
    join latest_location ll on ll.user_id = r.user_id
    -- When this rider last stopped being busy, within the current shift.
    -- `placed_at` bounds the scan through the existing (runner_id, placed_at)
    -- index no matter how long the rider's history is — an order lives about an
    -- hour, so nothing placed a day before the shift finishes inside it.
    -- The third branch is the rider who handed a job back to support:
    -- runner_report_problem stamps no timestamp of its own, and for a terminal
    -- order `updated_at` is when it became terminal.
    left join lateral (
      select max(x.at) as at
      from (
        select coalesce(o.delivered_at, o.cancelled_at,
                        case when o.status = 'disputed' then o.updated_at end) as at
        from public.orders o
        where o.runner_id = r.user_id
          and o.placed_at > rs.online_since - interval '1 day'
      ) x
      where x.at > rs.online_since
    ) lj on true
    cross join order_pickup op
    cross join settings s
    where rs.status = 'online'
      and ST_DWithin(ll.location, op.pickup_location, _radius_meters)
      and r.user_id != all (coalesce(_exclude_runners, array[]::uuid[]))
      and r.user_id not in (select runner_id from active)
      and r.user_id not in (select runner_id from declined)
      and r.user_id not in (select runner_id from holding)
  ),
  ranked as (
    select
      c.*,
      -- Bands to 8 km (contract §5, correction 2), matching
      -- dispatch.radius_expansion_km of [3, 5, 8]. Stopping at 3,000 put every
      -- rider from 3.1 km to 7.9 km in one band on the third attempt, which is
      -- precisely the attempt where delivery time is already bad.
      (width_bucket(c.distance_meters, array[500, 1500, 3000, 5000, 8000]) * 1000
        - coalesce((c.grade_points ->> c.grade::text)::int, 0)
        - c.boost)::int as rank_value
    from candidates c
  )
  -- The columns are named after the RETURNS TABLE, so every reference below is
  -- qualified: an unqualified `dispatch_rank` here would be the OUT parameter,
  -- not the column.
  select
    k.user_id,
    k.distance_meters,
    k.rating_avg,
    k.trips_count,
    k.grade,
    k.rank_value
  from ranked k
  order by
    k.rank_value asc,       -- band, then grade, then plan boost
    k.queue_secs desc,      -- longest wait wins
    k.rating_avg desc,      -- then the better-rated rider
    k.distance_meters asc,  -- a deterministic last word, so ties are not arbitrary
    k.user_id
  limit _limit;
$$;

comment on function public.find_dispatch_candidates(uuid, int, int, uuid[], int) is
  'Nearby online runners eligible for this order, ranked by ADR-004: distance band (500 m / 1.5 / 3 / 5 / 8 km), then earned grade, then the plan tie-break, then queue age since the rider was last busy. dispatch_rank is (band * 1000) - grade_points - plan_boost and lower is better. Excludes riders on a job, riders who already refused this one, and riders holding an unexpired offer for any other. Signature frozen — the dispatch-order Edge Function calls it.';

-- Service role only. v1 was left on the default PUBLIC grant, which was
-- survivable because it is security invoker and RLS answered anyone who tried;
-- relying on a second line of defence for a function whose one caller holds the
-- service-role key is not a reason to keep the first one open. The Edge
-- Function is unaffected. It also runs `dispatch__plan_boost`,
-- `runner__grade_floor` and the two settings readers as the caller — invoker
-- functions do not launder EXECUTE — so service_role holds those too, below.
revoke all on function public.find_dispatch_candidates(uuid, int, int, uuid[], int) from public, anon, authenticated;
grant execute on function public.find_dispatch_candidates(uuid, int, int, uuid[], int) to service_role;

-- ----------------------------------------------------------------------------
-- 6. Call sites
-- ----------------------------------------------------------------------------

-- 6a. Recompute the score when a delivery lands.
--
-- A trigger, not an edit to `runner_confirm_delivery`. That function is
-- Obiora's under contract §3 and is being rewritten this week; two agents
-- editing one settlement function is how money systems get corrupted (ADR-003).
-- The trigger fires inside the same transaction as settlement, so the score a
-- rider sees after a delivery already counts that delivery — and it also covers
-- any other path that ever marks an order delivered.
create or replace function public.runner__score_on_delivery()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.runner_id is not null then
    perform public.runner_score_recompute(new.runner_id);
  end if;
  return null;
end;
$$;

comment on function public.runner__score_on_delivery() is
  'Recomputes the rider''s score the moment an order becomes delivered, inside the settling transaction. Exists so that no agent has to edit runner_confirm_delivery (ADR-003).';

drop trigger if exists orders_runner_score_on_delivery on public.orders;
create trigger orders_runner_score_on_delivery
  after update of status on public.orders
  for each row
  when (new.status = 'delivered' and old.status is distinct from 'delivered')
  execute function public.runner__score_on_delivery();

-- 6b. online_since and first_online_at, on every transition.
--
-- Unchanged from 20260909000001 apart from stamping first_online_at, which is
-- what starts the new-rider grace window. The rest of the body is reproduced
-- verbatim rather than patched, because `create or replace` replaces the whole
-- thing and a diff is the only honest way to review it.
create or replace function public.runner_set_status(_status text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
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
    -- The clock the new-rider grace runs on. Stamped once, never moved.
    update public.runners
       set first_online_at = coalesce(first_online_at, now())
     where user_id = v_id;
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
$$;

comment on function public.runner_set_status(text) is
  'Go online or offline. Codes: bad_status, no_runner, runner_suspended (detail = reason), runner_not_verified, active_order (detail = order ref). Returns the runner_today row. Stamps first_online_at on the first ever shift, which is what starts the new-rider grace window.';

-- 6c. admin_force_runner_offline left online_since set.
--
-- A pre-existing bug, not a new one: the column was added on 2026-09-09 and
-- this function was written on 2026-09-07, so it never learned about it. On its
-- own it only made the admin fleet table say a rider had been "online since
-- 6am" while they were offline. Now it decides dispatch queue position, so a
-- rider forced offline and back on would have jumped the queue at every
-- hotspot with a several-hour head start. Same body otherwise.
create or replace function public.admin_force_runner_offline(_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_before jsonb;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select to_jsonb(x) into v_before from public.admin_runner_fleet x where x.user_id = _user_id;
  if v_before is null then raise exception 'runner_not_found' using errcode = 'P0001'; end if;
  if (v_before ->> 'is_suspended')::boolean then raise exception 'runner_suspended' using errcode = 'P0001'; end if;

  insert into public.runner_status (user_id, status, last_seen_at)
  values (_user_id, 'offline', now())
  on conflict (user_id) do update set status = 'offline', online_since = null, last_seen_at = now();

  update public.runner_offers set status = 'expired', responded_at = now()
   where runner_id = _user_id and status = 'pending';

  select to_jsonb(x) into v_row from public.admin_runner_fleet x where x.user_id = _user_id;
  perform public.admin__audit('runner_forced_offline', 'runner', _user_id, v_before, v_row);
  return v_row;
end;
$$;

-- 6d. runner_respond_to_offer records the reason and the response time.
--
-- The third argument is new and defaulted, so the runner PWA's existing
-- two-argument call still resolves through PostgREST. The two-argument function
-- is dropped rather than left alongside, because two overloads that differ only
-- by a defaulted argument make every call ambiguous.
--
-- Why this exists at all: acceptance rate punishes the wrong thing otherwise
-- (design §5.4). A rider declining a trip into an area they do not feel safe in
-- and a rider ignoring their phone would score identically, and riders would
-- learn that the safe move is to say nothing and let the offer expire. So a
-- decline with a reason inside five seconds costs nothing, and a timeout still
-- costs everything.
drop function if exists public.runner_respond_to_offer(uuid, text);

create or replace function public.runner_respond_to_offer(
  _offer_id uuid,
  _action   text,
  _reason   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id      uuid := public.runner__resolve();
  v_offer   public.runner_offers%rowtype;
  v_order   public.orders%rowtype;
  v_active  public.orders%rowtype;
  v_vendor  public.vendors%rowtype;
  v_name    text;
  v_won     int;
  v_reason  text := nullif(trim(coalesce(_reason, '')), '');
  v_ms      int;
  -- The picker's vocabulary. Validated here rather than by a check constraint
  -- so the list can grow with the UI and not with a migration.
  c_reasons constant text[] := array[
    'too_far', 'unsafe_area', 'vehicle_problem', 'load_too_big',
    'wrong_direction', 'taking_a_break', 'other'];
begin
  if _action not in ('accept', 'decline') then
    raise exception 'bad_action' using errcode = 'P0001', detail = coalesce(_action, '');
  end if;
  if v_reason is not null and not (v_reason = any (c_reasons)) then
    raise exception 'bad_reason' using errcode = 'P0001', detail = array_to_string(c_reasons, ', ');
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

  v_ms := greatest(0, (extract(epoch from (now() - v_offer.offered_at)) * 1000)::int);

  if _action = 'decline' then
    update public.runner_offers
       set status              = 'declined',
           responded_at        = now(),
           decline_reason      = v_reason,
           responded_within_ms = v_ms
     where id = _offer_id;
    perform public.runner__audit(v_id, 'offer.declined', 'offer', _offer_id,
      jsonb_build_object('order_id', v_offer.order_id, 'distance_meters', v_offer.distance_meters,
                         'attempt_number', v_offer.attempt_number,
                         'reason', v_reason,
                         'response_ms', v_ms));
    return jsonb_build_object('offer_id', _offer_id, 'order_id', v_offer.order_id, 'status', 'declined',
                              'reason', v_reason, 'active_delivery', null);
  end if;

  -- accept ------------------------------------------------------------------
  perform public.runner__require_active(v_id);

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
     set status = 'accepted', responded_at = now(), responded_within_ms = v_ms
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
                       'response_ms', v_ms));

  return jsonb_build_object(
    'offer_id', _offer_id,
    'order_id', v_order.id,
    'status', 'accepted',
    'active_delivery', public.runner__active_row(v_id)
  );
end;
$$;

comment on function public.runner_respond_to_offer(uuid, text, text) is
  'Accept or decline a live offer, optionally with a decline reason (too_far, unsafe_area, vehicle_problem, load_too_big, wrong_direction, taking_a_break, other). Codes: bad_action, bad_reason, no_runner, runner_suspended, offer_not_found, offer_expired, offer_taken, already_on_delivery (detail = the order ref you are already carrying). A decline with a reason inside 5 seconds does not count against acceptance rate.';

-- ----------------------------------------------------------------------------
-- 7. Grants, cron, backfill
-- ----------------------------------------------------------------------------

-- Internal helpers: nobody through the API.
revoke all on function public.score__setting_int(text, int) from public, anon, authenticated;
revoke all on function public.score__setting_json(text, jsonb) from public, anon, authenticated;
revoke all on function public.score__weights() from public, anon, authenticated;
revoke all on function public.dispatch__grade_points(public.runner_grade) from public, anon, authenticated;
revoke all on function public.dispatch__plan_boost(uuid) from public, anon, authenticated;
revoke all on function public.runner__grade_floor(public.runner_grade, timestamptz, int, int, int) from public, anon, authenticated;
revoke all on function public.runner__score_on_delivery() from public, anon, authenticated;
grant execute on function public.score__setting_int(text, int) to service_role;
grant execute on function public.score__setting_json(text, jsonb) to service_role;
grant execute on function public.score__weights() to service_role;
grant execute on function public.dispatch__grade_points(public.runner_grade) to service_role;
grant execute on function public.dispatch__plan_boost(uuid) to service_role;
grant execute on function public.runner__grade_floor(public.runner_grade, timestamptz, int, int, int) to service_role;

-- runner_score_recompute takes a runner id, so it must never be callable by a
-- client (contract §7: never trust a _runner_id argument from a client). The
-- delivery trigger and the cron reach it as security definer regardless.
revoke all on function public.runner_score_recompute(uuid) from public, anon, authenticated;
revoke all on function public.runner_score_recompute_all() from public, anon, authenticated;
grant execute on function public.runner_score_recompute(uuid) to service_role;
grant execute on function public.runner_score_recompute_all() to service_role;

-- Reading a grade is not sensitive; it is what dispatch ranks on and what a
-- rider is shown.
revoke all on function public.runner_effective_grade(uuid) from public, anon;
grant execute on function public.runner_effective_grade(uuid) to authenticated, service_role;

revoke all on function public.runner_respond_to_offer(uuid, text, text) from public, anon;
grant execute on function public.runner_respond_to_offer(uuid, text, text) to authenticated, service_role;

revoke all on function public.admin_set_runner_grade(uuid, text, text, timestamptz) from public, anon;
revoke all on function public.admin_clear_runner_grade_override(uuid, text) from public, anon;
grant execute on function public.admin_set_runner_grade(uuid, text, text, timestamptz) to authenticated, service_role;
grant execute on function public.admin_clear_runner_grade_override(uuid, text) to authenticated, service_role;

-- Nightly, after the billing sweep at 00:05 and clear of the every-minute jobs.
select cron.schedule('runner-score-nightly', '20 0 * * *', $$select public.runner_score_recompute_all();$$);

-- Backfill -------------------------------------------------------------------

-- first_online_at: the earliest evidence that this rider ever worked — their
-- first "shift.online" audit row, else the first order they accepted, else the
-- day ops onboarded them. Riders already on the platform are not handed a fresh
-- 30-day grace window they have not earned.
update public.runners r
   set first_online_at = coalesce(
     (select min(a.created_at) from public.runner_audit_log a
       where a.runner_id = r.user_id and a.action = 'shift.online'),
     (select min(o.accepted_at) from public.orders o where o.runner_id = r.user_id),
     r.created_at)
 where r.first_online_at is null;

-- responded_within_ms for offers that were answered before the column existed.
update public.runner_offers
   set responded_within_ms = greatest(0, (extract(epoch from (responded_at - offered_at)) * 1000)::int)
 where responded_within_ms is null
   and responded_at is not null
   and status in ('accepted', 'declined');

-- Everyone gets a real score and grade the moment this migration lands, rather
-- than sitting at a default bronze until the first nightly run.
select public.runner_score_recompute_all();
