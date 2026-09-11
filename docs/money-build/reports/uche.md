# Uche — admin control surface

**Migration `20260911000007_admin_money.sql` is applied to the shared database.** Commit `d593ebe` on `money/uche`; it is not on `main` until the supervisor merges it, and everything behind me is blocked until then. Merge it ahead of the UI commits if that is easier.

Branch: `money/uche` · Screenshots: `docs/money-build/reports/uche/` · Assertions: `scripts/qa/admin-money.sql`

---

## The headline

**Errand's recorded income was two numbers short of the truth, and the dashboard was showing a third number that was not income at all.**

| | Before | After |
| --- | --- | --- |
| Dashboard headline | "Revenue today" = `sum(orders.total_kobo)` | **Gross value today** and **Errand earnings today**, separately, with the take rate between them |
| Platform ledger | 2 sources, ₦317,768 | 4 sources, ₦522,768 |
| Subscription income | ₦205,000 paid, ₦0 recorded | ₦205,000 recorded, backfilled to the day it was paid |
| Commission by distance | not reportable | reportable, and the cap turns out never to have bound |
| Runner control | KYC, wallet, payouts | + Billing, Earnings, Debt, Performance, all audited |
| "Where did my money go" | three screens and arithmetic | one screen, with the settlement check run live |

Against the seeded database as it stands: GMV ₦3,057,682 delivered, earnings ₦522,768, take rate 17.1% all time and 13.0% over 30 days. 316/316 delivered orders still balance.

---

## What I built

### 1. Honest revenue (task §1)

`admin_dashboard_kpis.revenue_today_kobo` is GMV and always was (`20260905000011:87`, surfaced again in `20260906000001:25`). It keeps its columns — six pages read them, and renaming a view column needs a `drop … cascade` — but it now carries a `comment on column` saying what the number really is, and nothing presents it as revenue any more.

- **Dashboard**: a "Today's money" row of two cards — *Gross value today* ("Basket + delivery + fee", "customers' money") and *Errand earnings today* ("13.0% of gross over 30 days"), with an `InfoHint` explaining why they differ. The 7-day chart is relabelled *Gross value*. The three operational cards drop to a three-column row beneath.
- **`/revenue`**, new, in the Money section of the sidebar. Four tabs:
  - **Overview** — earnings stacked by lever over thirteen weeks, then every lever all-time with its share of income, row count and first/last dates. Sources that have never earned anything are listed too, reading "Nothing yet", because an empty lever is information: it is how the *next* missing writer gets noticed.
  - **Trip distance** — pre-mortem 5.2, below.
  - **By runner** / **By vendor** — contribution per party, split by lever, against what they delivered or sold.

Weekly buckets, not daily, and one scale with no second axis. Subscriptions land monthly and commission lands per trip, so ninety daily columns is eighty empty ones and a handful of spikes — a shape that says nothing about which lever is growing. GMV stays off the chart: it is six times larger and would flatten every series that matters into the floor, which is why the relationship lives in the figures above as a take rate instead.

### 2. The cap, made visible (pre-mortem 5.2)

`admin_runner_commission_by_band` splits commission by the same `width_bucket(distance_meters, array[500,1500,3000,5000,8000])` bands `find_dispatch_candidates` ranks on, so a band means one thing across the platform. It carries two measures:

- `charged_*` — what the ledger actually holds. Zero today, by construction: every delivered order on this database settled before the commission lever existed. The page says so in an alert rather than drawing an empty table.
- `modelled_*` — the same real trips, real distances, real `runner_fee_kobo`, priced at today's platform rate and cap. Not a forecast: it is the answer to "what does the cap do to our take at each distance", and it is answerable before the first commission row exists, which is exactly when the decision needs to be visible.

**And it produced the finding nobody had.** The cap has never bound. At 10% it starts to bind above a ₦2,000 rider fee; the best-paid trip Errand has ever delivered paid ₦1,300. Modelled take is a flat 10.00% in all four bands that have trips, and `modelled_capped_trips` is zero everywhere. `cap_binds_above_fee_kobo` is on the view and on the page so that the day somebody raises the base fee, the effect on Errand's take is one screen away instead of a surprise in a month's figures. Written up in `08-FINDINGS.md`.

### 3. Subscription income reaching the ledger (the coordinator's ask)

`ledger_source` has carried `vendor_subscription` and `runner_subscription` since `000001` and nothing had ever written either. Thirty paid `subscription_payments` rows worth ₦205,000 were invisible to every revenue figure — a 64% under-report.

