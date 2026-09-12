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

### Why a cart line may name an inventory item, and why that was missed

The frozen contract's cart carried only `menu_item_id`, and that left five of the nine open vendors -- every grocery, the pharmacy and the household vendor -- with no way to be ordered from at all. The evidence that this was an oversight rather than a scope decision is in the data: `order_items` has checked `source_type in ('menu_item','inventory_item','custom')` since the first schema, and the seeded database already held **429 inventory order lines against 375 menu ones**. More of this platform's order history is groceries than is food. The front door was the only part that disagreed. A line now names one id or the other, never both and never neither, and one order may mix them where a vendor stocks both.
-- Ifeoma, 2026-09-12

### Why `20260912000007` validates stock and does not decrement it

Four reasons, and they compound.

There is nowhere to give stock back. Nothing in this platform expires a `created` order -- no job, no cron, no timeout -- so an abandoned Paystack redirect would hold its stock permanently. No cancellation path restores inventory either: `vendor_order_decision`, the admin cancel and the customer cancel all end an order without touching it, and `inventory_event_type`'s `return` value is written by nothing.

A decrement with no release is worse than none. The `inventory_items_availability` trigger flips `is_available` to false the moment stock hits zero, so a handful of abandoned checkouts would remove a well-stocked item from the catalogue for every other customer until the vendor noticed and restocked by hand. That phantom stock-out is a bigger problem than the one decrementing would solve.

Every correct place to record the sale belongs to somebody else -- the vendor accepting and packing, or the rider delivering -- and both are outside this build.

And nothing here has ever decremented stock for an order: all 429 existing inventory order lines were written without one, and there are zero `sale` events. Making `place_order` the single exception would leave the catalogue disagreeing with itself depending on which path wrote the order.

So seam 1 refuses a line that asks for more than is on the shelf, counted cumulatively across the whole cart, and leaves the number alone. The race between two customers buying the last unit is answered the way the platform already answers it: the vendor has five minutes, is looking at their own shelf, and declining refunds in full. Test 5 asserts the non-decrement so that changing this decision fails a test rather than passing quietly.
-- Ifeoma, 2026-09-12

### An applied migration that is not on `main` stops everybody, and it happened

`20260912000003` reached the shared database while its file stayed on `checkout/nneka`, and every other agent's `db push` began refusing with `LegacyDbPushMissingLocalError`. The rule that would have prevented it is already written on the board in bold, which is the interesting part: it was known, stated, and still did not hold. Worth remembering that the CLI's own suggested remedy -- `migration repair --status reverted` -- is the most damaging thing available at that moment, because it records an applied migration as reverted while its tables still exist. The fix is always a merge, never a repair.
-- Ifeoma, 2026-09-12

### Why `place_order` does not enforce opening hours

Chinaza found that `vendors.opens_at`/`closes_at` and `hours.platform_open`/`platform_close` are declared on every vendor, editable in two consoles, shown to the vendor, and compared to `now()` by nothing -- and asked whether checkout should start enforcing them. The answer is no, and `vendors.status` stays the only rule.

The platform already answers "it is late", and the answer is not refusal: `pricing.night_multiplier` applies from 22:00 to 06:00 and is enforced today inside `quote_order_pricing`. The first real order placed through this RPC was priced at 03:17 Lagos with the multiplier on it. Charging more for night _and_ refusing night orders is one question answered twice, which is precisely the drift worth avoiding.

A pharmacy settles it. Chidera Pharmacy is one of the five vendors `20260912000007` made orderable, and 03:00 is when somebody needs one. A platform-hours rule would refuse that order on behalf of a vendor who deliberately left their stall open.

And a rule the vendor cannot see is the wrong kind of rule. `vendor_set_open` is a switch the vendor throws and sees on their own screen. If hours are ever to be enforced, the right place is a scheduled job flipping `status` -- then the vendor's screen, the customer's screen and checkout all tell the same story, which they cannot do if checkout carries a second private rule.
-- Ifeoma, 2026-09-12

### Why the push-queue rule is now a script rather than a louder sentence

"A migration applied to the database must also be on `main`" was written in bold on two build boards and failed four times anyway -- twice in the money build, twice here, once within an hour of being restated. At that point the honest reading is that the rule is fine and the enforcement is missing, so `scripts/qa/prepush-migration-guard.mjs` enforces it: it refuses when an applied version has no local file (you are blocked) or has one that is not on `main` (everyone else is, or is about to be).

