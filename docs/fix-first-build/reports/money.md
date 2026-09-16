# Fix-first build — Money report

Branch `fix/money`, worktree `C:\Users\DELL\errand_app-wt\fix-money`, from `main` at `0e865d7`.
Items F4, F5, F6, F7, F10, Q20. All six shipped and applied. Written 2026-09-16.

## Migrations applied to the shared database

| Version          | File                                                | Items   |
| ---------------- | --------------------------------------------------- | ------- |
| `20260915000020` | `refund_costs_margin_only_when_earned.sql`          | F4      |
| `20260915000021` | `every_refund_path_is_checked.sql`                  | F5      |
| `20260915000022` | `orders_entitlement_and_an_honest_auto_decline.sql` | F7, F10 |
| `20260915000023` | `settlement_charges_the_rate_we_sell.sql`           | F6      |
| `20260915000024` | `the_referral_cap_gets_a_reader.sql`                | Q20     |

Lifecycle's `010`–`014` were brought in byte-for-byte in three commits of their own. Lifecycle's `015` is
applied and not on this branch; I pushed nothing after it, so it was not needed.

## Files

- `supabase/migrations/20260915000020` … `024` (above)
- `packages/db-types/src/database.ts` (regenerated after each push)
- `apps/admin-web/src/components/orders/order-actions.ts` — translates `dispute_never_settled`
- `apps/vendor-pwa/src/app/(vendor)/orders/_lib/actions.ts` — `feature: 'orders'` on `respondToOrder` only
- `apps/vendor-pwa/src/app/(vendor)/billing/_lib/copy.ts`, `billing/page.tsx`, `support/_lib/topics.ts` — F6 copy
- `docs/vendor-build/02-CONTRACT.md` — F7 amendment (line 99; the contract's `:53` is the entitlements bullet)
- `docs/money-build/07-REQUESTS.md` — the F6 seam and brief decision 2 (no back-pay)
- `docs/fix-first-build/04-FINDINGS.md`, `05-REQUESTS.md` — Money entries
- `scripts/qa/f4-refund-margin.test.sql`, `f5-refund-paths-checked.test.sql`,
  `f7-f10-orders-gate-and-auto-decline.test.sql`, `f6-vendor-rate.test.sql`, `q20-referral-cap.test.sql`
  (rolled-back, via `migration-dry-run.mjs`)
- `scripts/qa/f6-vendor-rate.mjs`, `scripts/qa/fix-first-money-refusals.mjs` (real JWTs through PostgREST)
- `scripts/qa/care-check.mjs` — three expectations changed for F4 (below)
- `docs/fix-first-build/reports/money/*.png` — screenshots

## F4 — a refund only costs margin on an order that earned some

**Path search.** Only `runner_confirm_delivery` and `admin_resolve_dispute` write `status = 'delivered'`.
Five refund callers cancel the order in the same transaction; `admin_resolve_dispute` sets `delivered`
before it refunds. **`admin_issue_refund` has no status guard**, so a refund before delivery on an order
that is then delivered is a live path. `settle__deferred_refunds(uuid)` was added and one `perform` of it
inserted into `runner_confirm_delivery` immediately before `order_settlement_check` (extract-and-assert).

**Guard.** `admin__refund_to_wallet` writes the ledger row when `v_take > 0 OR status = 'delivered'` —
one arm wider than the contract, because a delivered order with all-zero margin has no ledger rows at all
(finding and request filed).

**Backfill notice:** `deleted 130 refund ledger row(s) on orders that never delivered, -91214357 kobo`.

| Measure                                                | Before            | After                               |
| ------------------------------------------------------ | ----------------- | ----------------------------------- |
| `platform_ledger`, all rows (measured at the push)     | 961 / −32,385,469 | 831 / +58,828,888                   |
| refund rows on orders never delivered                  | 130 / −91,214,357 | 0                                   |
| refund rows on delivered orders                        | 1 / −50,000       | 1 / −50,000                         |
| `admin_platform_earnings_daily` (as the QA admin, now) | —                 | earnings 57,232,319, refund −50,000 |

All 130 deleted rows fell inside the view's 90-day window, so the same view read 91,214,357 kobo lower
before F4. Its "now" figure also includes the orders settled by the gates below.

**Rolled-back proof** (`f4-refund-margin.test.sql`, six assertions, all PASS): refund on E14555
(vendor_pending) → wallet row, ledger rows 0→0; refund on E14671 (delivered) → 0→1, balanced, drift 0;
refund on E14076 at `picked_up` → 0→0 (deferred), then `runner_confirm_delivery` with the rider's uid →
row appears, balanced, drift 0, refunded_kobo 2,500; `settle__deferred_refunds` again → rows 0, no change.
The migration's own sanity loop re-checked every delivered order carrying a refund.

**After F4, through REST:** care-check's customer cancel of a paid order writes one wallet refund row and
no ledger row; vendor reject the same. A refund on a delivered order still writes one (E14671 above).

## F5 — every refund path is idempotent where it must be, and checked

`order_settlement_check` at the end of `admin_cancel_order`, `admin_resolve_dispute`,
`admin_issue_refund`, `vendor_respond_to_order`, `orders_auto_decline_stale`; explicit keys
`vendor_decline`, `auto_decline`; admin paths keep the derived key; per-order sub-block in the cron;
`dispute_never_settled` via new internal `order__was_settled(uuid)`.

- Rolled back: `vendor_respond_to_order(decline, "out of gas")` on E14075 and E14076 → both refunded, keys
  `refund:37b62ec9-418e-403a-81c5-89d506887d2f:vendor_decline` and
  `refund:d9bf58c4-576d-401f-a23a-292e4a44944f:vendor_decline`, no ledger rows.
- Rolled back: `orders_auto_decline_stale` with E14077 forced to fail → eligible 3, declined 2, victim still
  `vendor_pending`, one `auto_decline_failed` note.
- Rolled back: never-settled E14002 as delivered → `dispute_never_settled`; same order as cancelled → works;
  settled E14390 as delivered → works.
- **REST as the QA admin:** E14002 as delivered → HTTP 400 `dispute_never_settled` with the hint; status
  still `disputed`, events 8→8, wallet 1→1.

## F7 — accepting a new order needs the `orders` entitlement

- **REST as Uche Suya Spot's owner** (KYC `changes_requested`): accept on E14054 → HTTP 400
  `feature_locked`, details `onboarding`, hint `orders`; events 5→5, wallet 2→2, ledger 0→0. E14054 was
  moved to `vendor_pending` (placed_at = now) for the probe and put back to `cancelled_by_customer` and its
  original placed_at. An earlier run used delivered E14377; restoring `delivered` fired
  `orders_runner_score_on_delivery` (a score recompute from unchanged data). The script now skips
  delivered orders.
- Rolled back as Ikenna Gas & Household's owner: accept → `feature_locked`; decline → `cancelled_by_vendor`.
  Mama Ngozi Kitchen (approved) accept → `vendor_accepted`. REST accept on an approved stall: loop step 6.

## F10 — the auto-decline never blames an unverified stall

From `notification_log`, rolled back, `orders_auto_decline_stale()` declined 2:

| Stall / order                 | To       | Title / body                                                                                                                                                                                                                                                   |
| ----------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ikenna Gas & Household E14394 | customer | "Ikenna Gas & Household is not taking orders yet" / "Order E14394 was cancelled and refunded to your wallet."                                                                                                                                                  |
| Ikenna Gas & Household E14394 | owner    | "Order E14394 was cancelled" / "Your stall was listed before your verification finished, so it could not accept this order and the customer was refunded. Finish your details in Onboarding and we will make the stall visible." (payload `link: /onboarding`) |
| Mama Ngozi Kitchen E14608     | customer | "Mama Ngozi Kitchen did not respond in time" / "Order E14608 was cancelled and refunded to your wallet."                                                                                                                                                       |
| Mama Ngozi Kitchen E14608     | owner    | "Order E14608 was auto-declined" / "You did not respond within 5 minutes, so the customer was refunded. Open the stall only when you can accept orders."                                                                                                       |

Audit actions: `order.auto_declined_unverified` (Ikenna), `order.auto_declined` (Ngozi).

## F6 — settlement charges the rate the billing page shows

`vendor__fee_pct` (internal, no auth predicate), `vendor_billing_resolve` reads it,
`settle__vendor_commission` seam, six-anchor extract-and-assert of `runner_confirm_delivery`.

Rolled back (`f6-vendor-rate.test.sql`, 17/17 PASS): every stall's internal rate equals the resolver read
as its owner — Chef Obinna's Grill 5 plan, Mama Ngozi Kitchen 5 plan, Oyeagu Provisions 5 plan, Iya Basira
Amala 8 plan, Mama Chika's Store 8 plan, Uche Suya Spot 8 plan, Eke Market Fresh 0 exempt, Nkwo Farm
Produce 6 override, Chidera Pharmacy 12 vendor, Ikenna / Nkechi's Pot / Ozzuh 10 platform. **As a rider,
`vendor_billing_resolve` returns 0 rows** while the internal returns 5.00 (plan).

**Settled as the rider through REST** (`f6-vendor-rate.mjs`, ALL CHECKS PASSED; the delivered event's
`actor_id` is the rider, 23b68804-…):

E14673 — Chef Obinna's Grill, pro, billing page 5% (plan), subtotal 1,100,000

```
platform_ledger  vendor_commission      55000  Vendor commission on E14673 (5%, plan)
platform_ledger  service_fee            27500  Service fee on E14673
platform_ledger  runner_commission       9254  Runner commission on E14673 (10.0%)
wallet_tx        spend-               1220035  Order E14673
wallet_tx        earning+             1045000  Order earnings (5% commission, plan)
wallet_tx        earning+               83281  Delivery fee ₦925.35 less Errand commission ₦92.54
```

event `fee_pct=5 fee_source=plan`; balanced, drift 0. Second `runner_confirm_delivery` → 400 bad_status;
ledger 3→3, wallet 3→3.

E14674 — Eke Market Fresh, exempt, billing page 0% (exempt), subtotal 130,000

```
platform_ledger  service_fee             3250  Service fee on E14674
platform_ledger  runner_commission       7379  Runner commission on E14674 (10.0%)
wallet_tx        spend-                207035  Order E14674
wallet_tx        earning+              130000  Order earnings (0% commission, exempt)
wallet_tx        earning+               66406  Delivery fee ₦737.85 less Errand commission ₦73.79
```

No `vendor_commission` row (a zero is not written); event `fee_pct=0 fee_source=exempt`; balanced, drift 0.
Second attempt → 400; ledger 2→2, wallet 3→3. `vendor__fee_pct` through REST as the rider → 403.

`loop-end-to-end.mjs` after F6 (E14675, Chef Obinna's Grill): `vendor_commission ₦550.00` on an ₦11,000
subtotal — 5%, where 10% would have been ₦1,100.

**QA expectations:** neither `loop-end-to-end.mjs` nor `care-check.mjs` asserted 10% for Chef Obinna's
Grill; no rate expectation changed. Back-pay: none (brief decision 2), logged in
`docs/money-build/07-REQUESTS.md`.

Screenshots (`reports/money/`): `billing-pro-360/1280.png`, `billing-exempt-360/1280.png`,
`billing-info-360/1280.png` (info hint open), `support-rate-topic-360/1280.png`.

## Q20 — the referral cap is enforced

Rolled back (`q20-referral-cap.test.sql`), referral NGOZI93, referrer already earned 50,000, order E14668
delivered as the rider:

- cap set to 50,001 → order `delivered`, referral `ineligible`, 0 `referral_credit` rows, audit
  `referral.over_cap`, balanced; note "Referral cap reached: the referrer has already earned 500.00 naira
  against a cap of 500.01 naira …" — PASS
- live cap 5,000,000 → `credited`, 2 `referral_credit` rows, balanced — PASS

## Gates (after the last migration, `20260915000024`)

| Gate                                 | Result                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settlement-still-balances.sql`      | checked 364, failed 0 (352/0 after each earlier push)                                                                                                               |
| `loop-end-to-end.mjs`                | ALL CHECKS PASSED, E14675                                                                                                                                           |
| `care-check.mjs`                     | ALL CHECKS PASSED, 64 checks. One earlier run halted on `already_on_delivery` (another agent's loop had the shared rider); rerun clean                              |
| `prepush-migration-guard.mjs`        | **FAILS (exit 1)**: `010`–`014` and `020`–`024` applied but not on `main`; `015` applied and not in this tree. Clears only when the supervisor merges both branches |
| `pnpm --filter vendor-pwa typecheck` | clean                                                                                                                                                               |
| `pnpm --filter admin-web typecheck`  | **2 errors**, both `admin_verify_vendor` in `vendors/_lib/actions.ts:61-62`: Lifecycle's F9 dropped the RPC; its app removal is on `fix/lifecycle`                  |

**`care-check.mjs` expectations changed for F4:** step 4 "one platform_ledger row, source refund,
negative" → no ledger row; step 4 "the same refund issued twice writes once" → one wallet row, zero ledger
rows; step 5 "the whole refund is on the platform ledger" → no ledger row.

## Left on the database by proofs

Real delivered QA orders E14673 and E14674 (F6 REST proof), plus the orders `loop-end-to-end.mjs` and
`care-check.mjs` create on every run. Settled money rows cannot be deleted without unbalancing the wallets
they credited. Every other proof was rolled back or restored.

## Not done

Nothing in the six items is left undone. Open for the supervisor: the two decisions in `05-REQUESTS.md`
(the widened F4 guard; refunds on unpaid orders) and the guard/admin-web typecheck, which clear on merge.