Closed by an `after insert or update of status` trigger on `subscription_payments`, **not** by a line in `billing_apply_payment`, for two reasons found by reading rather than by preference: the seed inserts those rows directly (so a line in the function would have missed all thirty and every future reseed), and copying her 180-line function into my higher-numbered file recreates Ngozi's seam-6 trap pointing the other way. It writes through `platform__write`, so contract §2.1 still holds — the ledger has exactly one writer. Plus `platform__backfill_subscriptions()`, dated from `paid_at` so the chart shows income where it was earned, run once by the migration and available to an admin as `admin_platform_subscription_backfill()`.

`related_order_id` is null on every one of these rows, so `settle__components` cannot see them and no order's check moves. Asserted four ways (§15, 15b, 15c, 15d, 15e), including that a replayed webhook and a re-run backfill write nothing.

### 4. Runner money control (task §2)

Four new tabs on `/runners/[id]`, beside the six it had, matching the vendor pages:

- **Billing** — the resolved rate and cap with its source, the plan, status, period, grace, dispatch boost. Set / change / clear an override; assign, replace, extend, suspend, reactivate a plan; plan payment history; per-feature admin overrides.
- **Earnings** — what the rider earned (fees, tips, paid out, pending) beside what Errand earned from them, split by lever, with the take of their fees. The two are adjacent deliberately: an admin asked "is this rider worth keeping" needs both, and the second is the number no screen in this platform could answer before this build.
- **Debt** — Emeka's `admin_runner_debt` field for field, the debt ledger with plain-English reasons, cash eligibility, and write-off. A rider over the ceiling gets a destructive alert reading "Blocked from going online since …", and past seven days it adds that this is the debt most likely to be uncollectable — which is what Emeka said `debt_blocked_at` was for.
- **Performance** — score, earned grade, **effective grade** (`runner_effective_grade`, what dispatch actually ranks on), the full `score_breakdown` as a component table, grade override with a reason and an expiry, clear, and a "Recompute now" button.

New RPCs, all `security definer`, `search_path` set, `has_role` gated, audited to both `audit_log` and `runner_audit_log`, and all revoked from `anon`:

`admin_set_runner_billing_override` · `admin_set_runner_subscription` · `admin_extend_runner_subscription` · `admin_set_runner_feature` · `admin_recompute_runner_score` · `admin_order_money_trail` · `admin_platform_subscription_backfill` · plus two gated read wrappers, `admin__runner_billing_state` and `admin__setting_num`.

**One decision worth flagging.** A per-rider rate can live in two places — `runner_billing_overrides` (contract §2.3, Amaka) and `runners.commission_*` (Chidi). Chidi asked for a separate `admin_set_runner_commission` writing his columns. Two RPCs that can disagree about one rate is a bad trade, so `admin_set_runner_billing_override` writes **both** from the same decision and clears both together. §9 asserts the console, the settlement resolver and `runners.commission_pct` all say 4% after a 4% override; §9b asserts clearing empties both, because leaving his columns set while the override row is gone would silently keep the old rate through the resolver's fourth rung.

### 5. Plans admin (task §3)

`audience` is chosen on create and frozen on edit, with the four runner-only fields — commission cap, payout speed, instant-payout fee, dispatch boost — appearing only for a runner plan, each with a description saying what it is for. The dispatch boost input is bounded at 2 in the form as well as in the database, with ADR-004 spelled out under it. Changing audience clears the ticked features, because the two audiences share no single key and carrying a tick across would fail on save and lose the operator's work. The table gained a "Runner terms" column. The feature checklist was already audience-scoped by Amaka and stays that way — I did not reintroduce a hardcoded list.

Audited for leakage, not just the screens I added: the runner plan picker on Billing filters `audience = 'runner'`, `admin_set_runner_subscription` and `admin_set_runner_billing_override` both raise `wrong_audience` on a vendor plan (asserted §10, on both paths), and `loadActivePlans` for vendors already filtered.

### 6. The order money view (task §4)

`/orders/[id]/money`, linked as the primary button on the order's Money card. One round trip (`admin_order_money_trail`) returns every wallet, platform and debt row for the order plus the live settlement check, and the page shows the check as a component breakdown against what the customer was charged.

On the seeded cash order **E13982**: ₦9,095 charged, ₦9,095 accounted for — vendor ₦6,864, runner ₦0, Errand ₦1,131, applied to debt ₦1,100 — with three wallet rows, two platform rows and two debt rows, each with its idempotency key and a copy button. The rider's wallet nets to zero and the debt ledger explains why. It reads what was written rather than recomputing from today's rates, so an order settled two months ago at a different commission still adds up.

The function is read-only and deliberately calls `settle__components` rather than `admin_order_settlement_check`: the arithmetic is identical, but the wrapper writes a `settlement.imbalance` audit row, and opening a support screen is not an event worth auditing.

