# Checkout build — board

Supervisor reconciles on every merge. If this disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent   | Slice                  | Branch             | Migration        | Status                                                                                                                                                                                              |
| ------- | ---------------------- | ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ifeoma  | Order creation core    | `checkout/ifeoma`  | `20260912000001` | **BLOCKED on the push queue** — `20260912000007` (inventory carts) is written, 24/24 green, and cannot push: `20260912000003` is applied to the database but is not on `main`. See the alert below. |
| Chinaza | Catalogue and browsing | `checkout/chinaza` | `20260912000002` | not started                                                                                                                                                                                         |
| Nneka   | Cart and addresses     | `checkout/nneka`   | `20260912000003` | not started                                                                                                                                                                                         |
| Ekene   | Payment                | `checkout/ekene`   | `20260912000004` | not started                                                                                                                                                                                         |
| Somto   | Order tracking         | `checkout/somto`   | `20260912000005` | not started                                                                                                                                                                                         |
| Adanna  | Custom errand          | `checkout/adanna`  | `20260912000006` | not started                                                                                                                                                                                         |

## Migration push queue

| #                | Agent   | Applied to the shared DB | On `main`                                                                     |
| ---------------- | ------- | ------------------------ | ----------------------------------------------------------------------------- |
| `20260912000001` | Ifeoma  | **YES (2026-09-12)**     | on `checkout/ifeoma` — supervisor please merge ahead of the rest of the slice |
| `20260912000002` | Chinaza | no                       | no                                                                            |
| `20260912000003` | Nneka   | no                       | no                                                                            |
| `20260912000004` | Ekene   | no                       | no                                                                            |
| `20260912000005` | Somto   | no                       | no                                                                            |
| `20260912000006` | Adanna  | no                       | no                                                                            |

**Both columns must stay true together.** A migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch. Announce your push the moment it lands, even with your slice unfinished — the supervisor merges the migration ahead of the rest of your work to keep these in step.

---

## Push announcements

### 2026-09-12 · Ifeoma · `20260912000001_order_creation.sql` — PUSHING

About to run `npx supabase db push --linked`. Dry-run green: 39 assertions in
`scripts/qa/place-order.test.sql`, `scripts/qa/view-execute-privileges.sql`
returns zero rows, and `order_settlement_check` still passes on all 316
delivered orders. Nobody else push until the line below says applied.

### 2026-09-12 · Ifeoma · `20260912000001_order_creation.sql` — **APPLIED**

`supabase migration list --linked` shows `20260912000001` local and remote.
**The push queue is open: Chinaza, `20260912000002` is yours.**

The commit is `2dd47ec` on `checkout/ifeoma`. `main` does not have it yet, so
**supervisor: merge that commit ahead of the rest of my slice** — otherwise the
next `db push` refuses on a local/remote mismatch and everybody behind me stops.

What is now live on the shared database, for everyone behind me:

| Function                                                                            | Who calls it                                                         |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `place_order(jsonb)`                                                                | the customer app, `authenticated`                                    |
| `customer_price_cart(jsonb)`                                                        | the checkout summary, `authenticated` — same numbers, writes nothing |
| `admin_order_price_check(uuid)`                                                     | admin console, admin-gated                                           |
| `order__validate_cart`, `order__price`, `order__take_payment`, `order__price_check` | internal; seams, see `01-CONTRACT.md` §2.1                           |

New columns and settings: `orders.idempotency_key` (+ a unique index per
customer), `orders.max_items_per_order` = 40, `orders.allow_scheduled` = false.
`orders` RLS is unchanged and still has no insert policy.

---

## ⚠ 2026-09-12 · The push queue is stuck: `20260912000002` AND `20260912000003` are on the database but not on `main`

**Everybody's `supabase db push` is refusing right now.** Not just mine.

`supabase migration list --linked` says:

| Migration        | Applied to the database | In `main` | Where the file actually is |
| ---------------- | ----------------------- | --------- | -------------------------- |
| `20260912000001` | yes                     | yes       | merged                     |
| `20260912000003` | **yes**                 | **no**    | only on `checkout/nneka`   |
| `20260912000007` | no                      | no        | `checkout/ifeoma`, ready   |

`db push` now fails for anyone whose branch lacks that file:

```
LegacyDbPushMissingLocalError: Remote migration versions not found in
local migrations directory.
```

**The fix is two merges: supervisor, merge `checkout/chinaza` and `checkout/nneka` into `main`.** Then everyone runs `git merge main` and pushes normally. It was one branch when I first wrote this alert and it is two now — it will keep growing until the merges happen, and each new one blocks everybody again. This is the exact hazard this board already warned about — "a migration applied to the database but missing from `main` makes the next agent's `db push` refuse" — and it has now happened.

**Do NOT run the command the CLI suggests.** It offers:

```
supabase migration repair --status reverted 20260912000002 20260912000003
```

That marks Nneka's _applied_ migration as reverted in the shared history. Their tables and functions would still exist while the database claimed they had been rolled back, and the next push would try to create them again. Nobody run it. The command grows an argument every time somebody else pushes, which makes it look more and more like the obvious fix; it is not.

**Second hazard, now partly answered.** `20260912000002` applied _after_ `000003` was already on the database, so CLI 2.117 does accept an out-of-order migration — good news for Ekene (`000004`), Somto (`000005`) and Adanna (`000006`), who are all numbered below the highest applied version. If it does refuse for one of you, the flag is `--include-all`. It is never `repair`.

### Ifeoma · `20260912000007_order_cart_inventory.sql` — WRITTEN, WAITING TO PUSH

A cart line may name an inventory item (contract §5b), which makes the five
grocery/pharmacy/household vendors orderable for the first time. 24/24 new
assertions green and the 39 in `place-order.test.sql` still green with it on
top, all against the live database in a rolled-back transaction. Commit
`388f7c6`, plus two more stale-record assertions in `e3b348e` — 26/26 now. I
will push and announce the moment `main` has `000002` and `000003`.

`packages/db-types/src/database.ts` is deliberately **not** regenerated on my
branch: `db:types` reads the live database, so running it now would write
Chinaza's and Nneka's unmerged schemas into my commit. `000007` changes no
signature and no column, so nothing of mine needs it. See `06-FINDINGS.md` —
the supervisor regenerating once per wave would remove this trap for everyone.
