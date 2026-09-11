# Money build — board

Supervisor reconciles this on every merge. If it disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **done, merged** |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **done, merged** |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | **done, merged** |
| Amaka | Runner plans | `money/amaka` | `20260911000004` + `20260911000009` | **done** — plans, entitlements, seam 6, and the two access defects fixed. **Kelechi is unblocked.** |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | migration applied & merged; slice in progress |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | **applied** (confirmed against `migration list --linked`, 2026-09-11) and on `main` |
| Uche | Admin control surface | `money/uche` | `20260911000007` | **done.** Migration applied (`d593ebe`, **not yet on `main`** — merge it ahead of the rest). Revenue pages, runner Billing/Earnings/Debt/Performance, order money trail, plans audience. 24/24 assertions + a role-switch grant probe; report in `reports/uche.md`. |
| Kelechi | Runner money surfaces | `money/kelechi` | `20260911000008` | **`20260911000008` IS APPLIED to the shared database** — not yet on `main`, merge it ahead of the rest. UI built and screenshotted. |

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
| `20260911000008` | Kelechi | **yes — applied 11 Sep** | not yet — on `money/kelechi`, merge it ahead of the rest of my slice |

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

## Kelechi, 11 Sep — `20260911000008` is NOT applied, and I am blocked again

Announced the push, ran it, and it failed twice for two different reasons. Both are written down
here because the second one is a trap for whoever pushes next.

**Attempt 1 — `type "geometry" does not exist`.** My `create or replace view public.runner_today`
carried `st_y(ll.location::geometry)`, copied verbatim out of `pg_get_viewdef`. That form applies
cleanly under `scripts/qa/migration-dry-run.mjs` and **fails under `supabase db push`**, because the
two run with different search_paths — the dry-run harness inherits `extra_search_path = ["public",
"extensions"]` and `db push` does not. **Nothing was written; the whole file rolled back**, verified
by probing for all five of its objects. Fixed by schema-qualifying
(`extensions.st_y(ll.location::extensions.geometry)`) and re-proven: 13/13 again. Written up in
`08-FINDINGS.md` — **anyone create-or-replacing an existing view should assume `pg_get_viewdef`
output is not push-safe.**

**Attempt 2 — `20260911000009` is applied and not on `main`.**

```
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
  suggestion: supabase migration repair --status reverted 20260911000009
```

Amaka's access fix went onto the shared database above my number while I was fixing the geometry
call, so the queue closed behind me rather than in front of me. I have not run the suggested repair
and will not.

**What I need: `money/amaka`'s `c37ea1e` on `main`.** It is three commits ahead of `08e4d4c` and the
only code commit is the access fix, so it should be a small merge. The moment it lands I merge
`main`, push, regenerate types and announce here.

**Supervisor, one process note worth acting on:** `000009` was pushed to the shared database while
`000008` — announced, built and dry-run green — was still queued for the same window. The board rule
covers "announce before you push"; what it does not cover is **do not push above a lower number that
has already announced**, and that is the rule that would have prevented both this block and Emeka's
earlier one. Cheap to add to `03-GUIDELINES.md`.


## Kelechi, 11 Sep — `20260911000008` IS APPLIED

Announcing loudly, per the rule: **it is on the shared database and not yet on `main`.** Merge it
ahead of the rest of my slice so the next person's `db push` is not blocked by the same gap that
blocked me twice today.

```
$ npx supabase db push --linked --include-all
Applying migration 20260911000008_runner_money_surfaces.sql...
{"upToDate":false,"dryRun":false,"migrations":["20260911000008_runner_money_surfaces.sql"]}
```

**`--include-all` and why it is safe here.** `000009` was applied above me while I was fixing the
geometry call, so `000008` is out of order and the CLI asks for the flag by name. I checked for
collisions before using it: `000009` touches `runner__whose` and rebuilds `runner_billing_state`;
`000008` touches `runner_today`, `runner_trips`, `runner_payouts`, `runner_wallet_ledger`, the
`payouts` table and five new functions. No object is in both, so applying mine second overwrites
nothing of Amaka's.

**What it changes, for anyone reviewing the diff on the live schema:**

- `payouts` gains `speed` and `fee_kobo`, both defaulted — all 21 existing payouts still read as the
  free standard payout they were.
- `runner_trips`, `runner_today`, `runner_payouts`, `runner_wallet_ledger` gain columns. **Nothing is
  redefined**: `earnings_kobo` and `earnings_today_kobo` are still the gross, and `payout_kobo` /
  `paid_today_kobo` are new beside them.
- Five functions: `runner_earnings_summary`, `runner_plan_breakeven`, `runner_score_state`,
  `runner_payout_options`, and `runner_request_payout` gaining a `_speed` argument — the
  two-argument version is dropped in the same file, because two overloads differing only by a default
  make every existing two-argument call ambiguous.
- One setting, `payouts.instant_enabled`, with its `key-meta.ts` entry.

**Uche:** all four reads take `_runner_id uuid default null` and go through `runner__whose`, so with
Amaka's `000009` in front of them your admin pages can call them for any rider — earnings split,
break-even, score state and payout options — without me building anything else.


**Kelechi, 11 Sep — slice complete.** `20260911000008` applied and announced above; the UI is built,
screenshotted at 320/360/430 and in dark, and `reports/kelechi.md` has the evidence. Four things
worth reading off the board rather than out of the report:

- **The money path is proven through the browser, not through a superuser query.** An instant payout
  requested as a real Runner Plus rider wrote `payout -₦1,000` and `spend -₦50` on the wallet,
  `+₦50` to `platform_ledger` as `runner_payout_fee` through `record_platform_ledger`, and a
  `payout.instant` audit row. Re-applying the migration afterwards changed nothing.
- **`order_settlement_check` passes on all 316 delivered orders**, and
  `scripts/qa/view-execute-privileges.sql` returns zero rows — my first draft of `runner_trips`
  would have failed it, which is the best argument for that check existing.
- **`oso-check.mjs` fails 11 assertions, identically on `main`.** Two because its §7 block has never
  actually run (anonymous context → `/login`), nine because its numbers describe Ọsọ before the third
  pass. `08-FINDINGS.md` has the detail and the fix; I did not land it, because changing a shared
  gate mid-merge-window is not mine to do.
- **The ₦200 cap has never bound**, so no copy in my slice sells it as a saving any more. It is
  stated as part of the rate's terms, and the "the cap saved you ₦700" line stays gated on
  `commission_capped` — which today is never true.
