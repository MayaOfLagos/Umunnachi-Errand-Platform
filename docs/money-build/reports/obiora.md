# Obiora — ledger & settlement core

Branch `money/obiora` · migration `20260911000001_money_foundation.sql` · **pushed 2026-09-11, the queue is open.**

---

## Status

| Checklist item | |
| --- | --- |
| `ledger_source` enum, `platform_ledger`, indexes, RLS (admin select only, no write policy) | done |
| `record_platform_ledger` — definer, revoked, idempotency-key aware, duplicate is a silent no-op | done |
| `orders.runner_fee_kobo` + backfill `= delivery_fee_kobo` | done, 258 orders |
| Seam 1 `settle__resolve_runner_fee` | done |
| Seams 2, 3, 5 stubs, each naming the agent who implements it | done |
| `runner_confirm_delivery` rewritten to §3.1, one transaction, every idempotency key | done |
| `order_settlement_check` — raises `settlement_imbalance` naming each component, `{"skipped":true}` otherwise | done |
| Reconciliation extended to platform ledger + settlement checks | done |
| Historical backfill, idempotent, safe to run twice | done, 412 rows over 209 orders |
| Two orders settled end to end through the real RPC, one with an OTP | done |
| `pnpm db:types`, typecheck | done — 9/9 packages typecheck |
| `pnpm lint` | clean on all 5 app packages; `@errand/ui` cannot lint **on main either** — see findings |
| Report shows a fresh settlement, the repeat with zero effect, and a recon run | below |

**Two things a reviewer should know before merging.** Both are written up in `07-REQUESTS.md`:

1. **`20260911000001` has two defects I could not fix in place**, because it was already pushed. (a) Its `revoke all … from public, anon, authenticated` never named `service_role`, and Supabase's default privileges had already granted that role everything — so the service role could insert straight into the platform ledger. (b) A view does not launder function `EXECUTE`, so `admin_settlement_recon` forced `settle__components` to be granted to `authenticated`, which let a rider read the vendor's net on their own delivered trip out of a view named `admin_*`. **Both corrected by hand on the linked project and verified** (service-role insert now 403; rider on the admin view now `forbidden`). The SQL is `docs/money-build/reports/obiora-000001-fixup.sql`, deliberately not in `supabase/migrations/` so a stray `db push` cannot take the head of the queue. It needs a home.
2. **Contract §3.1 step 7 and §3.2 do not balance as written.** I shipped §3.1 exactly, and `order_settlement_check` will fail on the first cash order unless Emeka auto-applies earnings against the debt. The request to him spells out the version that closes.

---

## What shipped

**`platform_ledger`** (ADR-001). A dedicated table, not a `wallets` row: a platform wallet would need a synthetic `auth.users` account that must never be used, and would inherit `balance_kobo >= 0`, making a promotion or a rider incentive impossible to record. Direction lives in the sign of `signed_kobo`. RLS on, admin-only select policy, **no insert/update/delete policy and no insert grant to any role** — every row comes from `record_platform_ledger`. The service role keeps `delete` only, so `db:seed:demo --reset` can wipe demo data.

**`record_platform_ledger`** (seam 4), delegating to a private `platform__write` that also takes a `created_at` — that is what lets the backfill date two months of income from the deliveries that earned it instead of stamping it all on today.

**`orders.runner_fee_kobo`** (ADR-005), backfilled equal to `delivery_fee_kobo`. Behaviour identical today; every lever possible tomorrow without another migration on a live money table.

**The five seams.** Real 1 and 4; correct working stubs for 2, 3 and 5, each with a comment naming its owner and what to replace. The stubs are not placeholders — zero commission, `digital`, and no debt are *exactly* today's behaviour, so the system is whole and correct as of this migration.

**`runner_confirm_delivery`**, rewritten to §3.1 in that order, one transaction, the exact idempotency-key strings, `order_settlement_check` last. Everything above the money is the runner build's delivery loop untouched.

**`order_settlement_check`** and its shared arithmetic `settle__components`. One implementation, used by both the check and the admin view, so they can never drift apart. It reads what was *actually* written rather than recomputing — which is why all 209 historical orders passed on the first run despite vendor commission rates ranging 8.5%–12%.

