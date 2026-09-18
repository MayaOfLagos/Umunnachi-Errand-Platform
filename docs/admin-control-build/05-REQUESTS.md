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
