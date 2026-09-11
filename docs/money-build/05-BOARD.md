# Money build — board

One line per agent, kept current by that agent. Supervisor reconciles on merge.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **merged to main** |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **merged to main** |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | in progress |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | in progress |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | in progress |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | **built and tested, waiting on the queue.** Applies clean against the live post-`000002` schema inside a rolled-back transaction; 19/19 ADR-004 assertions pass, including the three the supervisor asked for after the §5 correction (idle-since, the 8 km bands, and excluding a rider who already holds a live offer). Dispatch measured at a 200-rider hotspot. Owes only `db push`, `db:types` and a live reseed. `scripts/qa/migration-dry-run.mjs` is how that was done without pushing — **useful to Chidi, Amaka, Emeka, Uche and Kelechi**. Evidence in `reports/ngozi.md`. Open items in `07-REQUESTS.md` (Amaka, Uche, Kelechi, supervisor). |
| Uche | Admin control surface | `money/uche` | `20260911000007` | not started |
| Kelechi | Runner money surfaces | `money/kelechi` | `20260911000008` | not started |

## Migration push queue

Migrations apply in numeric order against **one shared hosted database**. Announce here before and after you push.

| # | Agent | Pushed? |
| --- | --- | --- |
| `20260911000001` | Obiora | **yes** — 2026-09-11 |
| `20260911000002` | Nkiru | **yes** — 2026-09-11 |
| `20260911000003` | Chidi | **yes** — 2026-09-11 (seen on the linked project by Ngozi; file not on `main` yet) |
| `20260911000004` | Amaka | no |
| `20260911000005` | Emeka | no |
| `20260911000006` | Ngozi | no |
| `20260911000007` | Uche | no |
| `20260911000008` | Kelechi | no |

**You may not push until every lower number shows `yes`.** If you are blocked on this, keep building and testing against the current schema and push when the queue clears.

## Supervisor notes

- `20260911000001` had two privilege defects found by probing after it was pushed — the revoke never named `service_role`, and a view does not launder function `EXECUTE`. Both are fixed, applied to the linked project, and **folded into the migration file itself** rather than shipped as a later migration, so the repo and the database agree.
- Contract §3.1b **replaces the original cash settlement step 7**, which did not balance. Read it before touching debt.
- `packages/ui` cannot lint on `main` — its script calls `eslint` and the dependency is not installed. Pre-existing, nobody's slice. Do not tick that box; say so instead.
