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

### [chinaza] `vendors_ranked_for_user` returns zero rows for every customer alive

The personalised ranker in `20260905000011_recommendations.sql:16` opens with

    with weights as (select … from public.admin_settings where key = 'recs.weights')

and then `cross join weights`. `recs.weights` is `is_public = false`, and the
function is `language sql stable` with no `security definer`, so it runs as the
caller: under `admin_settings_public_read` a customer reads nothing, the
`weights` CTE is empty, the cross join kills every row and the function returns
an empty set. Same for `user_loc` if the caller's profile has no village.

Proven live, not by reading: as the seeded customer Adaeze Nnaji through a real
JWT, `rpc/vendors_ranked_for_user` returns `[]` while the same call as the
service role returns the full ranking. It is the exact shape of the trap in
02-GUIDELINES — a dry run as superuser says it works.

This is why the home page does its own ordering (distance, then rating) off
`customer_vendors` rather than calling the ranker. **High confidence.** The fix
is one line — `security definer` plus `set search_path = public, extensions` —
but it is somebody's migration, not mine, and it would want a look at whether
exposing a personalised ranking as definer leaks another customer's order
history through `past_orders` (it would not: `_user_id` is an argument, so a
definer version must resolve the caller from the JWT instead, per contract §5).

### [chinaza] Opening hours are declared everywhere and enforced nowhere

`vendors.opens_at` / `closes_at` are set on all twelve seeded vendors
(`20260905000005_vendors.sql:41`), editable through `vendor_update_store` and
`admin_update_vendor`, and shown to the vendor in their own settings page — and
nothing in nine migrations ever compares them to `now()`. The only thing that
decides whether a stall is open is `vendors.status`, flipped by `vendor_set_open`.

I kept it that way deliberately: the customer app shows the hours as information
and reads `status` for open/closed, because a second rule would drift from the
vendor's own screen the first time someone forgot to flip the switch. But it
means a stall whose hours say 08:00–20:00 will happily take an order at 03:00
if the vendor left it open, and `hours.platform_open` / `hours.platform_close`
(06:00–23:00, both public settings) are not checked either.

**Ifeoma** — worth deciding in `place_order` whether an order outside
`hours.platform_open..platform_close` should be refused, or whether the answer
is that `opens_at`/`closes_at` are decoration and should be dropped. Either is
fine; both being true at once is not. **Medium-high confidence** that this bites
someone eventually.

### [chinaza] A shelf item inserted at zero stock stays "available"

`check_inventory_availability` (`20260905000005_vendors.sql:111`) is a
`before update of stock_qty` trigger, so it flips `is_available = false` when a
stock _update_ takes an item to zero — but a row _inserted_ at zero keeps
`is_available = true`. The seed has no such row today (its one zero-stock item,
`Bread · loaf`, went to zero by update), but an import, a bulk restock script or
a vendor adding tomorrow's delivery early all produce one.

The customer side is safe: `customer_catalogue_items.can_order` checks
`stock_qty = 0` independently, so the item is listed and cannot be added — the
assertion for it is `catalogue-reads.test.sql` §12, which inserts exactly that
row inside the dry-run transaction. The vendor's own inventory screen will still
say "available", though. A `before insert or update of stock_qty` trigger fixes
it in one word. **High confidence, low urgency.**

### [chinaza] `vendors_public_read` hands `commission_pct` to anyone

Broadening that policy to `status in ('open','closed')` did not change the
exposure class, so I left it — but it is worth writing down that `select *` on
`public.vendors` as `anon` returns `owner_id`, `commission_pct`, `phone` and
`suspended_reason`. Bank details were pulled out of that row in
`20260908000003`; commission was not. Our own two catalogue views leave all four
off, so nothing in the customer app depends on them. The clean fix is
column-level `grant select (…)`. **High confidence**, not my slice.

### [chinaza] There is no measured delivery ETA anywhere

`orders.eta_minutes` is written by the runner app once a rider is en route and
cleared on delivery, so there is nothing to average per vendor — and a customer
cannot read another customer's orders, so a `security_invoker` view could not
compute one either. The vendor cards therefore show a _derived_ range:
preparation by category plus the real distance at ~20 km/h
(`lib/catalogue/presentation.ts`, `etaRange`). The distance is real; the speed
is an assumption, and it is documented as one at the call site.

