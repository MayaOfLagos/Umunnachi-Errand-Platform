# Ngozi — score, grade, and real dispatch priority

Branch `money/ngozi` · migration `supabase/migrations/20260911000006_runner_score.sql`

**Status: built and tested, not pushed.** The queue is at `000002`; mine is `000006`, so it waits on Chidi, Amaka and Emeka. Everything below was run against the live linked project inside a transaction that ends in `rollback`, so the schema change has been exercised against real data without touching it. `pnpm db:types` and the final live seed run are the only things the push still owes.

---

## The question

> Twelve riders are waiting outside a busy eatery and three orders come in — who gets them, and why?

Before this migration the honest answer was *whoever the database returned first*. `find_dispatch_candidates` ordered by `distance asc, rating_avg desc, trips_count desc`; at a hotspot every rider is 50 m away with the same 4.7 stars, so the two tie-breaks decided nothing. And `priority_dispatch` — in the Pro plan, locked on lapse, rendered by both apps, ₦15,000 a month — had never been consulted by dispatch at all.

The answer now, in one expression:

```
dispatch_rank := (band * 1000) - grade_points - plan_boost      -- lower wins
```

| Layer | Worth | Why it cannot be crossed |
| --- | --- | --- |
| Distance band | 1,000 per band — 500 m / 1.5 / 3 / 5 / 8 km | The most a rider can subtract is 32. A band is unreachable. |
| Grade | 0 / 10 / 20 / 30 | Earned. 10 between grades against a boost capped at 2. |
| Plan boost | 0 / 1 / 2 | Checked by a constraint, by the seam, and again at the call site. |
| Queue age | tie-break | Time since you were last **busy**, not since you logged on. |

A paying rider one band further away can never beat a closer one. A paying rider can never beat a better rider in the same band. Both are asserted, not asserted about.

### Contract §5 was corrected after the first version of this, and all three corrections are in

The supervisor took three findings off the first build and rewrote §5 around them. They are implemented here, and each has its own assertion rather than a note saying it was done.

1. **Queue age counts from `idle_since` — the later of going online and finishing the last job.** `online_since` alone meant a rider twelve hours into a shift won every tie all day, including two minutes after dropping a delivery, against someone who had genuinely been waiting forty. Finish a run, go to the back of the queue: the rule every motor park already runs on, and the one thing riders would have checked first. Computed in SQL rather than maintained as a column, so there is no call site anywhere to forget — a lateral bounded by `placed_at` so it costs 3 µs per rider however long their history is. It also counts the rider who handed a job back to support, whom `runner_report_problem` leaves with no timestamp of its own.
2. **The bands run to 8 km**, matching `dispatch.radius_expansion_km` of `[3, 5, 8]`. They stopped at 3 km, so on the third attempt — the one where delivery time is already bad — 3.1 km and 7.9 km ranked as equidistant and grade decided between them.
3. **A rider already holding a live offer is not a candidate.** Two orders leaving one pickup point inside a 15-second TTL is routine at lunchtime, and the same rider can only accept one, so the other expires against them. The old arbitrary ordering made that a lottery; this ranking made it systematic, handing the best rider in a band the most simultaneous offers and therefore the most expiries — the thing acceptance rate punishes hardest. The exclusion lifts the moment the offer expires (assertion 21), or dispatch would strand a rider nobody answered for.

---

## Evidence

Everything here was produced with `scripts/qa/migration-dry-run.mjs`, which I wrote for this
and left behind for the four agents still queued: it wraps a migration and your assertions in
`begin; … rollback;` and sends them through `supabase db query --linked`, so the whole file runs
against the real Postgres, the real schema and the real seeded data and leaves nothing behind.
Its two blind spots are in `08-FINDINGS.md`, and one of them cost me a defect.

### 1. ADR-004 and the acceptance criteria — 21/21