Two decisions inside it worth keeping. It **fails closed** -- if it cannot read the remote state it exits 2 and says it did not check, because a guard that returns green when it is broken launders "I did not check" into "I checked and it is fine", and that is worse than having no guard. And it **names the trap it must never recommend**: the CLI suggests `migration repair --status reverted` at exactly the moment that looks sensible, the suggestion grows an argument each time another agent pushes, and it records an applied migration as reverted while its tables still exist. The self-test asserts the guard's failure text says the fix is a merge.

The self-test plants three healthy cases as well as the failures, because a guard hard-wired to fail passes every "it catches the bug" test and no others. It replays the real incident: green the moment before, red naming `000003`, red naming both, green again after the two merges.
-- Ifeoma, 2026-09-12

### `village_id` is derived from the point, and the client's value is thrown away

The contract has the client send `dropoff.village_id`, and `customer_add_address` accepts a
`village_id` key too. It ignores it. `pricing.surge_zones` is keyed by village name or id, and
`quote_order_pricing` trusts an explicit `_village_id` over its own boundary and
nearest-village lookups -- so a client that names its own village is a client that names its
own surge multiplier. `address__village()` resolves it from `location` instead, in the same
order the pricing engine would (boundary, then nearest active village within the service
radius), so the answer is identical for an honest caller and unforgeable for a dishonest one.
The picker anchors the pin on the village the customer chose, so deriving it back from that
pin gives the same village without the hole. Documented on the column itself, because the
next person to read the table will wonder why the column exists if nothing writes to it from
the payload. The equivalent hole is still open on `place_order`'s ad-hoc dropoff path --
written up in `06-FINDINGS.md` rather than fixed, because that function is Ifeoma's.
-- Nneka, 2026-09-12

### The service area is 10 km because that is the number already in the codebase

`address__point()` refuses a point more than 10 km from any active village. I did not want a
number I had chosen: 10,000 m is the radius `quote_order_pricing` already uses to decide
which village a dropoff belongs to (`20260911000002:415`). Past it the pricing engine cannot
name a surge zone and dispatch -- whose widest ring is `dispatch.radius_expansion_km` = 8 km
-- has no runner to offer the job to. So the check is not a policy I invented; it is the
boundary the rest of the platform already behaves as if it has. It also catches the two
failures that actually happen: `0,0` from a dropped form field, and lng/lat swapped, which
for Umunnachi's coordinates (6.90, 6.18) lands about 100 km away.
-- Nneka, 2026-09-12

### The advisory lock is not what enforces one default -- the index is

Both are there and it is worth being clear about which does what. The partial unique index
`(customer_id) where is_default` is the enforcement: it holds against any writer, including
one that forgets to take the lock, and the access probe proves it by writing a second default
around the RPC as a superuser and watching the database refuse. The per-customer advisory
lock exists only so that two honest concurrent requests queue instead of one of them meeting
a 23505 the customer did not deserve -- a first-time customer adding an address from two tabs
would otherwise have both requests read "no default yet" and both write one. Application code
alone cannot do the job; the index alone does the job but with a bad error message. Keyed on
the first 32 bits of the customer's uuid, so a collision between two customers costs a moment
of queueing and no correctness claim rests on it.
-- Nneka, 2026-09-12

### The cart holds no price, which is why there is nowhere for a stale one to live

The obvious cart stores what the customer saw: name, price, quantity. Then a cart left open
overnight while the vendor raises a price is a cart that can buy at yesterday's number, and
you are relying on a revalidation step that somebody has to remember to write. Storing only
`{ menuItemId, qty, note }` removes the failure mode rather than guarding it -- there is no
stale price because there is nowhere to keep one. Names and prices are read from `menu_items`
on every render, and every total comes from `customer_price_cart`. The cost is that the cart
page cannot render offline, which for a page whose entire purpose is to start a transaction
is the right trade.
-- Nneka, 2026-09-12

### No address means no total, not a plausible one

