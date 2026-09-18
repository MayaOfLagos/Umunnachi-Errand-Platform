# Admin-control build — DB-1 report

Branch `ac/db1`, worktree `C:\Users\DELL\errand_app-wt\ac-db1`, from `main` at `5080d0a`
(with `main` merged again at `30e0c26`, after the cancel-split apps landed). Items K1–K8:
**all shipped, applied and proven.** Written 2026-09-19.

## Migrations applied to the shared database

| Version          | File                                                                    | Item                  |
| ---------------- | ----------------------------------------------------------------------- | --------------------- |
| `20260918000010` | `payments_settings_the_admin_owns.sql`                                  | K7, K8 (the two rows) |
| `20260918000011` | `the_referral_programme_is_the_admins.sql`                              | K1, K2, K3            |
| `20260918000012` | `every_cancellation_stage_has_its_own_row.sql`                          | K4                    |
| `20260918000013` | `the_admin_can_cancel_a_bought_errand_and_a_dispute_pays_the_split.sql` | K5, K6                |

Each was pushed with `supabase db push --linked` after `supabase migration list --linked`
(`--include-all` from `011` on, because DB-2's `030`–`032` were already on the remote; never
`migration repair`). DB-2's applied files were brought in byte-for-byte from `ac/db2` first
(`eb31faf`, `583697c`). `pnpm db:types` after every push, committed with its migration. Every
function replaced whole carries an md5 guard of the body it was written against; every one-line
change is extracted from the live body and asserted to occur exactly once.

**Edge functions deployed:** `payments-checkout` and `billing-checkout`, once, after
`20260918000010`. Nothing else was deployed.

## Every setting this wave added or changed

| Key                               | Default (= today)                                             | Public | Dual | Who reads it                                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------- | ------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `referral.enabled`                | `true`                                                        | yes    | no   | fn `customer_apply_referral_code` (refuses `programme_off`); recorded in `settle__referral`'s audit row; W1 hides the share card and the code entry     |
| `referral.qualifying_order_types` | `["vendor_order", "custom_errand"]`                           | yes    | no   | fn `settle__referral` (which order qualifies, and which count as "first"); returned by `customer_apply_referral_code`                                   |
| `referral.min_order_basis`        | `"total"`                                                     | yes    | no   | fn `settle__referral`; returned by `customer_apply_referral_code`                                                                                       |
| `referral.partial_reward_at_cap`  | `false`                                                       | no     | no   | fn `settle__referral` (the branch at the cap)                                                                                                           |
| `referral.pending_expiry_days`    | `null` (empty = never)                                        | yes    | no   | fn `settle__referral`; view `admin_referrals` (`expires_at`, `reward_status = 'expired'`); fn `customer_my_referral`; fn `customer_apply_referral_code` |
| `cancellation.refund_pct`         | gains `runner_offered` 20, `runner_accepted` 20, `en_route` 0 | yes    | no   | fn `order__cancel_split` (each stage's own row, no mapping); the customer drawer, the admin order money tab, `key-meta.ts`                              |
| `payments.fallback_email_domain`  | `"errand.ng"`                                                 | no     | no   | `payments-checkout` and `billing-checkout` (the Paystack email for someone with none of their own)                                                      |
| `payments.topup_presets_kobo`     | `[100000, 200000, 500000, 1000000]`                           | yes    | no   | nobody yet — the customer top-up drawer reads it in wave B (W7), filtered by `payments.min_topup_kobo`                                                  |

Plain descriptions were also written for the five rows that existed but did not say what they do:
`referral.reward_referrer_kobo`, `referral.reward_invitee_kobo`, `referral.min_order_kobo` (now says
which basis it is measured on), `referral.max_earnings_per_user_kobo` (now says the friend is paid
anyway) and `cancellation.refund_pct` (now says it is the share of the FOOD, lists all nine stages,
and says a missing stage refunds in full). No value was changed.

**Honoured, never replaced by a fallback:** `referral.qualifying_order_types` `[]` (nothing
qualifies, nothing pays), `referral.pending_expiry_days` `0` (every referral lapses),
`payments.topup_presets_kobo` `[]`, `payments.fallback_email_domain` empty (a clear 503 naming the
setting, never an address on a domain the admin did not choose), a `cancellation.refund_pct` stage
set to 0, and a reward of 0. The one fallback removed outright is `settle__referral`'s
`pricing__setting_num('referral.min_order_kobo', 0)`: a missing or malformed rule now leaves the
referral pending, pays nothing and names the setting in the audit row `referral.setting_invalid`.
The only literals left in that function are the three whose unset value IS today's documented rule:
no cap (0 or empty), no partial reward, never lapses.

## What was built

**K1 — over the cap the friend is still paid (owner decision 1).** `settle__referral`'s over-cap
branch no longer returns before both credits. The invitee is paid `referral.reward_invitee_kobo`;
only the referrer's reward is withheld, or cut to what is left under the cap when
`referral.partial_reward_at_cap` is on. The outcome is recorded distinctly on the referral:
`outcome_reason` (`over_cap` | `partial_at_cap` | `expired`), with `referrer_reward_kobo` and
`invitee_reward_kobo` holding what each side actually got (backfilled for the 12 referrals that had
already paid, from their own wallet rows). The referral is `credited`, not `ineligible`, so the
admin view no longer calls it "Voided"; `reward_status` gains `over_cap`, and `reward_kobo` means
the same thing on every row — the REFERRER's reward, what they were paid once settled and what
today's setting would pay before that (defect 9; the view's literal `50000` fallback is gone). The
referrer is not told "your reward is in your wallet" when it is not; they are told the friend was
welcomed and they are at the limit. It still never raises: a malformed setting costs a marketing
payment, not a delivered order.

