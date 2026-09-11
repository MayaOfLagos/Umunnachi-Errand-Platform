# Kelechi — the runner's money surfaces

**Wave 3.** Everything the other seven agents built only matters if the rider understands it. Your slice is where a deduction becomes either trust or resentment.

The rule, from the audit: **a rider who sees the deduction trusts it; a rider who discovers it by doing arithmetic never trusts you again.**

Migration: `supabase/migrations/20260911000008_runner_money_surfaces.sql`
Branch: `money/kelechi`
Depends on: all of waves 1 and 2.

---

## Read first, before one line of UI

`docs/runner-build/01-DESIGN.md` — Ọsọ v3, in full. It went through three rounds to get here: "cheap", then "too heavy", then right. The axis is **definition, not weight**: a crisp 1px ring *plus* a tight shadow, 16px radius, amber hero, phone-only. Use the existing components (`Card`, `ListCard`, `ListStack`, `Medallion`, `Money`, `StatusPill`, `HeroCard`) and read their doc comments — `ListCard`'s `icon` is deliberately optional, because a repeated medallion down a list is weight with no information.

**Do not redesign anything.** Match the finish.

## What you own

### 1. The offer card discloses the commission — before acceptance

The highest-stakes screen in the build. On the offer, not after delivery:

```
Delivery fee      ₦900
Errand 10%       −₦90
─────────────────────
You earn          ₦810   + tips, always 100% yours
```

Where the resolved rate is 0%, **show nothing** — no "0%" line, no badge, no evidence the machinery exists. Coordinate the data shape with **Chidi** in `07-REQUESTS.md`.

### 2. Wallet, honestly

Earnings split into fee, commission, tips. The commission line is visible and plainly named — never "adjustment", never hidden inside a net figure.

### 3. Plan screen

Three tiers, what each costs, what each gives. Subscribe, change, cancel — **drawers, never centred dialogs, never a browser confirm.** And the break-even in the rider's own numbers, because it converts where a badge does not:

> *"You did 41 trips last month. On Plus you'd have kept ₦1,640 more."*

Compute it from their real history. If they have no history, say so plainly instead of showing a fake number.

### 4. Score and grade

The score with **its components**, not just a number — acceptance, completion, on-time, rating, activity, each with where they stand and what moves it. A score a rider cannot act on is a score they will not trust. Show the grade, the next grade, and exactly what reaches it.

New riders in their grace window must see that they are being treated as Silver and until when — otherwise the grace is invisible and does no work.

### 5. Debt, when there is any

Balance, what it is from, how it is being cleared, a repayment drawer. Sober and non-punitive in tone: this is money the rider collected on Errand's behalf, not a penalty. Hidden entirely when debt is zero.

### 6. Payouts

Instant vs next-day by plan, with the fee stated before confirming. Never charge a fee the rider has not seen.

---

## Requirements (EARS)

- When a runner is offered a trip, the system shall show the fee, the commission and the net before the runner can accept.
- Where the resolved commission rate is zero, the system shall show no commission line and no rate badge.
- The system shall present tips as paid in full to the runner, on every screen where a tip appears.
- The system shall present the runner's score as its five components, not as a total alone.
- Where a runner is inside the new-rider grace window, the system shall state that they are ranked as Silver and when that ends.
- Where a runner has no debt, the system shall not show any debt surface.
- When a runner requests an instant payout, the system shall state the fee before the request is confirmed.
- The system shall render every modal as a drawer and shall never invoke a browser dialog.

## Acceptance criteria

```
Given a runner on the default 10% rate with a ₦200 cap,
When  they receive an offer with a ₦900 fee,
Then  the card shows ₦900, −₦90 and ₦810 before they can accept.

Given a runner whose resolved rate is 0%,
When  they receive the same offer,
Then  the card shows ₦900 as what they earn, with no commission line anywhere.

Given a runner with 41 delivered trips last month on the free plan,
When  they open the plan screen,
Then  it states in naira what Plus would have earned them, from their real trips.

Given a runner with zero debt,
When  they open the wallet,
Then  no debt card, banner or menu entry is rendered.

Given any screen in the runner app at 360px,
When  it is rendered,
Then  no element overflows horizontally,
And   every card is full width.
```

## Checklist

- [ ] Offer card commission disclosure, with the zero-rate case genuinely invisible
- [ ] Wallet: fee / commission / tips split, commission plainly named
- [ ] Plan screen: three tiers, subscribe / change / cancel in drawers, real break-even
- [ ] Score screen: five components, grade, next grade, grace notice
- [ ] Debt: balance, ledger, repayment drawer, hidden at zero
- [ ] Payout: instant vs next-day, fee disclosed pre-confirm
- [ ] A `loading.tsx` skeleton for every new route, shaped like the real page
- [ ] Ọsọ v3 components; `react-hot-toast`; lucide icons only; **no emoji**
- [ ] Screenshots at **360px**, then 320 and 430, in `reports/` — and actually look at them
- [ ] `pnpm --filter runner-pwa build` clean; typecheck; lint
- [ ] Run `node scripts/qa/oso-check.mjs` — all 44 spec assertions still pass

## Notes

Every modal is a drawer. This has been said three times across this project and corrected twice; it is not a preference.

The tone of the money copy matters as much as the numbers. Plain, adult, specific. Not "Oops!", not "You're crushing it!" — a rider checking what they earned at 11pm wants a figure and a reason, not encouragement.

You depend on views from five agents. Ask in `07-REQUESTS.md`, build around what is missing, and never stub their data into a placeholder array — a screen that renders fake money is worse than a screen that says the data is not wired yet.
