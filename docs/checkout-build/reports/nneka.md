# Nneka — cart and addresses

Branch `checkout/nneka` · migration `20260912000003_cart_and_addresses.sql` · **applied to the shared database 2026-09-12**

---

## What shipped

**`customer_addresses`** exactly as contract §3.1 specifies it, with RLS, four audited RPCs, and two things the contract asked for by name: a partial unique index for the default, and a point that is actually usable.

**The cart** is localStorage, keyed per vendor, wrapped throughout, holding no price at all. Every total on the cart page comes from `customer_price_cart`.

**The address picker** is a drawer. So is the add form, the edit form, the row-actions sheet and the delete confirmation. There is no `window.confirm` and no `window.alert` anywhere in the customer app.

The `addresses` fixture in `src/data/user.ts` is **deleted**, not left beside the real thing.

---

## The two claims worth checking

### An address is a point, not a string

`location geography(point,4326)` is `not null`, and there is no way to write the table except through the RPCs — `authenticated` has `select` and nothing else, proved as the real role (cases 8–10 below). So `address__point()` cannot be skipped by talking to PostgREST directly. It refuses:

| | |
| --- | --- |
| no coordinates | `point_required` |
| `0,0` | `invalid_point` — the dropped-form-field case |
| lng and lat swapped | `point_outside_service_area` — for Umunnachi a swap lands ~100 km away |
| anywhere >10 km from an active village | `point_outside_service_area`, with the distance and the nearest village in `detail` |

10 km is not a number I invented: it is the radius `quote_order_pricing` already uses to decide which village a dropoff belongs to (`20260911000002:415`). Past it the pricing engine cannot name a surge zone and dispatch — widest ring 8 km — has no runner to offer the job to.

**`village_id` is derived from the point on every write and the client's value is ignored.** `pricing.surge_zones` is keyed by village, so a client-named village is a client-named price. Case 19 proves it: a payload naming Nkwelle with a point in Umueze is stored as Umueze. (The same hole is still open in `place_order`'s ad-hoc dropoff path — written up in `06-FINDINGS.md` for Ifeoma.)

### One default per customer, held by the database

```sql
create unique index customer_addresses_one_default_per_customer
  on public.customer_addresses (customer_id) where is_default;
```

The RPCs also take a per-customer advisory lock, but that is only so two honest concurrent writes queue instead of one of them meeting a 23505 — **the index is the enforcement**. Case 15 proves it by writing a second default *around* the RPC, as the superuser, and watching the database refuse:

```
15   · partial unique index refused a second default    ok
```

Deleting the default promotes the newest survivor, so a customer never ends up with addresses and nothing selected at checkout (case 20).

---

## Access, proved rather than asserted

`scripts/qa/customer-addresses-access.sql` — 27 cases, every one under `set local role authenticated` with a real uid in `request.jwt.claims`, run against the **applied** migration:

```
npx supabase db query --linked -f .qa/access-applied.sql      # begin; … rollback;

ok    1    · customer read their own address through the RPC
ok    2    · customer read their own row off the table
ok    3    · customer saw 0 rows of another customer's addresses
ok    4    · customer could not read another customer's address by id
ok    5    · customer_update_address on a foreign id: address_not_found
ok    6    · customer_delete_address on a foreign id: address_not_found
ok    7    · customer_set_default_address on a foreign id: address_not_found
ok    8    · direct insert refused: permission denied for table customer_addresses
ok    9    · direct update refused: permission denied for table customer_addresses
ok    10   · direct delete refused: permission denied for table customer_addresses
ok    11   · customer__resolve / address__row / address__point all refused
ok    12   · admin read both customers' addresses
ok    13   · anon refused: permission denied for table customer_addresses
ok    13b  · anon cannot execute customer_addresses_list()
ok    14   · adding a default cleared the old one; exactly 1 default
ok    14b  · set_default moved it back; still exactly 1 default
ok    15   · partial unique index refused a second default
ok    16   · point_outside_service_area
ok    17   · swapped lng/lat refused as outside the service area
ok    18   · null island refused as invalid_point
ok    18b  · a pointless address is refused
ok    19   · village derived from the point (Umueze), not the payload (Nkwelle)
ok    20   · deleting the default promoted the newest survivor
ok    21   · 4 address.* audit rows for this customer
ok    22   · no internal is executable by anon or authenticated
ok    22b  · every customer_* RPC is executable by authenticated
ok    22c  · anon can execute none of them
--- 27 cases, 0 failures
```

Cases 3 and 4 are the ones the brief asked for: **one customer reading their own addresses and being refused another's** — and refused by RLS returning zero rows, not by a `where` clause I wrote.

