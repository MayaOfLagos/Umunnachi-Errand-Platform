# Money build — board

Supervisor reconciles this on every merge. If it disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **done, merged** |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **done, merged** |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | **done, merged** |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | migration applied & merged; slice in progress |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | migration applied & merged; slice in progress |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | built, 21/21 assertions, **clear to push** |
| Uche | Admin control surface | `money/uche` | `20260911000007` | in progress |
| Kelechi | Runner money surfaces | `money/kelechi` | `20260911000008` | in progress |

## Migration push queue

| # | Agent | Applied to the shared DB | On `main` |
| --- | --- | --- | --- |
| `20260911000001` | Obiora | yes | yes |
| `20260911000002` | Nkiru | yes | yes |
| `20260911000003` | Chidi | yes | yes |
| `20260911000004` | Amaka | yes | yes |
| `20260911000005` | Emeka | yes | yes |
| `20260911000006` | Ngozi | **no — clear to push** | no |
| `20260911000007` | Uche | no | no |
| `20260911000008` | Kelechi | no | no |

**Both columns must stay true together.** A migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch — it has already blocked this build twice. Announce your push the moment it lands, even with the slice unfinished; the supervisor merges the migration ahead of the rest of your work to keep these columns in step.

## Supervisor notes

- `20260911000001` had two privilege defects found by probing after it was pushed. Both are fixed and **folded into the migration file itself**, so the repo and the database agree.
- **Contract §3.1b replaces the original cash settlement model**, which double-counted. **Contract §5 was corrected** for queue age, distance bands and live-offer exclusion. Both are on `main`.
- `packages/ui` cannot lint on `main` — its script calls `eslint`, the dependency is not installed. `prettier --check scripts/seed-demo.mjs` also fails on `main`. Both pre-existing, neither is anyone's slice. Do not tick those boxes; say so instead.
