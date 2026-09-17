# Fix-second build — Riders report

Branch `fix2/riders`, worktree `C:\Users\DELL\errand_app-wt\fix2-riders`, from `main` at `f8765ae`.
Items P1–P7. All seven shipped; P1, P2 and P3 are applied to the shared database. Written 2026-09-16,
gates re-run 2026-09-17 after the machine crash (the branch ref was repaired by the supervisor to
`5170bbb`; `git status` clean, every file I was editing matches `HEAD`).

## Migrations applied to the shared database

| Version          | File                                   | Item |
| ---------------- | -------------------------------------- | ---- |
| `20260916000020` | `payout_leaves_what_is_owed.sql`       | P1   |
| `20260916000021` | `a_zero_rider_fee_is_a_fee.sql`        | P2   |
| `20260916000022` | `the_errand_quote_tells_the_truth.sql` | P3   |

Pushed together in one `supabase db push --linked` after `migration list --linked` showed the remote equal
to `main` and the pre-push guard said "safe to push". `pnpm db:types` regenerated
`runner_wallet_summary.debt_kobo`, committed in `285555e`. Refunds has since applied `010`, `011` and `012`;
none of them touches a Riders function (grepped), I pushed nothing after them, so none is on this branch.
Refunds brought my three in byte-for-byte (`3802e07` on `fix2/refunds`). `git merge-tree HEAD fix2/refunds`
is clean.

## Commits

| Commit    | Subject                                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| `7d07657` | P1: payout capped at wallet minus debt -- dry-run green, NOT YET APPLIED                                        |
| `c3a6e84` | P2: a zero rider fee is a real value -- dry-run green, NOT YET APPLIED                                          |
| `4e54844` | P3: the errand quote says the budget is charged -- dry-run green, NOT YET APPLIED                               |
| `285555e` | P1 P2 P3 APPLIED: 20260916000020, 021, 022 are on the shared database                                           |
| `d0ca6be` | P1 proven through REST as both indebted riders                                                                  |
| `e01052b` | P1 (runner app): payouts and wallet show what is free to withdraw, and why                                      |
| `0c1b523` | P3 (customer app): the errand form says the budget is charged and the change comes back                         |
| `ab8a2d6` | P6: QA scripts take the rider from QA_RIDER_INDEX (default 4)                                                   |
| `80636b1` | P7: every writing \*.test.sql refuses to run outside migration-dry-run.mjs                                      |
| `e0d38fc` | findings from Riders: a stale errand test, a stale order\_\_price comment, riders held by old seeded deliveries |
| `169ae13` | P4 + P5 (runner app): KYC signed URL for own folder only; suspended rider sees support                          |
| `8f62b82` | P1 P4 P5 proven in the browser; the payouts reason gets its own line                                            |
| `5170bbb` | P3 proven in the browser: the errand form prices the goods and says the change comes back                       |
| `6d8f1ec` | P1: the debt_holds_balance reason proven (rolled back); gates after the last migration; one finding             |
| `7ad35b2` | finding from Riders: the runner KYC file row truncates the file name at 360                                     |

## Measured first

"Paid" (wallet spend plus captured card payments) is not an input to any Riders item, so there is no corrected
paid figure to report here. What the Riders items do depend on, measured read-only on 2026-09-16:

| Fact                                                 | Brief              | Measured                                                                                                      |
| ---------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| Riders owing cash debt                               | 2                  | 2: Obiora Nwankwo owes ₦7,995 (wallet ₦35,430, free ₦27,435); Ifeanyi Eze owes ₦5,740 (₦93,238, ₦87,498)      |
| Owed / held in wallets                               | ₦13,735 / ₦128,668 | ₦13,735 / ₦128,668                                                                                            |
| Orders with `runner_fee_kobo = 0` and a delivery fee | 0                  | 0 of 578 (370 delivered); `runner_fee_kobo` null: 0 — the column is NOT NULL; resolver result would change: 0 |
| App readers of `budget_charged`                      | —                  | none; the only readers were two lines of `scripts/qa/custom-errand.test.sql`                                  |