**The probe earned its keep on its first run.** Case 11 failed: every `address__*` and `customer__*` internal was executable by any signed-in user, because `revoke ... from anon, authenticated` leaves Postgres's default `PUBLIC` grant in place and `authenticated` inherits it. Fixed to `from public, anon, authenticated`, which is what every other slice on this platform already writes. A dry run could not have caught it — the Management API connects as a superuser, where every revoke is a no-op. Cases 22/22b/22c now assert the same thing straight off the catalogue with `has_function_privilege`, so it stays caught even from a superuser connection.

`scripts/qa/view-execute-privileges.sql`: **zero rows.** (I add no views, but the migration is new and the sweep is cheap.)

### Settlement still balances

My slice adds no orders, no money rows and no settlement code, so this should be untouched — but "should be" is not evidence, so I ran it over every delivered order on the shared database:

```
checked 316 delivered orders, 0 failed
```

Worth knowing how that has to be called, because I got it wrong first:
`order_settlement_check` **raises** `settlement_imbalance` and returns a jsonb with no `ok`
key. `(order_settlement_check(id) ->> 'ok')::boolean` therefore evaluates to null for every
order — which reads as "0 of 316 passing" and looks exactly like a catastrophic regression.
The only honest test is to call it and catch. Written up in `06-FINDINGS.md`, and left behind
as `scripts/qa/settlement-still-balances.sql` so the other five slices do not each rediscover
it — every one of them has this line in its definition of done.

---

## The cart

**It is deliberately not a table** (contract §3.2), and two rules follow:

**It can always come back empty.** `window.localStorage` can throw on the *accessor* in a browser set to block site data, so even reaching for it is wrapped. Every read validates the shape it got back and a cart that fails to parse is treated as an empty one rather than as an error. The page renders the empty state as the normal case — and `useCartReady()` exists because "empty" and "not asked yet" look identical, and rendering the empty state during the first paint would flash it at every customer who has a cart.

**It holds no price.** A line is `{ menuItemId, qty, note }`. There is nowhere to keep yesterday's number, so a cart left open overnight while the vendor raises a price cannot buy at it.

Carts are keyed per vendor because `orders.vendor_id` is one column and `order__validate_cart` refuses items belonging to anyone else — two vendors is two carts and a switcher, not one cart that has to be split at checkout.

`reconcile()` drops lines the database no longer returns and the page says so. That matters more than it looks: `menu_items_public_read` returns only `is_available = true` rows from open vendors, so a sold-out item does not come back flagged — **it does not come back at all**. Without this the customer meets it as a failure on the Place order button.

### The total comes from the server

Ifeoma asked for this in `05-REQUESTS` and she is right. The cart calls `customer_price_cart`, which runs the identical path `place_order` charges through and writes nothing. Nothing on the page adds prices up in TypeScript. `below_minimum_basket`, `item_not_available` and `vendor_not_open` therefore appear on the cart page rather than at the Pay button.

It prices a *delivery*, so it needs a dropoff — and the cart is reachable long before a customer has saved an address. So with a default address the page shows the full server breakdown; without one it shows the items and an "add a delivery address" drawer, and **no total at all**. The fixture this replaced faked it with a hardcoded `service = 20000` and the vendor's flat delivery fee, which is how a customer learns one number on the cart and meets another at checkout and stops believing both.

---

## Proved end to end against the live database

Saved an address through the real drawer as a real signed-in customer (Chidi Agu), then let the cart price itself:

```
RPC 200 customer_villages          → 5 real villages
RPC 200 customer_add_address       → Home · "Behind the primary school"
RPC 200 customer_price_cart

Items        ₦20,000
Delivery     ₦1,203      2.2 km to Home
Service fee  ₦300
Total        ₦21,503
```

and what actually landed in the table:

```json
{ "label": "Home", "line1": "Behind the primary school",
  "line2": "Green gate, second compound",
  "village": "Umueze",            ← derived from the point, not sent
  "lng": 6.90890, "lat": 6.18230,
  "is_default": true,
  "metres_to_vendor": 2169,       ← PostGIS, matching the 2.2 km shown
  "audit_rows": 1, "actions": ["address.added"] }
```

The delivery fee is the pricing engine's own arithmetic, not mine: base 60,000 + round(2.169 km × 15,000) = 92,535 kobo, × 1.3 for the night window = 120,296 kobo = ₦1,203.

That address is left on the shared database on purpose — **Ekene and Somto now have a seeded customer with a usable default address to develop against**, which nobody had before.

---

## Evidence

| | |
| --- | --- |
| Screenshots | `reports/shots/` — 25 frames at **360**, then 320 and 430, viewport frames plus a bottom frame on scrolling pages |
| Access proof | `scripts/qa/customer-addresses-access.sql` — 27/27 |
| Settlement | `scripts/qa/settlement-still-balances.sql` — 316 delivered orders checked, 0 failed |
| View/EXECUTE sweep | zero rows |
| Typecheck | **9/9 packages** |
| Lint | `customer-pwa` clean, no warnings |

Screenshots are **viewport frames, not full-page**. This app's calls to action are `position: fixed` — the checkout bar, the cart bar, the bottom nav — and a full-page capture stamps those across the content underneath, which looks like a layout bug that is not there and hides the panel it lands on. Long pages get a second frame scrolled to the bottom.

