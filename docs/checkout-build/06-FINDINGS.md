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
stock *update* takes an item to zero — but a row *inserted* at zero keeps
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
compute one either. The vendor cards therefore show a *derived* range:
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

  * `orders.ts` — `/orders`, `/orders/[id]`, and `ActiveOrderBanner` on the home
    page, which is why the home page still shows a fictional order in progress
    (**Somto**).
  * `wallet.ts` — `/wallet` and `/checkout` (**Ekene**).
  * `user.ts` — still supplies `notificationsCount` to the top bar and sidebar,
    and `addresses` to `/checkout` and `/profile` (**Nneka** for the addresses).
    Its `user.name` / `user.location` are gone: the chrome now reads the real
    profile through `lib/viewer.ts`, because the vendor cards measure distance
    from the customer's actual village and the header said Ozzuh for everybody.
  * `notifications.ts` — `/notifications`.

### [chinaza] Two category tiles were pointing at nothing, and ops had already said so
The home page shipped six category tiles including Fuel and Parcels. There is no
`fuel` or `parcels` value in the `vendor_category` enum, so both pages rendered
"Coming soon" forever — and `admin_settings` has carried
`features.fuel_category = false` and `features.parcels_category = false`,
both public, since `20260905000010`. The tiles are now built from the enum,
filtered by those flags and by whether any stall is actually behind them, so ops
switching a flag changes the app with no deploy. The reference mockups in
`errand app/` show four tiles (Food, Groceries, Pharmacy, Zipu m), which is what
this converges on plus "Gas & home" for the one `other` stall.