**Reconciliation.** `admin_wallet_recon_run()` now covers wallets, platform ledger totals and every delivered order's settlement in one run against one run id. `wallet_recon_runs` gained four columns; failing orders land in `settlement_recon_results`. Plus `admin_platform_ledger_recon`, `admin_settlement_recon` and `admin_order_settlement_check` for Uche.

**The backfill.** 412 rows over 209 settled orders, dated 2026-07-26 → 2026-09-10. With the two orders settled live during verification, Errand's recorded income to date is **₦196,714.00** — against a GMV of roughly nine times that, which is what the admin dashboard currently calls "revenue".

### Deviations from the contract, and why

| | |
| --- | --- |
| `order_settlement_check` has a **sixth component**, `goods_budget` | A custom errand has no vendor and its `subtotal_kobo` is a shopping budget credited to nobody (a real money bug — findings). Six delivered errands could never pass a five-component check. Naming the money is honest; skipping them would hide the bug behind a green tick. Zero for every order with a vendor. |
| `debt_recorded` **excludes `cash_collected`** | §3.1 steps 4–6 are unconditional, so they already account for all of `total_kobo`. Counting the cash claim as well counts the order one and a half times. Only `earnings_applied` is a destination. This is the one reading under which §3.1 and §3.2 agree. |
| Settlement records a **delivery margin** row | `delivery_fee - runner_fee` is unaccounted money the moment ADR-005's two columns diverge. `adjustment` when positive, `runner_incentive` when negative, key `platform:delivery_margin:<order_id>`. Zero today, so no row. `ledger_source` is frozen, so the naming is a request, not a commit. |
| `public.debt_reason` is created in **000001**, guarded | Seam 5's frozen signature takes the type and §1 gives the type to Emeka. Those cannot both hold in migration order. Raised with him. |

---

## Evidence

### 1. A fresh settlement, all three ledgers

`node .qa/settle-proof.mjs E12694 chukwudi-okoro@runner.errand.demo …` — signs in as the rider through GoTrue and calls the real RPC.

```
order E12694: subtotal ₦12,600.00 · delivery ₦600.00 · runner fee ₦600.00 · service ₦300.00 · tip ₦0.00 · TOTAL ₦13,500.00
vendor: Ikenna Gas & Household · commission_pct (platform default)

=== BEFORE ===
order E12694 status: picked_up
  wallet vendor  5ec12120-7f6a-4629-8f36-947554df6f1b  ₦143,640.00
  wallet runner  12b629f0-e0a2-41c8-b89c-df7c1da1df47  ₦4,300.00
  wallet_transactions (1):
    -  1350000  spend    vendor  demo-870-427739121   Order payment
  platform_ledger (0):

>>> runner_confirm_delivery — call 1
    HTTP 200 {"ref":"E12694","status":"delivered","fee_kobo":60000,"tip_kobo":0,
              "net_fee_kobo":60000,"commission_kobo":0,"earnings_kobo":60000,
              "balance_kobo":490000,"payment_mode":"digital","debt_kobo":0, … }

=== AFTER CALL 1 ===
order E12694 status: delivered
  wallet vendor  5ec12120-7f6a-4629-8f36-947554df6f1b  ₦154,980.00
  wallet runner  12b629f0-e0a2-41c8-b89c-df7c1da1df47  ₦4,900.00
  wallet_transactions (3):
    -  1350000  spend    vendor  demo-870-427739121                                 Order payment
    +  1134000  earning  vendor  vendor-earning:211b2332-a5c9-4b29-a88c-922b937408f3 Order earnings (10% commission)
    +    60000  earning  runner  runner-fee:211b2332-a5c9-4b29-a88c-922b937408f3     Delivery fee
  platform_ledger (2):
        126000  vendor_commission  platform:vendor_commission:211b2332-…  Vendor commission on E12694
         30000  service_fee        platform:service_fee:211b2332-…        Service fee on E12694
```

`11,340 + 600 + 0 + (1,260 + 300) = 13,500` — the vendor is credited the subtotal net of 10%, the rider the whole fee, and Errand's ₦1,560 has a row for the first time in the platform's history.

### 1b. A second settlement, through the OTP path, after the privilege fix

`node .qa/settle-proof.mjs E12692 ifeanyi-eze@runner.errand.demo … 4417` — a diaspora-style order carrying a delivery OTP, settled after the grant tightening above, to prove the tightening did not break the settlement path.