`node scripts/qa/dispatch-adr004.mjs` (SQL in `scripts/qa/dispatch-adr004.sql`). Real riders moved to exact distances from a real pickup with `ST_Project`, real grades, a real plan-boost function standing in for Amaka's, and the real `find_dispatch_candidates`. One transaction, `rollback` at the end — safe against the shared project.

```
PASS  1 Platinum on the free plan outranks bronze on Runner Pro, same band
          1:platinum rank -30 | 2:bronze rank -2
PASS  2 A plan boost of 99 is clamped and still cannot cross a grade
          1:platinum rank -30 | 2:bronze rank -2
PASS  3 A bronze rider 300 m away beats a gold rider 2 km away
          2:bronze 300m rank 0 | 1:gold 2000m rank 1978
PASS  4 Eight riders, one band, one grade, no plans: the longest wait wins
          2 > 8 > 4 > 6 > 3 > 7 > 1 > 5        (online 410, 300, 240, 150, 90, 60, 35, 12 min)
PASS  5 A rider who first went online yesterday with 2 trips ranks silver, not bronze
          1:silver | 2:bronze
PASS  6 The new-rider floor never lowers a grade a rider has already earned
PASS  7 An unexpired admin override beats the new-rider floor
PASS  8 An expired override falls back to the earned grade
PASS  9 find_dispatch_candidates and runner_effective_grade() agree on every candidate
PASS 10 No grade and no boost can move a rider out of their distance band
          bands 0-3 x 4 grades x boosts 0-2, both sides
PASS 11 Inside a band, a paid plan never outranks a better grade
PASS 12 A decline in 3 seconds with a reason leaves the acceptance denominator
          fast decline with a reason: 1/2 (1 excluded) | slow: 1/3 (0) | fast, no reason: 1/3 (0)
PASS 13 The same decline after 12 seconds does count, and so does a silent timeout
PASS 14 The dispatch-order Edge Function (service_role) can still call dispatch
          10 candidates returned
PASS 15 A signed-in user cannot ask where every rider is standing
          permission denied, as it should be
PASS 16 dispatch__plan_boost is Amaka's implementation, not the stub
          no runner plans yet — nothing to check
PASS 17 A rider two minutes off a delivery loses the tie to one who has waited forty
          2:silver > 1:silver          (slot 1 on shift 400 min, job 2 min ago; slot 2 on 40 min, no job)
PASS 18 With nobody freshly off a job, the longest shift still wins the tie
          1 > 2
PASS 19 A bronze rider at 3.1 km beats a gold rider on a plan at 7.9 km
          2:bronze 3100m rank 3000 | 1:gold 7900m rank 3978
PASS 20 A rider already holding an unexpired offer is not offered a second job
          2 offered (slot 1 is holding one, slot 2 is not)
PASS 21 The exclusion lifts as soon as the offer they were holding expires
          1, 2 offered
```

17 through 21 are the supervisor's three §5 corrections. 18 and 21 are the other halves
nobody asked for and both matter: queue age must still reward the longest shift when
nobody has had a job, or the correction just moves the unfairness, and the pending-offer
exclusion must lift on expiry, or a rider nobody answers for is quietly removed from
dispatch until they take a job they are no longer being offered.

14 and 15 exist because everything above them runs as the migration role, which is a
superuser and therefore proves nothing about grants. They `set local role` to the two
roles that actually reach this function and check both directions. See "Two defects I
found in my own migration" below for why that turned out to matter.

16 is the standing guard on seam 6, and it reports "nothing to check" until Amaka's
migration lands — at which point a rider on a boosted plan had better get their boost out
of the seam. Separately, the guard itself was tested by replaying the two migrations in
their real order in a rolled-back transaction: build Amaka's implementation the way
`000004` will, run `000006` on top, ask for the boost again.

```
after Amaka 000004 | boost 2 | setup
after Ngozi 000006 | boost 2 | PASS - Amaka survived
```

With a plain `create or replace` in `000006` that second line is 0.

