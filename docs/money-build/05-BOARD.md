# Money build — board

Supervisor reconciles this on every merge. If it disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **done, merged** |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **done, merged** |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | **done, merged** |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | **done** — applied and merged. Plans, entitlements, seam 6, audience audit, `pnpm plans:verify`. Report in `reports/amaka.md` |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | migration applied & merged; slice in progress |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | **done, applied & merged** |
| Uche | Admin control surface | `money/uche` | `20260911000007` | reading done; writing the migration. **Queue is clear — I intend to push `000007` next.** |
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
| `20260911000007` | Uche | **pushing next** | no |
| `20260911000008` | Kelechi | no | no |

**Both columns must stay true together.** A migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch — it has already blocked this build twice. Announce your push the moment it lands, even with the slice unfinished; the supervisor merges the migration ahead of the rest of your work to keep these columns in step.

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
