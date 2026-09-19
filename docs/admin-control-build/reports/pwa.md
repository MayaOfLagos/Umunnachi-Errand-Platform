# PWA-Apps — the customer, vendor and runner apps read the admin's settings

Branch `ac/pwa`, worktree `C:\Users\DELL\errand_app-wt\ac-pwa`, from `main` at `a00ca89`. No
migration. Items W1–W10: **all shipped and proved on screen, except the three amounts W10 asks for,
which no customer-readable row carries — `05-REQUESTS.md`.** Written 2026-09-19.

---

## 1. Commits

| Hash      | Subject                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------- |
| `6c61908` | W1: the referral programme is the admin's, and the copy follows the amounts                     |
| `86fbda5` | W2, W5, W7, W8, W9, W10 (customer): contacts, presets, timezone, and where the money went       |
| `c10a6d3` | W2, W3, W4, W5, W6, W8 (vendor): the accept rule, the lock lists, the KYC promise, one timezone |
| `a655da7` | W2, W3, W5, W6, W8 (runner): the photo the server asks for, the promise ops wrote, one timezone |
| `4001d7d` | Customer proofs pass: the referral copy module is client-safe, and the harness reads the drawer |
| `b5207cc` | Vendor proofs pass: the accept rule, the lock lists and the KYC promise, both ways              |
| `385a98e` | Runner proofs pass: the photo tile follows the setting, and the score rule reads the thresholds |

---

## 2. What each item did

**W1 — the referral programme is the admin's (M2, defect 10).** `referral.enabled` off hides the
share card and the code entry, by the same rule `customer_apply_referral_code` applies before it
writes anything: **only an explicit `true` is on**, so a missing or malformed row hides the card
rather than offering a code the server is about to refuse with `programme_off`. An invitation
somebody already holds stays on the page either way, because a referral applied while the programme
was on is still paid (K2). The share card's pitch, the entry row's line and the drawer's two
sentences are built from `referral.reward_referrer_kobo`, `referral.reward_invitee_kobo` and
`referral.min_order_kobo`: with both rewards at zero the copy promises nothing at all, where it used
to fall back to "you are both credited". Invited-by names **what actually landed**
(`customer_my_referral.reward_paid_kobo`, K1) rather than today's setting, says when a lapsed
referral lapsed (`outcome_reason = 'expired'`) and when a pending one will (`expires_at`).
`programme_off` also has a sentence now, for the race between the render and the tap.

**W2 — support contacts and the response promise (M3).** `support.email` draws an email row on the
customer's `/support` and an "Email Errand" button on the stall's and the rider's; empty draws
nothing, which is how it ships. `support.response_time_text` carries the promise on the customer
home rail, the customer support page, the stall's "Talk to us" card and the rider's support card;
cleared, the line goes rather than a response time written into a component outliving the people
answering. The customer page's "no WhatsApp line" fallback now checks whether there is a phone or an
email to point at before pointing at one.

**W3 — three flags that did nothing.** `features.diaspora_mode` gates the home strip, the profile
row and the support answer (defect 5). `runner_active_delivery.delivery_photo_required` decides
whether the rider is asked for a delivery photo (defect 14): required it is demanded as before, not
required the field is marked optional, the tile says so and the confirm goes through without one —
and a photo taken anyway is still sent, because proof of delivery is worth having either way. The
vendor Orders page states the accept rule from `orders.vendor_accept_timeout_minutes` and says what
really happens — the order is **declined and the customer refunded in full**, not that it "goes back
to the platform" (defect 16). The half it still cannot say is below.

**W4 — the vendor's feature keys and lock lists (M4).** The shell reads
`billing.vendor_feature_keys`, `billing.locked_features_when_lapsed` and
`billing.locked_features_on_platform_pct` once per request and publishes them, so nothing below
reaches for a key of its own. The lapse banner, the billing status sentences and the cancel-
subscription dialog list what the settings say instead of "branding, charts, priority dispatch and
the featured listing" typed in four places; an empty list drops the clause rather than naming four
things nothing locks. `parseEntitlements` carries **every** feature key the server sent instead of
only the eleven this app's tuple knows, so a feature an admin adds to the universe is not dropped on
the way in; `FEATURE_KEYS` is documented as what this app has a screen for, a code fact, not what may
be sold. `featureLabel` and `featureListSentence` are shared so a key nobody has written a label for
is humanised rather than hidden.