A definer view returning `median(delivered_at - placed_at)` per vendor over 30
days would be strictly better and is about fifteen lines. Not in this build's
scope; noting it so nobody assumes the number on the card is measured.

### [chinaza] The customer PWA has no service worker

`apps/runner-pwa/public/sw.js` and `apps/vendor-pwa/public/sw.js` exist;
`apps/customer-pwa/public/` has only `icons/` and `manifest.json`, and nothing
registers a worker. The customer app is the one that will be opened on the worst
connection of the three. Not my slice and not in the contract, but it is the
kind of gap that gets found after launch.

### [chinaza] What is left in `src/data/` after this slice

`categories.ts`, `menu.ts` and `vendors.ts` are deleted. Still standing, all
still imported, none of them mine:

- `orders.ts` — `/orders`, `/orders/[id]`, and `ActiveOrderBanner` on the home
  page, which is why the home page still shows a fictional order in progress
  (**Somto**).
- `wallet.ts` — `/wallet` and `/checkout` (**Ekene**).
- `user.ts` — still supplies `notificationsCount` to the top bar and sidebar,
  and `addresses` to `/checkout` and `/profile` (**Nneka** for the addresses).
  Its `user.name` / `user.location` are gone: the chrome now reads the real
  profile through `lib/viewer.ts`, because the vendor cards measure distance
  from the customer's actual village and the header said Ozzuh for everybody.
- `notifications.ts` — `/notifications`.

### [chinaza] Two category tiles were pointing at nothing, and ops had already said so

The home page shipped six category tiles including Fuel and Parcels. There is no
`fuel` or `parcels` value in the `vendor_category` enum, so both pages rendered
"Coming soon" forever — and `admin_settings` has carried
`features.fuel_category = false` and `features.parcels_category = false`,
both public, since `20260905000010`. The tiles are now built from the enum,
filtered by whether any stall is actually behind them and by the two flags ops
genuinely named (`features.pharmacy_category`, `features.custom_errands`), so
ops switching a flag changes the app with no deploy. The reference mockups in
`errand app/` show four tiles (Food, Groceries, Pharmacy, Zipu m), which is what
this converges on plus "Gas & home" for the one `other` stall.

### [Nneka] The `db push` failure hands the next agent a command that would corrupt the shared history

When a migration is applied to the shared project but missing locally, the Supabase CLI does
not just refuse - it suggests `supabase migration repair --status reverted <version>`.

On a one-database, eight-agent build that is a loaded gun. It rewrites
`supabase_migrations.schema_migrations` on the **shared** project to claim a migration that
really did run never ran, and the next `db push` would then apply it again over a schema
that already has its tables and types. Four of us are going to meet this message over the
next day, at the moment we are most impatient to push. I hit it against `20260912000001`
and did not run it; the fix was Ifeoma's file reaching `main`.

Worth a line in `02-GUIDELINES.md` under the push rules: _the CLI will suggest
`migration repair --status reverted`; never run it. The mismatch is a git problem._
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

### [ifeoma] The guard I was asked to build goes red on my own push, and that is the point

`scripts/qa/prepush-migration-guard.mjs` run against this worktree right now reports `20260912000007 is applied to the database but its file is not on main`. That is correct and not a false positive: between a push and its merge, every agent whose branch lacks the file is genuinely blocked, and that window is the whole defect. Two consequences worth stating so nobody "fixes" the noise. First, **the guard is expected to be red for the pusher until the supervisor merges them** -- it is a countdown on an obligation, not an error. Second, if that window is routinely long, the guard will be red often enough that people stop reading it, which would be the failure mode of the guard itself. If that happens the answer is faster merges, not a quieter guard.

I first wired `other` to `features.fuel_category` and then undid it after
looking at the screenshot and finding the tile missing. `other` is the enum's
catch-all, not "fuel": Ikenna Gas & Household lives there, is open, and has
eight things for sale, so that flag would have hidden a working stall behind a
setting that was never about it. **Ops may still want a real answer here** —
either an `other` label they choose, or a `features.other_category` key — because
"Gas & home" is my wording for an enum value that means "none of the above".

### [chinaza] `/search` had two search boxes, stacked