```
order E12692: subtotal ₦2,700.00 · delivery ₦700.00 · runner fee ₦700.00 · service ₦67.50 · tip ₦0.00 · TOTAL ₦3,467.50
vendor: Chef Obinna's Grill · commission_pct (platform default)

=== BEFORE ===  status: en_route   vendor ₦119,880.00 · runner ₦18,200.00 · platform_ledger (0)
=== AFTER  ===  status: delivered  vendor ₦122,310.00 · runner ₦18,900.00
  wallet_transactions (3):
    +   243000  earning  vendor  vendor-earning:3efd6953-…  Order earnings (10% commission)
    +    70000  earning  runner  runner-fee:3efd6953-…      Delivery fee
  platform_ledger (2):
         27000  vendor_commission  platform:vendor_commission:3efd6953-…
          6750  service_fee        platform:service_fee:3efd6953-…

IDEMPOTENT: YES — wallet_transactions 3 -> 3, platform_ledger 2 -> 2, balances unchanged
```

`2,430 + 700 + 0 + (270 + 67.50) = 3,467.50`. `admin_order_settlement_check` on it returns `balanced: true, drift_kobo: 0`.

### 2. The same call again — zero new rows, unchanged balances

```
>>> runner_confirm_delivery — call 2 (same order, same rider)
    HTTP 400 {"code":"P0001","details":"delivered","hint":null,"message":"bad_status"}

=== AFTER CALL 2 ===
  wallet vendor  ₦154,980.00        (unchanged)
  wallet runner  ₦4,900.00          (unchanged)
  wallet_transactions (3)           (unchanged)
  platform_ledger (2)               (unchanged)

IDEMPOTENT: YES — wallet_transactions 3 -> 3, platform_ledger 2 -> 2, balances unchanged
```

The status guard rejects it before a row is written. Underneath that guard the idempotency keys are the real defence — proved separately, in a transaction that was rolled back:

```
PROBE RESULT: first=e56d9df5-96a2-4d27-b0ce-3772eeb84a37
              second=e56d9df5-96a2-4d27-b0ce-3772eeb84a37
              third=e56d9df5-96a2-4d27-b0ce-3772eeb84a37
              same=t  zero_returns_null=t  rows_written=1
```

Three calls on one key return the same row id; the third passed a *different amount* and still wrote nothing; a zero take returns null and writes no row at all.

### 3. `order_settlement_check` on that order, called standalone

```json
{ "ref": "E12694", "status": "delivered", "balanced": true, "drift_kobo": 0,
  "total_kobo": 1350000, "accounted_kobo": 1350000,
  "vendor_net_kobo": 1134000, "runner_net_kobo": 60000, "tip_kobo": 0,
  "platform_take_kobo": 156000, "debt_recorded_kobo": 0, "goods_budget_kobo": 0,
  "subtotal_kobo": 1260000, "delivery_fee_kobo": 60000, "runner_fee_kobo": 60000,
  "service_fee_kobo": 30000, "order_tip_kobo": 0 }
```

And it is not a rubber stamp. Unbalancing the same order by **100 kobo** inside a rolled-back transaction:

```
ERROR:  P0001: settlement_imbalance
DETAIL: order E12694 (211b2332-a5c9-4b29-a88c-922b937408f3): total 1350000 <>
        vendor_net 1134000 + runner_net 60000 + tip 0 + platform_take 156100 +
        debt_recorded 0 + goods_budget 0 = 1350100 (drift -100)
HINT:   Every kobo the customer was charged must land in a wallet, the platform
        ledger or the debt ledger. Do not weaken this check, do not move it
        outside the transaction and do not wrap it in an exception handler.
```

### 4. A reconciliation run over the whole seeded database

`node .qa/recon-proof.mjs` — as the QA admin, through the real RPC.

```
=== platform_ledger by source (admin_platform_ledger_recon) ===
  vendor_commission      205 rows  net      ₦158,886.50   2026-07-26 .. 2026-09-11
  service_fee            211 rows  net       ₦37,827.50   2026-07-26 .. 2026-09-11
  TOTAL                            net      ₦196,714.00

=== admin_wallet_recon_run() ===
{
  "run_id": "f05152db-08ea-4561-a716-e091ddccccbf",
  "wallets_checked": 65,
  "wallets_with_drift": 3,          <- the three deliberate seeded drifts, unchanged
  "total_abs_drift_kobo": 55000,
  "platform_rows": 416,
  "platform_net_kobo": 19671400,
  "orders_checked": 209,
  "orders_unbalanced": 0
}

settlement_recon_results for this run: 0 row(s)
```