Worth looking at: `cart-320-bottom.png` (the server breakdown at the width where layouts break), `address-form-320.png` (the picker with the real villages), `checkout-address-drawer-360.png` (the drawer at checkout), `addresses-360.png` (the empty state, which is what every new customer sees first).

Two new QA harnesses, both reusable by the slices behind me:

- `scripts/qa/customer-login.mjs` — **there was no way for a script to sign in as a customer at all.** The seed gives riders and vendor owners a QA email identity; customers get `{ phone, phone_confirm }` and nothing else, and phone OTP is disabled on the project. So nobody could screenshot an authenticated customer page, which is most of this build. This attaches a QA identity to a seeded demo customer through the GoTrue admin API, refuses any user the seed did not mark `demo`, and caches the credentials so repeat runs do not rotate a password out from under someone's state file.
- `scripts/qa/customer-widths.mjs` — the width sweep, with the cart seeded from **real** vendor and menu-item uuids read out of the database at run time. Fixtures would prove nothing about a slice whose whole claim is that prices come from `menu_items`.

---

## Definition of done

- [x] Migration applies with `supabase db push --linked`, announced on `04-BOARD.md` before and after
- [x] `pnpm db:types` regenerated — every RPC call is typed end to end, temporary cast removed
- [x] `pnpm typecheck` across all 9 packages
- [x] `pnpm lint` clean for what I touched
- [x] Every new RPC `security definer`, `set search_path`, resolves the caller itself, writes an audit row
- [x] RLS with real policies, no `using (true)`
- [x] `scripts/qa/view-execute-privileges.sql` returns zero rows
- [x] Access proven under `set local role authenticated`, for each role that should and should not have it
- [x] `order_settlement_check` passes on **all 316 delivered orders** (checked, not assumed — see below)
- [x] The fixture my slice replaced is deleted
- [x] Screenshots at 360, then 320 and 430, in `reports/` — and looked at
- [x] Findings written up in `06-FINDINGS.md`

### What I did not do, and why

- **No shared `customerAction` wrapper.** `runner-pwa` has one and four customer slices are about to want it, but four agents editing one new framework file in four worktrees is a worse problem than four small duplicates. `_lib/address-actions.ts` hand-rolls only what it needs. Flagged for consolidation after the merges.
- **No map tiles.** There is no map library in this app (`tracking-map.tsx` is drawn SVG) and no `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` set. The picker gets its point from GPS or from a village centre and says plainly which one it is holding, which is honest and works offline. A draggable pin on real tiles would be better and is a clean follow-up.
- **`react-hot-toast` added to `customer-pwa`.** `00-BRIEF.md` §6 mandates it and it was not in the package.json. It moves `pnpm-lock.yaml`, which everyone else is also editing — expect a small conflict there and take both sides.
- **The checkout page is only wired at the address section.** Payment is Ekene's and the Place order button is Ifeoma's; I changed the button in one respect only — it refuses when there is no address, rather than sending `place_order` a null `dropoff.address_id`.

---

## Merged with Chinaza's catalogue, and re-verified

`main` moved under me while I was writing this up: `20260912000002` landed and the catalogue
fixtures (`data/menu.ts`, `data/vendors.ts`, `data/categories.ts`) are gone. I merged it in,
and the seam held without a conflict — Chinaza kept the cart wiring in `MenuItemRow` and
retyped it from the fixture's `MenuItem` to her real `CatalogueItem`, so `addItem`,
`setQty` and `useCart` are now driven by real `menu_items` uuids off `customer_catalogue_items`.
That is the whole reason the cart stores ids and quantities and nothing else.

Everything in this report was re-run on the merged branch: typecheck 9/9, lint clean, all 25
screenshots re-shot with no console or page errors. The cart in `cart-360.png` is real
catalogue data, priced by the server, on the merged tree.

*(If `tsc` complains about `.next/types/.../page.js` after a merge that moved a route file,
it is stale build output from a dev server — `rm -rf apps/customer-pwa/.next` and re-run.)*

---

## For whoever picks this up

`dropoff: { address_id }` is all `place_order` needs — Ifeoma's `order__resolve_dropoff` reads `customer_addresses` through `to_regclass`-guarded dynamic SQL and matches on the caller's own `customer_id`, so it needs nothing further from me now the table exists.

The cart API, for Chinaza and Adanna: `addItem(vendorId, menuItemId, qty?, note?)` and `setQty(vendorId, menuItemId, qty)` from `@/lib/cart`, `useCart(vendorId)` from `@/lib/use-cart`. `MenuItemRow` already writes to it — it reads `item.vendorId` and `item.id` off whatever it is handed, so swapping the fixture for real rows needs no change here. The floating cart bar lives in `(customer)/layout.tsx`, so no catalogue page has to know the cart exists.
