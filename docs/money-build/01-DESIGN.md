# Money build — design

The architecture, the product model, the decisions and the ways this goes wrong.
Every agent reads this in full. It is not background; §3 and §4 are the specification.

---

## 1. What the audit found

Read out of the migrations on 11 Sep 2026, verified against the settled ledger of order **E12702** (₦12,085, delivered end to end through all three apps).

**Where E12702's money went**

| Party | Amount | How | Recorded as |
| --- | --- | --- | --- |
| Chef Obinna's Grill | ₦9,900 | ₦11,000 subtotal less 10% commission | `wallet_transactions` `earning` |
| Kingsley Agu | ₦810 | The delivery fee, in full, nothing deducted | `wallet_transactions` `earning` |
| Errand | ₦1,375 | ₦1,100 vendor commission + ₦275 service fee | **nothing** |

Every place a runner charge could sit, and what is actually there:

| Where | Reality |
| --- | --- |
| `runner_confirm_delivery` | Credits fee and tip at 100%. The only rounding applies to the *vendor's* commission. |
| All 13 `pricing.*` settings | `vendor_commission_pct` exists. No runner equivalent. |
| The `commission` value in `tx_type` | Exists in the enum, has an icon in the runner wallet UI, and **no migration ever inserts one.** |
| `runner_request_payout` | Debits exactly the amount requested. No fee. |
| KYC, going online | Free. Gated on verification, never on payment. |
| `wallets.balance_kobo >= 0` | A check constraint. A runner **cannot** owe the platform as the schema stands. |

And four contradictions:

1. **Cash on delivery pays everyone twice.** `apps/customer-pwa/src/app/(customer)/checkout/page.tsx:46` offers it. Settlement credits vendor and runner unconditionally, and *cannot* check: `orders` has no `payment_method` column and `payment_provider` has no `cash` value.
2. **No platform account.** Admin "revenue" is `sum(orders.total_kobo)` — GMV, not income.
3. **`priority_dispatch` is a label attached to nothing.** It is in `billing.feature_keys`, in the Pro plan, it locks on lapse, both apps render it — and `find_dispatch_candidates` orders strictly by `distance asc, rating_avg desc, trips_count desc`, never consulting a plan. Vendors pay ₦15,000/month partly for it.
4. **One column does two jobs.** `delivery_fee_kobo` is the customer's price *and* the runner's pay. `pricing.night_multiplier` (1.3) and `pricing.rain_multiplier` exist and **no function reads either** — levers written for a split that never happened.

---

## 2. Two schema facts that shaped everything below

Both were discovered during the audit and both overturn the obvious design.

**2.1 — The wallet trigger hard-blocks negative balances.**
`apply_wallet_transaction` (`20260907000001_admin_views_batch1.sql:255`) raises `insufficient_funds` on any row that would take a balance below zero. So **runner debt cannot be a negative wallet balance.** It needs its own ledger.

**2.2 — `profiles.id` references `auth.users(id)`.**
A "platform wallet" would need a synthetic auth user — a real, loginable account that must never be used. So **the platform's money cannot live in `wallets`.** It needs its own ledger too.

These are not inconveniences. Both invariants are load-bearing (`wallets` non-negative protects customer funds and payouts; `profiles` ⊂ `auth.users` protects RLS), and the design keeps them intact rather than weakening them for convenience.

---

## 3. Architecture

