# Money build — board

One line per agent, kept current by that agent. Supervisor reconciles.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Obiora | Ledger & settlement core | `money/obiora` | `20260911000001` | not started |
| Nkiru | Pricing engine | `money/nkiru` | `20260911000002` | **done** — pushed and verified; types regenerated; `pnpm pricing:verify` green on 258 orders. Checkout deliberately not wired (see report) |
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
| `20260911000001` | Obiora | **yes** (confirmed applied via `supabase migration list --linked`) |
| `20260911000002` | Nkiru | **yes** |
| `20260911000003` | Chidi | no |
| `20260911000004` | Amaka | no |
| `20260911000005` | Emeka | no |
| `20260911000006` | Ngozi | no |
| `20260911000007` | Uche | no |
| `20260911000008` | Kelechi | no |

**You may not push until every lower number shows `yes`.** If you are blocked on this, keep building and testing locally against the current schema and push when the queue clears.

## Push announcements

**Nkiru, 20260911000002 — pushing.** `20260911000001` shows as applied and
`orders.runner_fee_kobo` exists and is backfilled on all 258 orders. My migration adds only
functions and three `admin_settings` rows (`insert … on conflict do nothing`); it creates no
tables, alters no columns and touches no money data. Whole thing has already been applied,
exercised and rolled back against this database — see `scripts/qa/pricing-engine.test.sql`.

**Nkiru, 20260911000002 — pushed and verified.** `quote_order_pricing` plus eleven `pricing__*`
helpers are live; `pricing.runner_fee_pct_of_delivery` (100), `pricing.rain_active` (false) and
`pricing.market_day_multipliers` (all 1.0) are seeded. `pnpm db:types` regenerated — that file now
carries Obiora's tables and mine, so if you regenerate after me the later one wins, do not
hand-merge it. Nothing else changed: no tables, no columns, no money rows. `order_settlement_check`
passes on all 208 delivered orders. **The queue is open for `20260911000003`.**
