# Admin-control build — findings

Anything you discover that is not your item. Format:

```
### [agent] one-line title — YYYY-MM-DD
What you saw, where (`path:line`), and what you would do.
```

---

### [DB-1] The repayment of a rider's errand outlay is typed `earning`, so it inflates their earnings figures — 2026-09-19

K5's contract names an `earning` credit keyed `cancel-errand-spend:<order_id>`, and that is what
`order__cancel_pay_shares` writes. It balances without touching `settle__components` (the row falls
inside `runner_net_kobo`, which counts every `earning` on the order except the cancel shares), which
is almost certainly why the contract chose it. The consequence: repaying a rider money they laid out
is counted as income. The delivery path types the same money differently —
`settle__errand_goods` writes `errand-reimbursement:<order_id>` as an `adjustment`, and
`settle__components` counts it as its own `errand_reimbursed_kobo` component, with a comment saying
exactly why: "a reimbursement is repayment of an outlay, not earnings; typing it as `earning` would
balance this check and silently inflate every rider's earnings figure, their wallet summary and the
platform's commission base". So one order cancelled and one delivered now report the same ₦2,500
two different ways, and the rider's earnings views, `runner_earnings_summary` and the wallet history
("Delivery fee", `20260911000008_runner_money_surfaces.sql:340`) read the cancelled one as pay. No
commission is taken on it (a cancelled order is not a sale), so no money is wrong — only the
reporting. What I would do, in a later migration: retype it `adjustment` and give
`settle__components` a `cancel_errand_spend_kobo` component beside `errand_reimbursed_kobo`, or, if
the seam stays frozen, have the rider surfaces subtract rows keyed `cancel-errand-spend:`. Built as
the contract says and recorded here rather than changed on my own.

### [DB-1] The referrer's card counts an over-cap referral as credited, and the admin labels need the two new reward statuses — 2026-09-19

K1 leaves an over-cap referral `status = 'credited'` (the friend WAS paid) with
`referrals.outcome_reason = 'over_cap'` and `referrer_reward_kobo = 0`. Two app surfaces read that
as a win for the referrer: `apps/customer-pwa/src/lib/referral.ts:62` counts
`refs.filter((r) => r.status === 'credited')` as the referrer's converted invitations, and
`apps/admin-web/src/app/(admin)/referrals/_lib/reward-status.ts` has no entry for the new
`reward_status` values `over_cap` and `expired`, so `rewardStatusMeta` falls back to printing the raw
string. For W1: count `referrer_reward_kobo > 0` (or sum it) instead of the status, and show the
invitee's line from `customer_my_referral.reward_paid_kobo`, which is now the amount that actually
landed rather than today's setting (defect 10). For U3: label `over_cap` "Friend paid · referrer over
cap" and `expired` "Lapsed", and show `invitee_reward_kobo` beside `reward_kobo` (which is now the
REFERRER's reward on every row).

### [DB-1] A first order below the referral minimum still strands the referral for ever — 2026-09-19

Not a regression and not my item, but K3 made it easy to see. `settle__referral` returns
`below_minimum` and leaves the referral `pending`; the invitee's next delivered order then hits
`not_first_delivered_order`, so that referral can never pay, and nothing on any screen says so — the
admin view shows it as `due` for ever (or `expired` now, if the owner sets
`referral.pending_expiry_days`). Either mark it `ineligible` with a reason at that point (a new
`outcome_reason`, e.g. `below_minimum`), or treat the minimum as "the first order that clears it
qualifies" rather than "the first order must clear it". Both are policy, so they belong to the owner
question list rather than to this build. `referral.pending_expiry_days` is the only tool that closes
them today.

### [DB-1] `admin_referrals` still counts "never ordered" at a literal 30 days — 2026-09-19

The computed fraud flag `invitee_never_ordered` in view `admin_referrals` (and the copy at
`apps/admin-web/src/app/(admin)/referrals/_lib/flags.ts:47`) uses `now() - '30 days'`, a literal I
left alone because it belongs to G.3 C1 (`referral.never_ordered_days`, with the other four fraud
heuristics and `referral.hold_on_computed_flags`). Worth doing in the same pass as C1 so the flags
and the new `referral.pending_expiry_days` cannot disagree about when a referral is dead.

