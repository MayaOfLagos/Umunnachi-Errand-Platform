# Fix-second build — findings

Anything you discover that is not your item. Format:

```
### [agent] one-line title — YYYY-MM-DD
What you saw, where (`path:line`), and what you would do.
```

---

### [Riders] `custom-errand.test.sql` has been stale since the budget started being charged — 2026-09-16

`scripts/qa/custom-errand.test.sql` is the acceptance suite for
`20260912000006`, written when an errand's `subtotal_kobo` was deliberately 0.
`20260914000001` made the budget the subtotal, and at least assertions 10, 18,
19, 20, 21 and 27 still expect `subtotal_kobo = 0` (and a total without the
budget), so the file cannot pass against today's schema. P3 changed only the two
`budget_charged` lines, which are its item. I would rewrite the subtotal
assertions to `subtotal_kobo = budget_kobo` and total = budget + fees + tip, or
retire the file in favour of `scripts/qa/p3-errand-quote.test.sql` and the loop.

### [Riders] A stale comment in `order__price` still says an errand's subtotal is 0 — 2026-09-16

`order__price` (live definition, errand branch):
`'subtotal_kobo', (v_quote ->> 'subtotal_kobo')::bigint, -- 0, deliberately`.
It has been the budget since `20260914000001`. Harmless to the arithmetic, but it
is the comment the next reader of the money path trusts. `order__price` is on the
placement path Refunds owns in this build, so I did not touch it; fix it the next
time that function is edited.

### [Riders] The runner KYC file row squeezes the file name to one letter at 360 — 2026-09-16

On `/onboarding` at 360px (Uchenna Nnaji, step 1, screenshot
`docs/fix-second-build/reports/riders/p4-onboarding-refused-360.png`), an uploaded file
reads "n." over "175 KB": the View and Replace buttons take the row and the name
truncates to its first character. `apps/runner-pwa/src/components/onboarding/kyc-field.tsx`,
the `type === 'file'` branch. F14 fixed the vendor side's file row; the runner's was
never in scope. I would stack the two buttons under the name below `sm`, the way A5
stacks the vendor lapse banner. Not touched: layout, not P4.

### [Riders] Both riders who owe cash are over the debt ceiling, and three riders sit at `on_delivery` — 2026-09-16

`runner.max_debt_kobo` is 500,000 kobo. Obiora Nwankwo owes 799,500 and Ifeanyi
Eze 574,000, so neither can go online (`runner__require_under_debt_ceiling`);
Ifeanyi is nonetheless `on_delivery`, which the guard allows because it only
fires on the transition to online. The three `on_delivery` riders are each held
by an order untouched since 2026-09-11: Chukwudi Okoro E14076 (`picked_up`),
Emeka Ude E14078 (`runner_accepted`), Ifeanyi Eze E14074 (`en_route`) — seeded
mid-delivery states five days old. Nothing times an abandoned delivery out, so
dispatch is quietly three riders short in a nine-rider village. They are seed
data, so this is ops hygiene rather than a live defect, but the same state from a
real rider would sit forever. P6's header lists which indexes can actually ride
today (4, 5, 6).
