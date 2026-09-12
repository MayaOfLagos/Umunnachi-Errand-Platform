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

### [ifeoma] The push-queue rule failed in practice within an hour of the build starting

`04-BOARD.md` warns in bold that "a migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch", and that is exactly what happened: `20260912000003` was pushed to the shared database while its file stayed on `checkout/nneka`, and every other agent's `db push` began failing with `LegacyDbPushMissingLocalError`. The rule was written down, in bold, and still did not hold -- which suggests the problem is not that people forget it but that nothing enforces it. A pre-push check would: a one-line script that refuses to run `db push` unless `git merge-base --is-ancestor` says `main` already contains every local migration file whose version is applied remotely. Cheap, and it converts a shared-database outage into a local error message. I have not written it because it is tooling for the whole build rather than my slice.

### [ifeoma] Nothing in this platform has ever decremented stock for an order

Worth stating plainly because it is invisible until you look: `inventory_events` holds 54 rows and **not one** of type `sale`, while `order_items` holds **429 `inventory_item` lines**. Every grocery order the seed ever wrote left the shelf count untouched, and `inventory_event_type`'s `return` value is written by nothing at all. So a grocery vendor's stock figures have never reflected their orders, and `vendor_inventory`'s low-stock and out-of-stock counts have been decorative. `20260912000007` validates stock and deliberately does not decrement it, for the reasons in that file's header -- but the gap it leaves is not new, it is the gap the platform has always had, and somebody should decide whether stock is a real number or a display field. The complete answer is: decrement in `vendor_order_decision` on accept with a `sale` event carrying `related_order`, restore on every terminal cancellation with a `return` event, and expire `created` orders on a timer so an abandoned checkout cannot hold anything. Four owners, none of them me.

### [ifeoma] `order_items` will now carry two spellings of the same number, briefly

Seam 1 emits both `subtotal_kobo` (the real column, and the contract's since §5b) and `line_total_kobo` (what `20260912000001` emitted), always equal. The alias exists so that anything already written against the old key during this build does not break mid-flight -- `customer_price_cart` returns these lines straight to the checkout page, so Chinaza and Nneka may already be rendering one of them. It should be deleted once the build closes and everyone reads `subtotal_kobo`. Recording it so the cleanup is not forgotten, because a duplicated field that is "always the same" is exactly the kind of thing that stops being the same.

### [ifeoma] Regenerating `db:types` mid-build pulls in other agents' unmerged schemas

`pnpm db:types` reads the live database, not your branch. With `20260912000003` applied, regenerating right now writes Nneka's `customer_addresses` types into whichever agent runs it -- I checked, and a throwaway generation produced her table at line 567. Six agents each regenerating a 15,000-line generated file against a database that contains everybody's work is a merge conflict per agent, and worse, it silently attributes her schema to somebody else's commit. I did not regenerate for `20260912000007` (it changes no signature and no column, so nothing of mine moved), and `packages/db-types/src/database.ts` on my branch stays as it was after `000001`. Suggestion for the merge protocol: `db:types` is regenerated **once, by the supervisor, after the last migration of a wave lands** -- not by each agent. Confident; this will bite more than once otherwise.