`customer_price_cart` prices a delivery, so it needs a dropoff, and the cart page is reachable
long before a customer has saved an address. The tempting answer is what the fixture did: a
hardcoded service fee and the vendor's flat delivery rate, which renders beautifully. It is
the worst available behaviour. The customer learns a number on the cart page, meets a
different one at checkout, and from then on believes neither. So with no address the cart
shows the items and asks for one, with the drawer right there, and shows no total at all.
Adanna, the custom errand flow has the same shape and the same temptation.
-- Nneka, 2026-09-12

### The village chips start unselected on purpose

They were pre-selected to the first village, which is alphabetical, which is Mgbuke -- and
the button immediately below them reads "use the centre of Mgbuke". One careless tap and the
address is pinned in a village the customer has never been to, and because the point is what
dispatch measures against, that produces a real delivery fee for a place no rider can find.
An address saved without a usable point is worse than no address at all, and a point that
looks deliberate but is not is the worst kind. An unanswered question is safer than a wrong
answer that looks answered.
-- Nneka, 2026-09-12

### `revoke ... from anon, authenticated` is not enough, and the probe is how I know

First run of the access probe, case 11 failed: a signed-in customer could execute
`customer__resolve`, `address__row` and `address__point` directly. Postgres grants EXECUTE on
every new function to `PUBLIC`, and `authenticated` inherits it, so revoking from the two role
names leaves the default grant standing. Every other slice on this platform already writes
`from public, anon, authenticated`; I had not. Nothing but a role-switch probe could have
found it -- `supabase db query --linked` connects as a superuser, where every revoke is a
no-op. Cases 22/22b/22c now assert the same property straight off the catalogue with
`has_function_privilege`, which takes an explicit role and so stays correct even from that
superuser connection.
-- Nneka, 2026-09-12

### Why the village is derived twice, in two different functions

`order__resolve_dropoff` derives it and `order__price` derives it again from the same point. That looks like duplication and is deliberate. Seam 2 is the one function in this path that somebody else replaces -- Adanna, for custom errands -- and a seam that took the village from the payload it was handed would reopen the hole through the side door, with `place_order` unchanged and every test still green. Deriving inside the seam means the property survives whoever rewrites it. The cost is one extra `address__village` call per order; the thing it buys is that the guarantee is not a convention anybody has to remember.

I used Nneka's `address__village` rather than writing a second resolver for the same reason a second minimum-basket key was refused earlier in this build: two functions answering "which village is this point in" will eventually disagree, and when they do an address and the order placed against it will disagree about where the customer lives.

And the client's `village_id` is ignored rather than rejected. Rejecting it would break whatever apps already send it for display purposes, for no security gain -- the value is simply not an input any more. It is recorded as `village_claimed` with a `village_overridden` flag, so a probe leaves a trail rather than a silent discount.
-- Ifeoma, 2026-09-12

### A client that can choose an input to the price has chosen the price

Worth stating as a rule rather than an anecdote, because `20260912000001` got the output side exactly right and the input side exactly wrong in the same function. That migration walks the entire payload recursively to refuse any `*_kobo`, on the reasoning that ignoring an unknown key is safe today and becomes a silent acceptance the moment somebody adds a field that reads it. Then it took `dropoff.village_id` from that same payload and handed it to the surge multiplier.

The rule that generalises: enumerate every client-supplied value that reaches a pricing function, not just the ones that look like money. For this RPC that is the cart (server-priced), the tip (allowed, and the customer's to choose), the vendor (the customer's to choose, and the pickup point comes from the vendor's stored location), the dropoff point (the customer's to choose, now bounded to the service area) and the village (derived). The one that remains open is the pair of point and address text, which are independent and cannot be reconciled without geocoding -- 06-FINDINGS.
-- Ifeoma, 2026-09-12

### A budget is an authorisation ceiling, not a price
`errand.budget_kobo` is the one client-supplied `*_kobo` the payload accepts, because nothing on the server can know what a stranger's yam costs. That does not weaken the no-client-prices rule: the rule exists so a customer cannot set **what they pay**, and every figure they actually pay — delivery, service fee — is still priced server-side. A budget is what a rider is authorised to spend on their behalf.

It is bounded by `errands.max_budget_kobo` anyway, because an unbounded client-supplied kobo value that later becomes a charge is a hole whatever it is called today. And it stays an authorisation, not a charge, until the errand reimbursement flow exists — six delivered errands already charge a budget and credit nobody.
-- supervisor, 2026-09-12

