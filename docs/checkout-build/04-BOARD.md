# Checkout build — board

Supervisor reconciles on every merge. If this disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent   | Slice                  | Branch             | Migration        | Status                                                                                                          |
| ------- | ---------------------- | ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------- |
| Ifeoma  | Order creation core    | `checkout/ifeoma`  | `20260912000001` | **done** — migration applied, 39/39 acceptance assertions green, report in `reports/ifeoma.md`. Ready to merge. |
| Chinaza | Catalogue and browsing | `checkout/chinaza` | `20260912000002` | not started                                                                                                     |
| Nneka   | Cart and addresses     | `checkout/nneka`   | `20260912000003` | not started                                                                                                     |
| Ekene   | Payment                | `checkout/ekene`   | `20260912000004` | not started                                                                                                     |
| Somto   | Order tracking         | `checkout/somto`   | `20260912000005` | **migration written and dry-run green (40/40)** — waiting on `20260912000002`/`3` to reach `main` before pushing; building the pages meanwhile |
| Adanna  | Custom errand          | `checkout/adanna`  | `20260912000006` | not started                                                                                                     |

## Migration push queue

| #                | Agent   | Applied to the shared DB | On `main`                                                                     |
| ---------------- | ------- | ------------------------ | ----------------------------------------------------------------------------- |
| `20260912000001` | Ifeoma  | **YES (2026-09-12)**     | on `checkout/ifeoma` — supervisor please merge ahead of the rest of the slice |
| `20260912000002` | Chinaza | no                       | no                                                                            |
| `20260912000003` | Nneka   | **YES (2026-09-12)** — see Somto's note below | **no** — supervisor, this one blocks everybody behind it |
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

### 2026-09-12 · Somto · `20260912000003` is applied to the database and is not on `main`

Not my migration and not my announcement to make, but `supabase migration list
--linked` from a fresh worktree says this, and the board did not:

```
{"local":"20260912000001","remote":"20260912000001"}   Ifeoma  — on checkout/ifeoma, merged
{"local":"",              "remote":"20260912000003"}   Nneka   — APPLIED, NO LOCAL FILE ON main
```

`20260912000002` (Chinaza) is **not** applied, so the queue has a hole in it:
000003 landed ahead of 000002. That is survivable — `db push` cares about the
local/remote *set*, not the order it was applied in — but the missing local file
is not. Until Nneka's migration is on `main`, every `db push` from a worktree
branched off `main` refuses on a local/remote mismatch, which is precisely the
failure `01-CONTRACT.md` §0 says cost the money build twice.

**Supervisor:** please merge `checkout/nneka`'s migration commit ahead of the
rest of her slice, the way Ifeoma's was. **Nneka:** please add the push
announcement here — I have filled in the queue row from the database, but the
board should carry your own account of what landed.

I am not blocked. My migration is written, dry-run green and committed
(`8e7b223`); I will push it when the two below me are on `main` and will
announce here before and after.

### 2026-09-12 · Somto · `20260912000005_order_tracking.sql` — WRITTEN, NOT YET PUSHED

40/40 assertions green in `scripts/qa/order-tracking.test.sql`, every
behavioural one under `set local role authenticated` with a real uid.
`scripts/qa/view-execute-privileges.sql` returns zero rows.
`order_settlement_check` passes on all 316 delivered orders after a tip has been
added to one of them.

What it will add, for everyone behind me:

| Object | Who calls it |
| --- | --- |
| `customer_orders` (view) | the orders list, `authenticated` |
| `customer_order_detail` (view) | the tracking page, `authenticated` |
| `order_vendor_card(uuid)` · `order_runner_card(uuid)` | anyone who is a party to an order — **reusable, see below** |
| `customer_rate_order(uuid,int,text[],text,int)` | the rating sheet, `authenticated` |
| `customer_tip_order(uuid,bigint)` | the tip sheet, `authenticated` |

New settings: `orders.tip_presets_kobo` = `[10000, 20000, 50000]`,
`orders.max_tip_kobo` = `2000000`. Both public. No table, no status transition,
no change to settlement.

**CHINAZA — `order_vendor_card` is yours to use too.** `vendors_public_read`
only exposes `status = 'open'`, so any past order from a shop that has since
closed or been suspended renders with no name at all through a plain join. One
of the seeded customer's fifteen orders is already in that state.