```mermaid
graph TD
    C["Customer PWA<br/>checkout"] -->|quote_order_pricing| PE["Pricing engine<br/>customer price ≠ runner pay"]
    PE --> O[("orders<br/>delivery_fee_kobo · runner_fee_kobo<br/>service_fee_kobo · payment_method")]
    O --> S["runner_confirm_delivery<br/>the single settlement point"]

    S -->|seam 1| RF["settle__resolve_runner_fee"]
    S -->|seam 2| RC["settle__runner_commission<br/>rate from plan ∨ override ∨ default"]
    S -->|seam 3| PM["settle__payment_mode<br/>digital ∨ cash"]
    S -->|seam 4| PL[("platform_ledger<br/>every kobo Errand earns")]
    S -->|seam 5| RD[("runner_debt_ledger<br/>cash owed back")]

    S --> W[("wallets + wallet_transactions<br/>humans only, never negative")]
    S --> CHK{{"order_settlement_check<br/>out == in, or the txn aborts"}}

    RC --> BR["runner_billing_resolve<br/>one answer: rate, plan, status, features"]
    BR --> RS[("runner_subscriptions<br/>+ subscription_plans.audience")]
    BR --> RO[("runner_billing_overrides<br/>admin: exempt · custom % · force plan")]

    SC["runner_score_recompute<br/>rolling 30 days"] --> G[("runners.score · grade")]
    G --> D["find_dispatch_candidates v2<br/>band → grade → plan → queue age"]
    RS -.small tie-break only.-> D
```

### ADR-001 — A dedicated `platform_ledger`, not a platform wallet