### Where the second `vendor_pending` transition lives, and why there is no hook

Ifeoma owns `created -> vendor_pending` inside `place_order`, taken only when
seam 3 answers `settled`. **I own the one that fires when Paystack confirms**,
and it is written in `payments_apply_paystack` and nowhere else. She
deliberately left no trigger, hook or shared helper for it, and I have not added
one: two writers of one status is how two of them end up disagreeing, and a
status a vendor acts on is a bad place to find that out. Mine is guarded on
`status = 'created'`, notifies the vendor owner through `vendor__notify` exactly
as hers does, and audits `order.payment_settled`. An order that has already
moved, or been cancelled while the customer was at Paystack, is left where it is
and the capture is recorded against the intent instead.
-- Ekene, 2026-09-12

### `order.payment_failed` is written from the webhook, because it cannot be written from the transaction

Ifeoma's finding is right and the contract cannot be satisfied as literally
written. Contract section 2 says a failed payment leaves no order row; section 5
lists `order.payment_failed` among the audit actions. `place_order` raises on a
`failed` seam-3 result, and the raise discards the audit row along with the
order, so there is no transaction in which both can be true.

So seam 3 **never returns `failed`.** Everything that can go wrong at that point
is a refusal *before* any money moves — a short balance, a method switched off —
and a refusal is better expressed as a raise with a name the customer can act on
(`insufficient_wallet_balance`, naming the shortfall in kobo) than as a generic
`payment_failed`. A real payment failure can only happen later, to an intent
that already exists, and that is where it is recorded: `payments_apply_paystack`
writes `order.payment_failed` when Paystack reports anything but success,
against an order that survives at `created`. The order is kept deliberately — it
is unpaid and invisible to the vendor, which is exactly what `created` is for,
and making somebody rebuild a cart to retry a card is a punishment for
Paystack's problem.
-- Ekene, 2026-09-12

### Why `on conflict do nothing` is forbidden on `wallet_transactions`

`apply_wallet_transaction` (20260907000001:237) is a **BEFORE** trigger: it
moves `wallets.balance_kobo` and only then does the row reach the unique index.
`on conflict (idempotency_key) do nothing` therefore discards the row and keeps
the balance movement — a silent double debit with nothing to show for it. Emeka
found this on the debt ledger during the money build (20260911000005:44) and it
is exactly as true here. Every wallet write in my slice pre-checks its key
*under the wallet's own row lock*, which is the same lock the trigger takes, so
two concurrent movements on one wallet serialise before the existence check
rather than after it. Check the key before taking the lock and two webhook
deliveries a millisecond apart both find nothing and both credit.
-- Ekene, 2026-09-12

### The wallet row's idempotency key contains the client's key but is not it

Ifeoma asked for `_idem` verbatim. `wallet_transactions.idempotency_key` is
**globally** unique, while the client's key is unique only per customer
(`orders_customer_idempotency_uidx` scopes it that way on purpose). Two
customers both sending `checkout-1` would collide on the second one's payment,
and a collision on a money row is not a small bug. The key is therefore
`order-payment:<order_id>:<_idem>`: it contains her key verbatim, the order id
makes it global, and anyone auditing the row can still read the client attempt
straight out of it.
-- Ekene, 2026-09-12

### A wallet payment writes a `payment_intents` row, and that is not tidiness

`admin_cancel_order` decides whether an order was paid for partly by looking for
a `payment_intents` row in `('captured','settled','partially_refunded',
'authorized')` (20260907000002:159). An order paid from a wallet with no intent
row would be refundable as though no money had ever moved. So wallet payments
write one, with `provider = 'internal'` and `status = 'settled'`.

Cash is the mirror image and matters just as much: the customer has paid nothing
when a cash order is placed, so its intent is `provider = 'cash'`,
`status = 'pending'`, deliberately **outside** that "was paid" set. A cash order
cancelled before delivery must refund nothing, because nothing was taken.

This was proved by accident and better than I could have arranged it. My first
live wallet order, E14486, was auto-declined by the vendor accept timeout while
I was taking screenshots. The existing refund path found the settled intent,
credited the full 806,546 kobo back to the customer and marked the intent
`refunded` — machinery nobody in this build touched, working because the row it
looks for was there.
-- Ekene, 2026-09-12

### The database cannot call Paystack, so the edge function does

