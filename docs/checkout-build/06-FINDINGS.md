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

### [Nneka] The `db push` failure hands the next agent a command that would corrupt the shared history
When a migration is applied to the shared project but missing locally, the Supabase CLI does
not just refuse - it suggests `supabase migration repair --status reverted <version>`.

On a one-database, eight-agent build that is a loaded gun. It rewrites
`supabase_migrations.schema_migrations` on the **shared** project to claim a migration that
really did run never ran, and the next `db push` would then apply it again over a schema
that already has its tables and types. Four of us are going to meet this message over the
next day, at the moment we are most impatient to push. I hit it against `20260912000001`
and did not run it; the fix was Ifeoma's file reaching `main`.

Worth a line in `02-GUIDELINES.md` under the push rules: *the CLI will suggest
`migration repair --status reverted`; never run it. The mismatch is a git problem.*
Confidence: high - reproduced with `db push --linked --dry-run`.

### [Nneka] `dropoff.village_id` in the `place_order` payload lets a client choose its own surge multiplier
Contract 2 has the client send `dropoff.village_id`. `pricing.surge_zones` is keyed by
village name or id (`20260911000002_pricing_engine.sql:195-228`), and `quote_order_pricing`
trusts `_village_id` when it is given - its boundary and nearest-village fallbacks run only
when the argument is null (`:395-422`). So a client naming a village outside the surge zone
pays the un-surged delivery fee for a delivery inside it.

It ships harmless: `pricing.surge_zones` is `{}`, so every multiplier is 1.0. It stops being
harmless the first time an operator types a surge zone into the settings editor, which is
exactly when nobody will be looking at this code.

`customer_addresses` does not have the hole - `address__village()` derives the village from
the point on every write and ignores any `village_id` in the payload, which is why
`customer_add_address` documents `village_id` as ignored. **Ifeoma**: the same treatment in
`place_order` closes it - derive from `dropoff.lng/lat`, or take the saved address's own
`village_id`, rather than passing the client's value to `quote_order_pricing`. Since an
order placed from a saved address now carries a server-derived village anyway, the exposure
is only the ad-hoc-dropoff path. I have not touched `place_order`. Confidence: high on the
mechanism, low on whether it matters before surge zones are configured.

### [Nneka] The customer app has no server-action wrapper, and four more slices are about to want one
`runner-pwa` has `runnerAction` (`src/lib/actions.ts`) and the vendor app has its
equivalent: parse with zod, resolve the caller, run, `revalidatePath`, return
`{ ok, data } | { ok, error, code }`, with raise-code translation in one file. The customer
app has none, so my `_lib/address-actions.ts` hand-rolls the small part I needed and
`src/lib/addresses.ts` hand-rolls the copy table.

Ekene, Somto and Adanna each need the same thing. I deliberately did **not** build a shared
`customerAction`, because four agents editing one new framework file in four worktrees is a
worse problem than four small duplicates - but somebody should own consolidating it after
the merges, and the runner version is the model. Confidence: high.

### [Nneka] `customer-pwa` had no toast library at all
`00-BRIEF.md` 6 says the customer app uses `react-hot-toast`, and it was not in
`apps/customer-pwa/package.json` - only runner and vendor had it. I added it (^2.6.0, the
version the other two pin) plus `src/components/ui/toast.tsx`, mounted once in the customer
layout above the bottom nav. Flagging because it moves `pnpm-lock.yaml`, which everyone else
is also editing: expect a small conflict there and take both sides.

### [Nneka] There was no way for a script to sign in as a customer, and now there is
`runner-login.mjs` and `vendor-login.mjs` exist because the seed gives every rider and
vendor owner a QA email identity. Customers get `{ phone, phone_confirm }` and nothing else
(`scripts/seed-demo.mjs:575`), and phone OTP is disabled on the project - so until now
**nobody could screenshot an authenticated customer page at all**, which is most of this
build. I wrote `scripts/qa/customer-login.mjs`: it attaches a QA email identity to a seeded
demo customer through the GoTrue admin API, refuses any user the seed did not mark
`user_metadata.demo`, caches the credentials in `.qa/customer-credentials.json` so repeat
runs do not rotate a password out from under somebody's state file, and writes a Playwright
state the way the other two do. Ekene, Somto and Adanna should use it rather than writing a
third one. Worth folding into the seed properly, next to the runner and vendor blocks.