Assertions 10 and 11 are the ones worth keeping. The scenarios prove the ranking works for the cases in the task; 10 and 11 prove it for **every** combination of band, grade and boost by exhausting them, which is the property ADR-004 actually claims. Assertion 2 is the guard against the failure mode pre-mortem 5.7 names — a well-meaning tweak widening the boost — by feeding in a boost of 99 and checking the gap is still exactly 28.

### 2. `explain analyze` — dispatch under load

Dispatch runs on every order, so it was measured against a hotspot far busier than Umunnachi is: **200 online riders** with fresh pings inside a 3 km radius, four location rows each so `distinct on` has work to do, and a `dispatch__plan_boost` that reads a table rather than the `select 0` stub (measuring the stub and calling it fast would be measuring nothing).

| | v1 (distance, rating, trips) | v2 as first written | v2 before §5 correction | v2 shipped |
| --- | --- | --- | --- | --- |
| Function call | 1.6 ms* | 14.6 ms | 6.0 ms | **8.2 ms** |
| Buffers | 794 | 2,431 | 1,198 | 1,607 |

\* v1 measured as the query body; it is not a `security definer` call.

The 14.6 → 6.0 step is two words of CTE materialisation, below. The 6.0 → 8.2 step is the
§5 correction: `idle_since` needs the rider's last finished job, which is a lateral per
candidate. Measured on its own that lateral is **0.94 ms for 206 riders** — 3 µs each,
through the existing `(runner_id, placed_at)` index, because the subquery is bounded by
`placed_at > online_since - 1 day` rather than by the rider's whole history. A rider with
ten thousand deliveries behind them costs the same as one with ten.

8.2 ms, once per dispatch attempt, against a 15-second offer TTL.

The difference between the two v2 columns is two words. Without `as materialized`, the planner flattens the `settings` and `candidates` CTEs and evaluates the settings lookups and the grade expression **once per candidate**, inside the sort key:

```
Sort Key: ((((width_bucket(...) * 1000)
  - COALESCE(((score__setting_json('dispatch.grade_points', ...) ->> (CASE WHEN ... THEN r.grade_override
      ELSE runner__grade_floor(r.grade, r.first_online_at, r.trips_count,
        score__setting_int('score.new_runner_grace_days', 30),
        score__setting_int('score.min_trips_for_grade', 20)) END)::text))::integer, 0))
  - LEAST(2, GREATEST(0, COALESCE(dispatch__plan_boost(r.user_id), 0))))), ...
```

With it, three settings reads for the whole query:

```
Limit (actual time=6.822..6.831 rows=5 loops=1)
  Buffers: shared hit=1198, local hit=2
  CTE settings
    ->  Result (actual time=0.298..0.298 rows=1 loops=1)
  CTE candidates
    ->  Nested Loop (actual time=0.741..6.364 rows=200 loops=1)
          Join Filter: st_dwithin(loc.location, orders_1.pickup_location, '3000'::double precision, true)
          ->  Hash Join (actual time=0.219..0.677 rows=200 loops=1)
                ->  Unique (actual time=0.018..0.385 rows=200 loops=1)
                      ->  Index Scan using runner_locations_default_user_idx on runner_locations_default
                            Index Cond: (recorded_at > (now() - '00:01:30'::interval))
                ->  Hash (rows=210) -> Seq Scan on runners r
          ->  Index Scan using runner_status_pkey on runner_status rs (loops=200)
  ->  Sort  Sort Method: top-N heapsort  Memory: 26kB
Execution Time: 6.831 ms
```

Of the 5.2 ms v2 adds over v1, **2.6 ms is `dispatch__plan_boost` alone** — 200 `security definer` calls at roughly 13 µs each (measured by substituting a literal 0: 4.19 ms). That is the price of keeping seam 6 a seam rather than joining Amaka's tables directly, and at a 15-second offer TTL it is worth paying: the alternative couples dispatch to a migration that had not landed and to table names that are not mine.

What is *not* fixed here and was not before: `ST_DWithin` is a join filter, not an index condition, because the candidate set comes out of the `latest_location` CTE and there is no GiST index to use on it. Same in v1. It is the 200-row nested loop and it is where the remaining time goes.

