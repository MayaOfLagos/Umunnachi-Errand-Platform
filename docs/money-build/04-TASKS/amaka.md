# Amaka — runner plans and entitlements

**Wave 2.** Vendors have a complete billing stack: three plans, grace periods, feature gating, admin overrides, one resolver. Runners have a wallet. You close that gap — and you get to do it cheaply, because of one piece of luck in the schema.

Migration: `supabase/migrations/20260911000004_runner_plans.sql`
Branch: `money/amaka`
Depends on: Obiora (wave 1), Chidi's resolver (`000003`).

---

## The luck: `subscription_plans` was never vendor-specific

Its columns are `code, name, price_kobo, interval, trial_days, features[], commission_pct`. Nothing mentions a vendor. Only `vendor_subscriptions.vendor_id` binds it. So this is **an extension, not a second billing system** — `billing_apply_payment`, `billing_expire_due` and the grace logic are all reusable.

Add `audience`, backfill the three existing plans to `'vendor'`, seed three runner plans. **Every existing query that reads `subscription_plans` must be checked for an `audience` filter** — a vendor plan appearing in a runner's plan picker, or worse in the vendor's, is the obvious way this goes wrong. Grep for `subscription_plans` across `supabase/` and `apps/` and fix every read site. That includes `admin_upsert_plan` and `admin_set_plan_active`.

---

## What you own

1. **`subscription_plans.audience`** + the new plan columns (contract §2.3) + the three seeded runner plans.
2. **`runner_subscriptions`** and **`runner_billing_overrides`** — mirroring the vendor tables.
3. **`runner_billing_resolve`** — the rich read model (contract §4), field-for-field with the vendor resolver where the concept exists.
4. **`runner_entitlements`** — the feature array.
5. **`dispatch__plan_boost`** — replacing Ngozi's stub. Clamp to the plan's `dispatch_boost`, 0–2.
6. **Runner-facing RPCs:** `runner_subscribe_to_plan`, `runner_cancel_subscription`, `runner_change_plan`.
7. **Renewal and expiry** — extend `billing_expire_due` to cover runner subscriptions.
8. **New feature keys** — `instant_payout`, `surge_access` added to `billing.feature_keys`.

## The rule you must not break

**Never gate the basics.** Payouts, ratings, trip history, support, anything safety-related — these are not plan features at any tier, and a lapsed subscription must never take them away. Only **rate, payout speed, insight and the dispatch tie-break** are sellable. If you find yourself adding `wallet` or `payouts` to a locked-features list, stop.

And `dispatch_boost` is capped at 2 by a check constraint for a reason (ADR-004). The grade gap is 10. A plan can never out-rank performance. **Do not raise the cap; do not add a second boost path.**

## Read before you write

`vendor_cancel_subscription` has **two deliberate paths** — scheduled cancellation keeps features until period end, immediate cancellation locks them now. An agent misdiagnosed this as a bug last month; it is not. Mirror both paths for runners, and mirror the copy carefully: the cancelled-billing message must not promise a date the runner no longer has.

---

## Requirements (EARS)

- Where a plan's audience is `vendor`, the system shall not offer it to a runner, and vice versa.
- When a runner subscribes to a plan, the system shall record a subscription with a period end and shall apply that plan's commission rate from the next settlement onward.
- When a runner's subscription passes its period end, the system shall allow `billing.runner_grace_days` of grace before treating it as lapsed.
- Where a subscription has lapsed, the system shall restore the platform default commission rate and shall remove only the sellable features.
- The system shall never remove wallet, payout, rating, trip-history or support access on lapse.
- When a runner cancels at period end, the system shall retain their features until that date and shall state the correct date.
- `runner_billing_resolve` and `runner_commission_resolve` shall report the same `fee_pct` and `cap_kobo` for every runner.

## Acceptance criteria

```
Given a runner on Runner Plus (5%, ₦150 cap),
When  a ₦4,000 trip settles,
Then  the commission is ₦150, not ₦200,
And   platform_ledger records it with source runner_commission.

Given a runner whose Runner Pro subscription ended 5 days ago and grace is 3 days,
When  their rate is resolved,
Then  it is the platform default 10%, not the plan's 0%,
And   runner_entitlements no longer contains surge_access,
And   it still contains payouts and ratings.

Given a runner who cancelled Runner Plus at period end with 9 days remaining,
When  they open the plan screen,
Then  it says their benefits continue until that exact date,
And   their commission is still 5% today.

Given any runner in the database,
When  runner_billing_resolve and runner_commission_resolve are both called,
Then  fee_pct and cap_kobo are identical. (Ship this as a QA assertion.)
```

## Checklist

- [ ] `plan_audience` enum; `audience` column; existing plans backfilled to `vendor`
- [ ] New plan columns: `commission_max_kobo`, `payout_speed`, `payout_fee_kobo`, `dispatch_boost`
- [ ] Three runner plans seeded exactly as specified in contract §2.3
- [ ] **Every existing `subscription_plans` read site filtered by audience** — grep and fix, including admin RPCs
- [ ] `runner_subscriptions`, `runner_billing_overrides`, RLS on both
- [ ] `runner_billing_resolve` — full signature from contract §4, no field omitted
- [ ] `runner_entitlements`; `instant_payout` + `surge_access` added to `billing.feature_keys`
- [ ] `dispatch__plan_boost` implemented, clamped 0–2
- [ ] `runner_subscribe_to_plan` / `_cancel_subscription` / `_change_plan`, audited
- [ ] `billing_expire_due` extended to runners
- [ ] The cross-resolver QA assertion in `scripts/qa/`
- [ ] Settings + `key-meta.ts` for the three `billing.runner_*` keys
- [ ] Seed: demo runners across free / plus / pro / lapsed / cancelled-at-period-end
- [ ] `pnpm db:types`, typecheck, lint

## Notes

Payment for a runner plan goes through the existing Paystack path and `billing_apply_payment`. **Do not build a second payment integration.** If `billing_apply_payment` assumes a vendor, extend it rather than forking it, and say in your report exactly what you changed.

Coordinate with **Chidi** on who owns the plan-aware version of `runner_commission_resolve` (his migration runs first, so his cannot see your tables). Settle it in `07-REQUESTS.md`, record it in `06-LOG.md`, and make sure exactly one of you does it.
