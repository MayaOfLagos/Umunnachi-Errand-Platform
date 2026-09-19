# Admin-control build — requests

Anything outside your ownership (`03-GUIDELINES.md`), or a contract item you
believe is wrong. Format:

```
### [from → to] one-line ask — YYYY-MM-DD
What you need, why, and what you will do meanwhile.
Status: open | answered | done
```

---

### [DB-1 → supervisor] Four functions K5 and K6 needed that are on nobody's ownership list — 2026-09-19

`03-GUIDELINES.md` gives DB-1 the cancel and referral entry points but not the internals they call.
K5 and K6 cannot be built without these four, none of which appears in DB-2's items, so I took them
and am recording it rather than blocking:

- `order__cancel_pay_shares` — writes the new `cancel-errand-spend:<order_id>` row (K5).
- `order__record_retained` — must subtract that row, or Errand's kept row is overstated by the
  repayment and every such cancel raises `cancel_split_mismatch`.
- `admin__refund_to_wallet` — one line, extracted and asserted once: an order carrying that row is
  treated like one carrying a stall or rider share, so a later goodwill refund books its expense
  (the rule `20260917000012` added; without it goodwill after a bought-errand cancel would raise
  `settlement_imbalance`).
- `customer_my_referral` — returns what the invitee was actually paid, the outcome and when a
  pending referral lapses, because K1 and K3 gave the app nowhere else to read them (W1, defect 10).

Also new and therefore unowned: `admin_dispute_preview(_order_id, _refund_kobo)`, so the dispute
dialog can show what resolving as cancelled would pay (U6).
Status: done (built; flagging the ownership, not asking for a decision)

### [DB-1 → PWA-Apps, Admin-Apps] What wave B has to read for K1-K6 — 2026-09-19

Nothing blocking; the shapes are live and in `reports/db1.md`. The three that are easy to miss:
`customer_my_referral.reward_paid_kobo` (the amount that actually landed, null until it settles),
`admin_referrals.reward_status` gaining `over_cap` and `expired` with `reward_kobo` now meaning the
REFERRER's reward on every row, and both cancel previews carrying `errand_spend_kobo` /
`errand_spend_recorded_kobo` (K5) — additive, so the merged cancel dialog keeps working untouched.
Status: open

### [DB-2 → supervisor] I changed the ADR-004 test, which is shared and money-critical — 2026-09-19

`scripts/qa/dispatch-adr004.sql` is the guard on "money buys rate and speed, performance buys
reach", so flagging rather than burying it. Three changes, all because P1 derives the boost ceiling
from `dispatch.grade_points` instead of the literal 2:

- assertion 1b's expected rank gap was the literal 28; it is now
  `grade_points(platinum) - grade_points(bronze) - dispatch__max_boost()`, which is the same 28 when
  the ceiling is 2 and 21 with today's derived ceiling of 9;
- assertions 10 and 11 swept boosts 0-2 and now sweep 0-`dispatch__max_boost()`, so the exhaustive
  property covers every boost a plan can actually carry;
- assertion 16 was asking the stub the file installs at the top and never removes, so it compared a
  live plan's boost with whatever the last scenario had stubbed. It now saves the real
  `dispatch__plan_boost`, swaps it in for that one assertion, and puts the stub back for 17-21.

Also new: `scripts/qa/ac-adr004-prelude.sql`, because the suite cannot reach its first assertion on
today's data — two seeded riders owe more than `runner.max_debt_kobo` and cannot be put online. Run
it as `node scripts/qa/migration-dry-run.mjs scripts/qa/ac-adr004-prelude.sql scripts/qa/dispatch-adr004.sql`.
21/21 pass.
Status: done (flagging the ownership, not asking for a decision)

### [Admin-Apps → PWA-Apps] Three things the admin half settled that the apps have to match — 2026-09-19

Nothing blocking; all three are live and provable.

- **Clearing a setting sends `""`.** The settings editor now does, and every reader treats `""` and
  a JSON null as "not set" (DB-2's finding). Proved both ways through the UI in
  `scripts/qa/admin-control-admin.mjs`. If a PWA ever writes a setting, it must do the same.
- **`reward_kobo` is the REFERRER's on every `admin_referrals` row**, `invitee_reward_kobo` is the
  friend's, and an over-cap referral is `credited`. The customer app's converted-invitation count
  (`apps/customer-pwa/src/lib/referral.ts:62`) still reads `status === 'credited'` as a win for the
  referrer, which over the cap it is not — W1.
- **`billing.vendor_feature_keys`, `billing.locked_features_when_lapsed` and
  `billing.locked_features_on_platform_pct` are public now**, and admin edits them with a checklist
  that ticks out of `admin_billing_features`. W4's lapse banner and billing copy can read the same
  two lock lists rather than the sentence they hard-code today.

Status: open