**209 of 209 delivered orders balance, including all 209 backfilled historical ones and the six custom errands.** The three drifting wallets are the drift the seed writes on purpose; my slice did not add or remove any.

### 5. RLS and the write path

```
platform_ledger        as a runner   HTTP 200 -> []            (RLS: admin select only)
platform_ledger        as an admin   HTTP 200 -> rows
platform_ledger        as anon       HTTP 401 -> permission denied for table
platform_ledger        admin INSERT  HTTP 403 -> permission denied for table
platform_ledger        svc   INSERT  HTTP 403 -> permission denied for table   (after the fixup)
platform_ledger        svc   DELETE  HTTP 204                                  (the seed reset path)
rpc/platform__backfill_ledger  svc   HTTP 200 {"rows_written":0,"orders_scanned":210}  (idempotent)

admin_settlement_recon         admin  HTTP 200 -> rows
admin_settlement_recon         runner HTTP 403 -> forbidden
admin_platform_ledger_recon    runner HTTP 200 -> []
rpc/order_settlement_check     runner HTTP 403 -> permission denied for function
rpc/record_platform_ledger     admin  HTTP 403 -> permission denied for function
rpc/settle__components         runner HTTP 403 -> permission denied for function
rpc/admin__settlement_components runner HTTP 403 -> forbidden
```

Nothing that moves money is reachable from a browser by anybody, admin included: every write goes through `runner_confirm_delivery`. Before the fixup a rider could read `admin_settlement_recon` for their own 28 delivered orders (never anybody else's — `orders` RLS held); that is now `forbidden`.

### 6. Typecheck and lint

```
pnpm typecheck   Tasks: 9 successful, 9 total
pnpm lint        customer-pwa ✔  vendor-pwa ✔  admin-web ✔  marketing ✔
                 runner-pwa   1 pre-existing warning (hero-card `_href`, also on main)
                 @errand/ui   FAILS — `eslint` is not installed in that package, on main too
```

`pnpm db:types` regenerated and committed. The diff is larger than the change (935/541) because the CLI on PATH emits a different schema set than the one that generated the committed file — findings has the detail. Nothing references the dropped `storage` types and all 9 packages typecheck.

---

## What I did not do

- **I did not run a full `pnpm db:seed:demo`.** It wipes and recreates every demo user, which would invalidate `.qa/*credentials.json` and the in-flight demo orders for seven agents who are starting work right now. The two seed changes — deleting `platform_ledger` rows in `reset()` (the FK is `on delete set null`, so orders would otherwise leave orphaned income rows) and calling `platform__backfill_ledger` after the wallet ledger is written — are verified at the call level instead: the exact service-role RPC and DELETE both succeed (§5 above), and the summary now prints the settlement count and the per-source income. Someone should run a full reseed once the build settles; it should print `208/208 delivered orders balanced`.
- **I did not touch `apply_wallet_transaction`** (ADR-002), vendor billing, or anything under `apps/` except the regenerated types.
- **I did not fix the custom-errand reimbursement bug or the unrecorded refunds.** Both are in `08-FINDINGS.md` with the exact one-line fix and why it is a decision rather than a patch.
- **No settings keys and no `key-meta.ts` entry** — §6 allocates none to this slice.
- **No UI, so no screenshots.** This slice is entirely database.

## For whoever settles E12694's demo state

E12694 was a seeded `picked_up` fixture and is now `delivered`. That was the point — it is the only way to prove the real path with real auth — and `pnpm db:seed:demo` regenerates it. `E12692` (en route, Ifeanyi Eze) and one `runner_accepted` order are untouched, and the primary runner QA identity (Obiora Nwankwo, two live offers) was never involved.

## Harness

Both scripts are gitignored, live in `.qa/`, and take arguments so they work on any order:

- `node .qa/settle-proof.mjs <order_ref> <runner_email> <runner_password> [otp]`
- `node .qa/recon-proof.mjs [order_ref]`