### 3. The delivery trigger fires inside settlement, and settlement still balances

Contract §3 and ADR-003 say nobody but Obiora edits `runner_confirm_delivery`. So the recompute is an `after update of status on public.orders` trigger instead — same transaction, same effect, no call site in his function, and it covers any other path that ever marks an order delivered. Proved by poisoning a rider's score, stepping a real delivered order back to `en_route` and forward again:

```
before           score_computed_at 2020-01-01   score  1
stepped back     score_computed_at 2020-01-01   score  1     -- en_route: nothing fires
delivered again  score_computed_at 2026-09-11   score 57     -- recomputed inside the statement
settlement check balanced = true
```

### 4. What the demo data scored *before* the seed rework

Run against the existing demo database, which is the point:

```
Sopuruchi Umeh   68  bronze -> silver(grace)  10 trips in window  10 of 15 offers accepted
Nnaemeka Ibe     65  bronze -> silver(grace)  15                  15 of 35
Tobe Onwuka      64  bronze -> silver(grace)  14                  14 of 38
Obiora Nwankwo   61  bronze -> silver(grace)  19                  19 of 42
Uchenna Nnaji    61  bronze -> silver(grace)  15                  15 of 39
Chukwudi Okoro   60  bronze -> silver(grace)   9                   9 of 32
Chisom Mbah      60  bronze -> silver(grace)  17                  17 of 37
Kingsley Agu     60  bronze -> silver(grace)  16                  16 of 39
Ifeanyi Eze      57  bronze -> silver(grace)  12                  12 of 31
Emeka Ude        55  bronze -> silver(grace)  11                  11 of 34
```

Ten riders, every one bronze, every one lifted to silver by grace because none had 20 trips inside the window, scores in a 13-point band. Dispatch would have tied all ten at a hotspot and fallen through to queue age every time — a truthful result for that data, and a useless demonstration of a ranking whose job is telling riders apart. The cause was volume, not the formula: 250 orders over 45 days across ten riders is ~12 trips each in the window, and the floors ask for 20 and 50.

### 5. The seed now earns the grades instead of writing them

No grade is written anywhere. The seed builds the histories and then calls `runner_score_recompute_all()` and prints what the RPC made of them, warning if the spread ever collapses. Simulated across seven different RNG seeds before touching the database:

```
seed 12345: gold silver platinum gold silver silver(grace) bronze silver(grace) silver(grace) silver(grace)
seed 777:   gold silver platinum gold silver silver(grace) bronze silver(grace) silver(grace) silver(grace)
seed 90210: gold bronze platinum gold silver silver(grace) bronze silver(grace) silver(grace) silver(grace)
seed 424242:gold silver platinum gold silver silver(grace) bronze silver(grace) silver(grace) silver(grace)
seed 8:     gold silver platinum gold silver silver(grace) bronze silver(grace) silver(grace) silver(grace)
seed 55:    gold silver platinum gold gold   silver(grace) bronze silver(grace) silver(grace) silver(grace)
seed 991:   gold silver platinum gold silver silver(grace) bronze silver(grace) silver(grace) silver(grace)
```

One platinum (~55 trips in the window, 96 % acceptance), two gold, two silver, **one bronze earned the hard way** — 25 trips, 32 % acceptance, 15 % on time, 2.3 stars — and four inside new-rider grace ranking silver. The earned bronze matters: without it the ADR-004 assertion has no real bronze rider to beat, and the grace rule cannot be seen doing anything.

Trips are dealt by *deficit* rather than at random. A random draw over ~210 trips has a standard deviation of about six per rider, which is enough to push the busiest rider under the 50-trip platinum floor on one run and over it on the next, and a demo that is platinum on Tuesday and gold on Wednesday teaches nobody anything. Order volume inside the 30-day window is roughly doubled, which reads as a platform three weeks further along and gives the floors something to bite on.

