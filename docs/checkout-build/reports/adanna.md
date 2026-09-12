# Adanna — the custom errand

Migration `20260912000006_custom_errand.sql` · branch `checkout/adanna`

---

## Where it stands

**Done. `20260912000006` is applied, and two real errands have been placed
through the UI by a signed-in customer.**

The commit is on `checkout/adanna` and `main` does not have it yet, so
**supervisor: merge it** — a migration on the database and not on `main` is what
stopped four agents today, me twice.

| | |
| --- | --- |
| Migration | **`20260912000006` APPLIED 2026-09-12** |
| Acceptance assertions | **38/38 green**, `scripts/qa/custom-errand.test.sql` |
| `view-execute-privileges.sql` | **0 rows** |
| `order_settlement_check` on every delivered order | **316/316 pass**, re-run on the live database after the push |
| Real errands placed through the UI | **E14555, E14556** — both `vendor_pending`, both balancing |
| `pnpm db:types` | regenerated; a 10-line diff, exactly my two functions |
| `pnpm typecheck` | 9/9 packages |
| `pnpm lint` | clean on what I touched (customer-pwa, admin-web) |

Two kinds of evidence below, and both matter. The **rolled-back** kind is the
acceptance suite: my migration and its assertions applied to the real linked
database inside one transaction ending in `rollback` — real schema, real seeded
data, real roles, no trace left — with every behavioural assertion made under
`set local role authenticated` and a real uid in `request.jwt.claims`, as the
customer for placing and as the rider for settling, because a superuser dry run
proves arithmetic and nothing about access. The **committed** kind is E14555 and
E14556, placed by a person in a browser.

---

## The decision, which is the whole slice

An errand's **`orders.subtotal_kobo` is zero.** The customer is charged the
delivery fee, the flat errand service fee and any tip. `budget_kobo` is recorded
as what it is — an authorisation ceiling on what the rider may spend — and is
not charged through the platform.

The reason is one line in `settle__components`
(`20260911000001_money_foundation.sql:449`):

```sql
v_goods := case when v_o.vendor_id is null then coalesce(v_o.subtotal_kobo, 0) else 0 end;
```

On an order with no vendor, **whatever sits in `subtotal_kobo` is declared
accounted-for** by `order_settlement_check`, with no requirement that it reached
a wallet, the platform ledger or the debt ledger. Seven delivered errands are in
exactly that state right now: **₦48,500** charged to customers, **₦46,756** spent
out of riders' own pockets and never reimbursed, **₦1,744** of change never
returned — and all seven pass the check. Charging the budget on every new errand
would add to that pile at the rate customers place orders, behind a green tick.

The other two options the task named are not buildable today and I would not
have built them if they were. *Holding* the budget needs an
authorise-and-capture primitive that does not exist anywhere in the payment
path. *Settling on delivery* needs the thing that charges the true spend, credits
the rider and returns the change — which is the reimbursement flow the platform
owner has pending, and which the task explicitly told me not to invent. Full
reasoning in `07-LOG.md`; what a correct flow looks like, in four pieces and with
the product question that gates it, in `06-FINDINGS.md`.

**The consequence is the point.** `goods_budget_kobo` is **zero** on every errand
this flow places, so the settlement identity closes for an errand the same way it
closes for a vendor order — because the money went somewhere, not because a
component was carved out to name money that went nowhere.

The honest cost, stated rather than buried: **the rider fronts the goods money
and is repaid at the door.** That is a real risk to a rider and it is an argument
for answering the reimbursement question, not for shipping the alternative —
which today leaves the rider out of pocket *and* keeps the customer's money.

---

## What shipped

### `quote_errand_pricing(dropoff, budget, village, at)`

The second function Nkiru's open request in `docs/money-build/07-REQUESTS.md`
asks for, under the name that request proposes. `quote_order_pricing` raises
`vendor_required` for an errand deliberately — no vendor means no pickup point,
and she refused to guess a price.

**The pickup an errand does not have is resolved server-side**: nearest active
market to the dropoff, then the village centre, then the dropoff itself
(distance zero, so the fee is the base fee). A market is the right proxy because
a Zipu m errand is overwhelmingly "buy this from the market and bring it", and
because it is a point the platform already stores and a client cannot influence.
Nkiru's suggested signature took a `_pickup`; I left it out, because a
client-supplied pickup is a client-supplied distance.