---

## Evidence

### Assertions — `scripts/qa/admin-money.sql`, 24 of 24, plus a grant probe

Run with Ngozi's harness (`node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000007_admin_money.sql scripts/qa/admin-money.sql`), inside a transaction that rolls back:

```
1 gross vs earnings    GMV 305768250 kobo vs earnings 52276800 kobo — 5.8x
2 kpis = recon         52276800 kobo, both views
4 distance bands       6 bands covering 316 delivered trips
5 the cap, visible     modelled take nearest band 10.00%, furthest 10.00% — the cap binds
                       above a 200000 kobo fee and the furthest band's biggest fee is 130000
8 order money trail    E13995: 2 wallet + 2 platform + 0 debt rows, check balanced
9b clear               fee_source back to plan at 10.00%
15 subscription income 20500000 kobo of paid subscriptions, all of it in the ledger
16 ledger sources      4 distinct sources
ALL                    24 assertions passed
probe admin            admin_money_kpis=1 rows · admin_platform_earnings_daily=90 rows ·
                       admin_runner_commission_by_band=6 rows · …_by_runner=10 rows ·
                       …_by_vendor=12 rows · admin_runner_money=10 rows · money_trail=ok
probe rider            every view 0 rows · money_trail=denied
ledger                 platform_ledger 660 rows / 52476800 kobo · debt 4 rows ·
                       wallet 1329 rows · unbalanced delivered orders 0
```

The grant probe is the half that matters most and the half nothing else does: the dry-run harness connects as a superuser, so every `revoke` is invisible to it. Switching to `authenticated` with a real JWT caught a defect that typecheck, the dry run and a service-role read all passed — `admin_runner_commission_by_band` called `pricing__setting_num`, which is revoked from `authenticated`, and a Postgres view does not launder function `EXECUTE`. It would have shipped as "permission denied for function" in a browser. Fixed with `admin__setting_num`, and written up.

The acceptance criteria in my task file, checked:

- Gross value and Errand earnings are separate figures with different values, neither labelled "Revenue" — §1, and the dashboard screenshot.
- A 4% override reports 4% with source `override`, settlement's own resolver agrees, and an audit row names the admin and the note — §9.
- A grade override drives the grade dispatch ranks on, and clearing it returns the earned one — §13.
- Every delivered order's money view lists every row with the check passing — §8, §8b for a non-delivered order, and the E13982 screenshot.

### After the real push, against the live database

```
unbalanced delivered orders    0
admin_money_kpis               gmv 305768250 / earnings 52276800 / take 17.10%
ledger by source               vendor_commission=25983050, vendor_subscription=17500000,
                               service_fee=5793750, runner_subscription=3000000
runner money rows              10
bands                          Under 500 m 6 trips 10.00% | 500 m – 1.5 km 112 trips 10.00% |
                               1.5 – 3 km 144 trips 10.00% | 3 – 5 km 54 trips 10.00% |
                               5 – 8 km 0 trips | Over 8 km 0 trips
```

### One mutation driven end to end through the real UI

The assertions prove the SQL. This proves the whole chain — server action, RPC, audit, notification, revalidation, re-render — by driving a browser:

Tobe Onwuka (computed grade **bronze**, score 44) → Performance → *Override grade* → gold, reason, expiry → **Set grade**. Afterwards, read straight from the database:

```
grade            bronze          -- what the score earned, unchanged
grade_override   gold
until            2026-10-11
note             QA E2E: proving the admin control chain end to end. Cleared immediately.
set_by           QA Admin
effective        gold            -- runner_effective_grade: what dispatch now ranks on
admin_audit      audit_log row written
runner_audit     runner_audit_log 'grade.overridden' row written
notified         notification_log 'grade_changed' row written
```

Then *Clear override* → our own confirm dialog (`runner-clear-confirm.png`, with the override alert visible behind it) → effective grade back to `bronze`, override null. **The shared database is exactly as I found it.** No console errors on either pass.

A route sweep of all eighteen affected pages reports 200 and zero console errors. `/orders/[id]` never reaches Playwright's `networkidle` because it holds a realtime subscription — checked separately on `domcontentloaded`: 200, no errors, the *Money trail* button present.

### Screenshots — `docs/money-build/reports/uche/`

`dashboard.png` · `revenue-overview.png` · `revenue-distance-bands.png` · `revenue-by-runner.png` · `revenue-mobile.png` (390px) · `runner-billing.png` · `runner-earnings.png` · `runner-debt.png` · `runner-performance.png` · `runner-override-dialog.png` · `runner-grade-dialog.png` · `order-money-trail.png` · `plans.png` · `runner-grade-applied.png` · `runner-clear-confirm.png`

