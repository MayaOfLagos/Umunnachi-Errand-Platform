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
