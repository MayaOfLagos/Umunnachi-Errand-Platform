# Owner decisions

Product calls only the owner can make, and what each one changed. The question
ids match `docs/admin-control-build/01-AUDIT.md` section F, which is where they
were collected from every build document; the live list the owner answers on is
the decision artifact (https://claude.ai/artifact/WJ7VpPTPBTzFhzmyBViNpA), whose
answers are stored with the artifact, not here.

A decision is recorded here **and** in the setting that carries it. Where the
two ever disagree, the setting is the truth — this file says who chose it and
why.

---

## The owner's answers of 19 September 2026

Twelve of the fifty-three rows: the ones no default could invent.

| ID   | Question                               | Answer                                                                                                     | What changed                                                                                                   |
| ---- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| F28a | The real support phone                 | The owner is getting it                                                                                    | Nothing yet. `support.phone` is still `+2348012345678` and still in the "Needs the owner" panel                |
| F28b | The real support WhatsApp              | The owner is getting it                                                                                    | Nothing yet. `support.whatsapp` likewise                                                                       |
| F49  | Which domain                           | Buying it 19 Sep — `errand.ng` is **not available**; likely `erranda.ng`, `errandapp.ng` or `useerrand.ng` | `scripts/ops/set-domain.mjs <domain>` now moves all four domain settings in one command                        |
| F27a | The customer/stall/rider support email | Seed a sample first                                                                                        | `support.email` = `support@errand.ng` (sample). The three support pages now draw the email option              |
| F27b | The admin ops inbox                    | `ops@` at the domain                                                                                       | `admin.support_email` = `ops@errand.ng` (sample). The admin sidebar draws its Support link                     |
| F27c | The admin feedback inbox               | `feedback@` at the domain                                                                                  | `admin.feedback_email` = `feedback@errand.ng` (sample). The sidebar draws its Feedback link                    |
| K7   | The Paystack fallback domain           | Waiting on the domain                                                                                      | Unchanged at `errand.ng`, still flagged. `set-domain.mjs` moves it with the rest                               |
| F37  | Was 2026-09-09 an Eke day?             | **Confirmed correct**                                                                                      | New setting `market.eke_epoch_confirmed_by` = `Owner, 2026-09-19`; the date leaves the "Needs the owner" panel |
| F51  | Termii sender ID                       | Applied, approval pending                                                                                  | Nothing to set. OTP SMS keep going out under the generic sender until Termii approves                          |
| F32  | Who reviews stall/rider applications   | Agreed: name the person **before** any self-serve form ships                                               | F40 (self-serve onboarding) stays blocked on a name. Onboarding remains admin-only                             |
| F48  | The native Igbo proof-reader           | Agreed: name one; English stays until they sign off                                                        | F46 (language switch) stays blocked on a name. No new Igbo copy is written meanwhile                           |
| KYC2 | Ikenna Gas & Household, Uche Suya Spot | Agreed: they stay closed until their KYC is approved                                                       | No change — both remain closed. Approving their KYC in admin is what reopens them                              |

### Why the three addresses are samples on a domain nobody owns

The owner asked for a sample rather than an empty setting, so every support
screen and both sidebar links can be seen working before the domain lands. They
deliberately sit on `errand.ng`: the admin's "Needs the owner" panel now flags a
contact address on that domain exactly as it flags an empty one
(`contactTodo` in `apps/admin-web/src/components/settings/key-meta.ts`), so
nothing quietly ships pointing at a mailbox that does not exist.

Applied by `supabase/migrations/20260919000010_the_owners_answers_of_19_september.sql`.

## The same day: fifteen more, from the decision artifact

Answered on the page rather than in chat. Read back with `ArtifactData` from
collection `answers` on the artifact above. **None of these is built yet** —
they are the contract for the next build.

| ID  | Answer                                                                                                                                   | What it means to build                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| F5  | Not the recommendation: the platform should **hold** the customer's payment and do the refund itself, so any fee or penalty comes off it | Needs refining with the owner before it is built — it changes failed dispatch from an automatic full refund to a platform-issued one       |
| F7  | "Customer will never withdraw, only spend on the platform"                                                                               | Already true. Settle it as permanent: `wallet.customer_withdrawals_enabled` stays false, and the wallet page says so plainly               |
| F8  | Admin sets the minutes; **default 30**                                                                                                   | New `orders.unpaid_expiry_minutes` = 30 **and the job that enforces it** — nothing expires an unpaid `created` order today                 |
| F9  | No maximum top-up, keep the ₦500 minimum, but **rate-limit every wallet money endpoint** (frequency and amount per window, Uber-style)   | New work: per-customer limits on top-ups and wallet spend, admin-set, refusing with a clear message                                        |
| F16 | Customers only                                                                                                                           | Nothing to build                                                                                                                           |
| F19 | 10% / ₦200 — and the admin must be able to change it at any time                                                                         | Already true: `pricing.runner_commission_pct` (10) and `pricing.runner_commission_max_kobo` (₦200) are both editable on Settings → Pricing |
| F20 | No commission on money Errand adds to get a trip covered                                                                                 | `pricing.commission_on_boost` = false, read by the rider settlement                                                                        |
| F21 | The stricter of the stall and category minimum wins                                                                                      | `pricing.min_order_rule` = stricter                                                                                                        |
| F22 | Keep ₦600 — until an **ErrandPass** exists: a customer subscription (week/month/year) for free or discounted delivery                    | Keep ₦600 now. ErrandPass reopens F26 ("no customer plan") as a future product, not this build                                             |
| F23 | Straight-line distance stands                                                                                                            | `pricing.road_distance_factor` = 1.0                                                                                                       |
| F24 | Say in writing that stalls pay no activation fee                                                                                         | Public `pricing.vendor_activation_fee_kobo` = 0, stated on the stall terms                                                                 |
| F25 | Show the standard commission to applicants and signed-in stalls, never publicly                                                          | `pricing.publish_commission`                                                                                                               |
| F54 | Referrals already applied are honoured when the programme is switched off                                                                | Already built (K2)                                                                                                                         |
| F55 | Not the recommendation — **no note left**                                                                                                | Needs the owner: build priority dispatch and surge access, or untick them from the plans?                                                  |
| F57 | Any delivered order counts as the friend's first, errand or stall order                                                                  | Already built (K2)                                                                                                                         |

## The rest of the list, same day: eighteen more

The owner finished the list — **45 of the 53 rows answered on 2026-09-19**.
These eighteen are routed in `docs/owner-answers-build/03-CONTRACT-ADDENDUM.md`.

| ID  | Answer                                                                                                                                                                                                                             | Where it goes                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| F30 | Agreed: one number for now, with a rider line and support hours as settings, off by default                                                                                                                                        | Addendum E2                                      |
| F31 | Agreed: promise no reply or review time until somebody is staffed                                                                                                                                                                  | **Done** — both texts emptied (`20260919000090`) |
| F33 | Agreed: no physical stall kit until one exists                                                                                                                                                                                     | Nothing to build                                 |
| F34 | Agreed: cash on delivery stays off until there is a cash desk                                                                                                                                                                      | Nothing to build                                 |
| F35 | Agreed: the rider's debt stays on Wallet and Account, not Today                                                                                                                                                                    | Nothing to build                                 |
| F36 | Agreed: decide the errand handover proof in the errand build, fix the wrong copy now                                                                                                                                               | Addendum E7                                      |
| F38 | Agreed: hours stay information; enforcement is a setting, off                                                                                                                                                                      | Addendum E3                                      |
| F39 | Agreed: real stock count eventually, behind a switch that is off                                                                                                                                                                   | Addendum E4                                      |
| F40 | Agreed: a phone/WhatsApp apply link first, a form only once a reviewer is named                                                                                                                                                    | Addendum E5                                      |
| F41 | Agreed: no limit on orders in progress; the setting is wired and empty                                                                                                                                                             | Already true                                     |
| F45 | Agreed: nothing preselected in the tip picker                                                                                                                                                                                      | Addendum E6                                      |
| F46 | **"English only, cleans igbo"** — clean the mixed English/Igbo interface copy (Zipu m, Ọsọ, Ahịa). **Not** the market days (Eke, Orie, Afọ, Nkwọ) or place names. Igbo greetings in SMS/WhatsApp — "Ndeewo!" — are allowed to stay | Addendum E1                                      |
| F47 | Agreed: announcements stay signed-in only when built                                                                                                                                                                               | Nothing to build                                 |
| F53 | Agreed: A-B2 (keep looking for a rider), then C-B1 (spend wallet credit), then A-B3                                                                                                                                                | The build order after this one                   |
| F56 | Agreed: warn ops at 10 minutes                                                                                                                                                                                                     | Already true                                     |
| F10 | Agreed: a stall never pays part of a lost dispute                                                                                                                                                                                  | Recorded for the day disputes change             |
| F11 | Agreed: commission before a stall's discount                                                                                                                                                                                       | Recorded for the day promotions exist            |
| F12 | Agreed: scheduling stays off; if built, charge at release                                                                                                                                                                          | Recorded                                         |

### Hosting (the one call from "decisions I made for you")

**Vercel**, all five apps, Supabase unchanged in Ireland — free tier now, **Pro
at launch**, and a managed VPS as the planned later move when traffic makes the
cost visible or a hosting partner offers dedicated capacity. Written up as
**ADR-14** in `docs/DECISIONS.md`, including the constraint that keeps the move
open: nothing in the apps may assume Vercel.

The other seven rows of that group (a refund never exceeding what was paid, no
rider withdrawing what they owe, a reinstated stall staying closed, no
commission back-pay, ₦0 basket floors, the ₦50,000 errand cap, the cancellation
split applying forward only) are unanswered and stand as they are.

## The list is finished: 53 of 53

The last eight rows were the calls the supervisor made for the owner. Seven were
confirmed as they stand; one was corrected.

| ID    | Supervisor's call                                                  | Owner, 2026-09-19                                                                                                                                                                               |
| ----- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1    | A refund never exceeds what was actually paid                      | Confirmed                                                                                                                                                                                       |
| S2    | A rider cannot withdraw money they owe; nothing nets automatically | Confirmed                                                                                                                                                                                       |
| S3    | Reinstating a stall leaves it closed until its owner opens it      | Confirmed                                                                                                                                                                                       |
| S4    | No back-pay for stalls charged the wrong commission before the fix | Confirmed                                                                                                                                                                                       |
| S5    | Every minimum-basket floor at ₦0                                   | Confirmed                                                                                                                                                                                       |
| S6    | The largest errand budget is ₦50,000                               | **Corrected: the admin chooses the ceiling, it is not decided here.** Already true — `errands.max_budget_kobo` is editable to ₦500,000 on Settings → Pricing, and ₦50,000 is only today's value |
| HOST  | Vercel rather than a VPS                                           | Confirmed — free tier now, Pro at launch, a managed VPS when traffic hikes (ADR-14)                                                                                                             |
| SPLIT | The cancellation split applies forward only                        | Confirmed                                                                                                                                                                                       |

**Found while checking S6:** the admin warning on both errand-budget settings
was written before the 2026-09-14 reimbursement decision and still told whoever
set the ceiling that a rider fronts their own money and is never repaid. Since
that migration the budget is charged at checkout and the change is returned, so
the copy was wrong in the one place an admin reads before raising a cap.
Corrected the same day.

## Supervisor calls made while building the owner's answers

Recorded here so the owner can overrule them, the same as the eight above.

| Date       | Call                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-09-19 | **The refund deduction is never taken when the customer did nothing wrong.** It applies to the five paths the contract named; a stall rejecting an order, a stall never answering, and Errand auto-declining on a stall's behalf all refund in full. The owner asked for a fee that could come off _a customer's_ refund, and none of those three is the customer's doing. One word per call site reverses it |
| 2026-09-19 | **QA drift:** proving the refund paths as real actors on the shared database left two seed orders (E14409, E14493) cancelled by admin on 2026-09-19. The money balances; `pnpm db:seed:demo --reset` clears it before any handover                                                                                                                                                                            |

### Still owed by the owner

1. The real support phone and WhatsApp numbers.
2. The domain, once bought — then `node scripts/ops/set-domain.mjs <domain>`.
3. A named reviewer for stall and rider applications (blocks F40).
4. A named Igbo proof-reader (blocks F46, and all Igbo copy).
5. Termii sender-ID approval to land.

The other forty-one questions are on the artifact with a recommended default
each, and every default is the live behaviour: answering none of them changes
nothing.

---

## Decisions recorded before this file existed

| ID     | Decision                                                                                                                                                                  | Date       | Recorded in                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------- |
| F6     | An errand's budget is charged up front and the change goes back to the customer                                                                                           | 2026-09-14 | `supabase/migrations/20260914000001_errand_reimbursement.sql` header (only) |
| D-care | Tips after delivery only, 100% to the rider; a /support page in all three apps; customers cancel and dispute themselves; every customer gets a referral code              | 2026-09-14 | `docs/care-build/00-BRIEF.md:27-34`                                         |
| D-A    | A cancelled order's kept money goes to whoever did the work (the cancellation split)                                                                                      | 2026-09-17 | `docs/cancel-split-build/00-BRIEF.md:3-54`                                  |
| D1–D5  | The invitee is paid over the cap; the referral programme is admin-configurable; ops/feedback/support emails are settings; plan contents are the admin's; no customer plan | 2026-09-18 | `docs/admin-control-build/00-BRIEF.md:10-47`                                |

## Known gap

`docs/CONFIG.md` predates the fix-first, fix-second, cancel-split and
admin-control builds and is missing roughly twenty settings those builds added.
The admin Settings page is the working registry — every key there carries its
own label, help and consequence. Re-syncing CONFIG.md is a documentation task
still outstanding.
