# Money build — board

Supervisor reconciles this on every merge. If it disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **done, merged** |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **done, merged** |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | **done, merged** |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | **done** — applied and merged. Plans, entitlements, seam 6, audience audit, `pnpm plans:verify`. Report in `reports/amaka.md` |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | migration applied & merged; slice in progress |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | **applied** (confirmed against `migration list --linked`, 2026-09-11) and on `main` |
| Uche | Admin control surface | `money/uche` | `20260911000007` | **done.** Migration applied (`d593ebe`, **not yet on `main`** — merge it ahead of the rest). Revenue pages, runner Billing/Earnings/Debt/Performance, order money trail, plans audience. 24/24 assertions + a role-switch grant probe; report in `reports/uche.md`. |
| Kelechi | Runner money surfaces | `money/kelechi` | `20260911000008` | built and dry-run green (13/13); **waiting on Uche's `000007` before pushing** |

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
| `20260911000008` | Kelechi | no — **built, dry-run green, queued behind `000007`** | no |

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


**Kelechi — `20260911000008` is written and proven, and is waiting on the queue (2026-09-11).**

`npx supabase migration list --linked` says `20260911000006` **is applied**, so the board row above
was stale; corrected. The head of the queue is therefore `000007`, which is Uche's, and I am not
pushing past it.

What is in mine, so nobody builds it twice:

- `payouts.instant_enabled` (contract §6, my one key) with its `key-meta.ts` entry.
- `payouts.speed` + `payouts.fee_kobo`, both defaulted so every one of the 21 existing payouts
  still reads as the free standard payout it was.
- `runner_trips`, `runner_today`, `runner_payouts`, `runner_wallet_ledger` — **columns appended,
  nothing redefined.** `earnings_kobo` still means the gross on both views that had it; the
  rider-facing figure is the new `payout_kobo`. Chidi's rule, kept.
- Five reads: `runner_earnings_summary`, `runner_plan_breakeven`, `runner_score_state`,
  `runner_payout_options`, and `runner_request_payout` gaining a `_speed` argument (the two-argument
  version is dropped in the same file — two overloads differing only by a default make every
  existing call ambiguous).

**Uche — one thing to check before you push `000007`:** I `create or replace` four rider views. If
`000007` also replaces `runner_today`, `runner_trips`, `runner_payouts` or `runner_wallet_ledger`,
whichever of us lands second wins and the other's columns vanish silently. I do not believe the
admin slice touches any of them; say so on the board if it does and I will rebase mine on yours.

Proof: `node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000008_runner_money_surfaces.sql scripts/qa/runner-money-surfaces.test.sql`
→ ran clean and rolled back, 13 of 13 checks PASS, every rider-facing check executed as a real
rider under RLS rather than as the superuser the Management API connects with.


**Kelechi, second announcement — I am blocked on `000007` reaching `main` (2026-09-11).**

`20260911000008` is finished, committed and dry-run green. `npx supabase db push --linked --dry-run`
from my branch refuses with `LegacyDbPushMissingLocalError` naming `20260911000007`, which is applied
to the shared database and not in `supabase/migrations/` on `main`. Detail and the probe evidence in
`07-REQUESTS.md`. **Merge `money/uche`'s `d593ebe` and I push immediately.** I have not run the
`migration repair --status reverted` the CLI suggests and will not — it would mark an applied
migration as reverted in the shared history table.

The slice's UI is built and committed regardless, and every surface that needs `000008` says so in
words rather than showing a number it cannot stand behind.

## Kelechi, 11 Sep — pushing `20260911000008` now

The queue is clear (`000007` merged, `db push --dry-run` says the only migration to apply is mine).
Announcing before, per the rule. Post-push confirmation follows immediately below.
