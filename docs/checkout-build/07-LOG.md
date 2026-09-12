# Checkout build — decision log

Append-only. Sign every entry `-- <name>, <date>`. Decisions worth remembering and the reasoning, not a diary.

---

### Why the client never sends a price

`place_order` takes a cart and prices it server-side through `quote_order_pricing`. Any payload carrying a `*_kobo` other than `tip_kobo` is rejected. A checkout that accepts a client total lets a customer set what they pay, and no amount of UI validation closes that.
-- supervisor, 2026-09-12

### Why `created` finally has a use

`order_status` has carried `created` since the first schema with nothing using it. It now means "placed but not paid for", and it is invisible to the vendor queue. An order must never reach a vendor before its money is real.
-- supervisor, 2026-09-12

### Where `vendor_pending` is written, and where it is not

`place_order` owns exactly one status transition: `created -> vendor_pending`, taken only when `order__take_payment` answers `settled`, inside the same transaction as the insert. The transition that fires when Paystack later confirms a redirect payment is Ekene's alone, written from the webhook, and I have deliberately left no hook, trigger or shared helper for it. Two writers of one transition is how two of them end up disagreeing, and a status a vendor acts on is not a good place to find that out. Answers the supervisor's open request in `05-REQUESTS.md`.
-- Ifeoma, 2026-09-12

### Why there is no `orders.min_basket_kobo`

The contract lists the key with the default "reuse existing `pricing.min_order_kobo`". So I reused it and created no key. `pricing.min_order_kobo` is already a per-category object that `quote_order_pricing` reads and reports as `meets_minimum`, and `vendors.min_order_kobo` is the vendor's own floor beside it. A third key holding the same policy would be a third answer to one question, and the three would drift the first time an operator edited one of them. Seam 1 enforces the vendor's own floor (local knowledge, no dropoff needed, so the error comes early); seam 2 enforces the quote's `meets_minimum`, which is the stricter of vendor and category. Both raise `below_minimum_basket`.
-- Ifeoma, 2026-09-12

### The idempotency key lives on `orders`, not in a side table

The platform's existing pattern for "never twice" is a unique `idempotency_key` column on the row itself -- `wallet_transactions`, `platform_ledger`, `runner_debt_ledger` all do it. An order follows the pattern, so the key is visible to anyone auditing the order instead of hidden in a table they have to know exists. Uniqueness is `(customer_id, idempotency_key)` and not global, because two customers may genuinely generate the same client-side key and the contract scopes replay to the same key _and_ the same customer.

Two mechanisms, not one. A `pg_advisory_xact_lock` on `(customer, key)` at the top of `place_order` makes the second of two simultaneous taps wait for the first and take the replay path; the partial unique index underneath is the structural guarantee that survives a bug in the first. Without the lock the second tap would race past the existence check and die on a 23505 the customer has no use for.
-- Ifeoma, 2026-09-12

### Seam 2 returns a total that excludes the tip, and `place_order` does not trust it

`order__price` returns `total_kobo = subtotal + delivery + service`. `place_order` adds the tip itself. That split matters because seam 2 is the one part of this path somebody else replaces -- Adanna, for custom errands -- and a replacement that folded the tip into its own total would overcharge every tipping customer silently. So `place_order` recomputes the sum and raises `price_mismatch` naming both figures when seam 2's total disagrees. Cross-checking a seam you own is paranoia; cross-checking a seam somebody else will rewrite is the whole reason the seam is safe to hand over.
-- Ifeoma, 2026-09-12

### Why `customer_price_cart` exists, though nobody asked for it

Without it the checkout page has exactly one way to show a total: add the menu prices up in TypeScript. That is the client-side pricing this slice exists to end, and it would put a number in front of the customer that nothing guarantees `place_order` will agree with. `customer_price_cart` runs the identical path (`order__prepare`), writes nothing, and returns the same figures -- so "the order that reaches the vendor is the order the customer saw" holds by construction rather than by two implementations happening to agree. It also raises the same errors, which means a cart that cannot be placed cannot be shown a total either.
-- Ifeoma, 2026-09-12

### `place_order` writes `custom_errand_details` itself, rather than behind a fourth seam

The contract gives Adanna one thing to replace: the body of `order__price`. If `place_order` did not write the errand's detail row, she would have to edit `place_order` to write it -- and the rule that only one person edits that function is what makes the whole seam arrangement safe. The shape was not a judgement call: `custom_errand_details` has existed since the first schema with fixed columns, so `place_order` reads `_payload -> 'errand'` into them and Adanna owns the pricing and nothing else.
-- Ifeoma, 2026-09-12

### A saved address is resolved through `to_regclass`, not a foreign key

The contract's dropoff block accepts `address_id`, but `customer_addresses` lands in `20260912000003` and mine is `20260912000001` -- I must not depend on anything above my number. So `order__resolve_dropoff` checks `to_regclass('public.customer_addresses')` and reads it with dynamic SQL when it is there, raising `addresses_not_available` and naming Nneka's migration when it is not. No dependency, no broken push, and the branch starts working the moment she lands without a line changing in my file. The address is matched on `customer_id = _customer_id` as well as its own id, so one customer cannot deliver to another's saved address by guessing a uuid.
-- Ifeoma, 2026-09-12

### The item cap counts units, not lines

`orders.max_items_per_order` is enforced as `sum(qty)`. Forty lines of one is a shopping list; one line of forty is the abuse the cap is for, and a lines-only reading would let it through. Said out loud in the setting's own description so an operator editing it knows which number they are setting.
-- Ifeoma, 2026-09-12
