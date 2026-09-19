# Owner-answers build — brief

Started 2026-09-19 from `main` after the admin-control build merged. Everything
here comes from the owner's own answers on the decision list, recorded in
`docs/OWNER-DECISIONS.md`. Nothing in this build is invented: if an item is not
traceable to an answer there, it does not belong in this build.

## The decisions this build implements

**D1 — F5. A refund is Errand credit, not a card reversal.** The platform holds
the customer's money and issues the refund itself. Every refund path — failed
dispatch, a customer cancelling, an admin cancelling, a dispute resolved as
cancelled, goodwill — credits the customer's Errand wallet instantly, and a new
setting can deduct a fee or penalty before crediting (default ₦0, so today's
amounts do not move). Pushing money back to the card becomes something an admin
does deliberately from the order, never something the system does by itself.

Why the owner chose it: the wallet is spend-only (D2), so money refunded to it
stays inside Errand and comes back as another order, and a refund that lands
instantly reads better than one that takes a card network three days.

**D2 — F7. A customer never withdraws.** The wallet is spend-only, permanently,
not "for now". `wallet.customer_withdrawals_enabled` stays false and the screens
say so plainly instead of pointing at support.

**D3 — F8. An unpaid order expires.** The admin sets the minutes;
**30 is the default**, and empty still means never. Nothing expires an unpaid
`created` order today, which is the defect this closes.

**D4 — F9. Wallet money is rate-limited.** No maximum top-up and the ₦500
minimum stays, but every endpoint that moves money into or out of a wallet is
limited by frequency and by amount per window, admin-set, refusing with a clear
message. The owner named the shape: "just like Uber, after you fund 5 times in a
row within 10 minutes it throws a rate limit."

**D5 — F55. The two dead plan features get built.** Vendor Pro's
`priority_dispatch` and Runner Pro's `surge_access` are sold today and read by
nothing. They become real, **within ADR-004**: money buys rate and speed, never
reach. A Pro stall never outranks a nearer stall in a customer's list.

**D6 — five pricing answers, each a setting with today's behaviour as its
default.** F20 no commission on a boost Errand pays; F21 the stricter of the
stall and category minimum wins; F23 straight-line distance stands (factor 1.0);
F24 the ₦0 activation fee is stated in writing to stalls; F25 the standard
commission is shown to applicants and signed-in stalls, never publicly.

## Not in this build

- **ErrandPass** (F22) — a customer subscription for free or discounted
  delivery. The owner raised it as the thing that would change the ₦600 floor.
  It reopens F26 ("no customer plan") as a future product; it is not this build.
- The support phone, the domain, the two names, Termii — owner actions, tracked
  in `docs/OWNER-DECISIONS.md`.
- The other 26 unanswered questions on the decision list.

## Roster

Two Opus agents at a time, each in its own worktree and branch, cut from `main`.

| Agent             | Items                   | Worktree / branch                         | Migrations             |
| ----------------- | ----------------------- | ----------------------------------------- | ---------------------- |
| **Refunds**       | R1–R6 (D1, D2, D4)      | `errand_app-wt/oa-refunds` · `oa/refunds` | `20260919000020`–`029` |
| **Plans-Guards**  | G1–G8 (D3, D5, D6)      | `errand_app-wt/oa-plans` · `oa/plans`     | `20260919000030`–`049` |
| **Apps** (wave B) | A1–A9, after both merge | `errand_app-wt/oa-apps` · `oa/apps`       | none                   |

Wave B starts when both wave-A branches are merged and their migrations applied,
because every screen it writes reads something wave A creates.

## The line this build must not cross

A refund's **amount** does not change. D1 changes where a refund lands and who
releases a card reversal — not what anyone is owed. `settlement-still-balances`
(405 orders) and `settlement-cancelled-balances` (253) must both stay green with
the same numbers, and the deduction setting ships at ₦0 so no live order moves.
