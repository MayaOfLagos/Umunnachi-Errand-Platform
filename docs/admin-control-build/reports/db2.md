# DB-2 — plans, dispatch, orders, riders, settings hygiene

Branch `ac/db2`, worktree `C:\Users\DELL\errand_app-wt\ac-db2`, migrations
`20260918000030`–`20260918000035`. Every item in the contract's "Wave A — DB-2"
is built, applied to the shared project and proved, plus **P10**, added
mid-build (rider earnings count a cancellation's trip pay).

Every default equals what the platform did the day before, so no customer,
stall or rider sees anything different until an admin changes a setting. The
two places that is not literally true are named below, both deliberate and both
about a thing that did nothing before: **featured listing** now works, and
**Runner Plus** carries the `priority_dispatch` it was already selling as a
boost.

---

## 1. Commits

| Hash      | Subject                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------ |
| `bdfe6f9` | bring in `20260918000010_payments_settings_the_admin_owns.sql`, applied by DB-1                  |
| `9b05987` | P2: the secret guard matches a credential word; the feature lists are read-only (applied)        |
| `45a2628` | bring in `20260918000011_the_referral_programme_is_the_admins.sql`, applied by DB-1              |
| `73943b7` | P1: featured and priority dispatch come from the plan (proven in a dry run, not yet applied)     |
| `b9be5f4` | bring in `20260918000012_every_cancellation_stage_has_its_own_row.sql`, applied by DB-1          |
| `c74ac5c` | P1 applied: `db:types` after `20260918000031`                                                    |
| `afc8676` | P3, P4: the order settings do what they say (applied)                                            |
| `e8aa74b` | P5, P6: rider grades and the service area are settings (proven in a dry run, not yet applied)    |
| `4c4aba8` | P7, P8, P9, P10: promises, contacts, one timezone, earnings that count a cancel (dry-run proven) |
| `998d464` | Merge branch `main` into `ac/db2` (DB-1's four migrations and the cancel-split build)            |
| `510477f` | P5-P10 applied: grades, service area, promises, contacts, one timezone, cancel trip pay          |
| `e83ed91` | P7 and P9 edge functions deployed; every refusal proved through REST as the real actor           |

## 2. Migrations applied

| Version          | File                                                | What it does                                                                       |
| ---------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `20260918000030` | `secret_guard_at_a_word_boundary.sql`               | P2: credential words at a word boundary; the three feature lists are read-only     |
| `20260918000031` | `plans_decide_featured_and_priority.sql`            | P1: effective featured, priority dispatch, the derived boost ceiling, unread keys  |
| `20260918000032` | `orders_settings_that_do_what_they_say.sql`         | P3, P4: active-order limit, the three ops thresholds, the delivery photo, relabels |
| `20260918000033` | `grades_and_the_service_area_are_settings.sql`      | P5, P6: grade thresholds, platinum trips, fair-decline window, service radius      |
| `20260918000034` | `promises_and_contacts_are_settings.sql`            | P7, P8: the SMS template, two promises, three contact emails (empty)               |
| `20260918000035` | `one_timezone_and_earnings_that_count_a_cancel.sql` | P9, P10: `hours__timezone()` everywhere, the market epoch, cancel trip pay         |

`pnpm db:types` after every push, committed with its migration. Migration
`20260918000032` was refused by `db push` on its first attempt and rolled back
whole: **the CLI's statement splitter cannot read backslash-escaped quotes
inside an `E''` string** (`db query -f`, which the dry run uses, can). Doubled
quotes fixed it; worth knowing before the next agent writes a migration that
edits a live function.

## 3. Edge functions deployed

| Function         | Change                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `send-sms`       | The sign-in SMS is rendered from `auth.otp_sms_template` (`{code}` substituted), one message for the Termii path and the dev log. Falls back to the same wording only if the settings read fails — an OTP must never fail to send because a row could not be read. |
| `dispatch-order` | The offer-window fallback was 15 s against a live 20 (defect 17). Every fallback now equals its seeded row.                                                                                                                                                        |

Both deployed, then **downloaded back** (`supabase functions download`) and
checked: the deployed `send-sms` reads `auth.otp_sms_template`, the deployed
`dispatch-order` carries `offer_ttl_seconds: 20`.

## 4. Settings added, seeded or relabelled

### New rows

| Key                             | Default                                     | Public | Who reads it                                                                                                                  |
| ------------------------------- | ------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `dispatch.granted_boost`        | `1`                                         | no     | `dispatch__plan_boost` — the tie-break an admin's per-rider grant of priority dispatch gives when the rider's plan gives less |
| `orders.stale_hours`            | `2`                                         | no     | view `admin_orders` (the `stale` flag)                                                                                        |
| `orders.accept_warning_minutes` | `2`                                         | yes    | view `vendor_orders_queue` (the `accept_soon` flag); public because the stall reads that view through RLS                     |
| `score.grade_thresholds`        | `{"silver":50,"gold":70,"platinum":85}`     | no     | `score__grade_thresholds` → `runner_score_recompute`, reported by `runner_score_state`                                        |
| `score.platinum_min_trips`      | `50`                                        | no     | `runner_score_recompute` (it read this key before; **no migration ever created the row**, defect 15)                          |
| `score.fast_decline_seconds`    | `5`                                         | no     | `runner_score_recompute` — a decline with a reason inside it is left out of acceptance                                        |
| `service.radius_km`             | `10`                                        | yes    | `address__service_radius_m` → `address__point`, `address__village`, `quote_order_pricing`, `quote_errand_pricing`             |
| `auth.otp_sms_template`         | today's wording, with `{code}`              | no     | the `send-sms` edge function                                                                                                  |
| `support.response_time_text`    | "Our ops team responds in under 5 minutes." | yes    | customer home and support pages (PWA-Apps W2). Empty hides the line                                                           |
| `kyc.review_turnaround_text`    | "a working day"                             | yes    | the seven stall and rider KYC screens (PWA-Apps W6)                                                                           |
| `support.email`                 | **empty**                                   | yes    | the three support pages (W2). Empty draws no email option                                                                     |
| `admin.support_email`           | **empty**                                   | no     | the admin sidebar Support link (Admin-Apps U4). Empty hides the link                                                          |
| `admin.feedback_email`          | **empty**                                   | no     | the admin sidebar Feedback link (U4). Empty hides the link                                                                    |

### Rows whose value changed

| Key                                   | Was  | Now       | Why                                                                                                                                                                                                              |
| ------------------------------------- | ---- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orders.max_active_per_customer`      | `3`  | **empty** | It was enforced nowhere, so 3 was never true. Wired into `place_order` and `order__prepare`, and emptied in the same migration: no limit, exactly as before. An admin's `0` is honoured (no order may be placed) |
| `orders.ready_pickup_timeout_minutes` | `30` | `10`      | It was read by nobody while the two order views flagged a stuck dispatch at a literal 10 minutes. Now it drives that flag, at the number ops already see (F56)                                                   |

### Rows whose visibility or description changed

| Key                                                                                                                                                                                                              | Change                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `runner.delivery_photo_required`                                                                                                                                                                                 | now **public**: `runner_active_delivery` is security_invoker, so the rider must be able to read the key the server will enforce (defect 14) |
| `billing.vendor_feature_keys`, `billing.locked_features_when_lapsed`, `billing.locked_features_on_platform_pct`                                                                                                  | now **public**, so the vendor app can say what a plan includes and what a lapse locks (PWA-Apps W4)                                         |
| `billing.feature_keys`, `billing.runner_feature_keys`                                                                                                                                                            | descriptions say they are read-only: a feature exists only when code enforces it                                                            |
| `dispatch.grade_points`, `hours.timezone`                                                                                                                                                                        | descriptions say what now depends on them (the boost ceiling; every business day)                                                           |
| `recs.weights`, `recs.refresh_interval_minutes`, `dispatch.parallel_offers`, `hours.platform_open`, `hours.platform_close`, `features.fuel_category`, `features.parcels_category`, `brand.name`, `brand.tagline` | relabelled **"Not in use yet"** with what would have to be built. Not one row was deleted — an admin screen lists them                      |

**Emptying a value:** `admin_update_setting` refuses a SQL NULL, and PostgREST
turns a JSON `null` into exactly that, so an admin clears a key by sending an
empty string. Every reader treats anything that is not a number as "not set".
Admin-Apps must send `""` (findings).

## 5. What each item did

**P1 — plans decide featured and priority dispatch.**
`customer_vendors.is_featured` is now the admin star **OR** the
`featured_listing` feature (from the plan, from a per-stall grant, or because
the stall is billing-exempt). The customer app already reads that column and
already uses it only to break a tie inside a distance band, so ADR-004 holds: a
featured stall never outranks a nearer one. Six stalls now read as featured
where three were starred — Chef Obinna's Grill, Mama Chika's Store and Mama
Ngozi Kitchen (starred), plus Eke Market Fresh (billing-exempt), Iya Basira
Amala (an admin grant that existed already) and Oyeagu Provisions (Pro plan).
That is the decision-4 behaviour change, and the only customer-visible one in
this wave.

A customer cannot call `vendor_has_feature` (it resolves the caller as the
owner or an admin) and `vendor_billing_resolve` filters its rows by caller, so
the state was split: `vendor__billing_state` is the old body with no caller
filter, `vendor_billing_resolve` is that plus the same filter — every caller
sees exactly what it saw before, asserted stall by stall — and
`vendor__feature_on` answers one key without the eleven-key loop.
`vendor_featured_listing_on` is the only piece a customer or a signed-out
visitor may execute, and it returns one boolean the catalogue already shows.

Runner `priority_dispatch` now drives the dispatch boost: the feature off (not
in the plan, lapsed, or withdrawn for one rider) means no boost; on, it is the
plan's `dispatch_boost`, and an admin's per-rider grant gives at least
`dispatch.granted_boost`. The ceiling is derived from `dispatch.grade_points` —
one less than the smallest gap between two grades (9 today), capped at 999, one
less than a distance band's weight — in the plan editor, in the seam and at the
call site, replacing the literal 2 in four places. The table CHECK became
`dispatch_boost >= 0`, because the ceiling moves with a setting and is enforced
where the setting is read.

Features nothing reads cannot be sold or granted: `billing__features_not_in_use`
is a code fact (vendor `priority_dispatch`, runner `surge_access`), and
`admin_billing_features` hands the admin app the list with `in_use`,
`never_gated` and the plans that carry each key.

**P2 — the secret guard.** `admin__secret_shaped_key` matches
`(^|[._-])(api[_-]?keys?|secrets?|tokens?|passwords?|smtp)([._-]|$)`, so
`payments.paystack_secret_key`, `smtp.host` and `x.access_token` are still
refused and `billing.feature_keys` is not. The three feature universes stay
unwritable — as they were, by accident, before — but now with an honest
`setting_read_only` instead of a red alert telling the admin to rotate a
credential that never existed. **Admin-Apps U2 must mirror that expression in
`key-meta.ts`.**

**P3, P4 — the order settings.** The active-order limit is enforced in
`place_order` (after the idempotency replay, under a per-customer advisory lock,
so two checkouts cannot both take the last slot) and in `order__prepare`, so the
checkout preview refuses before any money moves. In-progress means paid and
unfinished: an abandoned unpaid checkout and an order in dispute do not count.
`orders.ready_pickup_timeout_minutes`, `orders.stale_hours` and
`orders.accept_warning_minutes` replace the last three literals in `admin_orders`
and `vendor_orders_queue`; `runner_active_delivery` exposes
`delivery_photo_required` so the rider app can stop demanding a photo the server
would not ask for.

**P5, P6 — riders and the service area.** Grade thresholds, the platinum trip
floor (settable at last) and the fair-decline window come from settings;
`runner_score_state` now tells the rider what each grade asks for, so the score
page can stop repeating the numbers. `address__service_radius_m` reads
`service.radius_km`, and `quote_order_pricing`'s own copy of 10 000 m calls it.

**P7, P8 — promises and contacts.** Three pieces of copy and three contacts
become settings; the contacts ship empty because no domain has been bought, so
every link stays hidden until the owner fills them in.

**P9 — one timezone.** `hours__timezone()` replaces `'Africa/Lagos'` in 11
functions and 12 views (the five pricing functions already read the setting).
Every one of those views returns byte-identical rows under the same setting, and
moves together under a different one. `market_day`'s epoch fallback was three
days from its row; it now matches.

**P10 — a cancellation's trip pay is pay.** `runner_earnings_summary` read
delivered orders only, so a `cancel-runner:<order_id>` credit was in the rider's
balance and wallet list but in none of the totals. Each window gains
`cancel_trip_kobo` (added to `payout_kobo` — it is pay for a trip) and
`reimbursed_kobo` (`cancel-errand-spend:`, the rider's own money coming back,
**never** counted as earnings). The same repayment also left
`runner_wallet_summary`'s earnings sums, where it had been inflating today, this
week, this month and all-time, and appears there as
`errand_reimbursed_all_time_kobo`. For Chisom Mbah: ₦19,648.22 of trip pay now
counted, ₦10,000 of repaid outlay kept out.

## 6. Which plans carried an unread feature (F55)

| Plan                     | Unread feature      | State                                                                                                                                                                                      |
| ------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vendor **Pro** (₦15,000) | `priority_dispatch` | Still listed. Nothing reads it; it cannot be added to another plan or granted                                                                                                              |
| Runner **Pro** (₦5,000)  | `surge_access`      | Still listed. Same                                                                                                                                                                         |
| Runner **Plus** (₦2,000) | —                   | **Gained `priority_dispatch`**, which it was already selling as `dispatch_boost` 1; without it, gating the boost on the feature would have cost Emeka Ude and Nnaemeka Ibe their tie-break |

The two unread features stay on their plans until the admin unticks them: code
does not silently remove something a stall or rider is paying for. That is the
owner's call, and the plan editor can now show it (`in_use: false`).

## 7. Proofs, each as the real actor

`node scripts/qa/ac-db2-proofs.mjs` — **26/26, run twice** (signed in over the
same HTTP the apps use; output in `.qa/ac-db2-proofs-run1.txt` / `-run2.txt`).

| Proof                                                                   | Actor                                   | Result                                                                       |
| ----------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------- |
| A feature list is read-only, not a credential                           | QA admin                                | `setting_read_only`                                                          |
| A secret-shaped key is still refused                                    | QA admin                                | `secret_shaped_key`                                                          |
| A stall cannot be granted a feature nothing reads                       | QA admin                                | `feature_not_in_use`                                                         |
| A rider cannot be granted a feature nothing reads                       | QA admin                                | `feature_not_in_use`                                                         |
| A plan boost above the ceiling is refused                               | QA admin                                | `dispatch_boost_out_of_range`                                                |
| The ceiling the plan editor is given                                    | QA admin                                | `9`                                                                          |
| `admin_billing_features` marks the unread keys                          | QA admin                                | `priority_dispatch` unused, on `["pro"]`                                     |
| The three contact settings ship empty                                   | service role read                       | `support.email="" admin.support_email="" admin.feedback_email=""`            |
| An app reads the public copy settings and none of the admin ones        | anon                                    | 63 public keys, no `admin.*`, no `auth.otp_sms_template`                     |
| The catalogue features more stalls than are starred                     | customer Ifeoma Ibe                     | 6 featured, 3 starred                                                        |
| A customer at the limit is refused at `place_order`                     | customer Ifeoma Ibe (1 order in flight) | `too_many_active_orders` (1 of 1)                                            |
| The checkout preview refuses before the customer pays                   | customer Ifeoma Ibe                     | `too_many_active_orders`                                                     |
| A JSON null cannot clear a setting over REST                            | QA admin                                | `value_required` (clear with `""`)                                           |
| The limit put back to empty, and the same customer priced again         | QA admin, then the customer             | no longer refused for the limit                                              |
| All-time totals count a cancellation's trip pay                         | rider Chisom Mbah                       | `cancel_trip_kobo` 1,964,822 = the keyed wallet rows                         |
| The repaid outlay is reported and never counted                         | rider Chisom Mbah                       | payout = fee + tips − commission + cancel pay; reimbursed 1,000,000 kept out |
| The wallet card keeps the repayment out of earnings                     | rider Chisom Mbah                       | earnings 5,409,420, repaid outlay 1,000,000                                  |
| The rider is told what each grade asks for                              | rider Chisom Mbah                       | 50/70/85, 50 trips, 30-day window                                            |
| A rider on a delivery is told a photo is required, then not, then again | rider on E-…, admin moving the setting  | `true → false → true`                                                        |
| `market_day` answers a signed-in customer                               | customer                                | `Afọ`                                                                        |
| A customer cannot read the feature list                                 | customer                                | `forbidden`                                                                  |

Dry runs (each one writes and rolls back, through `migration-dry-run.mjs`):

| Suite                                                   | Result                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ac-p1-before.sql` + `ac-p1-plans.test.sql`             | **37/37** — entitlements unchanged for all 12 stalls and 10 riders, every rider's boost unchanged, the one-key functions agree with the full ones over 244 stall/rider × key pairs, grants and withdrawals, ceiling 9 accepted / 10 refused, ceiling following the grade points down to 4, featured as the customer and as anon |
| `ac-p3-orders.test.sql`                                 | **19/19** — the limit at 1, at 0 and empty; an unpaid checkout not counted; stuck dispatch at 10 and not at 30; stale at 2 and not at 4; `accept_soon` and a warning of 0; the photo flag as the rider; nine keys relabelled and none deleted                                                                                   |
| `ac-p5-grades-before.sql` + `ac-p5-grades.test.sql`     | **14/14** — every rider's score and grade unchanged, thresholds moved and moved back, the fair-decline window at 0 putting 12 declines back into one rider's acceptance rate, the radius at 1 km and back                                                                                                                       |
| `ac-p9-timezone-before.sql` + `ac-p9-timezone.test.sql` | **12/12** — all 12 views identical under the same timezone, all moving under `Pacific/Kiritimati`, market day identical for three weeks, the cancel terms rider by rider                                                                                                                                                        |
| `ac-adr004-prelude.sql` + `dispatch-adr004.sql`         | **21/21** — including "a plan boost of 99 is clamped and still cannot cross a grade" against the derived ceiling, and the exhaustive band/grade/boost property over boosts 0-9                                                                                                                                                  |

## 8. Gates

| Gate                                                   | Output                                                                                                                     |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `scripts/qa/settlement-still-balances.sql`             | checked **402**, failed **0**                                                                                              |
| `scripts/qa/settlement-cancelled-balances.sql`         | checked **248**, failed **0**, kept ₦413,875.39 over 78 rows                                                               |
| `QA_RIDER_INDEX=6 node scripts/qa/loop-end-to-end.mjs` | **ALL CHECKS PASSED — order E15131**, settlement drift 0 kobo                                                              |
| `node scripts/qa/care-check.mjs`                       | **ALL CHECKS PASSED — care build**                                                                                         |
| `scripts/qa/view-execute-privileges.sql`               | **0 rows** (run after every view change)                                                                                   |
| `node scripts/qa/prepush-migration-guard.mjs`          | reports `20260918000030`–`35` applied and not yet on `main` — the expected state until the supervisor merges; nothing else |
| `pnpm typecheck`                                       | **9/9 tasks successful** (the regenerated `db-types` reaches every app)                                                    |

## 9. What Wave B needs from this

- **New error codes:** `too_many_active_orders` (customer, at checkout and in
  the preview), `feature_not_in_use` (admin, on a plan or a grant),
  `setting_read_only` (admin, on the three feature universes),
  `dispatch_boost_out_of_range` (admin, with the ceiling in its detail).
- **New RPCs for the admin app:** `admin_billing_features(_audience)` — the
  feature keys with `in_use`, `never_gated` and the plans carrying each — and
  `admin_dispatch_boost_ceiling()`, the plan editor's upper bound. Both are
  admin-gated; `billing__feature_keys` itself is not callable by a signed-in
  user, which is why these exist.
- **New read shapes:** `runner_active_delivery.delivery_photo_required`,
  `runner_score_state().thresholds`, `runner_earnings_summary()`'s
  `cancel_trip_kobo` and `reimbursed_kobo` per window,
  `runner_wallet_summary.errand_reimbursed_all_time_kobo`.
- **Clearing a setting** sends `""`, never `null` (findings).
- **Bound the grade-points editor** under 999 (findings), and say on the plan
  editor that a runner plan's boost only counts while `priority_dispatch` is
  ticked.

## 10. Not done, and why

- **The `cancel-errand-spend:` row is still typed `earning`.** The reporting is
  correct (it is excluded from every earnings figure and shown on its own), but
  retyping the row `adjustment` with its own `settle__components` component
  reaches `order__cancel_pay_shares`, `admin_cancel_order` and
  `order__record_retained` — DB-1's functions and a frozen settlement seam — so
  it belongs in a later migration. Written up in `04-FINDINGS.md` with the exact
  shape of that migration.
- **Nothing else in the contract's DB-2 list is outstanding.** The app-side
  halves of these items (`key-meta.ts` labels and editors, the sidebar links,
  the plan editor, the rider and stall copy) are Wave B's, as written.