**W5 — no fallback replaces an admin's 0 or empty value (S2).**
`disputes.window_hours` 0 means no disputes and is honoured (`order-care.ts`: it used to become 48,
which the app offered and the server refused); `orders.tip_presets_kobo` `[]` means no tip chips
(`orders.ts`: it used to become the three shipped ones, for ever, with no way to tell), and
`orders.max_tip_kobo` 0 is a ceiling of nothing. `score.window_days`, the grace window and the
platinum trip floor come from the server's own payload (`money.ts`: `|| 30`, `|| 30`, `|| 20` gone),
and `payouts.min_amount_kobo` likewise (`money.ts`'s `|| 100_000`, and the literal floor on both
payout pages). The vendor market-day fallback lost its own epoch entirely — it was `2026-01-01`
against a live `2026-09-09`, three days apart, so it named a **different market day**; the hero takes
`market.eke_epoch_date` from the shell and shows no day at all rather than the wrong one.

**W6 — the KYC turnaround (S8).** `kyc.review_turnaround_text` carries the promise on the stall's
waiting screen, the stall's onboarding lock copy and its submit toast, and on the rider's waiting
screen, account card and submit toast. Cleared, no promise is made and every sentence still reads.

**W7 — the top-up quick amounts (S10).** `payments.topup_presets_kobo`, filtered by
`payments.min_topup_kobo` so a chip is never offered that the same drawer would refuse. The drawer
reads them itself when it opens, because the checkout is a client component with no server pass to
carry them, and an admin's `[]` draws no chips.

**W8 — one timezone (S11).** `hours.timezone` replaces every `'Africa/Lagos'` in the three apps and
the literal `+01:00` the vendor dashboard used for its day bounds. Each app has one
`lib/time-zone.ts`, the only place in that app that may name a timezone, holding the same documented
last resort `hours__timezone()` keeps on the server side. The shell reads the setting and sets it
before anything formats — on the server for that request, and on the client through
`<BusinessTimeZone>`, which wraps the tree so it runs before its children. `zonedDayBounds` replaces
the literal offset with real calendar arithmetic in whatever zone the setting names.

**W9 — the cancel answer a bought errand needs.** A new question on the customer's support page:
once the rider has bought the things and recorded what they spent, the errand cannot be cancelled
from the app, and the customer is told to message support — which is exactly what
`order__cancel_refusal` does with `errand_already_bought`.

**W10 — where the money went after a cancel.** The receipt on a cancelled, paid order gains a "Where
your money went" panel: the refund, exact, from `orders.refunded_kobo`, and the three destinations
named — the stall for what it had prepared, the rider for the trip they had started, Errand for its
service fee. **The three amounts are not there, because no row a customer may read carries them**
(§6 and `05-REQUESTS.md`). Nothing is computed in TypeScript, deliberately not even
`total − refunded`: `total_kobo` is not `paid_kobo` on a partly-refunded or unpaid order, and the
rule is that amounts come from the server.

**The harness note.** The three `fix2-apps-*.mjs` width checks compared `document.documentElement
.scrollWidth` with `window.innerWidth`. Under mobile emulation the layout viewport grows to fit
overflowing content, so that comparison can never fail. All three now compare with the width passed
to `setViewportSize`, and so does the new harness.

---

## 3. Every setting these apps now read

