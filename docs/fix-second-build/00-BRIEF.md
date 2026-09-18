# Fix-second build — brief

The fix-first build closed F1–F15, Q17, Q19 and Q20 (merged at `e7c5905`).
This build closes the defects that remain: the live defects the four-sides plan
named and the first build did not cover, and the defects its three agents found
while working (`docs/fix-first-build/04-FINDINGS.md`). It adds no features and
makes no policy. Where a defect's full cure is a policy choice, this build does
the part that is plainly a repair and leaves the choice to the owner.

Sources for every item: `docs/glovo-lessons/01-four-sides-plan.md` (sections
A-B1, A-B2, A-B4, R-B1, R-B4 and "What the sweep found that is not a feature at
all"), `docs/money-build/08-FINDINGS.md`, `docs/customer-build/05-FINDINGS.md`
finding 5, and `docs/fix-first-build/04-FINDINGS.md`.

## Measured on the live database, 2026-09-16

"Paid" below counts only wallet `spend` rows, so it undercounts card payments.
**Your first job on any money item is to measure paid properly** (wallet spend
plus captured card payments) and report the corrected numbers.

| Fact                                                  | Value                                                                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `failed_no_runner` orders                             | 3, the oldest 2026-07-29; no automatic refund path exists                                                                                    |
| Customer-cancelled orders keeping part of the payment | ~42 orders, ~₦333,718 retained, **0** `platform_ledger` rows recording it                                                                    |
| Riders owing cash debt                                | 2, owing ₦13,735 in total, holding ₦128,668 in wallets they can withdraw in full                                                             |
| Orders with `runner_fee_kobo = 0` and a delivery fee  | 0 (the resolver fix changes no existing order)                                                                                               |
| Custom errands with no stall stuck before dispatch    | E14555, E14556, E14660 (`vendor_pending`, wallet-paid), E14672 (`vendor_pending`, card, unpaid), E14659 and E14661 (`created`, card, unpaid) |
| Wallet refunds on orders with no wallet spend         | 38 rows, ₦126,702 (card-paid orders inflate this; measure properly)                                                                          |
| Cash orders                                           | 2, with `runner.cash_enabled` false                                                                                                          |

## Decisions the supervisor made

1. **A cancelled order's kept money is recorded as platform income now.** Today
   nobody receives it and nothing records it. Who _should_ receive it (the stall
   that cooked, the rider who rode) is the owner's decision (A-B1) and is not made
   here; recording it is not a decision, it is bookkeeping.
2. **When dispatch gives up, the customer gets back everything they paid,
   automatically.** A platform failure to find a rider is not a stage the
   customer pays for (four-sides plan A-B2). The "keep looking" state and banners
   are a later feature build.
3. **A refund can never exceed what the customer actually paid through Errand.**
   This closes both the admin refund on an unpaid order and the money-build
   finding that a refund on a cash order pays the customer twice. Automatic
   paths refund the smaller of policy and what was paid, and never fail for zero.
4. **A rider cannot withdraw money they owe.** The payout is capped at wallet
   balance minus debt. Automatic netting of debt out of a payout is R-B4 and is
   not built here.
5. **An admin reinstating a suspended stall makes it `closed`, not `open`.** This
   follows the rule the first build set: the owner performs the act of opening.
6. **Featured stalls never outrank a nearer stall** (ADR-004). Whether the Pro
   plan should keep selling "featured listing" is the owner's decision.

## Left for the owner (not in this build)

- ~~Who receives a cancelled order's kept money, and whether a customer who
  cancels while no rider has accepted should still lose 80%.~~ **Decided
  2026-09-17, option A** — built separately in `docs/cancel-split-build/`
  after this build merges.
- When a referrer is over the referral cap, should the invitee still get their
  welcome bonus.
- Do `ops@errand.ng` and `feedback@errand.ng` exist (admin sidebar links).
- Keep or drop "featured listing" from the Pro plan.
- The live support number `+2348012345678` looks like a placeholder.

## Who builds what

| Agent       | Items                                                                                                                                                                                                                                   |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Refunds** | R1 failed dispatch refunds; R2 kept money recorded; R3 refunds never exceed what was paid; R4 stuck custom errands                                                                                                                      |
| **Riders**  | P1 payout capped by debt; P2 a zero rider fee is a real value; P3 errand quote tells the truth; P4 runner KYC file guard; P5 suspended rider sees support; P6 QA rider override; P7 write-tests refuse to run outside the harness       |
| **Apps**    | A1 reinstate and make-visible; A2 KYC wizard saves only changes; A3 seed KYC files and seed item names; A4 admin vendors list width; A5 vendor lapsed banner; A6 featured never outranks nearer; A7 customer copy for a failed dispatch |

All three start now.

## Definition of done

Same as the first build: every item shipped or explicitly left with a reason;
every refusal proven as the real actor through REST with that actor's JWT;
`settlement-still-balances.sql` zero failures; `loop-end-to-end.mjs` and
`care-check.mjs` passing after your last migration; the migration guard passing;
typecheck clean in every app touched; UI you changed screenshotted at 360px and
1280px in `docs/fix-second-build/reports/<agent>/`; a report at
`docs/fix-second-build/reports/<agent>.md`.