### [DB-1] Four seeded `diaspora` orders fall outside the new qualifying-order list — 2026-09-19

`referral.qualifying_order_types` defaults to `["vendor_order", "custom_errand"]`, which is exactly
what `order__prepare` will accept today (it raises on any other type), so nothing a customer can
place changes. The only orders of another type are four seeded `diaspora` ones (E14145, E14174,
E14194, E14196, all delivered). Before this migration one of those would have counted as an
invitee's "first delivered order" and blocked their referral; now it neither blocks nor pays. If
diaspora ordering is ever built, its type has to be added to that setting or diaspora orders will
silently stop qualifying.

### [DB-1] An over-cap referral can no longer be voided by an admin — 2026-09-19

`admin_void_referral_reward` refuses once `rewarded_at` is set ("Reward was already paid on …"). K1
sets `rewarded_at` on an over-cap referral because the invitee WAS paid, so an admin can no longer
void it — correct (the money is out), but it is a behaviour change from the old rule, where an
over-cap referral stayed `ineligible` and unpaid. The path for taking money back is still a wallet
adjustment, as the function's own message says.

### [DB-2] The repayment of a rider's errand outlay is still typed `earning` — 2026-09-19

Confirming DB-1's finding from the reporting side, with what I did about it. P10's reporting now
keeps `cancel-errand-spend:<order_id>` out of every earnings figure — out of
`runner_earnings_summary`'s `payout_kobo` (it is its own `reimbursed_kobo` term) and out of
`runner_wallet_summary`'s `earnings_*` sums, where it had been inflating a rider's week, month and
all-time earnings ever since K5 (₦10,000 on Chisom Mbah today). What I did **not** do is retype the
row: it is written by `order__cancel_pay_shares` and `admin_cancel_order` (DB-1's functions) and
counted by `order__record_retained` and `settle__components`, so retyping it `adjustment` with its
own settlement component touches a frozen seam and two owners. The clean fix, for a later
migration: type it `adjustment`, give it an `errand_reimbursed_kobo` component in
`settle__components` exactly as the delivery path has, and drop the key-matching in the two rider
surfaces (they would then need no special case at all). Both settlement checks pass either way —
402 delivered and 248 cancelled orders, 0 failures.

### [DB-2] An admin cannot clear a setting with a JSON null over REST — 2026-09-19

`admin_update_setting` refuses a SQL NULL (`value_required`), and PostgREST turns a JSON `null` body
into exactly that, so `{"_value": null}` can never reach the row. An admin clears a value by sending
an empty string, which every reader treats as "not set" (`orders.max_active_per_customer` ships as
JSON null from the migration and reads identically). **Admin-Apps (U1):** the editor must send `""`
to empty a key, not `null`, or "no limit" will be unreachable from the settings page. Proved both
ways in `scripts/qa/ac-db2-proofs.mjs`.

### [DB-2] `dispatch-adr004.sql` could not run at all, for two reasons — 2026-09-19

The ADR-004 suite is the test that guards "money buys rate and speed, performance buys reach", and
on today's data it died in fixture setup: it puts every rider online, and two seeded riders owe more
cash than `runner.max_debt_kobo`, so `runner_status__guard_debt_ceiling` raised before a single
assertion ran. `scripts/qa/ac-adr004-prelude.sql` lifts the ceiling inside the dry run's
transaction; run the suite as
`node scripts/qa/migration-dry-run.mjs scripts/qa/ac-adr004-prelude.sql scripts/qa/dispatch-adr004.sql`.
Separately, assertion 16 ("the seam is Amaka's implementation, not the stub") was asking the stub:
the file replaces `dispatch__plan_boost` at the top and never puts it back, so 16 compared a live
plan's boost with whatever the last scenario had stubbed. It now saves the real definition, swaps it
in for that one assertion and restores the stub. 21/21 pass.

### [DB-2] Effective featured costs about 2.5 ms a stall, which is fine now and will not be at 100 stalls — 2026-09-19

`customer_vendors.is_featured` is the admin star OR the `featured_listing` entitlement, and the
entitlement needs the stall's billing state: ~2.5 ms per stall through `vendor__feature_on` (the
whole eleven-key `vendor__entitlements` is ~5 ms, which is why the one-key function exists). Twelve
stalls is ~30 ms and invisible next to the catalogue's other work; a hundred stalls would be ~250 ms
on every home screen. When the catalogue grows, the cheap fix is a leaner `vendor__billing_state`
(the fee_pct cross join is the biggest single cost and featured does not need it), or computing the
featured set once per request instead of per row.