| Key                                            | Where it lands                                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `referral.enabled`                             | customer profile: the share card and the code entry                                      |
| `referral.reward_referrer_kobo`                | the share card's pitch, the entry row, the drawer                                        |
| `referral.reward_invitee_kobo`                 | the same three, and invited-by while a referral is still pending                         |
| `referral.min_order_kobo`                      | the qualifier in all of the above                                                        |
| `referral.pending_expiry_days`                 | invited-by: "Place it before &lt;date&gt;" (through `customer_my_referral.expires_at`)   |
| `support.email`                                | the three support pages                                                                  |
| `support.response_time_text`                   | customer home rail, the three support pages                                              |
| `kyc.review_turnaround_text`                   | vendor waiting screen, lock copy and toast; rider waiting screen, account card and toast |
| `features.diaspora_mode`                       | customer home strip, profile row, support answer                                         |
| `runner.delivery_photo_required`               | the rider's delivery step (field, tile and the confirm check)                            |
| `orders.vendor_accept_timeout_minutes`         | the vendor Orders page's accept rule                                                     |
| `orders.auto_decline_enabled`                  | the same sentence — **when it becomes public** (§6)                                      |
| `billing.vendor_feature_keys`                  | the vendor shell's feature universe                                                      |
| `billing.locked_features_when_lapsed`          | the lapse banner and the "expired" billing sentence                                      |
| `billing.locked_features_on_platform_pct`      | the "cancelled" billing sentence and the cancel dialog                                   |
| `payments.topup_presets_kobo`                  | the customer top-up drawer's chips                                                       |
| `payments.min_topup_kobo`                      | which of those chips are drawn at all                                                    |
| `disputes.window_hours`                        | the dispute window, including an admin's 0                                               |
| `orders.tip_presets_kobo`, `max_tip_kobo`      | the tip drawer, including an admin's `[]` and 0                                          |
| `payouts.min_amount_kobo`                      | both payout pages and the rider's payout drawer                                          |
| `score.window_days`                            | the rider's score page rule copy and the support answer                                  |
| `score.grade_thresholds`, `platinum_min_trips` | the "what the next grade asks for" line (through `runner_score_state().thresholds`)      |
| `hours.timezone`                               | every date and time in all three apps                                                    |
| `market.eke_epoch_date`                        | the vendor hero's market day when the server's own value is missing                      |

---

## 4. Proofs — every settings-driven screen, both ways

`node scripts/qa/ac-pwa-shots.mjs --app customer|vendor|runner --base http://localhost:308{4,5,6}`.
One dev server at a time, stopped as soon as its shots were taken. Each run signs in as a real demo
user without touching anybody's password (a GoTrue magic-link token exchanged for a session), moves
the setting **as the QA admin through `admin_update_setting`**, re-renders, and puts it back in a
`finally` — the put-back is itself a check. Screenshots at 360 and 1280 in `reports/pwa/` (70 files),
each one looked at.

| Item | Screen                           | Setting flipped                                             | On                                                   | Off / moved                                    | Put back |
| ---- | -------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------- | -------- |
| W1   | customer `/profile`              | `referral.enabled` true → false                             | card + code entry + code                             | both gone, invitation kept                     | yes      |
| W1   | the same, credited invitee       | —                                                           | "₦500 landed in your wallet" from `reward_paid_kobo` | —                                              | n/a      |
| W2   | customer `/support`              | `support.email` "" → an address                             | no email row                                         | "Email us", the admin's address                | yes      |
| W2   | customer `/support`              | `support.response_time_text` → ""                           | the promise                                          | the line gone, not replaced                    | yes      |
| W9   | customer `/support`              | —                                                           | the bought-errand answer                             | —                                              | n/a      |
| W3   | customer `/` and `/profile`      | `features.diaspora_mode` true → false                       | the strip and the row                                | both gone                                      | yes      |
| W7   | customer `/wallet` drawer        | `payments.topup_presets_kobo` → `[]`                        | ₦1,000…₦10,000 chips                                 | no chips                                       | yes      |
| W10  | customer `/orders/E15136`        | —                                                           | panel, refund, three names                           | —                                              | n/a      |
| W3   | vendor `/orders` info            | `orders.vendor_accept_timeout_minutes` 5 → 8                | "within five minutes"                                | "within eight minutes"                         | yes      |
| W4   | vendor `/billing` cancel dialog  | `billing.locked_features_on_platform_pct` → `["analytics"]` | branding + charts + …                                | "charts and insights lock" alone               | yes      |
| W6   | vendor `/onboarding` (submitted) | `kyc.review_turnaround_text` → "three working days"         | "a working day"                                      | "three working days", old gone                 | yes      |
| W2   | vendor `/support`                | `support.email`                                             | no button                                            | "Email Errand"                                 | yes      |
| W3   | runner `/delivery` (en route)    | `runner.delivery_photo_required` → false                    | required, tile says so                               | "(optional)", "not required for this delivery" | yes      |
| W6   | runner `/account` (submitted)    | `kyc.review_turnaround_text` → ""                           | "a working day"                                      | no promise, sentence still reads               | yes      |
| W5   | runner `/score` info             | `score.window_days` 30 → 14                                 | "last 30 days"                                       | "last 14 days"                                 | yes      |
| W2   | runner `/support`                | `support.email`                                             | no button                                            | "Email Errand"                                 | yes      |