Everything after the distance is hers, through her own helpers — night, surge,
rain and market-day multipliers, the clamp settings, `pricing__runner_fee_kobo`.
The service fee is the flat `pricing.custom_errand_service_fee_kobo` that has
been in `admin_settings` since the first schema; a percentage of a subtotal is
meaningless when the subtotal is zero.

Assertion 11 checks the fee against the formula recomputed from the breakdown
and the raw settings rows, so a drift between the two shows up as a failure
rather than as a number nobody recognises.

### Seam 2 — `order__price`, pricing both kinds

The body only. `place_order` is untouched: it already writes the
`custom_errand_details` row from `_payload -> 'errand'`.

**Rebased on `20260912000008`, not on `000001`.** This file was started against
`000001` and carried its body forward, which would have silently reverted two
things with every test still green: `000007`'s two-spelling line-total read
(inventory lines carry `subtotal_kobo`, menu lines `line_total_kobo`), and
`000008`'s surge fix. That is the seam's whole hazard and it nearly caught me.

**Both branches derive the delivery village from the point and neither reads
`dropoff.village_id`.** An errand takes the same per-village surge multiplier a
vendor order does, so a client-chosen village is a client-chosen errand price
exactly as it is a client-chosen delivery price. The claim is not rejected, it
is ignored and recorded in the breakdown as `village_claimed`, so a probe leaves
a trail.

Errand validation lives in seam 2 rather than only in `place_order`, so
`customer_price_cart` refuses the same things — a budget that cannot be placed
cannot be shown a price either, and the customer finds out while typing rather
than at the Pay button.

New codes: `custom_errands_disabled`, `errand_budget_too_small`,
`errand_budget_too_large`, `errand_has_no_items`.

### `customer_errand_options()` and two settings

One call for what the form needs before anything is typed: whether Zipu m is on,
the budget bounds, the flat service fee, and the villages — **delegated to
Nneka's `customer_villages()`**, not a second copy. I had written that list
longhand and deleted it on merging `main`; two functions answering "where can
this be delivered to" is two answers that drift.

`errands.min_budget_kobo` (₦100) and `errands.max_budget_kobo` (**₦50,000**, per
the ruling) with `key-meta.ts` entries. The ceiling's consequence line says what
the number actually means: how much of their own money a rider may be asked to
front, because Errand does not reimburse them today.

### The Zipu m page

`apps/customer-pwa/src/app/(customer)/errand/new` was a mock. The approved
layout is kept — description with its counter, quick suggestions, spending
limit, deliver-to, price, sticky CTA — and everything under it is real.

- Every figure comes from `customer_price_cart`, which runs the identical path
  `place_order` runs. The number on the button is the number about to be charged.
- The dropoff is a real address plus a point: the device's location when the
  customer shares it, the village centre otherwise. The server measures the
  distance itself.
- The summary is two separated blocks. **"You pay now"** is delivery + service
  fee. **"Then pay your runner on delivery"** is the goods, up to the limit set,
  and says *"Errand does not hold this money."* The old copy — *"Budget + ₦500
  service fee. Runner keeps any change on approval."* — described the
  charge-up-front model and the change nobody ever got back, in one sentence.
  It is gone.
- Payment reads `customer_payment_config()`. Cash is **filtered out** rather than
  greyed out when the setting is off, per the brief. Wallet shows the balance and
  names the shortfall before the button is pressed; a card payment redirects to
  Paystack, because the order sits at `created` and invisible to every runner
  until that is done.
- The six emoji used as iconography are now `lucide-react` icons, and the route
  has a `loading.tsx` shaped like the page.

**Cut deliberately: the photo and voice-note buttons.** `custom_errand_details`
has `photo_urls` and `voice_note_url`, and `place_order` already reads both — but
**nothing on this platform displays either**, not the runner app, not admin.
Shipping the upload would take the customer's clearest instruction and put it
where no human will ever look. Written up in `06-FINDINGS.md` with the four
pieces it needs.

---

## Evidence

### Two real errands, placed by a customer through the UI

Not by a script and not in a rolled-back transaction. Signed in as the seeded
customer **Nneka Okeke** in a real browser, typed into the real form, paid from
her real wallet balance. These are on the shared database now.

