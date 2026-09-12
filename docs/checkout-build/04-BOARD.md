# Checkout build — board

Supervisor reconciles on every merge. If this disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent | Slice | Branch | Migration | Status |
| --- | --- | --- | --- | --- |
| Ifeoma | Order creation core | `checkout/ifeoma` | `20260912000001` | not started |
| Chinaza | Catalogue and browsing | `checkout/chinaza` | `20260912000002` | not started |
| Nneka | Cart and addresses | `checkout/nneka` | `20260912000003` | slice built and green; **push refused** because `20260912000001` is on the database but not on `main` — see 05-REQUESTS |
| Ekene | Payment | `checkout/ekene` | `20260912000004` | not started |
| Somto | Order tracking | `checkout/somto` | `20260912000005` | not started |
| Adanna | Custom errand | `checkout/adanna` | `20260912000006` | not started |

## Migration push queue

| # | Agent | Applied to the shared DB | On `main` |
| --- | --- | --- | --- |
| `20260912000001` | Ifeoma | **YES** (reconciled by Nneka from `migration list --linked`, 2026-09-12) | **no — this is blocking 000002 upward, see 05-REQUESTS** |
| `20260912000002` | Chinaza | no | no |
| `20260912000003` | Nneka | no | no |
| `20260912000004` | Ekene | no | no |
| `20260912000005` | Somto | no | no |
| `20260912000006` | Adanna | no | no |

**Both columns must stay true together.** A migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch. Announce your push the moment it lands, even with your slice unfinished — the supervisor merges the migration ahead of the rest of your work to keep these in step.