**Cast.** Tobenna Nwosu (`42db89c3`), a customer whose own referral is `credited` — the only way to
read `reward_paid_kobo` rather than today's setting; Nkechi Carecheck (`8d0689be`), who holds the
cancelled order E15136; the owner of Chef Obinna's Grill; the owner of Ikenna Gas & Household, the
one stall whose KYC is `submitted`; Obiora Nwankwo; Ifeanyi Eze, the rider `en_route` on E14074;
Nnaemeka Ibe, the rider whose KYC is `submitted`.

**Two bugs the screenshots caught that typecheck did not.**

1. `referral-card.tsx` is a client component and imported `referralPitch` from `lib/referral.ts`,
   which pulls `next/headers` through `@errand/api-client/server` — **every customer page was a
   500**, and `tsc` was clean. The pitch and `ReferralTerms` now live in `lib/referral-copy.ts`,
   which touches nothing server-side.
2. With the photo not required, the field was marked "(optional)" while the tile under it still said
   "Required before you confirm." `PhotoCapture` now takes `required` from the same column the
   confirm check reads.

---

## 5. Gates

| Gate                                   | Output                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `pnpm --filter customer-pwa typecheck` | clean                                                                      |
| `pnpm --filter vendor-pwa typecheck`   | clean                                                                      |
| `pnpm --filter runner-pwa typecheck`   | clean                                                                      |
| `pnpm --filter customer-pwa lint`      | no ESLint warnings or errors                                               |
| `pnpm --filter vendor-pwa lint`        | no ESLint warnings or errors                                               |
| `pnpm --filter runner-pwa lint`        | one pre-existing `_href` unused warning in `oso/hero-card.tsx`, untouched  |
| `bash scripts/qa/ac-pwa-grep.sh`       | **ALL CLEAR — no app carries a value wave A made a setting** (13 patterns) |
| `ac-pwa-shots.mjs --app customer`      | ALL CHECKS PASSED                                                          |
| `ac-pwa-shots.mjs --app vendor`        | ALL CHECKS PASSED                                                          |
| `ac-pwa-shots.mjs --app runner`        | ALL CHECKS PASSED                                                          |

The grep gate is a script rather than a line in this file so the next build can run it:
thirteen patterns, one per setting, comment-only lines excluded because several docblocks now name
the literal they replaced. The one allowed hit is `SHIPPED_TIME_ZONE` inside each app's
`lib/time-zone.ts`, which is the same last resort `hours__timezone()` keeps.

---

## 6. Not done, and why

- **W10's three amounts.** A customer cannot read the stall's, the rider's or Errand's share of a
  cancelled order: `customer_cancel_preview` answers with its refusal and nulls once the order is
  closed, and the shares live in other people's wallet rows and in `platform_ledger`. The panel
  ships with the refund and the three destinations in words; `05-REQUESTS.md` asks for
  `customer_cancel_outcome(_order_id)`, after which the component prints three more lines.
- **`orders.auto_decline_enabled` is private**, so the vendor Orders page cannot say whether Errand
  will decline a late order for the stall. The sentence it does say is true either way, and
  `accept-rule.ts` already carries the two exact branches. Request filed.
- **The vendor `/onboarding` lock copy and both submit toasts** are proved by code path and by the
  waiting screens beside them, not by their own screenshot: a toast needs a real submit, which would
  push a demo stall's KYC through review.
- **Marketing** (`apps/marketing`) also sells diaspora mode and carries brand and contact copy
  (A-C3, A-S4). It is not one of my three apps and has no port in the roster; untouched.
- **`orders.max_items_per_order`, `runner.location_ping_seconds` and the OTP expiry line** are in
  `04-FINDINGS.md` — each has a surface that wants it and none is in my items.
- **Two agents on one settings table.** The Admin-Apps agent flips several of the same keys for its
  own proofs; the interleaving is in the audit log and written up in `04-FINDINGS.md`, with what it
  means for a "put it back".