`TopBar`'s `HIDE_ON_PREFIXES` covered `/vendor/`, `/category/`, `/orders/`,
`/cart`, `/checkout` and `/errand` but not `/search`, so the sticky bar's
"Search vendors, food, groceries…" link rendered directly above the search
page's own field. Visible in every screenshot of that page at every width.
Fixed — one entry in that array — because describing it would have taken longer.
`apps/customer-pwa/src/components/layout/top-bar.tsx:12`.

### [chinaza] The home page still shows a fictional order in progress

`ActiveOrderBanner` reads `activeOrder` out of `src/data/orders.ts`, so the home
page tells every customer that Chukwudi is 8 minutes from their door with an
order from Mama Ngozi Kitchen. It is the first thing on the page and it is the
most convincing lie left in the app. **Somto** owns it; it is in every one of my
home-page screenshots and I left it alone rather than reach into another slice.

### [chinaza] A dry run does not prove a push, and the queue can close behind you

Two process notes from getting `20260912000002` applied, both already written up
on `04-BOARD.md` but worth having here where findings get read.

1. **`scripts/qa/migration-dry-run.mjs` inherits
   `extra_search_path = ["public","extensions"]` and `supabase db push` does
   not.** Kelechi lost a push to this on 11 Sep with an unqualified
   `::geometry`; I schema-qualified every PostGIS call before pushing and
   verified the file also applies with `search_path = public` alone. The
   guidelines still do not say this. **It belongs in `02-GUIDELINES.md`** beside
   "a view does not launder function EXECUTE".
2. **`20260912000003` was pushed while `20260912000002` was announced and
   queued**, which is the third block of this kind across two builds (Emeka,
   Kelechi, me). The board rule says "announce before you push"; it still does
   not say **do not push above a lower number that has already announced**.
   Kelechi asked for that line on 11 Sep and it was never added.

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
the function's own comment — _there is no `ok` key; call it and catch_ — or a companion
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

### [ifeoma] The delivery point and the address text are still two independent client inputs

`20260912000008` closes the village hole, but the same class has one more face I cannot close from here. On the ad-hoc dropoff path a client sends `lng`/`lat` **and** `line1` separately, and nothing ties them together: the point decides the distance and therefore the fee, the text is what the rider actually reads. A client can send a point 200 m from the stall and a `line1` three villages away, pay the minimum delivery fee, and have a rider ride the real distance for it. Nneka's `address__point` now bounds it to the 10 km service area, which turns an unlimited free ride into a bounded one, but does not close it.

It is not closable server-side without geocoding the text, which this platform does not have and should not acquire for this. The real fix is to **stop accepting ad-hoc dropoffs at checkout and require `address_id`** — a saved address binds the point and the text together at the moment it is created, and `customer_addresses` already exists. `place_order` would keep the literal-fields branch for seeds and admin tooling and refuse it from `authenticated`. That is a contract change and a customer-app change, so it is the supervisor's and Nneka's call rather than mine. Medium-high confidence it is worth doing before launch; the loss per order is capped at the delivery fee, so it is a slow leak rather than a hole, but it is the kind that shows up as riders quietly refusing jobs.

### [ifeoma] An unasked improvement, logged as the guidelines ask: ad-hoc points are now validated like saved ones

While closing the village hole I found that `order__resolve_dropoff` validated `lng`/`lat` only against the coordinate bounds, so `0,0` from a dropped form field and swapped `lng`/`lat` both passed. Swapped coordinates matter here specifically: Umunnachi is at (6.90, 6.18), so reversing them is still a valid, plausible-looking point about 100 km away. It also meant you could not _save_ such an address (Nneka refuses it) but you could _order_ to one. I replaced my bounds check with a call to her `address__point`, which raises `invalid_point` and `point_outside_service_area`. Two new error codes reach the customer app on that path; both are ones the address form already surfaces.

### [ekene] A replayed FAILED webhook was not a no-op, in my own slice, and I had shipped it

The thing I was sent to prevent, found in my own code on the live database.
`20260912000004`'s replay guard covered `captured` and `settled` and nothing
else, so a replayed **failure** re-marked the intent, wrote two more
`payment_events` and wrote another `order.payment_failed` every single time.
Verifying one abandoned reference six times while screenshotting the return page
produced six identical audit rows and eighteen payment events for order E14493
(`48704d11-fe68-4c51-bea2-cc1589402640`). No customer was ever at risk of a
second charge — the capture guard held — but six identical failure rows look
like six failed attempts, and that is exactly the signal a support or fraud
question turns on. Fixed in `20260912000009`, proved live and in assertion 42.