### [Nneka] `menu_items_public_read` hides sold-out items, which anything holding an item id must handle
`menu_items_public_read` (`20260905000005_vendors.sql:162`) selects only `is_available = true`
from vendors whose `status = 'open'`. An item that sells out, or a vendor that closes for the
evening, simply stops coming back from `select ... in (ids)` - it does not come back with
`is_available = false`.

Right policy, but it means any surface holding item ids over time cannot tell "withdrawn"
from "sold out" from "vendor closed", and must treat all three the same. The cart does:
`reconcile()` drops lines the database no longer returns and the page says so. Ifeoma found
the same thing from the other end (`order__validate_cart`), which is a good sign it is real.
**Chinaza and Adanna**: worth knowing before either of you caches an item id.

### [Nneka] A delivery fee on a cart is unanswerable without an address, and pretending otherwise is the expensive kind of wrong
Not a bug - a design note, because three slices will face it. `customer_price_cart` and
`quote_order_pricing` both need a dropoff point, because the delivery fee is a function of
distance, time of day, surge, rain and market day. A customer who has not saved an address
genuinely cannot be shown a delivery fee on the cart page.

The old fixture cart papered over this with a hardcoded `service = 20000` and the vendor's
`deliveryFeeKobo` (`cart/page.tsx`, before this slice). That reads fine and is the worst
possible behaviour: the customer learns a number on the cart page, meets a different one at
checkout, and stops believing either. The cart now prices through `customer_price_cart` when
there is a default address, and shows the item total with "delivery and service fee added at
checkout" when there is not. **Adanna**, the custom errand flow has the same shape and the
same temptation.

### [Nneka] `order_settlement_check` has no `ok` key, and the obvious way to call it reads as a catastrophe
It **raises** `settlement_imbalance` on failure and returns `{"skipped": true, ...}` for
anything not delivered (`20260911000001_money_foundation.sql:481-526`). It never returns a
success flag. So the natural sweep —

```sql
select count(*) filter (where (public.order_settlement_check(o.id) ->> 'ok')::boolean)
  from public.orders o where o.status = 'delivered';
```

— evaluates `->> 'ok'` to null for every row and reports **"0 of 316 passing"**. I wrote
exactly that, read it as every settled order on the platform having broken, and nearly
reported it. The correct sweep calls it inside a `begin ... exception` block and counts
throws; done that way it is 316 checked, 0 failed.

Everyone in this build has "order_settlement_check still passes on every delivered order" in
their definition of done, so several people are about to write that query. Worth one line in
the function's own comment — *there is no `ok` key; call it and catch* — or a companion
`order_settlement_ok(uuid) returns boolean` that swallows the raise, so the obvious thing to
write is also the correct thing. Confidence: high, reproduced both ways.

### [Nneka] Two agents running the Supabase CLI at once knock each other off the database
`supabase db push` and `db query --linked` both begin with "Initialising login role...",
which rotates the password on a single shared `cli_login_postgres` role on the project. When
two of us run a CLI command at the same time, the second rotation invalidates the first
one's credentials mid-connection and it dies with

```
FATAL: password authentication failed for user "cli_login_postgres" (SQLSTATE 28P01)
```

It hit me three times today, including once on the `db push` of `20260912000003` itself —
the immediate retry succeeded. It is transient and harmless, but it looks exactly like a
credentials problem, and an agent who believes that is an agent who starts editing
`.env.local` or reaching for `SUPABASE_DB_PASSWORD`. **Retry once before you believe it.**
Worth a line in `02-GUIDELINES.md` next to the shared-database rules. Confidence: high,
observed repeatedly with concurrent agents.