All taken against the live database through `scripts/qa/shot.mjs` on port 3921, and looked at — the first pass of the revenue chart came back as an empty pair of axes and the first pass of the runner Billing tab showed every feature switch off. Both were real defects, both are fixed, and both are written up.

---

## Definition of done, honestly

- [x] Migration applies cleanly with `supabase db push --linked` — applied, announced on `05-BOARD.md` the moment it landed
- [x] `pnpm db:types` regenerated and committed
- [x] `pnpm typecheck` passes across all 9 packages — it did not before I started; see below
- [~] `pnpm lint` — `@errand/admin-web` is clean (`✔ No ESLint warnings or errors`) and every file I touched is Prettier-clean. **I have not run `pnpm lint` at the root and I am not ticking that box**: `packages/ui` cannot lint on `main` either (its script calls `eslint`, the dependency is not installed), which is pre-existing and nobody's slice, and `prettier --check scripts/seed-demo.mjs` also fails on `main`. `apps/admin-web/src/components/ui/*` are shadcn-generated and were never Prettier-formatted; I left them alone rather than putting 64 unrelated files in my diff.
- [x] Every new RPC is `security definer`, sets `search_path`, resolves the caller itself, writes an audit row, and is revoked from `anon`
- [x] Every new object has its grants probed by role, not assumed
- [x] `order_settlement_check` passes on every seeded delivered order — 316/316, before and after
- [x] Real seeded data on every new surface — no stubs, no placeholder arrays. The one place the data is genuinely absent (`runner_commission`, because every delivered order predates `000003`) says so on the screen and shows the modelled column instead
- [x] `loading.tsx` for every new route, shaped like the real page
- [x] shadcn, `components/base/toast`, no browser dialogs anywhere
- [x] Short titles with the explanation behind an `InfoHint`
- [x] Sidebar entry added (`Money → Revenue`); the money trail is linked from the order page
- [x] Screenshots in `reports/`, looked at
- [x] `05-BOARD.md` current · `08-FINDINGS.md` written · `07-REQUESTS.md` answered where addressed to me

**One change outside my slice.** `apps/runner-pwa/src/app/(runner)/_lib/actions.ts:54` passed `_reason: input.reason ?? null`, which typechecked only because the committed `db-types` predated `000006` adding that argument. Regenerating gave it the real signature and `@errand/runner-pwa#typecheck` failed, taking the whole `pnpm typecheck` with it. One character (`?? undefined`), identical runtime behaviour, logged in `08-FINDINGS.md`. Everything else I wrote is under `apps/admin-web`, `supabase/migrations/20260911000007_admin_money.sql` and `scripts/qa/admin-money.sql`.

---

## What is not done, and what I would do next

1. **Runner commission has never been charged**, so the charged column on the distance-band page is empty. That is the truth about this database rather than a gap in the page — every delivered order settled before `000003`. The modelled column covers the decision in the meantime. The moment one delivery settles after the push, the page fills in. I did not manufacture rows to make it look better: a `commission` wallet debit is forbidden by contract §3.1 and retro-charging a settled order would have been a lie in an audit trail.
2. **`runner_payout_fee` still has no writer** — it is Kelechi's `000008`, and one `record_platform_ledger` call makes it appear on `/revenue` with nothing further from me. Raised.
3. **The Billing tab shows plan membership and admin overrides, not the resolved entitlement**, because `runner_entitlements` refuses every admin (`runner__whose` resolves before it authorises — Amaka's, raised, one line). Four lines on my side once it is fixed. I did not re-implement her ladder in TypeScript: it reads two admin settings and has a separate no-plan branch, and it would have drifted.
4. **`admin_settlement_recon` calls a function per row** (Obiora's note). It is fine at 316 orders and will not be at 50,000. Not today's problem, and not mine.
5. **A refund still takes money out of Errand's pocket and records nothing** — Obiora's finding, still open, and now the one remaining source that would change the revenue page's numbers. `ledger_source` already has `refund` waiting for it.

## The one thing to read if you read nothing else

`08-FINDINGS.md` has ten entries from me. Two are defects that block other people and neither shows up in a dry run, because the Management API connects as a superuser and every `revoke` is invisible to it:

- `public.runner_billing_state` raises `permission denied` for **every** non-superuser, admin and rider alike.
- `runner_entitlements`, `runner_has_feature` and `runner_plan_state` answer `no_runner` to every admin.

Both are one line each in `20260911000004`, and both will be found by whoever next tries to use them unless somebody fixes them first.