## P1 — a rider cannot withdraw money they owe

- `runner_request_payout` (extract-and-assert, two anchors): after the wallet `for update`, the runner row is
  read `for share` (the order settlement takes the two locks in), and if `debt_kobo > 0` and amount + instant
  fee exceeds `greatest(balance − debt, 0)` it raises `payout_exceeds_free_balance`, detail = the free kobo.
  A cap only: no repayment, no wallet row, no debt row, no ledger row. No debt → the old behaviour, including
  `insufficient_funds`.
- `runner_wallet_summary`: `available_kobo` is now the free balance (it was a copy of `balance_kobo` drawn
  under "Available to withdraw", untrue for exactly these riders); `debt_kobo` appended; `can_request_payout`
  and `payout_blocked_reason` judge the free balance, with a new reason `debt_holds_balance` when the wallet
  clears the minimum but the free balance does not. `view-execute-privileges.sql` after the migration: 0 rows.
- Runner app: `/payouts` draws `available_kobo` on the Available card and the sentence "That is your ₦35,430
  wallet less the ₦7,995 you owe Errand from cash orders, which is not yours to withdraw." from `balance_kobo`
  and `debt_kobo` (no arithmetic on the free amount in TypeScript). The drawer prefills and validates against
  `available_kobo` and says why; `debt_holds_balance` has a sentence; `payout_exceeds_free_balance` is in
  `raise-translation.ts`. `/wallet` hero: "Balance ₦35,430 · ₦7,995 owed to Errand" and an InfoHint line.
  The reason sat in the card hint first; at 1280 the two-column grid clamped it to "Your ₦35,430 wallet, less
  the…", so it moved to its own line (`8f62b82`).

| Proof                                                                                                          | Actor                                | Result                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `runner_wallet_summary` through REST                                                                           | Obiora Nwankwo, own JWT              | available 2743500 · debt 799500 · can_request true                                                                         |
| `runner_request_payout` whole wallet (3543000) through REST                                                    | Obiora Nwankwo, own JWT              | `400 payout_exceeds_free_balance details=2743500`                                                                          |
| `runner_request_payout` free + 1 (2743501) through REST                                                        | Obiora Nwankwo, own JWT              | `400 payout_exceeds_free_balance details=2743500`                                                                          |
| same three                                                                                                     | Ifeanyi Eze, own JWT                 | available 8749800 · `400 … details=8749800` twice                                                                          |
| wallet, debt, payouts, wallet rows before/after                                                                | service role read                    | Obiora 3543000/799500/2/71 unchanged; Ifeanyi 9323800/574000/2/103 unchanged                                               |
| exactly the free balance (rolled back)                                                                         | each rider, role switch + JWT claims | admitted; wallet after = the debt, debt unchanged                                                                          |
| a debt-free rider withdraws the whole wallet (rolled back)                                                     | Chisom Mbah, role switch             | admitted, 847908                                                                                                           |
| a debt leaving the free balance one kobo under the minimum (fixture undone by its own raise, then rolled back) | Chisom Mbah, role switch             | available 99999 · can_request false · reason `debt_holds_balance`                                                          |
| `/payouts` 360 + 1280, drawer at 360, whole wallet typed                                                       | Obiora Nwankwo, browser              | ₦27,435 and the sentence; drawer prefills 27435; refused "You can withdraw up to ₦27,435 after the ₦7,995 you owe Errand." |

Scripts: `scripts/qa/fix-second-riders-refusals.mjs` (REST), `scripts/qa/p1-payout-debt-cap.test.sql`
(10 of 10 ok through the harness), `scripts/qa/fix-second-riders-shots.mjs --only payouts,wallet`.

## P2 — a zero rider fee is a real value