**K2 — the programme is the admin's.** `referral.enabled` off makes
`customer_apply_referral_code` refuse `programme_off` before anything else, so no referral can be
applied while it is off; a referral applied while it was on is paid on the friend's first qualifying
delivery whatever the switch says then (F54, answered as the audit recommended).
`referral.qualifying_order_types` decides which kind of order is the qualifying first one — an order
of another kind neither pays nor uses the referral up.

**K3 — the rest of the rules.** `referral.min_order_basis` (`total` as today, or `subtotal`),
`referral.partial_reward_at_cap`, `referral.pending_expiry_days` (a lapsed referral is marked
`ineligible` with `outcome_reason = 'expired'` and an admin note saying when the code went in), and
the removed minimum fallback. `customer_my_referral` now returns `reward_paid_kobo` (what actually
landed, not today's setting — defect 10), `outcome_reason` and `expires_at`.

**K4 — every cancellation stage has its own row.** `cancellation.refund_pct` gains
`runner_offered`, `runner_accepted` and `en_route`, each set to what it read through the old mapping
(20, 20, 0 live), and `order__cancel_split` reads each stage's own row with no mapping at all. A
stage missing from the table refunds the food in FULL (defect 18: it refunded none). Decimals are
rounded rather than raising, values are clamped to 0..100, an admin's `_refund_pct` still wins, and
a delivered order under dispute (`already_settled`) still refunds nothing without one. The previews
keep every key they had.

**K5 — the admin may cancel a bought errand.** `order__cancel_refusal` keeps
`errand_already_bought` for the customer (same hint, pointing at support) and drops it for the
admin. `order__cancel_split` takes the rider's recorded spend off the top — capped at the errand's
budget (the cap `settle__errand_goods` uses at delivery) and at what the customer actually paid —
and returns it as `errand_spend_kobo` beside `errand_spend_recorded_kobo`, so
`admin_cancel_preview` shows the repayment before the admin confirms. It is cut LAST: an earlier
goodwill refund eats Errand's share, then the rider's trip, then the stall's food before it touches
the money the rider laid out. `order__cancel_pay_shares` writes it as an `earning` credit keyed
`cancel-errand-spend:<order_id>` (the contract's key and type — see the finding about what that
does to the rider's earnings figures), `order__record_retained` subtracts it so Errand still keeps
`paid − refunded − stall − rider − spend`, and `admin__refund_to_wallet` treats an order carrying
that row like one carrying a stall or rider share, so goodwill afterwards books its expense instead
of raising `settlement_imbalance`. `admin_cancel_order` does all of it in one transaction and tells
the rider in words.

**K6 — a dispute resolved as cancelled pays through the split.** On an order that never went
through delivery settlement, `admin_resolve_dispute(…, 'cancelled', …)` runs `order__cancel_split`
at the stage the order was disputed FROM and pays the stall for the food, the rider for the trip
(nothing if they are the one who reported the problem) and for goods already bought, Errand its
service, and the customer the rest — where before it kept everything not refunded as Errand's and a
stall that had cooked got nothing. **The admin's figure wins when it is larger:**
`order__cancel_split` takes a fourth argument `_min_refund_kobo` (the three-argument signature was
dropped), and the extra comes out of Errand's share first, then the rider's trip, then the stall's
food, each floored at zero, never out of the rider's outlay. A settled order under dispute keeps the
old rule and the old refund cap. The order is closed properly now too (pending offers expired, the
checkout expired, the rider released) and everyone paid is told. New:
`admin_dispute_preview(_order_id, _refund_kobo)` — the same shape as `admin_cancel_preview` plus
`settled` and `can_resolve_delivered` — for the dispute dialog (U6).

**K7 — the Paystack fallback email domain.** `payments-checkout` and `billing-checkout` build
`customer-<id>@<domain>` / `vendor-…` / `runner-…` from `payments.fallback_email_domain` instead of
the literal `errand.ng`, read with the service role on every call so an admin's change applies to
the next payment. Empty, or anything that is not a domain, is honoured: HTTP 503
`fallback_email_domain_not_set` naming the setting, never an address on a domain the admin did not
choose. Only those two functions were deployed.

**K8 — the top-up presets row**, with nothing reading it yet by design (W7).

## Proofs, as the real actors through REST (`scripts/qa/admin-control-db1.mjs`, `QA_RIDER_INDEX=5`)

**Cast.** Customer/referrer `ac-db1@customer.errand.demo` (its `.demo` address is one Paystack will
not take, which is what makes the K7 fallback real); a fresh invitee per referral case
(`ac-db1-invitee-<run>-<n>@…`, because a code only goes in before a first order); the stall Chef
Obinna's Grill and the rider Chisom Mbah (index 5) with their own logins; the admin
`qa-admin@errand.test`. Every setting change in these proofs is made by the admin through
`admin_update_setting` and put back in a `finally`; the window around a live cancel is one call.

Two full runs, both `ALL CHECKS PASSED` (51 checks in the complete run,
`reports/db1/all-cases-run2.txt`; the per-case run-1 outputs are `k7-run2.txt`, `k1k2-run2.txt`,
`k4-run2.txt`).

| Case | What it proves, as whom                                                                                                                                                                                                                                                                                                                                               |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| k7   | The customer's wallet top-up reaches Paystack on the default domain (twice); the admin empties the setting and both `payments-checkout` and `billing-checkout` answer 503 `fallback_email_domain_not_set` (twice each); a value that is not a domain is treated as not set; put back, the stall's plan checkout starts again                                          |
| k2   | With the programme off, the invitee applying `ADAEZE26` is refused `programme_off` twice and no referral row is written; switched on, the same code goes in with the terms from the settings; the first order is then DELIVERED WHILE OFF (E14976, E14983) and still pays both sides; settling it again pays nothing more                                             |
| k1   | The admin sets the cap one kobo above what the referrer has earned; the delivery (E14977, E14984) pays the friend ₦500 and the referrer nothing; the referral is `credited` with `outcome_reason = over_cap`; the admin reads it as `over_cap` with `reward_kobo` 0; the audit row carries both amounts; the referrer is not told a reward landed; the order balances |
| k4   | `runner_accepted` set to 35 for one cancel (ready_for_pickup still 20): E15049, E15050 refund 35% of the food + tip, the stall the rest, the rider R, Errand F. The `preparing` row removed for one cancel: E15051 gives everything paid back and the stall nothing                                                                                                   |
| k5   | The customer's preview and cancel still refuse a bought errand and point at support; the admin's preview shows the ₦2,500 repayment; the cancel (E15107, E15108) repays the rider ₦2,500 + ₦794.43 trip, refunds ₦1,530, keeps ₦500, tells the rider in words, balances at drift 0, and is refused the second time                                                    |
| k6   | A rider's problem resolved as cancelled (E15109, E15110) pays the stall ₦8,800 for the food — it used to get nothing — the rider nothing, the customer ₦3,402.96, Errand ₦275; a second resolve is refused. E15111: the admin asks ₦2,485 against the table's ₦2,200, Errand's ₦275 goes first and then ₦10 of the trip, and the stall's food is untouched            |

Every money case also asserts the wallets moved by exactly those amounts, that no commission or
other ledger row appeared, and `order_settlement_check` (basis paid, drift 0).

## Proofs in the rolled-back dry runs (`scripts/qa/migration-dry-run.mjs`)

| File                                                                     | Result | What it covers                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ac-k7k8-payments-settings.test.sql`                                     | 3/3    | both rows, their visibility and descriptions, and that only the public one reaches `admin_settings_public`                                                                                                                                                                            |
| `ac-k1k3-referrals.test.sql`                                             | 15/15  | A–L: the control, K1 over the cap, the partial reward, the programme off (refusal + honouring), `["custom_errand"]` and `[]`, the subtotal basis, expiry 0 and 30, the missing minimum row, a malformed rule (the delivery still settles), and access under `set local role`          |
| `ac-k4-cancellation-stages.test.sql`                                     | 8/8    | the three rows; 35, 45 and 10 read per stage (values no old mapping could produce); a removed stage refunding in full; 50.4 rounding and 140 clamping; the settled-dispute rule unchanged; the preview's key set                                                                      |
| `ac-k5k6-admin-money-powers.test.sql`                                    | 13/13  | K5 (customer refused, admin allowed, the repayment, twice, goodwill after it, `_refund_pct` 100, an errand with no spend), K6 (a rider's problem, the admin's larger figure, a smaller one, a settled order, a bought errand), the shortfall order, and access under `set local role` |
| `q20-referral-cap.test.sql` (updated)                                    | 2/2    | the fix-first cap test, rewritten to decision 1: over the cap the friend is paid and the referrer is not                                                                                                                                                                              |
| `split-cancel.test.sql` (step 14 updated)                                | 20/20  | the whole cancel-split table still holds; step 14 now reads the admin preview that K5 allows instead of expecting a refusal                                                                                                                                                           |
| `r2-cancelled-order-keeps-its-books`, `r2-split-ready`, `f4`, `f5`, `r1` | pass   | no regression in the refund seam, the kept row or the dispatch refund                                                                                                                                                                                                                 |

## Gates, after the last migration (`20260918000013`)

| Gate                                           | Result                                                                                                                                    |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `settlement-still-balances.sql`                | checked **399**, failed **0**                                                                                                             |
| `settlement-cancelled-balances.sql`            | checked **243**, failed **0**; kept rows 77, 41,360,039 kobo (was 224/0, 63 rows before)                                                  |
| `view-execute-privileges.sql`                  | **0 rows**                                                                                                                                |
| `loop-end-to-end.mjs` (`QA_RIDER_INDEX=5`)     | ALL CHECKS PASSED — order E15122                                                                                                          |
| `care-check.mjs` (`QA_RIDER_INDEX=5`)          | ALL CHECKS PASSED — care build, 75 checks                                                                                                 |
| `admin-control-db1.mjs` (all six cases), twice | ALL CHECKS PASSED, 51 checks                                                                                                              |
| typecheck `@errand/db-types` and all four apps | clean                                                                                                                                     |
| `prepush-migration-guard.mjs`                  | **FAILS (exit 1)** by design: `20260918000010`–`013` and DB-2's `030`–`032` are applied but not on `main`; it clears when they are merged |

## Left on the database by the proofs

Real orders, as `cancel-split.mjs` and `care-check.mjs` leave them: E14976–E14984 (referral
deliveries), E15049–E15051 (K4 cancels), E15107–E15111 (K5 cancels and K6 dispute resolutions),
loop's E15122, plus each care-check run's orders. The QA customer `ac-db1@customer.errand.demo` and
one invitee per referral case stay (they hold orders and referrals). Two wallet top-up attempts per
K7 run sit at `pending` on Paystack test mode and were never paid. Every `*.test.sql` was rolled
back. Settled money cannot be unwound.

## Findings and requests

In `04-FINDINGS.md` (six) and `05-REQUESTS.md` (two). The two worth the supervisor's eye:

- **the errand repayment is typed `earning`**, as the contract specifies, which counts a rider's own
  money coming back as earnings in their wallet history and earnings views — the delivery path types
  the same money `adjustment` and gives it its own settlement component. No money is wrong, only the
  reporting; the fix is a later migration or a prefix check in the rider surfaces.
- **wave B has three shapes to read**: `customer_my_referral.reward_paid_kobo`, the two new
  `admin_referrals.reward_status` values with `reward_kobo` now meaning the referrer's reward, and
  the previews' `errand_spend_kobo`.

## Not done

- **`payments.topup_presets_kobo` has no reader** — by contract (K8 is the row only; W7 wires it).
- **The migration guard fails** until the supervisor merges `ac/db1` (and `ac/db2`) into `main`.
- **A live cash-order path** is untested here as everywhere else: cash is off on the project.
- **The admin screens** for any of this (the programme card, the over-cap label, the dispute and
  cancel dialogs showing K5 and K6) are wave B, U3 and U6.
