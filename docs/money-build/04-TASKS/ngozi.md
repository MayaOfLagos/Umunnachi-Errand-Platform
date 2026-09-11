# Ngozi — score, grade, and real dispatch priority

**Wave 1.** This is the slice the platform owner is most curious about. The question was: *twelve riders are waiting outside a busy eatery and three orders come in — who gets them, and why?* Today the honest answer is "whoever the database happened to return first", because at a hotspot every rider is 50 m away and the tie-breaks are rating then trip count.

You are also fixing something embarrassing: **`priority_dispatch` is a feature vendors pay ₦15,000/month for and it is a label attached to nothing.** `find_dispatch_candidates` has never consulted a plan. Your rewrite makes it real for vendors and runners at once.

Migration: `supabase/migrations/20260911000006_runner_score.sql`
Branch: `money/ngozi`

---

## What you own

1. **The score** — 0–100 over a rolling 30-day window, from the weights in contract §6.
2. **The grade** — bronze / silver / gold / platinum, with trip floors and admin override.
3. **`find_dispatch_candidates` v2** — the four-layer ranking in contract §5.
4. **Queue age** — `runner_status.online_since`, maintained on every status transition.
5. **Decline reasons** — so declining an unsafe trip is not punished like ignoring the phone.
6. **Seam 6 stub** — `dispatch__plan_boost` returning 0, for Amaka to implement.

## The ranking — read ADR-004 in `01-DESIGN.md` before you write anything

```
band        := width_bucket(distance_meters, array[500, 1500, 3000])
grade_pts   := dispatch.grade_points  -- bronze 0 · silver 10 · gold 20 · platinum 30
boost       := dispatch__plan_boost(runner)  -- 0..2
dispatch_rank := (band * 1000) - grade_pts - boost     -- lower is better
order by dispatch_rank asc, queue_secs desc, rating_avg desc
```

`band * 1000` is what guarantees no amount of grade or money moves a rider out of their distance band. **A paying rider further away never beats a closer one. A paying rider never beats a better rider in the same band.** If you find yourself wanting to change this, you are about to break the product decision — write it in `08-FINDINGS.md` instead.

**Keep the existing function signature.** The `dispatch-order` Edge Function calls it and is not being redeployed. Append `grade` and `dispatch_rank` to the returned table; add nothing to the arguments.

## The score

| Component | Points | Measure |
| --- | --- | --- |
| Acceptance | 25 | accepted ÷ offered, in window |
| Completion | 25 | delivered ÷ accepted — abandoning after accepting hurts most |
| On-time | 20 | delivered by the quoted ETA |
| Rating | 20 | `rating_avg` scaled from 1–5 |
| Activity | 10 | trips in window, capped so it cannot be farmed |

Store the working in `runners.score_breakdown` so the rider can be shown *why*, not just a number. A score with no explanation is a score riders will not trust.

**New-rider grace (pre-mortem 5.3, and this one matters):** a rider inside `score.new_runner_grace_days` of `first_online_at`, or under `score.min_trips_for_grade` trips, ranks as **silver** — never bronze. Without it a new rider loses every tie-break, never reaches the trip floor, and quietly stops using the app. This is the failure mode most likely to go unnoticed.

**Declines:** a decline with a reason inside 5 seconds does not count against acceptance rate. A timeout does. Record `decline_reason` and `responded_within_ms` on `runner_offers`.

---

## Requirements (EARS)

- When a delivery is confirmed, the system shall recompute that runner's score and grade.
- The system shall recompute every active runner's score nightly.
- Where a runner has been online for fewer than `score.new_runner_grace_days` days or has completed fewer than `score.min_trips_for_grade` trips, the system shall treat their grade as `silver`.
- Where an admin has set `grade_override` and `grade_override_until` has not passed, the system shall use the override in place of the computed grade.
- When ranking dispatch candidates, the system shall order by distance band before any other factor.
- When two candidates share a band and a grade, the system shall prefer the one with a plan boost, and then the one who has been online longest.
- When a runner declines an offer with a reason within 5 seconds, the system shall not count that decline against their acceptance rate.
- The system shall expose the components of a runner's score, not only the total.

## Acceptance criteria

```
Given a platinum runner on the free plan and a bronze runner on Runner Pro,
And   both are 300 m from the pickup,
When  find_dispatch_candidates ranks them,
Then  the platinum free runner ranks first.
      -- If this fails, ADR-004 is broken. Ship this assertion as a QA check.

Given a gold runner 2 km away and a bronze runner 300 m away,
When  candidates are ranked,
Then  the bronze runner ranks first, because band dominates everything.

Given eight runners at the same pickup point, same band, same grade, no plans,
When  an order arrives,
Then  the runner whose online_since is oldest is offered it first.

Given a runner who went online for the first time yesterday and has 2 trips,
When  their grade is resolved,
Then  it is silver, not bronze.

Given a runner who declined an offer in 3 seconds with reason 'unsafe_area',
When  their acceptance rate is computed,
Then  that offer is excluded from the denominator.
```

## Checklist

- [ ] `runner_grade` enum; score/grade/override columns on `runners` (contract §2.4)
- [ ] `runner_offers.decline_reason` + `responded_within_ms`; `runner_status.online_since`
- [ ] `runner_score_recompute(uuid)`, `runner_score_recompute_all()`, `runner_effective_grade(uuid)`
- [ ] `dispatch__plan_boost` stub returning 0, commented for Amaka
- [ ] `find_dispatch_candidates` v2 — **same signature**, two appended columns
- [ ] `online_since` set on every online transition and cleared on offline — check `runner_set_status` and `admin_force_runner_offline`
- [ ] `runner_respond_to_offer` records the reason and response time
- [ ] Score recomputed at the end of `runner_confirm_delivery` — **via a `perform` you add in your own migration with `create or replace` on your own function, never by editing Obiora's settlement function.** If you need a call site inside it, raise it in `07-REQUESTS.md`.
- [ ] Settings + `key-meta.ts` entries for `score.*` and `dispatch.grade_points`
- [ ] Seed: the demo runners must end up spread across grades, with believable histories. A database where everyone is bronze proves nothing.
- [ ] The ADR-004 assertion added to `scripts/qa/` as a runnable check
- [ ] `pnpm db:types`, typecheck, lint

## Notes

The dispatch function is hot — it runs on every order. Keep it a single SQL statement with no per-row function calls in the ranking if you can; if `dispatch__plan_boost` per candidate is too slow, join the plan tables directly in a CTE and leave the seam function for other callers. Measure it with `explain analyze` on the seeded data and put the plan in your report.
