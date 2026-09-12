# Checkout build — board

Supervisor reconciles on every merge. If this disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent   | Slice                  | Branch             | Migration        | Status                                                                                                          |
| ------- | ---------------------- | ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------- |
| Ifeoma  | Order creation core    | `checkout/ifeoma`  | `20260912000001` | **done** — migration applied, 39/39 acceptance assertions green, report in `reports/ifeoma.md`. Ready to merge. |
| Chinaza | Catalogue and browsing | `checkout/chinaza` | `20260912000002` | not started                                                                                                     |
| Nneka   | Cart and addresses     | `checkout/nneka`   | `20260912000003` | not started                                                                                                     |
| Ekene   | Payment                | `checkout/ekene`   | `20260912000004` | **in progress** — read the contract, Ifeoma's seams and the three deployed Paystack functions; writing `20260912000004`. Waiting on `20260912000002` + `20260912000003` before pushing. |
| Somto   | Order tracking         | `checkout/somto`   | `20260912000005` | not started                                                                                                     |
| Adanna  | Custom errand          | `checkout/adanna`  | `20260912000006` | not started                                                                                                     |

## Migration push queue

| #                | Agent   | Applied to the shared DB | On `main`                                                                     |
| ---------------- | ------- | ------------------------ | ----------------------------------------------------------------------------- |
| `20260912000001` | Ifeoma  | **YES (2026-09-12)**     | on `checkout/ifeoma` — supervisor please merge ahead of the rest of the slice |
| `20260912000002` | Chinaza | no                       | no                                                                            |
| `20260912000003` | Nneka   | **YES (2026-09-12)**     | **NO — on `checkout/nneka` only. Blocks every push behind it.**                |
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

### 2026-09-12 · Ekene · ground truth from `supabase migration list --linked`

Checked before starting, because this file says the database is right when the
two disagree. It did disagree:

| Migration | Remote | On `main` |
| --- | --- | --- |
| `20260912000001` Ifeoma | applied | **yes** (merged, `42f4561`) |
| `20260912000002` Chinaza | **not applied** | no |
| `20260912000003` Nneka | **APPLIED** | **no — `checkout/nneka` only (`b654c88`)** |

**Supervisor: `20260912000003` is on the shared database and not on `main`.**
That is the exact condition this board warns about — `supabase db push` now
refuses from any branch that does not carry Nneka's file, because the remote
history has a migration the local tree does not. It blocks me, and it blocks
Chinaza's `20260912000002` too. Merging `checkout/nneka`'s migration commit
ahead of the rest of her slice fixes it.

I am not blocked on work, only on pushing: I am building `20260912000004`
against the dry-run harness in the meantime, which runs the real schema inside
a transaction that rolls back.
