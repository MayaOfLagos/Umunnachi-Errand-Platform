# Chidi — runner commission

**Wave 2.** Errand currently takes nothing from a runner. You build the lever that changes that — and the rule that makes riders accept it: **they see the deduction before they accept the trip, never after.**

Migration: `supabase/migrations/20260911000003_runner_commission.sql`
Branch: `money/chidi`
Depends on: Obiora's seams (wave 1). Do not push until `05-BOARD.md` shows `20260911000001` applied.

---

## What you own

1. **`runner_commission_resolve`** — the single source of truth for what rate a given runner pays (contract §4).
2. **`settle__runner_commission`** — replacing Obiora's stub. Its body calls your resolver and nothing else.
3. **The settings** — `pricing.runner_commission_pct` (10.0) and `pricing.runner_commission_max_kobo` (20000), plus `key-meta.ts` entries.
4. **Per-runner override columns** on `runners`, mirroring `vendors.commission_pct`.
5. **The visible line** — a view or RPC the runner app can call to show `Fee ₦900 · Errand 10% −₦90 · You ₦810` **on the offer card, before acceptance.**

## The cap is the point

A flat percentage on a 10 km run takes ₦900 from a rider who earned it the hard way. The cap — ₦200 by default — is what riders repeat to each other, and long trips are the hardest to fill anyway. It costs Errand margin on exactly the trips where margin matters least.

Resolution precedence, identical to vendors (contract §4):

```
override.mode = 'exempt'        → 0%, no cap
override.custom_fee_pct is set  → that %, custom_max_kobo ?? default cap
active runner plan              → plan.commission_pct, plan.commission_max_kobo
otherwise                       → pricing.runner_commission_pct / _max_kobo
lapsed subscription             → the platform default, never 0
```

**Read `vendor_billing_resolve` before you write yours.** It handles grace, cancellation-at-period-end and lapse in ways that took two corrections to get right, and a runner deserves the same care. Do not copy it blindly either — a vendor's `commission_pct` column lives on `vendors`; yours lives in `runner_billing_overrides`, which is Amaka's table.

**Ordering problem, and how to handle it:** Amaka's plans migration is `000004`, after yours. So at the moment your migration runs, `runner_billing_overrides` and `runner_subscriptions` do not exist. Write `runner_commission_resolve` to degrade safely — use `to_regclass('public.runner_subscriptions') is not null` guards, or have Amaka's migration `create or replace` your resolver with the plan-aware version. **Decide with Amaka in `07-REQUESTS.md` and write the decision in `06-LOG.md`.** Do not guess and do not both do it.

---

## Requirements (EARS)

- When a delivery is settled, the system shall deduct commission from the runner's fee at the rate returned by `runner_commission_resolve` and shall never deduct more than the resolved cap.
- The system shall never deduct commission from a tip.
- Where a runner has an exempt override, the system shall deduct zero and shall record no platform ledger row.
- When commission is deducted, the system shall credit the runner the net amount and record the commission in `platform_ledger` with source `runner_commission`.
- When a runner is offered a trip, the system shall disclose the fee, the commission and the net before the runner accepts.
- Where a runner's subscription has lapsed, the system shall apply the platform default rate rather than the lapsed plan's rate.

## Acceptance criteria

```
Given the default 10% rate, a ₦200 cap, and a runner with no plan and no override,
When  a trip with a ₦810 runner fee settles,
Then  the runner is credited ₦729,
And   platform_ledger holds +₦81 with source runner_commission,
And   order_settlement_check balances.

Given the same runner and a trip with a ₦4,000 runner fee,
When  it settles,
Then  the commission is ₦200, not ₦400, because the cap binds,
And   the runner is credited ₦3,800.

Given a trip with a ₦810 fee and a ₦500 tip,
When  it settles,
Then  the commission is ₦81 — computed on the fee only,
And   the runner receives the full ₦500 tip.

Given a runner whose override mode is 'exempt',
When  a trip settles,
Then  the runner is credited the full fee,
And   no runner_commission row is written.
```

## Checklist

- [ ] Settings + `key-meta.ts` entries
- [ ] `runner_commission_resolve` with the full precedence, safe against Amaka's tables not existing yet
- [ ] `settle__runner_commission` — replaces the stub, returns the exact jsonb shape in contract §3
- [ ] Rounding: `round(fee × pct/100)` once, then `least(that, cap)` — never round twice
- [ ] The offer-card disclosure: an RPC or view field the runner app reads (coordinate the shape with **Kelechi** in `07-REQUESTS.md`)
- [ ] Audit action `commission.charged` written on every deduction
- [ ] Seeded demo runners across all three states: default rate, custom override, exempt
- [ ] Report shows a settled trip's three ledger rows, a capped trip, a tipped trip and an exempt trip
- [ ] `pnpm db:types`, typecheck, lint

## Notes

`pricing.runner_commission_pct` ships at **10.0**, but the platform owner has not yet decided whether to charge at launch. Build it so setting it to `0` is a complete, clean no-op: no ledger rows, no disclosure line in the app, no "0%" badge anywhere. A rider on a zero-rate platform should see no evidence the machinery exists.