### [DB-2] `dispatch.grade_points` above 999 would let a grade cross a distance band — 2026-09-19

The boost ceiling is now derived (one less than the smallest gap between two grades, capped at 999,
which is one less than the band weight of 1000 in `find_dispatch_candidates`), so a plan can never
cross a band or a grade. Grade points themselves have no such guard: set platinum to 1200 and a
platinum rider in the 1.5-3 km band outranks a bronze rider at 300 m, which is ADR-004's layer 1
broken by a settings edit. **Admin-Apps (U1):** bound the grade-points editor at 999 and say why.
The same tab should say that a runner plan's dispatch boost only counts while `priority_dispatch` is
ticked on that plan (U5).

### [DB-2] The vendor's own store page still shows only the admin star — 2026-09-19

`customer_vendors.is_featured` is now the effective value, but `vendor_store.is_featured` (the
stall's own view of itself) is still `vendors.is_featured`, so a stall whose Pro plan buys the
featured listing is featured to customers and not told so on its own page. Out of my items; one line
in whichever build next touches `vendor_store`, or a vendor-app row reading
`vendor_entitlements().features.featured_listing`.

### [DB-2] Three plans carry a feature nothing reads, and one plan gained one — 2026-09-19

For the owner, through Admin-Apps. Vendor **Pro** lists `priority_dispatch` and **Runner Pro** lists
`surge_access`; neither does anything, and no plan may start selling them or grant them to one stall
or rider (`feature_not_in_use`). They stay on those plans until the owner unticks them — the code
will not silently remove something a stall is paying for. Going the other way, **Runner Plus**
carried `dispatch_boost` 1 without `priority_dispatch`, so gating the boost on the feature would
have quietly cost two riders their tie-break; the migration gives every runner plan with a boost the
feature it was already selling.

### [PWA-Apps] Two agents editing the same settings on one shared project — 2026-09-19

`admin_settings` is the shared project's, and both wave-B agents flip keys through
`admin_update_setting` to prove a screen both ways. During my runs the audit log shows my entries
(`note: "admin-control PWA proof"`) interleaved with the Admin-Apps agent's (`note: null`) on the
same keys — `billing.locked_features_when_lapsed`, `referral.enabled`, `payments.topup_presets_kobo`,
`market.eke_epoch_date`, `orders.max_active_per_customer`, `billing.default_mode`,
`admin.support_email`. Two consequences the supervisor should know about:

1. **A "put it back" can put back the wrong value.** Each of us reads `before`, moves the key, and
   restores `before` in a `finally`. If the other agent moved the same key in between, the restore
   writes a stale value over theirs. Nothing was lost here — `referral.enabled = false` and
   `billing.locked_features_when_lapsed = ["analytics"]` were the other agent's live values when I
   last looked, not mine left behind (my put-backs are all in the audit log with my note) — but the
   race is real and the next parallel wave should either split the keys between agents or take an
   advisory lock around a flip.
2. **A screenshot can catch the other agent's value.** My checks assert the text they expect, so a
   crossed value fails loudly rather than being photographed as if it were mine.

### [PWA-Apps] `orders.auto_decline_enabled` is private, so the stall cannot be told the truth — 2026-09-19

Defect 16 has two halves. The timeout is fixed: the vendor Orders page reads
`orders.vendor_accept_timeout_minutes` and says the order is **declined and the customer refunded in
full**, not that it "goes back to the platform". The second half — that this only happens while
`orders.auto_decline_enabled` is on — cannot be said, because the key is not in
`admin_settings_public` and no vendor view or RPC reports it. The page therefore says the sentence
that is true either way ("a late order **can** be declined for you"). `accept-rule.ts` already
carries the two exact branches and picks them the moment the key becomes readable; the request is in
`05-REQUESTS.md`.

### [PWA-Apps] Settings a PWA still cannot read, each with a surface that wants it — 2026-09-19

Not in my items, listed so a later build does not have to rediscover them:

- `orders.max_items_per_order` (40) is private, while `apps/customer-pwa/src/lib/cart.ts:34-35`
  caps a line and a cart at 40 of its own (A-O8). Raising the setting leaves the cart at 40.
- `runner.location_ping_seconds` (20) is public but the pinger still writes `20_000` three times
  (`location-pinger.tsx:19,46,71`, A-Ri5); it is a client component with no server pass, so it needs
  the same shape as the top-up drawer's own read.
- `auth.otp_sms_template` is private and states the OTP expiry ("It expires in 5 minutes"), which
  the vendor login form repeats at `login-form.tsx:159`. The real expiry is Supabase Auth config,
  not a setting, so the two can drift apart with nothing to catch it (DB-S1).

### [PWA-Apps] The vendor support answer still tells stalls that declining cuts their visibility — 2026-09-19

`apps/vendor-pwa/src/app/(vendor)/support/_lib/topics.ts:39` says turning an order down "does affect
how often customers see you". Nothing reads decline history in ranking or dispatch, so it is a
threat Errand does not carry out (audit A-C6). Out of my items — it is a copy fix or a real ranking
input, and which one is the owner's call.

### [PWA-Apps] `customer_my_referral.reward_paid_kobo` is null on referrals credited before K1 — 2026-09-19

DB-1 backfilled the twelve referrals that had already paid, so the demo data is complete and the
profile shows "₦500 landed in your wallet" from the row. A row credited by an older path with no
`invitee_reward_kobo` would fall to "The referral is complete." rather than naming an amount, which
is the right way round — but it means the amount can disappear from a screen that used to show one
(today's setting). Deliberate: a figure the database cannot prove is worse than no figure.

### [Admin-Apps] A `'use server'` module may export only async functions, and typecheck will not tell you — 2026-09-19

I put the settings write's zod schema and its revalidate paths in the same `'use server'` file as the
action (`components/settings/update-setting.ts`). `pnpm --filter admin-web typecheck` was clean and
lint was clean; the dev server answered every route with a full-page **Build Error: "Server Actions
must be async functions"**, and the first thing that told me was a screenshot. Every export of a
`'use server'` module has to be an async function — a schema, a constant, even a `const` array is a
build error, though a `type` export is fine because it is erased. The fix is a plain module beside
it (`setting-write.ts`) holding everything that is not the action. Worth knowing before the next
agent splits an action out of a route: `tsc --noEmit` cannot see this class of error, and neither
can `next lint`. Only rendering the page can.

### [Admin-Apps] `admin_runner_directory` returns nothing to the service role — 2026-09-19

`/runners` works signed in as an admin, but a QA harness reading the same view with the service-role
key gets `[]`, so my first screenshot pass silently skipped the rider Billing tab (the harness had
no id to visit). `runners` itself answers normally, which is what the harness uses now
(`scripts/qa/admin-control-admin.mjs`). It is presumably `security_invoker` with a predicate the
service role does not satisfy; harmless in the app, a trap for any harness that picks a fixture row
through REST. Worth a note in the QA guidance rather than a change.

### [Admin-Apps] "Needs the owner" cannot say who set a value a migration wrote — 2026-09-19

The panel prints "Set by <name> <when>" from `admin_settings_with_pending.updated_by_name`, which is
null for any row last written by a migration rather than by `admin_update_setting`. So the two
support contacts — the rows the owner most needs to chase — show no author, while the Eke date does
(a QA admin set it). Nothing is wrong; the sentence simply does not appear. If it matters, the view
could fall back to the oldest `admin_settings_history` row, or the migration could record itself as
the actor.

### [Admin-Apps] The customer app still counts an over-cap referral as a referrer's win — 2026-09-19

Confirming DB-1's finding from the admin side, with what I did about it. `/referrals` now labels
`over_cap` "Friend paid · referrer over cap" and shows `reward_kobo` (the REFERRER's) beside
`invitee_reward_kobo` on every row and in the sheet, and the "Rewards paid" tile sums `paid_kobo`
over settled referrals — both sides from the wallet rows — because `reward_status = 'paid'` alone
missed every welcome bonus paid while the referrer was at the cap. The customer half is still open:
`apps/customer-pwa/src/lib/referral.ts:62` counts `status === 'credited'` as the referrer's
converted invitations, and an over-cap referral IS credited. That is PWA-Apps W1.
