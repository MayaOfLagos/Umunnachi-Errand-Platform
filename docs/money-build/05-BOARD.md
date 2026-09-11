# Money build — board

One line per agent, kept current by that agent. Supervisor reconciles.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | **`20260911000001` PUSHED 2026-09-11 — the queue is open, `20260911000002` may go.** Verifying; report in `reports/obiora.md`. |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | not started |
| Chidi | Runner commission | `money/chidi` | `20260911000003` | not started |
| Amaka | Runner plans | `money/amaka` | `20260911000004` | not started |
| Emeka | Cash & debt | `money/emeka` | `20260911000005` | not started |
| Ngozi | Score, grade, dispatch | `money/ngozi` | `20260911000006` | not started |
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
