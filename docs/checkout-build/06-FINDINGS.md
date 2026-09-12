# Checkout build — findings

**The platform owner asks for this file specifically.** Anything you discover that is not your job: a bug in code you were not sent to fix, an improvement you made unasked, a product idea, something in the contract that is wrong or dangerous, or something another agent is about to get wrong.

**Do not fix things outside your slice.** Write them down and keep moving. The one exception is a change so small and obviously correct that describing it takes longer than doing it — make it, and log it anyway.

```
### [your-name] one-line title
What you saw, where (`file:line`), what you would do, and how confident you are.
```

---

### [supervisor] There is no customer wallet top-up

Only `admin_adjust_wallet` and the refund path write a customer balance. "Pay with Errand wallet" therefore works only for a customer who already has one. Ekene owns this; flagged here so nobody else assumes it exists.

### [supervisor] Saved addresses have no table

The checkout fixture shows saved addresses; the schema has only `orders.dropoff_*` text columns and a geography point. Nneka is building `customer_addresses`.

### [ifeoma] The contract names a column that does not exist -- `order_items.line_total_kobo`

`01-CONTRACT.md` §2.2 states the invariant as `sum(order_items.line_total_kobo) <> orders.subtotal_kobo`, and `00-BRIEF.md` repeats it. There is no `line_total_kobo` column and never has been: it is `order_items.subtotal_kobo` (`supabase/migrations/20260905000007_orders.sql:110`), sitting beside `unit_price_kobo`. The arithmetic in the contract is right and I built to it; only the name is wrong. `order__price_check` reads `subtotal_kobo`, and seam 1 keeps the contract's vocabulary (`line_total_kobo` in the jsonb it returns) so the two spellings meet at exactly one line -- the `order_items` insert in `place_order`. Confident. Worth correcting in the contract before Adanna or Somto writes against the wrong name. Raised in `05-REQUESTS.md`.

### [ifeoma] "The client never sends a price" cannot hold literally for a custom errand

`custom_errand_details.budget_kobo` is `not null` (`20260905000007_orders.sql:150`) and there is no server-side source for it -- the platform cannot know what a stranger's yam costs. So a custom errand is impossible unless the client names a figure, and the rule as written ("any `*_kobo` other than `tip_kobo` is rejected") makes Adanna's slice unbuildable. I allowed exactly one more path, `errand.budget_kobo`, and nothing else: the scan is recursive and keyed on the full dotted path, so `items[].budget_kobo` or a second `budget_kobo` anywhere else is still refused. It is a spending cap the rider must not exceed, not a price the customer pays, and those are different things -- but it is a client-supplied number in a money column and somebody senior should say so out loud rather than discover it. Raised in `05-REQUESTS.md` for a ruling; if the ruling goes the other way the allowance is one condition to delete.

### [ifeoma] Four of the nine open vendors cannot be ordered from at all

The contract's cart is `{ menu_item_id, qty }`. `menu_items` is the food vendors' table; groceries and pharmacies stock `inventory_items`, a different table with `unit`, `stock_qty` and a low-stock threshold. Of the nine vendors with `status = 'open'`, **five** have menu items (all `food`) and **four** -- Oyeagu Provisions, Mama Chika's Store, Eke Market Fresh (groceries) and Chidera Pharmacy -- have zero, so no payload this contract allows can buy anything from them. `order_items.source_type` already anticipates this: it checks `in ('menu_item', 'inventory_item', 'custom')` and only the first is reachable. This is not a bug in anyone's slice, it is a hole in the contract, and it will surface the first time Chinaza renders a real grocery vendor with a shop page nobody can check out from. Closing it needs an `inventory_item_id` branch in seam 1 and a stock decrement in `place_order` -- my code, but not my call. Confident, and I have left it alone.

### [ifeoma] `orders.max_active_per_customer` is a setting nothing reads

It ships at `3` (`20260907000001_admin_views_batch1.sql:131`), it has a key-meta entry and an admin editor, and no code anywhere enforces it -- I checked before deciding not to add it, because it is not in my contract and silently enforcing it would break the next agent who places four test orders. It is a sensible guard against a compromised client hammering `place_order`, and `place_order` is now the one place it could live. Someone should decide whether it is a real rule or a dead setting; a switch on the settings page that does nothing is worse than no switch.

### [ifeoma] `order.payment_failed` has nowhere to be written

The contract lists it among the new audit actions, and also says (contract section 2) "One transaction. If payment initiation fails, no order row survives." Both cannot be true: `place_order` raises on a `failed` seam-3 result, and the raise discards the audit row along with the order. So `order.payment_failed` is unwritable from inside the transaction it describes. EKENE -- if you need a record of failed attempts (and for a Paystack integration you will), it has to be written outside this transaction: from the webhook handler when a _previously initiated_ intent fails, or from the edge function. Not from seam 3. I have documented this above seam 3 in the migration.

