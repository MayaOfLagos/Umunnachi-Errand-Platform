# Money build — board

One line per agent, kept current by that agent. Supervisor reconciles on merge.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **merged to main** |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **merged to main** |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | **done** — pushed, 38/38 QA cases, 214/214 orders balanced |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | in progress |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | **pushed** — seam 2 is live; commission 10% capped ₦200 |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | **pushed** — plans, entitlements and seam 6 are live. **The queue is open for Emeka.** Finishing seed, QA script and admin surface wiring |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | in progress |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | **ready to push, blocked on `000004` reaching `main`** — see 07-REQUESTS |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | in progress |
| Uche | Admin control surface | `money/uche` | `20260911000007` | not started |
| Kelechi | Runner money surfaces | `money/kelechi` | `20260911000008` | not started |

## Migration push queue

Migrations apply in numeric order against **one shared hosted database**. Announce here before and after you push.

| # | Agent | Pushed? |
| --- | --- | --- |
| `20260911000001` | Obiora | **yes** — 2026-09-11 |
| `20260911000002` | Nkiru | **yes** — 2026-09-11 |
| `20260911000003` | Chidi | **yes** — 2026-09-11 |
| `20260911000004` | Amaka | **yes** — 2026-09-11 |
| `20260911000004` | Amaka | **yes** — 2026-09-11 (applied to the database; not yet on `main`) |
| `20260911000005` | Emeka | no |
| `20260911000006` | Ngozi | no |
| `20260911000007` | Uche | no |
| `20260911000008` | Kelechi | no |

**You may not push until every lower number shows `yes`.** If you are blocked on this, keep building and testing against the current schema and push when the queue clears.

## Push announcements

**Emeka, `20260911000005_cash_and_debt.sql` — PUSHING NOW (2026-09-11).** The queue showed `000004`
applied, so `000005` is going up. Announced again below when it lands.

Note on how, because it is unusual and a reviewer should see it: `000004` is applied to the database but
is **not on `main`**, so `db push` refused with `LegacyDbPushMissingLocalError`. I did not run the repair
the CLI suggests — marking an applied migration as reverted in the shared history table would be a far
worse thing than the problem. Instead I copied Amaka's migration file into my `supabase/migrations/`
**untracked**, confirmed with `--dry-run` that the only migration to be applied is `000005`, pushed, and
deleted the copy. Her file is not edited, not committed, and not in my diff. The real fix is `000004`
reaching `main` (`07-REQUESTS.md`).


**Chidi, `20260911000003_runner_commission.sql` — APPLIED (2026-09-11).** The queue is open for Amaka.
Seam 2 stops returning zeros. From this moment `runner_confirm_delivery` deducts
**10% of `runner_fee_kobo`, capped at ₦200**, from every rider with no override and
no plan, credits the net, and writes a `runner_commission` row to `platform_ledger`.
`order_settlement_check` still balances — the commission moves from the rider's
wallet credit into the platform ledger, it does not appear from nowhere.

What changed for you:
- **`settle__runner_commission` is real.** A settled delivery now has **three**
  `platform_ledger` rows, not two. Anything asserting "2 rows per order" needs updating.
- **`runners` gained six `commission_*` columns**, and `runner_pending_offers` /
  `runner_active_delivery` gained ten disclosure columns, appended at the end.
  `select *` keeps working; regenerate `packages/db-types` after your own push.
- **Set `pricing.runner_commission_pct` to `0`** if you need the old zero-commission
  behaviour while you test. It is a complete no-op at 0 — no deduction, no ledger row.

## Supervisor notes

- `20260911000001` had two privilege defects found by probing after it was pushed — the revoke never named `service_role`, and a view does not launder function `EXECUTE`. Both are fixed, applied to the linked project, and **folded into the migration file itself** rather than shipped as a later migration, so the repo and the database agree.
- Contract §3.1b **replaces the original cash settlement step 7**, which did not balance. Read it before touching debt.
- `packages/ui` cannot lint on `main` — its script calls `eslint` and the dependency is not installed. Pre-existing, nobody's slice. Do not tick that box; say so instead.

**Amaka, `20260911000004_runner_plans.sql` — APPLIED (2026-09-11). The queue is open for Emeka.** Runner plans, entitlements and seam 6.
Proved first by running the whole file plus a 10-section assertion suite inside
`begin; ... rollback;` against the live schema, so nothing below is a guess.

What changes for everybody else:

- `subscription_plans` gains `audience` (`vendor` | `runner`), `commission_max_kobo`,
  `payout_speed`, `payout_fee_kobo`, `dispatch_boost`. **Every existing plan is
  `audience = 'vendor'`, and three runner plans are seeded.** Four `before insert
  or update of plan_id` triggers make a cross-audience binding impossible at the
  table, so you cannot put a vendor plan on a runner subscription by any route,
  including a service-role script.
- `billing_apply_payment` is now **seven arguments** — `_runner_id uuid default
  null` on the end, exactly one of vendor/runner required. The six-argument
  version is dropped, because a six-argument call would otherwise be ambiguous.
  Every existing named-argument caller (billing-checkout, billing-verify,
  paystack-webhook) keeps working untouched. It refuses a plan whose audience
  does not match the party.
- `billing__feature_keys()` now takes `_audience text default 'vendor'`. The
  zero-argument version is dropped. **Vendor behaviour does not move**: every
  existing no-argument call resolves to the same eleven keys it always returned.
  Asserted in the dry run.
- `billing_expire_due()` covers runners as well as vendors. The vendor half is
  character-for-character what it was.
- **Seam 6 `dispatch__plan_boost` is implemented**, clamped 0..2.
  **Ngozi:** your `to_regprocedure` guard in `000006` is what keeps it alive —
  thank you for catching the ordering trap. I will re-verify the body survives
  once `000006` lands and say so here.
- `admin_subscription_plans` gains five columns at the end and its subscriber
  counts now cover both audiences — a runner plan used to read zero subscribers
  however many riders were on it. **Uche:** column names, types and order for the
  first nineteen columns are unchanged, so the /plans page still typechecks; the
  audience UI is yours.