A Paystack `authorization_url` needs an HTTP POST to `/transaction/initialize`.
`pg_net` is asynchronous, so no response comes back inside the transaction, and
the `http` extension would put the Paystack secret key in the database, which
non-negotiable 1 forbids outright. So the database mints the intent and the
reference and `payments-checkout` makes the one call, attaching the url through
`pay__attach_checkout_url` — write-once, because two live checkout urls for one
order is a way to be paid twice.

`place_order` called directly therefore answers `redirect` with a **null** url
and a real reference. That is honest rather than broken: the reference exists,
the intent exists, and anyone holding it can finish the payment. The customer
app always goes through `payments-checkout`, which fills the url in.
-- Ekene, 2026-09-12

### Two new Paystack functions, and deliberately not a second webhook

`billing-checkout` and `billing-verify` are hard-wired to `subscription_plans`
and `subscription_payments`; bolting customer orders onto them would make one
function doing two unrelated jobs that share nothing but an HTTP call. So
`payments-checkout` and `payments-verify` are new, mirroring their names.

What is **not** duplicated is `paystack-webhook`. One signed endpoint, one
signature secret, one url in the Paystack dashboard — a second webhook is a
second implementation of "do not apply this twice", which is one more than is
safe. It now routes customer payments on `metadata.kind`, with the `ord_`/`tup_`
reference prefix as a fallback because Paystack does not echo metadata on every
event type and only `pay__reference` ever mints those prefixes.

Edge functions do **not** ship with `db push`. All three were deployed, and so
were `bank-resolve`, `billing-checkout`, `billing-verify` and `dispatch-order`,
because I added `userClient` to `_shared/auth.ts` and a shared module is baked
into each bundle at deploy time. The change is purely additive and their
behaviour is identical — but "the deployed function is not the code in the repo"
has already cost this project a live error the platform owner saw on their own
screen, and leaving four bundles a commit behind to save four minutes is how
that happens again.
-- Ekene, 2026-09-12

### A replayed FAILURE has to be a no-op too, not just a replayed capture

I shipped `20260912000004` believing the replay guard was complete. It was not.
The capture path short-circuited correctly, so no customer was ever at risk of a
second charge — but a *failed* intent had no such guard, and Paystack retries a
`charge.failed` exactly as it retries a `charge.success`, while
`payments-verify` replays the reference every time the customer reloads the
return page. I found it in my own slice on the live database: verifying one
abandoned reference six times wrote six identical `order.payment_failed` audit
rows and eighteen payment events for order E14493.

Nobody lost money. The damage is to the people who read these tables: six
identical failure rows look like six failed attempts, which is exactly the
signal a support or fraud question turns on when a customer disputes a charge.
`20260912000009` moves the `webhook_received` event after the terminal-state
checks and short-circuits a non-success against an intent that is already
`failed`. A success arriving on a failed intent is still processed — Paystack
does not reuse a reference, but if money genuinely arrives the right answer is
to take it, not to refuse it because of an earlier abandonment.

The lesson worth keeping: "idempotent" was tested on the happy path and assumed
on the sad one. Assertion 28 now counts `payment_events` as well, so "changed
nothing" means nothing.
-- Ekene, 2026-09-12

### Checkout shows `customer_price_cart`'s numbers and adds nothing up itself

Every figure on the checkout summary comes from Ifeoma's `customer_price_cart` —
the identical path `place_order` is about to run, writing nothing. "The order
that reaches the vendor is the order the customer saw" then holds because it is
literally the same call, not because two implementations happen to agree. It
also means a cart that cannot be placed cannot be shown a total:
`vendor_not_open`, `item_not_available` and `below_minimum_basket` surface on
the summary rather than at the Pay button. Visible in the evidence — Ifeoma's
`order_village_from_point` landed mid-slice and the same cart re-priced from
12,478 naira to 12,200 with not a line of page code changing.
-- Ekene, 2026-09-12
### An errand's budget is not charged up front, and `orders.subtotal_kobo` is zero

The task named three options — charge the budget up front, hold it, or settle it on delivery — and told me not to invent a settlement path for errands. Those two constraints together leave exactly one buildable answer, and it is worth writing down why the other two are not it.