### [ifeoma] The generic settings readers are prefixed `pricing__`

`pricing__setting_num` / `_bool` / `_obj` / `_time` (`20260911000002_pricing_engine.sql`) are total, type-safe readers for _any_ `admin_settings` key, and the prefix suggests otherwise. I read `orders.max_items_per_order` and `orders.allow_scheduled` through them rather than writing a fourth and fifth copy of the same eight lines, which I think is right, but the next person will hesitate exactly where I did. Renaming them to `setting__num` and friends, with the old names kept as thin wrappers, would cost one small migration and settle it permanently. Low confidence it is worth doing during this build; recording it so the idea is not lost.

### [ifeoma] `pnpm db:types` is not deterministic

Regenerating produced six changed lines that have nothing to do with my migration: the `Relationships` array for `runners_user_id_fkey` came back with `["wallet_id"]` and `["runner_id"]` in the opposite order. Running it again would probably swap them back. Harmless in itself, but it means a `db:types` diff can never be read as "only what I changed", and on a build where six agents regenerate the same 15,000-line file it will produce merge conflicts that carry no information. `.prettierignore` already exempts the file; one line in the merge protocol saying "on a pure reordering, take either side" would save the supervisor the same puzzle six times.

### [ifeoma] The vendor app needed no change to ignore unpaid orders

Worth everyone knowing before somebody "fixes" it: `vendor_orders_queue` already ends `where o.status <> 'created'` (`20260908000001_vendor_foundation.sql:471`), written long before `created` meant anything. So giving `created` its meaning cost exactly zero lines in the vendor app, and the queue is correct by construction rather than by a filter somebody has to remember to add. Proved both ways under the vendor owner's own JWT in `scripts/qa/place-order.test.sql` (25 and 31).

### [ifeoma] A customer cannot tell "sold out" from "does not exist", and today should not be able to

`menu_items`' select policy exposes only `is_available = true` rows belonging to `status = 'open'` vendors (`20260905000005_vendors.sql:164`). Seam 1 reads the table as a definer, so it _can_ tell the two apart and returns `item_not_available` naming the dish where a client-side query would simply find nothing. CHINAZA -- that means the catalogue cannot render a greyed-out "sold out" item from the browser at all; the row is invisible, not disabled. If the design calls for sold-out items to be shown, that is a change to the policy on `menu_items`, not something to work around in the page.

### [ifeoma] The customer app's checkout fixtures are still there, untouched

`apps/customer-pwa/src/data/` still holds the static cart, checkout, home, category, vendor and search fixtures, and nothing in the customer app calls `place_order` yet -- my slice is the RPC, and Chinaza, Nneka and Ekene own the pages that will replace them. Flagged only so the "fixtures your slice replaced are deleted" box is not ticked prematurely by anybody reading my report: I replaced none of them, because I touched no page.

### [adanna] The errand reimbursement gap — what a correct flow looks like, and what it would cost

**This is the finding the task sent me to write, and it is the thing that has to be answered before errands can honestly be sold.**

The state, measured on the shared database today rather than quoted from the brief:

| | |
| --- | --- |
| Delivered errands carrying an unattributed budget | **7** — E14108, E14119, E14137, E14150, E14161, E14170, E14183 |
| Charged to customers as `subtotal_kobo` | **₦48,500** |
| Spent out of riders' own pockets (`reimbursement_kobo`) | **₦46,756** |
| Change never returned to customers | **₦1,744** |

Every one of those seven passes `order_settlement_check`, and that is the dangerous part. `settle__components` (`supabase/migrations/20260911000001_money_foundation.sql:449`) computes

```sql
v_goods := case when v_o.vendor_id is null then coalesce(v_o.subtotal_kobo, 0) else 0 end;
```

so on an order with no vendor, **whatever sits in `subtotal_kobo` is declared accounted-for**, with no requirement that it reached a wallet, the platform ledger or the debt ledger. Obiora carved that component out deliberately and said why — naming the money beats hiding it, and six orders could never have passed a five-component check. But the effect is that the platform's strongest money check cannot see this particular hole, and will not see it growing.

`runner_confirm_delivery` credits the rider nothing for the goods they bought; `supabase/migrations/20260909000002_runner_delivery.sql:28` says so in a comment. Nothing writes `reimbursement_kobo` either — it arrives from the seed and no code path sets it.

**What I did about it: nothing to those seven, and nothing that adds an eighth.** `order__price` now returns `subtotal_kobo = 0` for an errand, so `goods_budget_kobo` is zero on every errand placed through the new flow and the settlement check is doing real work on them again. Reasoning in `07-LOG.md`.