`settle__resolve_runner_fee`: `when coalesce(o.runner_fee_kobo, 0) > 0` → `when o.runner_fee_kobo is not null`
(extract-and-assert, one anchor). The migration re-measures inside its own transaction and raises if any existing
order would resolve differently (0). Because `orders.runner_fee_kobo` is NOT NULL, the delivery-fee fallback is
unreachable for a stored order; it is kept for safety and the comment says so.

| Proof                                                                | Actor                | Result                                                |
| -------------------------------------------------------------------- | -------------------- | ----------------------------------------------------- |
| E14727 positive fee → itself; set to 0 → 0 (was 92535) (rolled back) | superuser, seam call | `92535 -> 92535`, `0 -> 0`; column is_nullable=NO     |
| `settlement-still-balances.sql` inside the dry run of 021            | superuser            | checked=370 failed=0                                  |
| `loop-end-to-end.mjs` after the push                                 | real JWTs            | ALL CHECKS PASSED — E14728 (and E14729, E14739 later) |

## P3 — the errand quote tells the truth

- `quote_errand_pricing`: `breakdown.budget_charged` `true` and `budget_note` now says the budget is charged up
  front, is `subtotal_kobo` and inside `total_kobo`, the rider is repaid what they spend and the rest returns
  to the wallet. `customer_errand_options.budget_charged` `true` too (the same stale flag, a read-only getter
  no agent owns). Both extract-and-assert. The two `budget_charged` lines in `custom-errand.test.sql` expect
  `true`.
- Customer errand form (`apps/customer-pwa/src/app/(customer)/errand/new/errand-form.tsx`, `lib/errand.ts`):
  the spending-limit hint, the box under the price ("What is not spent comes back") and the placed summary
  ("Paid through Errand" / "Of that, for the goods" / the wallet line) no longer say Errand does not charge or
  hold the budget. The price box gains a "Goods, up to" row read from the quote's `subtotal_kobo`, so its rows
  add up to the total. No new Igbo.

| Proof                                                                     | Actor                   | Result                                                                                       |
| ------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| `customer_errand_options` and `customer_price_cart` (rolled back dry run) | a customer, role switch | both `budget_charged=true`, subtotal 450000, total = budget + fees                           |
| `/errand/new` 360 + 1280, priced for real                                 | Nneka Okeke, browser    | Goods ₦4,500 + Delivery ₦619 + service ₦500 = ₦5,619; no "does not charge/hold"; no x-scroll |
| placed summary 360 + 1280                                                 | Nneka Okeke, browser    | drawn from a **mocked** `place_order` response (`page.route`), so no errand was created      |

## P4 — the runner's signed KYC URL is for its own folder only

`apps/runner-pwa/src/app/(runner)/onboarding/_lib/actions.ts`: `getKycFileUrl` throws
`ActionError('That file does not belong to you.', 'forbidden')` unless the path starts with
`${ctx.runnerId}/` and has no `..` segment; zod `min(1).max(300)`. It is a Next server action with no RPC, so
it is proven through the app, not PostgREST: signed in as Uchenna Nnaji (changes requested), her own "View" tap
rewritten in flight by `page.route`, the real action running on the dev server.