| | E14555 | E14556 |
| --- | --- | --- |
| `status` | `vendor_pending` | `vendor_pending` |
| `subtotal_kobo` | **0** | **0** |
| `delivery_fee_kobo` | 75,450 | 75,450 |
| `service_fee_kobo` | 50,000 | 50,000 |
| `total_kobo` | 125,450 | 125,450 |
| `custom_errand_details.budget_kobo` | 450,000 | 450,000 |
| `order_items` | 0 | 0 |
| `order__price_check` | **balanced** | **balanced** |
| `order.placed` audit rows | 1 | 1 |
| `order_events` | 1 | 1 |
| `wallet_transactions` | 1 | 1 |
| `distance_meters` / village derived | 1030 / yes | 1030 / yes |

**₦1,254.50 charged against a ₦4,500 budget.** Those are different numbers on
purpose and that is the entire slice: the customer paid the fees, the budget is
the ceiling the rider must not exceed, and it is nowhere in `total_kobo`.

`vendor_pending` rather than `created` because Ekene's wallet payment settled
inside the same transaction — an errand now goes all the way to a runner being
found, from a form.

There are two because the first run lost its screenshot to a selector typo in my
own script and I placed a second deliberately to photograph the success panel,
rather than pretend one run had done both. `errand-placed-360.png` is E14556.

And all **316** delivered orders still pass `order_settlement_check` on the live
database after the push, re-run rather than assumed.

### The same thing, proven in a transaction that rolled back

Assertions 8–22, under `set local role authenticated` with a seeded customer's
uid. Order **E14540**:

```json
{ "ref": "E14540", "status": "vendor_pending", "subtotal_kobo": 0,
  "delivery_fee_kobo": 150900, "service_fee_kobo": 50000, "tip_kobo": 20000,
  "total_kobo": 220900, "replayed": false,
  "payment": { "state": "settled", "method": "wallet",
               "reference": "wal_89ad921f82734a728c89eaecac05b1b1" } }
```

`custom_errand_details` for it:

```json
{ "budget_kobo": 450000, "reimbursement_kobo": null, "photo_urls": [],
  "description": "Two loaves of Agege bread from the bakery beside the market, and a tin of Peak milk." }
```

The budget is ₦4,500 and the total is ₦2,209. **They are different numbers on
purpose**: the customer pays the fees, the budget is the cap.

Placed twice with the same key: the second call returns the same order with
`"replayed": true`, one `orders` row and one `custom_errand_details` row
(assertion 22).

### `order__price_check` balances

```json
{ "ref": "E14540", "type": "custom_errand", "balanced": true, "lines": 0,
  "items_sum_kobo": 0, "subtotal_kobo": 0, "delivery_fee_kobo": 150900,
  "service_fee_kobo": 50000, "tip_kobo": 20000, "total_kobo": 220900 }
```

Zero lines summing to zero against a zero subtotal, and the components adding to
the total. Ifeoma's `type = 'vendor_order'` guard on the items comparison is not
load-bearing for anything I place — but **leave it in**: the seven historical
errands carry `subtotal_kobo = budget_kobo` with no items and
`admin_order_price_check` would report every one as a mismatch without it.

### Settled through the real RPC, as the real rider

Assertions 26–30: `runner_confirm_delivery` called under the rider's own JWT,
with the proof photo, on the errand just placed.

```json
{ "ref": "E14540", "status": "delivered", "balanced": true, "drift_kobo": 0,
  "total_kobo": 220900,
  "runner_net_kobo": 143355, "tip_kobo": 20000, "platform_take_kobo": 57545,
  "vendor_net_kobo": 0, "debt_recorded_kobo": 0, "goods_budget_kobo": 0 }
```

**`goods_budget_kobo` is 0.** 143,355 + 20,000 + 57,545 = 220,900 = the total.
Every kobo the customer paid landed in the rider's wallet or the platform
ledger. The rider's wallet moved from 560,000 to 723,355 — the net fee plus the
whole tip, ₦1,633.55 — read back from `wallets` rather than asserted.

### The surge hole stays shut on the errand path

Assertion 36, and my first version of it was worthless: `pricing.surge_zones`
ships `{}`, so every village multiplies by 1.0 and "all villages price the same"
passes identically whether the hole is open or shut — green, and testing
nothing.

The fixture now **lights the fuse** Ifeoma described: the dropoff's real village
gets a 2.0 multiplier inside the rolled-back transaction. Then the same errand is
priced five times, once claiming each active village:

```json
{ "surge_zones_armed": { "Nkwelle": 2.0 }, "surge_applied": "2.0",
  "villages_claimed": 5, "distinct_fees": 1, "fee_kobo": 150900,
  "village_from": "address__village(point)" }
```

One fee, and the surge genuinely applied. A seam that trusted the payload would
show two.