**What a correct reimbursement flow looks like.** The shape turns on one product decision that is not an engineer's to make, so here is the decision first and the machinery after.

*The decision:* **who keeps the change?** Errand can (simplest, indefensible), the customer can (correct — it is their money), or the rider can as a tip (which is how a lot of informal errand-running already works, and the only version where nobody counts coins). I would return it to the customer and let them tip on top, because "the runner keeps the change" and "the runner decides what the goods cost" are one step apart, and the second is a fraud surface.

*Given that, the flow is four pieces:*

1. **A rider-facing "what I spent" step, with the receipt.** `runner_confirm_delivery` already refuses without a proof-of-delivery photo; the errand version needs an amount and a receipt photo before the same button. That writes `custom_errand_details.reimbursement_kobo`, which today nothing writes. Cap it at `budget_kobo` — the cap the customer authorised is the entire point of the cap — with an over-spend being something the customer approves explicitly, never a silent charge.
2. **A settlement branch that pays it.** `reimbursement_kobo` becomes a `wallet_transactions` row crediting the rider, keyed `errand-reimbursement:<order_id>` so a retry is a no-op, written **inside** `runner_confirm_delivery`'s transaction rather than beside it. This is the piece I was told not to invent, and that was the right call: it is Obiora's function, it maintains the platform's most important invariant, and a second author is how two of them end up disagreeing.
3. **A refund of `budget_kobo - reimbursement_kobo` to the customer**, through the refund path that already exists, keyed `errand-change:<order_id>`.
4. **Then delete `goods_budget` from `settle__components`.** Once the budget is either paid to the rider or returned to the customer, every kobo of an errand lands somewhere real and the sixth component has nothing left to name. That deletion is the actual finish line, and it is how you would know the bug was fixed rather than moved: the check gets **stricter**, not looser.

*And the question underneath all of it:* **who funds the float?** If the budget is charged up front, Errand holds a customer's shopping money between placement and delivery — a float with regulatory weight in Nigeria and a refund obligation on every cancellation. If it is not charged up front, which is what I shipped, the **rider** funds it out of their own pocket and is repaid at the door. Neither is free, and choosing between them is the decision. The seven live orders manage to do both badly: the customer is charged **and** the rider fronts the money.

Confidence: high on the numbers (measured twice, and re-measured on every run of `scripts/qa/custom-errand.test.sql`, assertion 32); high that step 4 is the correct finish line; medium on who keeps the change, because that is a product call and not mine.

### [adanna] The errand photo and voice note go into a hole, so I did not build the upload

`custom_errand_details` has carried `photo_urls text[]` and `voice_note_url` since the first schema (`supabase/migrations/20260905000007_orders.sql:138`), and `place_order` already reads both out of `_payload -> 'errand'` and writes them (`supabase/migrations/20260912000001_order_creation.sql:1080`). The mock errand page rendered an "Add photo" and a "Voice note" button. So it looks like a small wiring job.

It is not, and the reason is at the other end: **nothing on this platform displays either field.** Grep `photo_urls` and `voice_note_url` across every app and every migration and the only hits are the column definitions and that one insert. `runner_order_brief` (`supabase/migrations/20260909000001_runner_foundation.sql:391`) left-joins `custom_errand_details` and takes `ce.description` as the items summary — and nothing else from the row. The rider never sees the photo. Admin never sees it. Nobody does.

A photo is the single clearest way to specify an errand — this brand, this size — so it is worth building. But shipping the upload alone takes the customer's clearest instruction and puts it where no human will ever look, which is worse than not offering it. I removed the two buttons rather than ship them dead.

What it actually needs, in order: a private `errand-media` bucket modelled on `runner-media` (`supabase/migrations/20260909000002_runner_delivery.sql:51`); an insert policy keyed on the customer's own folder; **a read policy for the assigned rider**, which is the hard one — the upload happens before the order exists, so the path cannot be keyed by order id and the policy has to resolve through `custom_errand_details.photo_urls` containing the object name and the caller being that order's runner; and a surface in the runner app that actually shows them on the trip card. Two of those four live in the runner app, which is nobody's slice in this build.

Confidence: high that it is currently a hole; high that those are the four pieces.

### [adanna] `quote_order_pricing` has no shared delivery-fee helper, so errands restate eight lines of it

`quote_errand_pricing` calls every one of Nkiru's `pricing__*` helpers — night, surge, rain, market-day, `pricing__runner_fee_kobo` and the settings readers — so an operator who moves a multiplier moves it for errands too. But the arithmetic those multipliers are applied *to* is inline in `quote_order_pricing` (`supabase/migrations/20260911000002_pricing_engine.sql:424-452`) and exported nowhere, so my function restates it: base, `round(km × per_km)`, the single rounding, and the min/max clamp.