**Charging up front is the bug, rebuilt.** `settle__components` computes `goods_budget := orders.subtotal_kobo` for any order with no vendor. So whatever I write into `subtotal_kobo` on an errand is *automatically* declared accounted-for by `order_settlement_check`, and the check goes green whether or not a single kobo of it ever reaches anybody. That is not a check I would be passing, it is a check I would be evading. Seven delivered errands already sit in that state — ₦48,500 of shopping budget charged to customers, ₦46,756 spent out of riders' own pockets and never reimbursed, ₦1,744 of change never returned. Setting `subtotal_kobo = budget_kobo` on every new errand adds to that pile at the rate customers place them, and it does it behind a green tick.

**Holding it needs a primitive that does not exist.** There is no authorise-and-capture anywhere in the payment path: `payment_intents` records an intent, seam 3 is still Ekene's stub, and a wallet hold would need a reserved-balance column, a release path and a reconciliation at delivery. Every one of those is the settlement path I was told not to invent.

**Settling it on delivery needs the same missing machinery** — something that charges the true spend once it is known, credits the rider and returns the change. That is the decision the platform owner has pending. It is written up in `06-FINDINGS.md` with the flow I would build.

So: **at placement the platform charges only what it can correctly distribute.** `order__price` returns `subtotal_kobo = 0` for an errand; the customer pays the delivery fee and the flat errand service fee (plus any tip), and every kobo of that lands somewhere real at delivery — the rider's wallet, the platform ledger, or the tip. `custom_errand_details.budget_kobo` is recorded as what it actually is: **a spending cap the rider must not exceed**, not a price the customer has paid. The goods money changes hands between customer and rider, off the ledger, until the reimbursement decision is made.

The arithmetic falls out clean in both directions, which is how I know it is the right shape rather than a convenient one:

- `order__price_check`: `0 + delivery + service + tip = total`. Balances, and there are no `order_items` to reconcile against — Ifeoma already skips that branch for errands.
- `order_settlement_check`: `goods_budget` is `subtotal_kobo`, which is now zero, so the sixth component is **zero on every errand this flow places**. `total = runner_net + tip + platform_take`, exactly as it does for a vendor order. A new errand is the first errand on this platform that balances because its money went somewhere, not because a component was carved out to name money that went nowhere.

The UI says this in plain words rather than burying it: "You pay now" is the fee, and a separate line says the customer pays the runner for the goods on delivery, up to the cap they set. The old mock said "Budget + ₦500 service fee. Runner keeps any change on approval." — which described the charge-up-front model and the unreturned change in one sentence. It is gone.

The honest cost of this choice, stated so nobody discovers it: **the rider fronts the goods money and is repaid at the door.** That is a real risk to a rider and it is a reason to answer the reimbursement question rather than a reason to ship the broken alternative. Charging the customer up front does not remove that risk either — today it moves the loss onto the rider *and* keeps the customer's money.
-- Adanna, 2026-09-12

### The errand delivery fee is Nkiru's formula, measured from a market

`quote_order_pricing` raises `vendor_required` because an errand has no vendor and therefore no pickup point, and Nkiru refused to guess a price rather than invent one. She is right that it needs a second function; her open request in `docs/money-build/07-REQUESTS.md` even names it `quote_errand_pricing`. I have shipped that name.

The pickup an errand does not have is resolved server-side, never from the client: the nearest active **market** to the dropoff, falling back to the dropoff's village centre, falling back to the dropoff itself (distance zero, so the fee is the base fee). A market is the right proxy because a Zipu m errand is overwhelmingly "buy this from the market and bring it", and because it is a point the platform already stores and the client cannot influence. A client-supplied pickup would be a client-supplied distance, which is the thing `quote_order_pricing`'s comment exists to forbid.

Everything after the distance is Nkiru's, through her own helpers: base + round(km × per_km), times night × surge × rain × market-day, rounded once, clamped to `[pricing.min_delivery_fee_kobo, pricing.max_delivery_fee_kobo]`, and `pricing__runner_fee_kobo` for the rider's share. The service fee is the flat `pricing.custom_errand_service_fee_kobo` that has been in `admin_settings` since the first schema — a percentage of a subtotal is meaningless when the subtotal is zero, and the setting's own description already says "Flat ₦500 on Zipu m".