| Path sent                                                     | Reply                                                                         |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `317dcf5c-…/runner_id_document/nin.jpg` (Tobe Onwuka's)       | `{"ok":false,"error":"That file does not belong to you.","code":"forbidden"}` |
| `68af3d05-…/../317dcf5c-…/runner_id_document/nin.jpg`         | same                                                                          |
| `68af3d05-…/runner_id_document/nin.jpg` (her own, untampered) | `{"ok":true,"data":"https://…/object/sign/runner-kyc/…?token=…"}`             |

Dev log: two `[runnerAction] kyc.file_url failed: forbidden — That file does not belong to you.`
Screenshot `p4-onboarding-refused-360.png` (the toast).

## P5 — a suspended rider sees how to reach support

`/account`'s on-hold notice draws `SupportChannels` from `getSupportLinks` (WhatsApp message pre-typed with the
rider's name) and says "Talk to support if you think this is a mistake." only when a channel exists. With none,
it draws no link and no support sentence.

| Proof                     | Actor                                                                                                                  | Result                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 360 + 1280, live settings | Sopuruchi Umeh (suspended), browser                                                                                    | links `https://wa.me/2348012345678?text=Hello%20Errand%2C%20this%20is%20Sopuruchi%20Umeh…` and `tel:+2348012345678` |
| 360 + 1280, no channel    | same, against a **temporary local stub** (`{whatsapp,tel,phoneLabel: null}` in the page, restored with `git checkout`) | no link, notice reads only the reason                                                                               |

## P6 — parallel QA runs stop sharing one rider

Env var **`QA_RIDER_INDEX`**: an index over `[top-level, ...others]` of `.qa/runner-credentials.json` (the
numbering `runner-login.mjs --who` uses), default 4 (Kingsley Agu). An index with no login stops the script
instead of falling back to the top-level rider (who owes cash over the ceiling). Wired and documented in the
headers of `loop-end-to-end.mjs`, `care-check.mjs` (the rider-index line and its WHO PLAYS row only),
`f6-vendor-rate.mjs` and `care-vendor-runner.mjs`. No other script takes a fixed rider index
(`runner-login.mjs` and `runner-offer.mjs` take `--who`; `fix-first-apps-runner.mjs` picks by email).
Riders who can ride on 2026-09-16: 4, 5 (Chisom Mbah), 6 (Tobe Onwuka).

Proof: `QA_RIDER_INDEX=42` halts with "no rider login at that index" before any write;
`QA_RIDER_INDEX=5 node scripts/qa/loop-end-to-end.mjs` ALL CHECKS PASSED, E14729 delivered by
chisom-mbah; the default run delivered E14728 as kingsley-agu.

## P7 — a test that writes cannot run outside its rollback harness

`migration-dry-run.mjs` now opens with `begin; set local qa.dry_run = 'on';`. A guard DO block raising
`qa_dry_run_required` unless that setting is `on` heads every writing test file (before any `begin;` of its own):

`cash-and-debt`, `catalogue-reads`, `custom-errand`, `f4-refund-margin`, `f5-refund-paths-checked`,
`f6-vendor-rate`, `f7-f10-orders-gate-and-auto-decline`, `order-cart-inventory`, `order-payment`,
`order-tracking`, `order-village-from-point`, `place-order`, `pricing-engine`, `q20-referral-cap`,
`resume-payment`, `runner-commission`, `runner-plans` (17 existing), plus the new `p1-payout-debt-cap` and
`p2-zero-rider-fee`. Unguarded because they write nothing shared: `runner-money-surfaces.test.sql` (temp
tables and `stable` reads) and `p3-errand-quote.test.sql` (one select). The four headers that told people to
run the file directly (`cash-and-debt`, `pricing-engine`, `runner-commission`, `runner-plans`) now name the
harness.

| Proof                                                                                         | Result                                                                                                                      |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `supabase db query --linked -f` a probe (guard, `create table public.qa_p7_probe`, insert)    | `P0001: qa_dry_run_required`                                                                                                |
| same, `scripts/qa/catalogue-reads.test.sql` (no begin/rollback of its own; inserts inventory) | `P0001: qa_dry_run_required`                                                                                                |
| same, `scripts/qa/cash-and-debt.test.sql` (own begin)                                         | `P0001: qa_dry_run_required`                                                                                                |
| state before and after the three                                                              | probe table absent; inventory_items 55, orders 580, wallet_transactions 1839, debt ledger 4, cash_enabled false — unchanged |
| through the harness                                                                           | `catalogue-reads` (13 PASS), `f4-refund-margin`, `f7-f10-…`, `q20-referral-cap`, `p1`, `p2` all ran clean and rolled back   |

## Gates (after the last migration; re-run 2026-09-17)

| Gate                                                                                               | Actual output                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `supabase db query --linked -f scripts/qa/settlement-still-balances.sql`                           | `checked 374, failed 0, first_failure (none)`                                                                                                                                                                |
| `node scripts/qa/loop-end-to-end.mjs`                                                              | `ALL CHECKS PASSED — order E14739`                                                                                                                                                                           |
| `node scripts/qa/care-check.mjs` (this branch)                                                     | **HALTED at step 4**: `admin_issue_refund -> 400 … "message":"order_not_paid"`. Refunds' R3 (applied `010`) refuses the probe on an unpaid order; moving the probe is Refunds' item and is on `fix2/refunds` |
| `care-check.mjs` as it merges with `fix2/refunds` (from `git merge-tree`, run from a scratch copy) | `ALL CHECKS PASSED — care build`, 68 checks; "no live order is left behind — 0"; it also removed the throwaway referrer my halted run left                                                                   |
| `node scripts/qa/prepush-migration-guard.mjs`                                                      | **exit 1**: `010`, `011`, `012` applied with no file in this tree; `020`, `021`, `022` applied and not on `main`. Clears when both branches reach `main`                                                     |
| `pnpm --filter runner-pwa typecheck`                                                               | clean (`tsc --noEmit`, exit 0)                                                                                                                                                                               |
| `pnpm --filter customer-pwa typecheck`                                                             | clean (exit 0)                                                                                                                                                                                               |
| `view-execute-privileges.sql` after `020` (dry run)                                                | 0 rows                                                                                                                                                                                                       |
| live definitions, 2026-09-17                                                                       | `runner_request_payout` has the cap, `settle__resolve_runner_fee` the null check, quote and options `budget_charged true`                                                                                    |

## Screenshots — `docs/fix-second-build/reports/riders/`

`p1-payouts-360.png`, `p1-payouts-1280.png`, `p1-payouts-drawer-360.png`, `p1-payouts-drawer-refused-360.png`,
`p1-wallet-360.png`, `p1-wallet-1280.png`, `p3-errand-form-360.png`, `p3-errand-form-1280.png`,
`p3-errand-placed-mocked-360.png`, `p3-errand-placed-mocked-1280.png`, `p4-onboarding-refused-360.png`,
`p5-account-suspended-360.png`, `p5-account-suspended-1280.png`, `p5-account-suspended-no-channel-360.png`,
`p5-account-suspended-no-channel-1280.png`. Dev servers ran on 3063 and 3064 one at a time and were stopped.

## Findings (`04-FINDINGS.md`) and requests

1. `custom-errand.test.sql` has been stale since `20260914000001` (subtotal assertions expect 0).
2. A stale `-- 0, deliberately` comment on the errand subtotal in `order__price` (Refunds' path).
3. Both indebted riders are over the ₦5,000 ceiling; three riders are held `on_delivery` by seeded orders
   untouched since 2026-09-11 (E14076, E14078, E14074).
4. The runner KYC file row truncates the file name to one letter at 360.

No requests filed.

## Not done, and what was proven another way

- Nothing in P1–P7 is left undone.
- `care-check.mjs` passes only as merged with `fix2/refunds`; on this branch alone it halts at Refunds' step 4.
- The pre-push guard cannot pass until the supervisor merges both branches.
- P4 is proven through the app's server action, not PostgREST, because it has no RPC.
- The P3 placed summary is drawn from a mocked `place_order` response, and the P5 no-channel state from a
  temporary local stub; both say so above.
- `runner.max_debt_kobo` netting (R-B4) is not built, by the brief's decision 4.
- Each loop run leaves one real delivered order (E14728, E14729, E14739) and tops up Nneka Okeke's wallet
  through `admin_adjust_wallet`, as the script always has.