Eight lines, duplicated, in the one part of the platform where two answers to one question is expensive. Extracting `pricing__delivery_fee_kobo(_distance_m int, _village_id uuid, _at timestamptz)` from the middle of `quote_order_pricing` and calling it from both would settle it permanently, and it is a pure refactor — same inputs, same single rounding, same clamp. I did not do it: `quote_order_pricing` is Nkiru's, it is applied, it is the one place a price is computed, and refactoring it from inside an errand migration is exactly the kind of change that looks safe and is not. My test asserts the two formulas agree today (`scripts/qa/custom-errand.test.sql`, assertion 11), which catches the drift but does not prevent it.

NKIRU / supervisor: worth doing before anyone writes a third quote function. Confidence: high that the duplication is real, high that the extraction is safe, low that it is urgent.

### [adanna] `diaspora-hero.tsx` links to an errand page that cannot place a diaspora order

`apps/customer-pwa/src/components/diaspora-hero.tsx:7` links to `/errand/new?mode=diaspora`. There is no `mode` parameter on my page and there could not usefully be one: `place_order` refuses anything but `vendor_order` and `custom_errand` with `unknown_order_type`, and `order__prepare`'s own hint says it — "A diaspora order is not placed through this RPC." `diaspora_orders` needs a payer, a payer currency, an FX snapshot and a recipient OTP, none of which this RPC or this form knows anything about.

So the hero is a door to a room that was never built, and after my change it is a door to a room built for somebody else. CHINAZA owns the home page: either point it somewhere honest or drop it until diaspora has a slice of its own. I left the file alone — not mine, not this slice. Confidence: high.

### [adanna] Seeded demo customers have no way to sign in to the customer app

The seed gives every rider and every vendor owner a QA email + password and writes them to `.qa/runner-credentials.json` / `.qa/vendor-credentials.json` (`scripts/seed-demo.mjs:578` and `:588`). **Customers get `{ phone, phone_confirm: true }` and nothing else** (`scripts/seed-demo.mjs:575`), and phone OTP is disabled on this hosted project — so there is no way for any agent to open the customer app as a signed-in customer. That is every UI slice in this build.

I needed one for screenshots, so `scripts/qa/customer-login.mjs` sets a throwaway password on a seeded customer's existing phone identity through the admin API and does a phone+password grant, encoding the session the way `runner-login.mjs` does. It adds no identity, writes no email and touches no business data — but it is a workaround, not the fix.

The fix is one line in the seed: give demo customers the same QA email + password everyone else gets and write `.qa/customer-credentials.json`. Otherwise Chinaza, Nneka, Ekene and Somto each discover this and each write their own version. Raised in `05-REQUESTS.md`. Confidence: high.

### [adanna] `order__price_check` already knew about errands before an errand could exist — leave that branch alone

Worth everyone knowing, because it looks like a hole and is not. `order__price_check` (`supabase/migrations/20260912000001_order_creation.sql:637`) guards the items-sum comparison with `if v_o.type = 'vendor_order'`, so zero `order_items` rows summing to zero against a non-zero `subtotal_kobo` is not a mismatch on an errand. Ifeoma wrote that for a charge-up-front errand, where `subtotal_kobo` would have held the budget.

I ship `subtotal_kobo = 0`, so the branch is not load-bearing for anything the new flow places — sum and subtotal are both zero and it would balance either way. **But leave it in.** The seven historical errands all carry `subtotal_kobo = budget_kobo` with no items, and `admin_order_price_check` would report every one of them as a mismatch the moment somebody "tidied" the condition away. Proved both ways in `scripts/qa/custom-errand.test.sql`, assertions 21 and 34. Confidence: high.

### [adanna] `orders.pickup_location` is null on every errand, and dispatch may care

`place_order` writes `pickup_location = v_vendor.location`, which is null when there is no vendor — correct, and unchanged by me. But dispatch and the runner surfaces read `orders.pickup_location`, and an errand now has a *notional* pickup that the quote resolved and recorded: `breakdown.pickup_market_id` and `breakdown.pickup_source` on the priced result, the market the delivery fee was measured from.

I deliberately did not write it to the column. `pickup_location` means "where the goods are waiting for the rider", and on an errand nothing is waiting anywhere — the rider chooses where to buy. Putting a market there would make dispatch's distance arithmetic look right while sending the rider somewhere nobody asked them to go. But the consequence is worth naming: any dispatch or ETA calculation that assumes `pickup_location is not null` sees nothing for an errand. That was already true of the seven existing ones, so it is not a regression — but somebody who owns dispatch should confirm an errand still offers correctly before errands are sold. Confidence: medium — I read the column's writers, not every one of its readers.
