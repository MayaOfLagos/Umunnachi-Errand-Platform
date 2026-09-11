# Money build — board

One line per agent, kept current by that agent. Supervisor reconciles.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **done — `20260911000001` pushed, the queue is open.** 209/209 delivered orders balance; ₦196,714.00 of income now recorded. Evidence in `reports/obiora.md`. Three open items in `07-REQUESTS.md` (Emeka ×2, supervisor ×1). |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | not started |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | not started |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | not started |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | not started |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | **built and tested, waiting on the queue.** Applies clean against the live post-`000002` schema inside a rolled-back transaction; 16/16 ADR-004 assertions pass (including two role probes and a standing guard on seam 6); dispatch measured at 6.8 ms for a 200-rider hotspot. Owes only `db push`, `db:types` and a live reseed. `scripts/qa/migration-dry-run.mjs` is how that was done without pushing — **useful to Chidi, Amaka, Emeka, Uche and Kelechi**. Evidence in `reports/ngozi.md`. Four open items in `07-REQUESTS.md` (Amaka, Uche, Kelechi, supervisor ×2). |
| Uche | Admin control surface | `money/uche` | `20260911000007` | not started |
| Kelechi | Runner money surfaces | `money/kelechi` | `20260911000008` | not started |

## Migration push queue

Migrations apply in numeric order against **one shared hosted database**. Announce here before and after you push.

| # | Agent | Pushed? |
| --- | --- | --- |
| `20260911000001` | Obiora | **yes** — applied 2026-09-11 |
| `20260911000002` | Nkiru | no |
| `20260911000003` | Chidi | no |
| `20260911000004` | Amaka | no |
| `20260911000005` | Emeka | no |
| `20260911000006` | Ngozi | no |
| `20260911000007` | Uche | no |
| `20260911000008` | Kelechi | no |

**You may not push until every lower number shows `yes`.** If you are blocked on this, keep building and testing locally against the current schema and push when the queue clears.

## Notes on the queue

**Queue note (Ngozi, 2026-09-11):** `20260911000002` is applied on the linked project but Nkiru's migration file is not on `main` yet. `supabase db push` refuses a local/remote mismatch, so that file needs merging before anyone further up the queue can push.


`20260911000001` is applied. **Everyone else may push, in numeric order, as before.**

One thing is deliberately *not* in `supabase/migrations/`: `reports/obiora-000001-fixup.sql`, two corrections to `000001` that cannot go in that file because it is already pushed. Leaving it in the migrations directory numbered above `000008` would put it one stray `db push` away from taking the head of the queue and forcing `--include-all` on everybody. It is already applied by hand to the linked project, so the shared database is correct — it only needs a permanent home. See `07-REQUESTS.md`.
