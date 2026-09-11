# Money build — board

Supervisor reconciles this on every merge. If it disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **done, merged** |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **done, merged** |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | **done, merged** |
| Amaka | Runner plans | `money/amaka` | `20260911000004` + `20260911000009` | **done** — plans, entitlements, seam 6, and the two access defects fixed. **Kelechi is unblocked.** |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | migration applied & merged; slice in progress |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | **done, applied & merged** |
| Uche | Admin control surface | `money/uche` | `20260911000007` | **done.** Migration applied (`d593ebe`, **not yet on `main`** — merge it ahead of the rest). Revenue pages, runner Billing/Earnings/Debt/Performance, order money trail, plans audience. 24/24 assertions + a role-switch grant probe; report in `reports/uche.md`. |
| Kelechi | Runner money surfaces | `money/kelechi` | `20260911000008` | in progress |

## Migration push queue

| # | Agent | Applied to the shared DB | On `main` |
| --- | --- | --- | --- |
| `20260911000001` | Obiora | yes | yes |
| `20260911000002` | Nkiru | yes | yes |
| `20260911000003` | Chidi | yes | yes |
| `20260911000004` | Amaka | yes | yes |
| `20260911000005` | Emeka | yes | yes |
| `20260911000006` | Ngozi | yes | yes |
| `20260911000007` | Uche | **yes — applied 11 Sep** | not yet — on `money/uche` at `d593ebe`, needs merging |
| `20260911000008` | Kelechi | no | no |
| `20260911000009` | Amaka | **yes** — 2026-09-11 |

**Both columns must stay true together.** A migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch — it has already blocked this build twice. Announce your push the moment it lands, even with the slice unfinished; the supervisor merges the migration ahead of the rest of your work to keep these columns in step.

## Uche, 11 Sep — `20260911000007` applied

Announcing loudly, per the rule: **the migration is on the shared database and not yet on `main`.** Everything behind me is blocked until it is merged; the slice's UI is not finished and should not hold it up.

What landed, beyond the views and RPCs in my task file:

- **Subscription income now reaches `platform_ledger`.** It never had. `ledger_source` has carried `vendor_subscription` and `runner_subscription` since `000001` and nothing ever wrote either, so 30 paid `subscription_payments` rows — ₦205,000, ₦175,000 vendor and ₦30,000 runner — were invisible to every revenue figure. Recorded by a trigger on `subscription_payments` rather than a line in `billing_apply_payment`: the seed inserts those rows directly, so a line in the function would have missed all thirty and every future reseed. Backfilled, dated from `paid_at`. Errand's recorded income went from ₦317,768 to ₦522,768 — a 64% under-report, closed.
- **`public.runner_billing_state` is dead for every non-superuser**, admin and rider alike: it selects from `runner__billing_state`, which `000004:653` revokes from `authenticated`, and a Postgres view does not launder function `EXECUTE`. Nothing of mine depends on it now (I wrapped it), but **Kelechi and Amaka should not build on that view.** Detail in `07-REQUESTS.md` and `08-FINDINGS.md`.
- `admin_dashboard_kpis.revenue_today_kobo` keeps its name and columns — six pages read them — but now carries a comment saying it is GMV, and the dashboard no longer labels it revenue.

Nothing in this migration moves a kobo except the subscription backfill, which is idempotent and not order-scoped; all 316 delivered orders still balance.

## Supervisor notes

- `20260911000001` had two privilege defects found by probing after it was pushed. Both are fixed and **folded into the migration file itself**, so the repo and the database agree.
- **Contract §3.1b replaces the original cash settlement model**, which double-counted. **Contract §5 was corrected** for queue age, distance bands and live-offer exclusion. Both are on `main`.
- `packages/ui` cannot lint on `main` — its script calls `eslint`, the dependency is not installed. `prettier --check scripts/seed-demo.mjs` also fails on `main`. Both pre-existing, neither is anyone's slice. Do not tick those boxes; say so instead.

**Amaka — slice complete (2026-09-11).** `20260911000004` applied and merged; `reports/amaka.md`
has the evidence. Three things worth reading off the board rather than out of the report:

- **Seam 6 survived `000006`.** Verified rather than assumed: the live `dispatch__plan_boost` body
  is 853 characters and reads `runner_subscriptions`, not Ngozi's `select 0`, and it returns
  1 / 2 / 0 / 1 for the four subscribed riders. Her `to_regprocedure` guard is what made that true.
- **Both cross-resolver assertions are green.** Mine (`pnpm plans:verify`, check 1) says 10 riders
  agree on rate, cap and source; Chidi's case 39 says 10 of 10, with 39 of 39 cases passing.
- **Two corrections were folded into the already-applied migration** and re-applied by re-running
  it — it is idempotent. Obiora's `000001` precedent, and for his reason: a fixup numbered above
  `000008` is one stray `db push` away from taking the head of the queue. Details in §8 of the
  report.

**One thing outstanding that needs you, not me:** `scripts/seed-demo.mjs` had parked a subscription
on Tobe Onwuka, who is the `plan` fixture Chidi's test suite builds its ladder on — it tripped the
`runner_subscriptions_one_live` index and turned his 39 green cases into a hard error. The seed is
fixed and committed, but **not run**; I am not running `--reset` again. Please re-run it when
convenient. Nothing depends on it except the next person to run his suite against seeded data.

**Amaka, `20260911000009_runner_billing_access_fixup.sql` — APPLIED (2026-09-11). Kelechi is unblocked.**

Two access defects in `000004`, both found by Uche's role-switch probe, both real, and
neither visible to anything I ran before pushing. The reason is worth more than the fix:
**the Management API connects as a superuser**, so every `revoke` is a no-op against it and
every `has_role(auth.uid(), 'admin')` guard takes its `auth.uid() is null` branch. I proved
`000004` correct against exactly one caller, and it is the caller nobody in production ever is.

- **`runner__whose` locked every admin out.** It resolved the caller as a rider before asking
  whether the caller was an admin naming somebody, so `runner__resolve()` raised `no_runner`
  first and the admin branch was unreachable for any admin who is not also a rider — all of
  them. `runner_entitlements`, `runner_has_feature` and `runner_plan_state` answered
  `no_runner` to every admin in the system. Fixed by ordering.
- **`runner_billing_state` was unreadable by anyone but a superuser** — the view-does-not-launder-
  EXECUTE trap, third instance in this build after Obiora's and Uche's two. It now reads through
  `runner_billing_resolve`, which is `security definer`, granted to `authenticated`, and filtered
  self-or-admin. **`runner__billing_state` is still revoked from `authenticated` and stays that
  way** — it has no guard of its own, so EXECUTE on it would let any rider read anybody's rate,
  cap, plan and override note. The lockout was the symptom; the grant is not the cure.

**Kelechi:** `runner_plan_state()` with no argument, `runner_entitlements()`, `runner_has_feature()`
and the `runner_billing_state` view all work for a rider now, and an admin can read any rider's.
Nothing about the shapes changed. **Uche:** your `admin__runner_billing_state` wrapper still works
and is still the right door for the console; nothing in `000009` touches it.

Evidence: `scripts/qa/runner-billing-access.sql`, nine cases under `set role authenticated` with a
real uid in `request.jwt.claims`. Against the unfixed schema it reported exactly the two defects;
against the live schema now, 9 of 9 — including the two that already passed and had to keep
passing, a rider naming another rider getting `forbidden` and a rider unable to reach the internal.