One thing I restated rather than shared, and it is a drift risk I want on the record: the base + per-km + clamp arithmetic is written out inside `quote_errand_pricing` because `quote_order_pricing` keeps it inline and exports no `pricing__delivery_fee_kobo(distance, village, at)` helper. Every multiplier, every setting and the runner's share are shared calls; only those eight lines are duplicated. Extracting them would give one formula for both and is written up in `06-FINDINGS.md` — it is Nkiru's function and not mine to refactor.
-- Adanna, 2026-09-12


### A post-delivery tip moves three things or it moves none

`runner_confirm_delivery` credits the rider `orders.tip_kobo` at delivery, and
`settle__components` then counts that wallet row against `orders.total_kobo`.
So a tip added afterwards that wrote only a `tips` row and a wallet credit would
make `order_settlement_check` raise `settlement_imbalance` on an order that was
correct a minute earlier — the slice would have broken the invariant it was
told not to break, and the first anyone would have heard of it is a
reconciliation run.

`customer_tip_order` therefore moves the rider's wallet, `orders.tip_kobo` and
`orders.total_kobo` by the same amount in one transaction, debits the customer's
wallet for it, and calls `order__price_check` and `order_settlement_check` last,
inside the transaction, unwrapped. Both invariants then hold by construction
rather than by luck. Proved on a real ₦100 tip through the real UI: E14351 went
787,000 → 797,000 kobo total with `accounted_kobo` following it exactly, and a
second attempt was refused rather than charged.

The alternative — leaving `orders.total_kobo` alone and accepting a drift — was
never open. The invariant is that every kobo the customer was charged lands
somewhere; a tip the customer paid that the order does not admit to is exactly
the hole it exists to catch.
-- Somto, 2026-09-12

### 100% of a tip reaching the rider is three structural facts, not a promise

The screen says it, so it has to be true by construction rather than by anyone
remembering. It is: `settle__runner_commission` is handed a delivery fee and is
given no way to reach `orders.tip_kobo` (`20260911000003:19`); no
`platform_ledger` row is written for a tip, so the platform's take cannot
include one; and `runner__auto_apply_debt` exits on its first line for anything
that is not an `earning` at `+`, so a rider who owes Errand money still keeps
the whole tip. That last one is the sharpest: assertion 27 proves it against a
rider carrying ₦7,995 of debt, who kept all ₦200.

Three separate mechanisms, none of which I wrote, all pointing the same way.
That is what makes the sentence on the tip sheet safe to print without hedging.
-- Somto, 2026-09-12

### `created` is rendered as "not paid for yet", never as "confirmed"

`vendor_orders_queue` ends `where o.status <> 'created'`, so an order at
`created` is invisible to the kitchen by construction. The tracking page says
exactly that — the vendor has not seen it, nobody has started, nothing has been
charged — rather than showing a reassuring first timeline step. A customer who
is told "confirmed" and gets nothing learns that the screen lies; a customer who
is told the truth can act on it, and since Ekene's `customer_resume_payment`
landed there is a button for them to act with.

The corollary is in the receipt: on that order the money card reads "What you
will pay" and drops the "paid with" line. A receipt headed "What you paid" two
cards below a banner reading "Not paid for yet" is a small contradiction, and
small contradictions are how a screen loses the benefit of the doubt.
-- Somto, 2026-09-12

### Dispatch's offer chatter is not the customer's timeline

`customer_order_detail` filters `runner_offered` and `runner_declined` out of
the events it exposes. A customer reading "a rider declined your order" three
times learns nothing they can act on and something they will worry about, and
the honest summary of all of it is the one line the stage already gives them:
we are finding you a rider. Admin and the dispatch monitor see every one of
them, and `dispatch_events` is where that detail belongs.

The milestones still to come are drawn greyed rather than omitted, which is the
difference between "not yet" and "never" — except on an order that ended badly,
where the remaining steps are dropped, because showing them greyed on a
cancelled order suggests it might still get there.
-- Somto, 2026-09-12

### The orders list is not paginated, deliberately

The busiest seeded customer has twenty orders. A market town's heaviest user
might have a few hundred after a year, and `orders_customer_idx` is already
`(customer_id, placed_at desc)`. A cursor would be machinery in front of a
problem nobody has, and every tab count on the screen would need a second query
to stay honest. Revisit when somebody crosses a few hundred; the query is one
line from `.range()`.
-- Somto, 2026-09-12