**And the quote function holds the line on its own** (assertion 37).
`quote_errand_pricing` is granted to `authenticated` exactly as
`quote_order_pricing` is, so it is reachable directly and not only through the
seam — and it was taking `_village_id` and marking it `'given'`, which is the
precise shape `000008` existed to remove. The only caller passes a derived
value, but *"the only caller happens to be careful"* is a coincidence, not a
property, and the second caller is the one that bites. `address__village` now
decides and `_village_id` is a fallback for a point that resolves to nothing.
Called straight with each of the five villages while the real one is surged:

```json
{ "villages_passed": 5, "distinct_fees": 1, "fee_kobo": 150900,
  "village_source": "point", "surge_applied": "2.0" }
```

That change also deleted the boundary-then-nearest walk I had restated from
`quote_order_pricing` — the service radius is `address__service_radius_m()` now
rather than a hardcoded 10km, so there is one fewer number to keep in step.

### The vendor path is unchanged

Assertions 24 and 25. A vendor order priced through the replaced seam is
compared field by field against `quote_order_pricing` called directly — same
delivery fee, service fee, total and distance, `priced_by` still
`quote_order_pricing` — then placed, and its items still sum to its subtotal.

### Nothing else moved

- All **317** delivered orders still pass `order_settlement_check` (assertion 31).
- The seven historical errands are **untouched**: still `subtotal_kobo =
  budget_kobo`, still ₦1,744 of change unreturned (assertion 32). This slice
  neither fixes them nor hides them.
- The file wrote exactly the two orders it meant to (assertion 33).
- `scripts/qa/view-execute-privileges.sql` returns zero rows. No view is added
  or changed, and assertion 7 checks no view mentions either new function.

### Grants, read from the catalogue

| Function | `authenticated` | `anon` |
| --- | --- | --- |
| `quote_errand_pricing` | yes | **no** |
| `customer_errand_options` | yes | **no** |
| `order__price` | **no** | **no** |

Assertion 3 exists because `create or replace` preserves an ACL and "it probably
kept the grants" is how a considered boundary becomes a disclosure. Assertion 17
proves it from the other side: a signed-in customer calling `order__price`
directly gets `permission denied`.

---

## Screenshots

`docs/checkout-build/reports/adanna/`, at **360** first, then 320 and 430,
captured with `errand-shots.mjs` (committed beside them). Viewport shots rather
than `fullPage`: this page has a sticky CTA and a fixed bottom nav, and a
stitched full-page capture paints them over the middle of the page.

| | |
| --- | --- |
| `errand-empty-*` | the form as it opens |
| `errand-filled-top-*`, `errand-filled-bottom-*` | filled in, location shared, village picker on real villages |
| `errand-payment-*` | the payment card as `customer_payment_config()` returns it |
| `errand-budget-guard-*` | a budget below the floor, refused inline with the real bounds |

No horizontal overflow at any of the three widths (`scrollWidth` equals the
viewport in every case — the script prints it).

The payment shots are worth looking at for one thing in particular: **cash is
absent, not greyed out.** `runner.cash_enabled` is false, `customer_payment_config()`
says so, and the option is filtered out of the list rather than rendered
disabled — which is what `00-BRIEF.md` asks for and what nobody could verify
from a typecheck.

`errand-placed-360.png` is the success panel of **E14556**, a real order: the
ref the trigger assigned, the fees actually charged, and the budget listed
separately as *"To pay your runner for the goods — up to N4,500"*.

These were retaken after the push, so the price block is the real one:
**N1,255 = N755 delivery (1.0 km from Eke Umunnachi) + N500 service fee**, with
the button reading `Place errand · N1,255` at all three widths.

---

## Not done, and why

- **Errand attachments** (photo, voice note) — cut, with the reasoning and the
  four pieces in `06-FINDINGS.md`.
- **The reimbursement flow** — deliberately not built. That is the task's
  instruction and I agree with it. `06-FINDINGS.md` carries what it should look
  like and the product question that gates it.

## Findings raised

Seven, in `06-FINDINGS.md`: the reimbursement gap and what a correct flow looks
like (the one the platform owner asked for); the photo/voice hole; the
duplicated delivery-fee arithmetic in `quote_order_pricing`; `diaspora-hero.tsx`
pointing at a page that cannot place a diaspora order; two of us independently
writing the same `customer-login.mjs`; the errand branch in `order__price_check`
that must not be tidied away; and `orders.pickup_location` being null on every
errand, which dispatch may care about.
