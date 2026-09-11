# Uche — the admin control surface

**Wave 3.** The platform owner's ask, in their words: *"just like admin has ability to control what vendor can demand their behaviour and override or assign them anything, so system need ability to decide what runner can do by free, plan or fee or both."*

Everything an admin can do to a vendor today, it must be able to do to a runner when you are finished. Plus the thing nobody can do yet: **see what Errand actually earns.**

Migration: `supabase/migrations/20260911000007_admin_money.sql`
Branch: `money/uche`
Depends on: all of waves 1 and 2.

---

## What you own

### 1. Platform revenue — the reporting that does not exist

Admin "revenue" today is `sum(orders.total_kobo)` (`20260906000001_admin_dashboard_views.sql:25`). **That is GMV — the customer's money — and reading it as revenue overstates the business roughly ninefold.** Fix it, visibly:

- Split the dashboard into **Gross value** (GMV) and **Errand earnings** (`platform_ledger`), clearly labelled, never conflated again.
- A revenue page broken down by `ledger_source`, so the owner sees which of the four levers earned what.
- Commission broken down by trip distance band — pre-mortem 5.2 says the ₦200 cap will quietly make long trips near-free for the platform, and that decision must stay visible rather than accidental.
- A time series, and a per-runner and per-vendor contribution view.

Use the `dataviz` discipline already in this repo's admin charts: one scale, no dual axes, semantic colour separate from the accent, a legend for two or more series.

### 2. Runner money control — mirroring the vendor pages

A runner detail page with tabs matching the vendor equivalent:

- **Billing** — resolved rate and cap, plan, status, period, grace. Assign / extend / cancel a plan. Set an override: exempt, custom %, custom cap, force a plan. Clear an override.
- **Earnings** — their wallet, their trips, what Errand has earned from them.
- **Debt** — balance, ledger, repayment history. Write off (with a reason). Toggle cash eligibility.
- **Performance** — score with its components, grade, history. **Override the grade** with a reason and an expiry.
- **Logs** — the runner audit trail.

### 3. Plans admin

Extend the existing plans admin for `audience`. A vendor plan must never appear in a runner context or vice versa — check every existing screen, not just the ones you add.

### 4. Settlement audit

An order money view: every ledger row for an order, in one place, with `order_settlement_check` run live so an admin can see it balance. This is how a support agent answers *"where did my money go"*, and it is the single most useful screen in this build.

---

## Requirements (EARS)

- The system shall display gross order value and Errand earnings as separate, labelled figures and shall not present gross order value as revenue.
- The system shall report platform earnings broken down by ledger source and by period.
- The system shall report runner commission broken down by trip distance band.
- When an admin sets a runner billing override, the system shall apply it from the next settlement and shall record who set it, when, and why.
- When an admin overrides a runner's grade, the system shall use the override until its expiry and shall record the reason.
- When an admin writes off runner debt, the system shall require a reason and shall record the actor.
- Where a subscription plan's audience is `vendor`, the system shall not offer it in any runner context.
- When an admin opens an order's money view, the system shall show every ledger row and the live result of the settlement check.

## Acceptance criteria

```
Given the seeded database,
When  an admin opens the dashboard,
Then  Gross value and Errand earnings are separate figures with different values,
And   neither is labelled simply "Revenue".

Given a runner on the default 10% rate,
When  an admin sets a custom override of 4%,
Then  runner_billing_resolve reports 4% with source 'override',
And   the next settlement deducts 4%,
And   an audit row names the admin and the note.

Given a runner with a computed grade of bronze,
When  an admin overrides them to gold until a date next month,
Then  dispatch ranks them as gold,
And   after that date they rank as bronze again with no further action.

Given any delivered order,
When  an admin opens its money view,
Then  every wallet, platform and debt row is listed,
And   the settlement check is shown passing.
```

## Checklist

- [ ] Dashboard split: Gross value vs Errand earnings, both labelled honestly
- [ ] Revenue page: by source, by period, by distance band, with charts
- [ ] Runner detail tabs: Billing · Earnings · Debt · Performance · Logs
- [ ] Admin RPCs, all audited: `admin_set_runner_billing_override`, `admin_set_runner_subscription`, `admin_extend_runner_subscription`, `admin_override_runner_grade`
- [ ] Plans admin handles `audience`; every existing plan screen audited for leakage
- [ ] Order money view with a live `order_settlement_check`
- [ ] `loading.tsx` skeleton for every new route, shaped like the real page
- [ ] shadcn, `components/base/toast`, **no browser dialogs** — our own dialog for every confirm
- [ ] Short page titles with the explanation behind an `InfoHint`, per `docs/` convention — not long descriptive paragraphs
- [ ] Sidebar entries added; don't build a page nobody can navigate to
- [ ] Screenshots of every new screen in `reports/`
- [ ] `pnpm db:types`, typecheck, lint

## Notes

Read `apps/admin-web/src/app/(admin)/vendors/[id]/` before you build the runner equivalent. Match its structure and its finish — the vendor pages were called "maturely and pro built" and are the bar. Do not invent a new layout language.

Money figures: `formatNaira`, tabular numerals, never a hand-built currency string.

You depend on five other agents' views. If something you need is missing, put it in `07-REQUESTS.md` addressed by name and build the rest of your slice while you wait. Do not stub their data and do not query their tables directly where they have given you a view.