Recording it here rather than only in my report because the general shape is
worth somebody else's attention: **"idempotent" was tested on the happy path and
assumed on the sad one.** If your slice retries anything, test the failure replay
as hard as the success replay. Confident, fixed, applied.

### [ekene] `db push` keys migration history on the VERSION, not the filename — and the guard cannot see it

I wrote my follow-up as `20260912000008_payment_replay_is_silent.sql`. That
number was already taken and already applied (Ifeoma's `order_village_from_point`).
`supabase db push` would have seen `20260912000008` in the remote history,
skipped my file **without reading it**, and printed "Finished supabase db push."
A fix that silently never ran, with nothing to say so.

`scripts/qa/prepush-migration-guard.mjs` does not catch this: it compares what is
applied against what is on `main`, and by that reckoning everything is fine. The
coordinator caught it by eye. Two checks would close it — flag a local filename
whose version already appears in the remote history under a different name, and
flag two local files sharing a version. I have not touched the guard because it
is Ifeoma's; I renamed mine to `000009` and announced the trap on `04-BOARD.md`.
Confident, and worth fixing before the next build.

### [ekene] `main`'s `packages/db-types/src/database.ts` was two migrations behind the database

`pnpm db:types` after merging `main` produced 1,094 inserted lines that were
nothing to do with my slice: Somto's `customer_orders`, `customer_order_detail`,
`customer_tip_order`, `customer_rate_order`, `order_vendor_card`,
`order_runner_card` and Chinaza's `customer_catalogue_items`. So `main` was
carrying types that did not describe the database it points at, and anything
written against those RPCs would have failed typecheck for a reason that looked
like the author's fault. Regenerated in my slice. Worth a line in the merge
protocol: regenerate after merging a migration, not only after pushing one.

### [ekene] Three `admin__*` internals are reachable by `authenticated` and that is correct — do not "fix" them

`scripts/qa/internal-function-grants.sql` reports `admin__runner_billing_state`,
`admin__setting_num` and `admin__settlement_components` as executable by
`authenticated`. I checked before assuming: `admin__settlement_components` is
granted to `authenticated` on purpose (`20260911000001:1260`) and carries its own
guard — admins, the service role, and the three parties to the order. It is a
double-underscore name that is deliberately client-reachable behind an internal
check, not a leak.

Flagging it because the obvious "fix" is to revoke the grant, and that would lock
out the rider who is shown his own commission before he accepts, which
pre-mortem 5.6 exists to protect. If that sweep is meant to return zero rows,
these three need an allowlist with the reason beside each, not a revoke.
Confident.

### [ekene] There is no way to finish paying for an order that is already `created`

`created` means "placed but not paid for", and a card customer who abandons
Paystack leaves one behind. The intent still holds a live `hosted_checkout_url`,
so the information to resume is right there — but there is no RPC or UI that
offers it. Today the customer's only route is to rebuild the cart and place a
second order, and the first sits at `created` forever. Worse, once
`payments-verify` has marked the intent `failed` (which it does the moment
Paystack reports the transaction abandoned), even the stored url stops being
offered by `order__payment_view`.

SOMTO: your order detail page is the natural home for it — "finish paying" on an
order stuck at `created`. It needs one small RPC of mine (mint a fresh intent for
an existing unpaid order) plus a button. I have not built it: it is not in my
checklist and it is a real design decision about whether a stale unpaid order
should expire. Somebody should decide; an order nobody can pay for and nobody
cancels is not a good resting state. Confident it is a gap, less confident about
the fix.

### [ekene] Customer payouts do not exist, and the wallet page was offering them

`/wallet` had a Withdraw drawer with a bank row, an amount field and a Withdraw
button, all fixtures, all doing nothing. There is a `payouts` table and there are
payout RPCs for **runners and vendor owners** — there is nothing for a customer,
and no admin surface for it either. So a customer's balance can only ever be
spent on Errand.

I replaced the fake form with an honest empty state saying so and pointing at
support, rather than deleting the button — it is an approved part of the layout
and the feature is plainly coming. Logging it because a wallet you can put money
into and not take money out of is a product decision somebody should make on
purpose: defensible for a local errand platform, indefensible if nobody ever
decided it. It also interacts with the refund path, which already credits a
customer wallet they cannot empty.

### [ekene] `payments.min_topup_kobo` has no maximum beside it

Contract section 4 gives the minimum and no maximum, and I added no key that is
not in the contract. But nothing stops a fat-fingered fifty-million-naira top-up
reaching Paystack: `customer_start_topup` checks the floor and the amount is a
`bigint`. Paystack refuses most of them and no money moves, so this is irritation
rather than risk — but a `payments.max_topup_kobo` beside the minimum is four
lines and would turn a confusing gateway error into a sentence. Low confidence it
matters before launch; recording it so the asymmetry is deliberate rather than
forgotten.

### [ekene] The seed left every customer at roughly zero, which is why nobody could test a wallet payment

Ifeoma flagged that the seed funds no customer wallet. It is slightly more subtle
than that and worth correcting for the record: the seed **does** write top-ups,
but only to cover a spend that has already happened, rounded up to the nearest
five thousand naira — so customers end with small residuals (Chidi Agu had
12,935 naira) rather than nothing, and none of them reliably has enough to place
an order.

I extended `scripts/seed-demo.mjs` to give the first three demo customers a
25,000-naira standing float through a real Paystack `wallet_fund` intent, so the
money has the same provenance as every other credit in the seed and appears on
the wallet page exactly as a customer's own top-up would. It needs a `--reset` to
take effect, and that is the supervisor's to run.

### [ekene] A `note_added` order event now carries a payment, and it is the only one that does

`payments_apply_paystack` writes an `order_events` row with
`type = 'note_added'` and `payload.event = 'payment_captured'` when a card order
moves to `vendor_pending`. `order_event_type` has no value meaning "paid" — it is
a status enum for the delivery loop — and an `alter type` would make every reader
of that enum learn a value only one writer uses. SOMTO has been told directly in
`05-REQUESTS.md`; recorded here too, because the next person to read
`order_events` will otherwise find a "note" with no note in it.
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

### [adanna] Two of us wrote `scripts/qa/customer-login.mjs` independently, and that is the finding

I needed a signed-in customer browser for screenshots, found that the seed gives riders and vendor owners a QA email + password (`scripts/seed-demo.mjs:578`, `:588`) and gives customers `{ phone, phone_confirm: true }` and nothing else (`:575`), and wrote a script to attach credentials through the admin API. Merging `main` I found **the identical file already there**, written by someone else for the identical reason — and theirs is better (idempotent, writes `.qa/customer-credentials.json` so a second run does not rotate the password out from under a state file somebody else is holding, and refuses to touch any user the seed did not mark `demo`). I deleted mine and took theirs; there is a matching note above at line 236.

The duplicated script is a symptom. **The fix is one line in the seed** — give demo customers the same QA email and password everyone else gets — and the reason it is worth writing down is that this is the second time in this build that two agents solved the same gap in parallel without knowing. Four of the six slices here are customer-app UI, and every one of them needs this. Raised in `05-REQUESTS.md`. Confidence: high.

### [adanna] `order__price_check` already knew about errands before an errand could exist — leave that branch alone

Worth everyone knowing, because it looks like a hole and is not. `order__price_check` (`supabase/migrations/20260912000001_order_creation.sql:637`) guards the items-sum comparison with `if v_o.type = 'vendor_order'`, so zero `order_items` rows summing to zero against a non-zero `subtotal_kobo` is not a mismatch on an errand. Ifeoma wrote that for a charge-up-front errand, where `subtotal_kobo` would have held the budget.

I ship `subtotal_kobo = 0`, so the branch is not load-bearing for anything the new flow places — sum and subtotal are both zero and it would balance either way. **But leave it in.** The seven historical errands all carry `subtotal_kobo = budget_kobo` with no items, and `admin_order_price_check` would report every one of them as a mismatch the moment somebody "tidied" the condition away. Proved both ways in `scripts/qa/custom-errand.test.sql`, assertions 21 and 34. Confidence: high.

### [adanna] `orders.pickup_location` is null on every errand, and dispatch may care

`place_order` writes `pickup_location = v_vendor.location`, which is null when there is no vendor — correct, and unchanged by me. But dispatch and the runner surfaces read `orders.pickup_location`, and an errand now has a *notional* pickup that the quote resolved and recorded: `breakdown.pickup_market_id` and `breakdown.pickup_source` on the priced result, the market the delivery fee was measured from.

I deliberately did not write it to the column. `pickup_location` means "where the goods are waiting for the rider", and on an errand nothing is waiting anywhere — the rider chooses where to buy. Putting a market there would make dispatch's distance arithmetic look right while sending the rider somewhere nobody asked them to go. But the consequence is worth naming: any dispatch or ETA calculation that assumes `pickup_location is not null` sees nothing for an errand. That was already true of the seven existing ones, so it is not a regression — but somebody who owns dispatch should confirm an errand still offers correctly before errands are sold. Confidence: medium — I read the column's writers, not every one of its readers.


### [somto] A tip filed as `spend` silently rewrites how the order was paid

Mine, found and fixed, and written down because the shape of it will recur.
`order_payment_summary` (`20260908000002_vendor_order_parties.sql:81`) decides
`paid_with` by asking whether any `wallet_transactions` row with
`related_order_id = <order>` has `type = 'spend'`. That is a reasonable rule
while the only wallet debit against an order is the order itself — and it
stops being reasonable the moment anything else attaches a debit to an order.
My `customer_tip_order` did, and E14351 changed from "paid with card" to "paid
with your Errand wallet" between two screenshots four minutes apart, in the
customer app, the vendor app and the admin console at once.

Fixed in `20260912000011` by filing the customer's side as `type = 'tip'`, which
is also what Ekene's wallet page already keys its `Tips` tab on. **The general
point for whoever comes next: `related_order_id` is not "this paid for the
order", and anything that attaches a money row to an order should check what
else reads that column first.** A refund, a surcharge or a partial capture would
all trip the same wire. Confident; the regression is assertions 40 and 41 in
`scripts/qa/order-tracking.test.sql`, which fail on the unfixed database.

### [somto] The admin dashboard decides a transaction's sign from its type, not its direction

`apps/admin-web/src/app/(admin)/page.tsx:57` has
`const CREDIT_TYPES = new Set(['fund', 'refund', 'referral_credit', 'tip'])` and
line 233 draws each recent transaction as a credit or a debit from that set
alone. `wallet_transactions.direction` is on the row and is the actual answer.
Any debit of a "credit-ish" type is drawn with the wrong sign — my customer-side
tip (`tip` at `-`) is the first, and a reversal of a `fund` would be the next.
One line: `const credit = t.direction === '+'`. Not my app, not my slice, and I
have deliberately left it alone. Confident.

### [somto] `place_order` does not write a `tips` row for a checkout tip

All 72 tips the seed created mirror their order's `tip_kobo` exactly, so the
established convention is that the `tips` row and the money are one fact.
`place_order` (`20260912000001`) writes `orders.tip_kobo` from the payload and
no `tips` row, so a tip taken at checkout is invisible to the `tips` table, to
`tips_runner_idx`, and to anything built on it later — a rider's "tips this
month", say. My `customer_tip_order` keeps the convention, and guards on
`orders.tip_kobo > 0` **as well as** an existing `tips` row, so the gap cannot
become a double tip. IFEOMA/EKENE: four lines in `place_order` would close it.
Confident, and I have not touched `place_order`.

### [somto] `orders.max_active_per_customer` is still a setting nothing reads

Ifeoma flagged this above and it is still true after my slice. I mention it
again only because the orders list is now the screen that would make it visible:
a customer with four live orders sees four live orders, and the setting that
claims to cap them at three has no effect anywhere. A switch on the settings
page that does nothing is worse than no switch.

### [somto] `order_events.payload.village_overridden` has no reader

Ifeoma's `20260912000008` records it when a client names a delivery village that
disagrees with the dropoff point, and her note that an honest order never sets
it is right — it is a fraud signal, not a status. I have deliberately **not**
surfaced it on the customer's timeline: it is a signal *about* that customer,
and showing "we corrected your village" to the person who may have tried it on
tells them exactly what to avoid next time. It belongs on the admin order
detail, beside the dispatch monitor. Nobody reads it today. Confident.

### [somto] I wrote a second `scripts/qa/customer-login.mjs` before finding the first

Two of us independently discovered that the seed gives customers a phone and no
password (`seed-demo.mjs:575`) and wrote the same harness. Theirs was on `main`
first and theirs won the merge — rightly: it refuses to touch a user without
`user_metadata.demo`, which mine did not check. I kept two small additions to it
and they are worth knowing about:

- `--who` now takes a uuid or a fragment of a name, not only an index. The
  states this app has to be photographed in belong to particular accounts — the
  one order awaiting payment and the one delivery in flight are each on exactly
  one — and the index that reaches them changes every reseed.
- the QA email is keyed on the customer's id rather than on their index, because
  two customers minted at different times collided on one address whenever the
  ordering moved under them.

The real lesson is for the coordinator rather than for either of us: a shared
harness needs an owner, or it gets written twice. Low confidence it is worth a
process change on a build this size; recording it so the pattern is visible.

### [somto] `ratings.tags` has gained a fifth runner value, `good_comms`

The approved rating mockup (`Errand-app-UI-UX-resumed (8) copy.html`) offers five
chips; the database's 366 seeded ratings use four — `fast`, `polite`, `careful`,
`knows_area` — and have nothing for "Good communication". `tags` is `text[]`, so
the fifth value costs no migration and I shipped it. ADMIN: if anything ever
aggregates tag counts, `good_comms` needs a label beside the other four. Noted
rather than raised, because it is a string in an array and not a schema change.

### [somto] The customer can read `orders.pickup_code` directly, and always could

`orders_customer_read` is `customer_id = auth.uid()` over the whole row, so the
four-digit code the vendor reads out to the rider has been visible to the
customer since the first schema. My view narrows it to the window where it is
live (`ready_for_pickup` / `runner_offered` / `runner_accepted`) because that is
the only time it means anything, but that is a courtesy of the view and not a
control — the table is still there. It is probably fine (the code proves the
right rider is collecting, and the customer is not the threat), but it is a
security property nobody has written down, so here it is. Medium confidence it
matters; zero work if the answer is "fine".

### [supervisor] A vendor's negotiated commission rate was public, and the obvious fix did nothing
`vendors_public_read` grants row access to `anon`, and RLS is row-level — it does not restrict columns. So an unauthenticated request carrying only the anon key that ships in the app bundle returned `commission_pct` for every open vendor. A null is the platform default and a number is a negotiated rate, so the column published exactly who got a better deal: Mama Chika's Store 8.5, Chidera Pharmacy 12, everyone else null. `owner_id` went with it, linking each business to a user id.

`20260908000003` found this same shape for bank details — its own header says "lets anon and every signed-in user read the whole vendors row" — and moved them out. It listed `commission_pct` as something an owner could *write* and closed that by dropping `vendors_owner_update`. Reading it was never addressed.

**The first fix did not work, and that is the more useful half of this entry.** `20260912000012` wrote `revoke select (commission_pct, owner_id) on public.vendors from anon` and changed nothing: `has_table_privilege('anon','vendors','SELECT')` stayed true, the column privilege stayed true, and the request still returned 200. **A column-level `REVOKE` does nothing against a table-wide `SELECT` grant** — Postgres holds them separately and the table grant keeps authorising every column. `20260912000013` inverts it: revoke the table grant, then grant an explicit column allowlist. Verified after: 401 on `commission_pct`, `owner_id` and the bank columns; catalogue, shop pages and cart query unaffected.

That is the third privilege bug in this project found only by probing as the real role after applying — after the revoke that forgot `PUBLIC` and the view that could not launder function `EXECUTE`. The pattern is the same every time: the statement reads as though it worked.

**Still open, deliberately.** `authenticated` keeps the table grant, so any signed-in user — including a rival vendor — can still read `commission_pct`. `admin_vendors` and a dozen other admin views are `security_invoker` and an admin is `authenticated`; column privileges are role-based and ignore RLS, so revoking there breaks the admin console. Closing it means making those views definer-gated with their own guard, in the pattern `20260911000001` established for `admin_settlement_recon`. That is a change to admin access and needs its own verification rather than a line at the end of an unrelated migration.