The seed also gained a case it never had: an order accepted, picked up and then handed back to support. Every `disputed` order in the demo database until now was one that had been **delivered first** and argued about afterwards, so completion rate — 25 of the 100 points — had nothing to measure.

### 6. The decline reason picker

Screenshots in `docs/money-build/reports/ngozi/`: `decline-360.png`, `decline-320.png`, `decline-430.png`, `decline-360-dark.png`, and `offer-360.png` for the takeover it opens from.

Design §5.4: a rider declining a trip into an area they do not feel safe in and a rider ignoring their phone were scored identically. Score them the same and riders learn that the cheap move is to say nothing and let the offer expire — worse for the customer, worse for the vendor, worse for the next rider who gets the job fifteen seconds later than they could have.

So a decline **with a reason, inside five seconds** leaves acceptance rate alone; a timeout still costs. That only works if a reason can actually be given in five seconds, which is the entire brief for the drawer: one tap opens it, one tap sends it, no confirm step, no free-text box, six reasons in the words riders use. "Decline without saying why" is the quietest thing on the screen and does count — said on the button, rather than discovered from a grade drop three weeks later.

At 320×568 the list scrolls after four rows, which is correct and has a clean scroll edge; at 360 and 430 all six are visible.

---

## What is in the migration

| | |
| --- | --- |
| `public.runner_grade` | enum, guarded against `duplicate_object` |
| `runners` | `score`, `grade`, `grade_override` + `_by` / `_until` / `_note`, `score_computed_at`, `score_breakdown`, `first_online_at` |
| `runner_offers` | `decline_reason`, `responded_within_ms` |
| `runner_status` | `online_since` (already existed — `if not exists`) |
| indexes | `runner_offers (runner_id, offered_at desc)`, `orders (runner_id, accepted_at desc)`, `ratings (rated_user_id, created_at desc)` |
| `runner_score_recompute(uuid)` | the five weighted components over the rolling window, storing the working |
| `runner_score_recompute_all()` | nightly, `cron.schedule('runner-score-nightly', '20 0 * * *')` |
| `runner_effective_grade(uuid)` | override, else computed grade with the new-rider floor |
| `runner__grade_floor(...)` | pre-mortem 5.3, in one place |
| `dispatch__plan_boost(uuid)` | seam 6 stub — **created only when absent**, see below |
| `dispatch__grade_points(grade)` | from `dispatch.grade_points` |
| `find_dispatch_candidates` | v2, same five arguments, `grade` and `dispatch_rank` appended |
| `admin_set_runner_grade` / `admin_clear_runner_grade_override` | override with a reason and an expiry |
| trigger | `orders_runner_score_on_delivery` |
| `create or replace` | `runner_set_status` (stamps `first_online_at`), `admin_force_runner_offline` (clears `online_since`), `runner_respond_to_offer` (records the reason and the response time) |
| settings | `score.window_days`, `score.new_runner_grace_days`, `score.min_trips_for_grade`, `score.weights`, `dispatch.grade_points` — all with `key-meta.ts` entries |
| backfill | `first_online_at` from the first `shift.online` audit row, else the first accepted order, else `runners.created_at`; `responded_within_ms` from `responded_at - offered_at`; then `runner_score_recompute_all()` |

### Two defects I found in my own migration, and how

Both came out of re-reading the file rather than out of a test, which is the uncomfortable
part — so both now have assertions.

**`find_dispatch_candidates` was SECURITY INVOKER and I had made it SECURITY DEFINER.**
`create or replace` cannot change a function's return type, so v2 is a `drop` and a
`create`, and in retyping the header I added `security definer` without noticing v1 did not
have it. As invoker, RLS on `runner_locations` answers the caller — and that table has no
select policy for anyone but an admin, so a signed-in customer calling it learns nothing.
As definer, they would get every rider's distance from any pickup point they could name an
order id for. The only caller is the Edge Function on the service-role key, which bypasses
RLS anyway, so definer bought nothing and cost that. Reverted, and execute is now
`service_role` only rather than the PUBLIC default v1 was left on. Assertions 14 and 15.