**Status** Accepted.
**Context** Errand's income is currently unrecorded. The obvious move is a platform `wallets` row so every existing ledger view, reconciliation job and report works unchanged.
**Decision** A separate `platform_ledger` table.
**Alternatives** (a) *Synthetic auth user + wallet* — reuses everything, but manufactures a loginable account that must never be used, and inherits the non-negative constraint, so refunds and rider incentives (legitimately negative) cannot be recorded. (b) *Keep deriving it in views* — zero storage, but nothing is auditable and idempotency is impossible.
**Consequences** Positive: platform balance may go negative, which is correct for promotions and incentives; no phantom user; `source` on every row means the admin sees which lever earned what. Negative: `wallet_recon_*` does not cover it, so reconciliation must be extended (Obiora's job, not optional).
**Trade-off** Auditability and correct sign semantics over reuse of existing wallet views.

### ADR-002 — Runner debt is its own ledger; `wallets` stays non-negative

**Status** Accepted.
**Context** Under cash on delivery the runner collects the customer's whole payment and therefore owes Errand the vendor's and platform's share.
**Decision** `runner_debt_ledger` with a derived `runners.debt_kobo`. The wallet trigger is untouched.
**Alternatives** *Allow negative wallets for runners* — simpler to read, but the non-negative invariant is what stops a customer wallet going negative through an unrelated bug, and it protects every payout path. Relaxing it globally to serve one role is a bad trade.
**Consequences** Debt is explicit and visible instead of hidden inside a balance; repayment is a first-class flow; earnings can be auto-applied against debt before they reach the wallet. Cost: one more ledger to reconcile.

### ADR-003 — Three agents touch settlement; none share a function

**Status** Accepted.
**Context** Commission (Chidi), cash (Emeka) and the core rewrite (Obiora) all change what happens when a delivery completes. Three agents editing one function is how money systems get corrupted.
**Decision** Obiora ships the final `runner_confirm_delivery` on day one, calling five **named seams**. Each seam is a separate function with a frozen signature. Obiora ships a correct stub for every seam; Chidi and Emeka replace their own seam's body with `create or replace function` in their own migration.
**Consequences** Zero merge conflicts on the hot path; the settlement function is reviewable as one artifact; every seam is independently testable. Cost: signatures are frozen at contract time — changing one is a `07-REQUESTS.md` item, never a unilateral edit.

### ADR-004 — Money buys rate and speed. Performance buys reach.

**Status** Accepted. **This is the product decision, not a technical one.**
**Context** Something must decide which of twelve riders waiting outside a busy eatery gets the next order. Today it is distance, then rating, then trip count — at a hotspot everyone is 50 m away, so it is effectively arbitrary.
**Decision** Dispatch ranks by **distance band → grade → plan tie-break → queue age**. Grade is *earned* and cannot be bought. A paid plan gives a small boost **only within the same band and the same grade**.
**Alternatives** (a) *Plan buys priority outright* — the highest-revenue design and the one that kills the product: a paying but worse rider beats a better one, delivery times slide, customers leave, and riders correctly call it pay-to-play. (b) *Pure score, no plan effect* — clean, but leaves the plan with nothing to sell beyond rate. (c) *Keep pure distance* — fair-looking, but at a hotspot it rewards nothing and riders learn that nothing they do matters.
**Consequences** Plans stay honest and defensible out loud: *"paying makes you keep more of each trip and get paid faster; it does not put you ahead of a better rider."* Revenue is lower than the pay-to-play design. That is the point.

### ADR-005 — The runner fee is separated from the customer's delivery fee now, and kept equal

**Status** Accepted.
**Context** One column cannot serve two prices.
**Decision** Add `orders.runner_fee_kobo`. Settlement pays that. Backfill equal to `delivery_fee_kobo`; the pricing engine initially returns them equal.
**Consequences** Behaviour is unchanged on day one and every lever becomes possible afterwards — free-delivery promotions, rain pay, market-day uplift — without another migration on a live money table.

---

## 4. The product model

### 4.1 What separates one runner from another

Three ranking layers, applied in strict order. **Layer 1 always dominates.**

| Layer | Rule | Why |
| --- | --- | --- |
| **1. Distance band** | 0–500 m, 500 m–1.5 km, 1.5–3 km, then the expansion rings. A rider in a nearer band **always** beats one in a further band. | Protects delivery time. Nothing — not grade, not money — crosses a band. |
| **2. Grade** | Within a band, higher grade first. | Earned reach. This is what makes effort matter. |
| **3. Plan tie-break** | Within the same band *and* grade, a paid plan adds a small boost. | Honest, small, and never beats performance. |
| **4. Queue age** | Everything else equal, the rider who has been waiting online longest at that pickup point wins. | **The Item7Go answer.** Twelve riders, three orders: the one who has waited longest gets it. A physical queue is what riders already expect, and it stops dispatch feeling arbitrary. |

### 4.2 Runner score → grade

Score is 0–100 over a **rolling 30-day window**, recomputed on delivery and nightly.

| Component | Points | Measure |
| --- | --- | --- |
| Acceptance rate | 25 | offers accepted ÷ offers received |
| Completion rate | 25 | delivered ÷ accepted — abandoning after accepting hurts most |
| On-time rate | 20 | delivered within the quoted ETA |
| Customer rating | 20 | `rating_avg` scaled from the 1–5 range |
| Activity | 10 | trips in the window, capped so it cannot be farmed |

| Grade | Score | Floor |
| --- | --- | --- |
| Bronze | < 50, or fewer than 20 trips | default for every new rider |
| Silver | 50–69 | ≥ 20 trips in window |
| Gold | 70–84 | ≥ 20 trips in window |
| Platinum | ≥ 85 | ≥ 50 trips in window |

The trip floors exist so one perfect first delivery does not mint a Platinum rider.

**Grade benefits, all free, all earned:** dispatch priority within band · access to surge and market-day multiplier trips · higher-value orders (a ₦40,000 basket should not go to an unproven rider) · a higher payout ceiling.

### 4.3 Plans

`subscription_plans` gains an `audience` column (`vendor` | `runner`). The three vendor plans become `audience = 'vendor'`; three runner plans are seeded.

| | **Runner** | **Runner Plus** | **Runner Pro** |
| --- | --- | --- | --- |
| Price | Free | ₦2,000 / month | ₦5,000 / month |
| Commission | 10%, capped ₦200 | 5%, capped ₦150 | 0% |
| Payout | next day, ₦1,000 min | same day, no min | instant |
| Instant-payout fee | n/a | ₦50 | free |
| Dispatch | no boost | small tie-break | small tie-break |
| Insight | basic wallet | weekly breakdown | breakdown + best hours & zones |

Break-even is published in the app, because it converts better than any badge:
*"You did 41 trips last month — Plus would have earned you ₦1,640 more."*

**Never gate the basics.** Payouts, ratings, trip history, support and anything safety-related are not plan features, at any tier. Only **rate, payout speed, insight and a tie-break** are sellable.

### 4.4 How Errand earns from the runner, and how it is tracked

Four levers. Each writes a `platform_ledger` row with a distinct `source`, so the admin can see exactly which lever earned what.

| `source` | Lever | Sign |
| --- | --- | --- |
| `runner_commission` | Capped % of `runner_fee_kobo` | + |
| `runner_subscription` | Monthly plan fee | + |
| `runner_payout_fee` | Instant-payout charge | + |
| `vendor_commission` | Existing 10% of subtotal | + |
| `service_fee` | Existing 2.5% customer fee | + |
| `runner_incentive` | Bonuses and promotions paid out | − |
| `refund` | Money returned | − |

**Tips are never a lever.** 100% of every tip reaches the runner, and the app says so on the wallet screen.

### 4.5 Admin control, mirroring vendor control

Everything an admin can do to a vendor, it can now do to a runner: set the platform default rate and cap · per-runner override (exempt / custom % / custom cap / force a plan) · assign, extend or cancel a plan · override the grade, with a reason and an expiry · override individual feature entitlements · suspend for unpaid debt · read the entire money trail for that rider.

---

## 5. Pre-mortem — how this fails

Run before a line was written. Ranked by expected damage.

**5.1 — Double-charging on a settlement retry.** Settlement writes to four ledgers now. A retry after a partial failure credits commission twice.
*Mitigation:* every write in the money path carries an `idempotency_key` derived from the order id and the row's role (`runner-commission:<order>`, `platform-take:<order>:<source>`). The whole of `runner_confirm_delivery` stays one transaction. `order_settlement_check` runs inside it, so a mismatch aborts rather than persists. **Non-negotiable and reviewed on every slice.**

**5.2 — The cap makes long trips unprofitable for Errand and nobody notices.** A ₦200 cap on a 10 km run means the platform earns 2% while the rider earns ₦9,800.
*Mitigation:* correct by design — the cap is a rider-trust feature and long trips are the hardest to fill. But the admin revenue page must break commission down by trip distance band so the decision stays visible rather than accidental.

**5.3 — Grade becomes a poverty trap.** A new rider is Bronze, so loses every hotspot tie-break, so gets fewer trips, so cannot reach the 20-trip floor.
*Mitigation:* a **new-rider grace**: for the first 30 days or 20 trips, a rider ranks as Silver. Without this the scheme strangles its own supply, and this is the failure mode most likely to go unnoticed until riders quietly stop using the app.

**5.4 — Acceptance rate punishes the wrong thing.** A rider declining an unsafe or absurd trip is penalised identically to one ignoring their phone.
*Mitigation:* declines within 5 seconds with a reason do not count against acceptance rate; timeouts do. Riders get a reason picker on decline.

**5.5 — Cash debt becomes uncollectable and the ledger rots.** Riders accumulate debt, stop working, and `runner_debt_ledger` fills with money that will never arrive.
*Mitigation:* a hard ceiling (`runner.max_debt_kobo`) that blocks going online; earnings auto-apply against debt before reaching the wallet; a cash-eligibility flag so only riders in good standing can take cash orders at all. Plus the standing recommendation: **do not enable cash at launch.** The flow is built and tested; the switch stays off.

**5.6 — Runners discover the commission by arithmetic.** Nothing corrodes trust faster than a deduction a rider had to work out themselves.
*Mitigation:* the trip card shows the line — `Fee ₦900 · Errand 10% −₦90 · You ₦810` — before acceptance, not after delivery.

**5.7 — Plan tie-break quietly becomes pay-to-play.** A well-meaning tweak widens the boost until it crosses a band.
*Mitigation:* the boost is expressed in the contract as a bounded constant that **cannot exceed the grade gap**, with a test asserting a Platinum free rider outranks a Bronze Pro rider in the same band. If that test fails, ADR-004 has been broken.
