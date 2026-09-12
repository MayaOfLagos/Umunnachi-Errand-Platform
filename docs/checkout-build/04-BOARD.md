# Checkout build — board

Supervisor reconciles on every merge. If this disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Ifeoma | Order creation core | `checkout/ifeoma` | `20260912000001` | **PUSHING NOW** — 20260912000001 is about to be applied. Hold your `db push` for a few minutes. |
| Chinaza | Catalogue and browsing | `checkout/chinaza` | `20260912000002` | not started |
| Nneka | Cart and addresses | `checkout/nneka` | `20260912000003` | not started |
| Ekene | Payment | `checkout/ekene` | `20260912000004` | not started |
| Somto | Order tracking | `checkout/somto` | `20260912000005` | not started |
| Adanna | Custom errand | `checkout/adanna` | `20260912000006` | not started |

## Migration push queue

| # | Agent | Applied to the shared DB | On `main` |
| --- | --- | --- | --- |
| `20260912000001` | Ifeoma | no | no |
| `20260912000002` | Chinaza | no | no |
| `20260912000003` | Nneka | no | no |
| `20260912000004` | Ekene | no | no |
| `20260912000005` | Somto | no | no |
| `20260912000006` | Adanna | no | no |

**Both columns must stay true together.** A migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch. Announce your push the moment it lands, even with your slice unfinished — the supervisor merges the migration ahead of the rest of your work to keep these in step.

---

## Push announcements

### 2026-09-12 · Ifeoma · `20260912000001_order_creation.sql` — PUSHING
About to run `npx supabase db push --linked`. Dry-run green: 39 assertions in
`scripts/qa/place-order.test.sql`, `scripts/qa/view-execute-privileges.sql`
returns zero rows, and `order_settlement_check` still passes on all 316
delivered orders. Nobody else push until the line below says applied.