Worth saying next to Obiora's finding on views: an **invoker function does not launder
EXECUTE either**. The caller needs it on `find_dispatch_candidates` and on every helper it
calls — `dispatch__plan_boost`, `runner__grade_floor` and the two settings readers. That is
a second way to ship a dispatch function that passes every test as a superuser and returns
"permission denied" in production, which is why assertion 14 counts rows as `service_role`
rather than just checking it does not raise.

**`runner__grade_floor` was marked `immutable` and reads `now()`.** Postgres does not stop
you; the planner is entitled to constant-fold an immutable call, which for a grace window
means a rider's grade could be decided by a clock reading from whenever the plan was made.
Now `stable`, which still inlines.

### The one thing to look at before merging

Seam 6 is the only stub whose implementation lives at a **lower** migration number: Amaka is `000004`, I am `000006`. A plain `create or replace` in my file would overwrite her working implementation with `select 0` on any replay from scratch — surviving her push, dying on a rebuild, with nothing in the logs. Mine is created only when `to_regprocedure('public.dispatch__plan_boost(uuid)')` is null. Raised with Amaka in `07-REQUESTS.md` and written up in `08-FINDINGS.md`.

### Two contract readings I had to make, both documented in `06-LOG.md`

- **Grace is tested on the lifetime trip count, the grade floors on trips in the window.** §5 says "fewer than 20 trips" without saying which. Window trips would let a rider park on a silver floor by staying under 19 a month.
- **On-time is measured against the `en_route` order event's `eta_minutes`**, not `orders.eta_minutes` — settlement clears that column on delivery, so the event is the only surviving record of what the customer was promised.

---

## Definition of done

- [ ] Migration applies with `supabase db push --linked` — **blocked**: queue is at `000003`, mine is `000006`. Applies cleanly inside a rolled-back transaction against the live post-`000003` schema, 21/21 assertions passing — re-run after each of Obiora's, Nkiru's and Chidi's pushes, and clean against all three.
- [ ] `pnpm db:types` — after the push.
- [x] `pnpm typecheck` — 9/9 packages.
- [x] `pnpm lint` — clean on every package that can lint. `@errand/ui` fails with `'eslint' is not recognized`; pre-existing on main and already in `08-FINDINGS.md` (Obiora). One pre-existing unused-var warning in `oso/hero-card.tsx`, also on main.
- [x] Every new RPC sets `search_path` and audits; every one that mutates is `security definer`. `find_dispatch_candidates` is deliberately **not** — see above. `runner_score_recompute(uuid)` takes a runner id, so it is revoked from `authenticated` (§7) and reached only by the trigger and the cron.
- [x] No new tables, so no new RLS. `score_breakdown` is readable by the rider through the existing `runners_self_read` policy and by admins.
- [x] `order_settlement_check` still passes — verified on a re-delivered order with the trigger firing.
- [ ] `pnpm db:seed:demo` — after the push. Simulated across seven RNG seeds; the seed self-checks and warns if the grade spread collapses.
- [x] Screenshots at 360px (and 320, 430, dark) in `docs/money-build/reports/ngozi/`.
- [x] `05-BOARD.md` current.
- [x] `08-FINDINGS.md` — ten entries.

## Still owed, and it all happens at the push

1. `npx supabase db push --linked`, announced before and after on the board.
2. `pnpm db:types`, then re-run typecheck (the `_reason` argument on `runner_respond_to_offer` is currently checked against the old generated types).
3. `pnpm db:seed:demo --reset`, confirm the printed grade spread, and take one more screenshot of the offer takeover with a live decline going through end to end. Today it correctly fails with "This is not switched on yet" — PostgREST cannot find a three-argument `runner_respond_to_offer`, which is itself proof the client is sending `_reason`.
4. `node scripts/qa/dispatch-adr004.mjs` against the applied schema.

`main` is merged in as of the §5 correction, so Obiora's and Nkiru's migration files are both local and the local/remote mismatch that would have refused a push is gone.
