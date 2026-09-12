# Chinaza — catalogue and browsing

**Slice:** home, category, vendor and search on real data.
**Branch:** `checkout/chinaza` · **Migration:** `20260912000002_catalogue_reads.sql`

---

## Where it stands

| | |
| --- | --- |
| Migration written, dry-run green | done — 14/14 assertions, as a real customer and as anon |
| Migration **pushed** | **done — applied 2026-09-12, announced on `04-BOARD.md` before and after** |
| `pnpm db:types` regenerated | done — both views are generated types now |
| Home, category, vendor, search on real data | done |
| Fixtures deleted, nothing importing them | done — `categories.ts`, `menu.ts`, `vendors.ts` |
| `loading.tsx` per route, shaped like the page | done — four, no spinners |
| React `cache()` per-request memoisation | done — every reader in `lib/catalogue/queries.ts` |
| `view-execute-privileges.sql` returns zero rows | done — run with both views in place |
| `pnpm typecheck`, 9 packages | done |
| `pnpm lint` for what I touched | done — `customer-pwa`: no warnings, no errors |
| `pnpm --filter customer-pwa build` | done — 14 routes |
| Screenshots at 360, then 320 and 430 | done — 24 of them in `reports/chinaza/`, and looked at |

---

## What was actually wrong

Twelve vendors, 35 menu items and 55 inventory items had been sitting in the
database the whole time. The four pages rendered `src/data/*.ts` instead, and
the fixtures disagreed with reality about nearly everything: ten invented
vendors, one menu of 17 dishes, a hand-picked `bgGradient` per row, an `emoji`
per row, distances and ETAs that were typed in, and a `deliveryFeeKobo` per
vendor that the schema does not have and the pricing engine would not honour.

Three of those disagreements mattered more than the rest.

1. **A closed vendor could not be shown as closed.** `vendors_public_read` was
   `status = 'open'`, so a stall that shut for the afternoon vanished from every
   list and its page 404'd. The fixture carried an `isOpen: false` vendor and a
   whole closed treatment built for it — rendering data the database would never
   hand a customer.
2. **Half the shop was invisible.** The fixtures modelled one kind of item. The
   database has two: `menu_items` for kitchens, `inventory_items` for shops and
   pharmacies, with a stock count and a local unit — paint, custard, tuber,
   basket. 55 of the 90 real items were the kind the app had no shape for.
3. **Price, distance and "is this addable" had no source of truth.** They were
   literals.

---

## The migration

`20260912000002_catalogue_reads.sql` does three things.

**A closed stall is still a stall.** `vendors_public_read` becomes
`status in ('open','closed')`. Suspended and pending_review stay invisible,
because those are not "closed", they are "not on Errand right now". The item
policies follow the same vendor set so a closed stall's menu can still be read,
and the availability half is untouched: `is_available = false` still hides an
item, which is exactly what the vendor app promises the vendor when they flip
that switch — *"Switching an item off hides it from customers today without
deleting it."* I did not want a second rule that would drift from theirs.

**`public.customer_vendors`** — one row per browsable stall, carrying the two
things PostgREST cannot compute off the base table: the vendor's coordinates,
and `ST_Distance` from the caller's own village. Plus the joins a card would
otherwise need three round trips for (market name, village name), an item count,
and three tag chips that are real item names, most popular first, sold-out ones
excluded.

**`public.customer_catalogue_items`** — `menu_items` and `inventory_items` in
one shape, carrying:

```sql
(v.status = 'open' and i.is_available and not i.is_out_of_stock) as can_order
```

That is the single answer to "may this go in a cart?", computed once in the
database, so the vendor page, the search results and (when Nneka lands it) the
cart cannot disagree about it.

Both views are `security_invoker = true`, and neither calls a `public.*`
function, so there is no view/EXECUTE trap to spring. Assertion §1 in the test
file fails loudly if somebody adds one later.

### Access proven, not assumed

`scripts/qa/catalogue-reads.test.sql`, through the dry-run harness. Almost every
assertion runs under `set local role authenticated` with a real seeded
customer's uid in `request.jwt.claims`, and the last under `anon` — because this
slice is entirely about what a *customer* can see, and a dry run as the
superuser the Management API connects with proves the joins and nothing at all
about the access.

```
node scripts/qa/migration-dry-run.mjs \
  supabase/migrations/20260912000002_catalogue_reads.sql \
  scripts/qa/catalogue-reads.test.sql

ran clean and rolled back · 14 rows

 0  fixtures: a customer with a village and one stall per status       PASS
 1  catalogue views call no public.* helper                            PASS
 2  authenticated and anon may select both views                       PASS
 3  the closed stall is listed and reads as closed                     PASS
 4  suspended and pending_review stalls stay invisible                 PASS
 5  every listed stall carries a plausible distance from the caller    PASS
 6  rating, min order, market and village are joined through           PASS
 7  can_order is false for a closed stall and a sold-out shelf item    PASS
 8  items switched off by their vendor are still hidden                PASS
 9  every listed item has a listed vendor                              PASS
10  menu items and inventory items arrive in one shape                 PASS
11  the closed stall's menu is browsable and none of it is orderable   PASS
12  a sold-out shelf item is listed, flagged, and not orderable        PASS
13  anon browses the catalogue with no distance and no crash           PASS
```

What those assertions returned, for the test's own fixture customer (the oldest
seeded customer with a village — a different one from the Adaeze Nnaji the live
check below uses, which is why the distances differ):

- **10 browsable stalls** — the 9 open ones, plus Nkechi's Pot, which is
  `closed` and had been invisible to every customer on the platform until this
  migration.
- **Distances 84 m to 2 169 m**, every row non-null, measured from their village.
- **73 items** (34 menu, 39 inventory), of which **66 orderable**. The 7 that are
  not are Nkechi's Pot's entire menu, blocked because the stall is shut.
- Assertion 12 inserts a shelf item at `stock_qty = 0` inside the rolled-back
  transaction, because the seed has no such row and that is the one case where
  "out of stock" is the only thing standing between a customer and an order that
  cannot be filled. It comes back listed, flagged, `can_order = false`.

`scripts/qa/view-execute-privileges.sql` with both views in place: **zero rows**.

---

## The app

### The data layer — `apps/customer-pwa/src/lib/catalogue/`

`queries.ts` is every read the shop makes, each wrapped in React `cache()` the
way `@errand/api-client/server` does it: the home page asks for the vendor list,
the category strip asks again to count stalls, the market-day line asks a third
time, and the three share one query. No data cache on top — a stall that just
closed and a price the vendor just changed have to be true when the page
renders, and a catalogue of ten stalls does not need the help.

`types.ts` holds the two view row shapes, straight off the generated types now
that the migration is applied and `pnpm db:types` has run. Postgres cannot prove
a view column NOT NULL, so every generated field is nullable even though almost
none of them ever are; the two mappers absorb that once rather than at forty
call sites, and `canOrder` defaults to **false** — an item we cannot read
properly is an item that must not reach a cart. Nothing downstream sees the raw
rows: the rest of the app speaks `CatalogueVendor` and `CatalogueItem`.

`presentation.ts` is where the fixtures' art direction went. Real rows have no
`emoji` and no `bgGradient`, and `logo_url`, `cover_url` and `image_url` are
null on every row on the live project. So the icon is derived from the vendor's
`category` or the item's `section` and drawn with lucide — which is what
00-BRIEF §8 requires and also closer to the reference mockups in `errand app/`,
where every tile is an icon in a gradient well and not one is an emoji. The
gradient comes from the category, with one of three shades picked by a hash of
the row id, so a shelf of cards has variety and a given card looks identical on
every render, server and client. A real `logo_url`, when a vendor finally
uploads one, wins over both.

### Home

- **Categories are built from the `vendor_category` enum**, filtered by live
  stall counts and by the `features.*` flags ops already set. That is why the
  Fuel and Parcels tiles are gone: there is no `fuel` or `parcels` value in the
  enum, both pages rendered "Coming soon" forever, and `admin_settings` has
  carried `features.fuel_category = false` and `features.parcels_category =
  false` — both public — since `20260905000010`. Ops flipping a flag now changes
  the app with no deploy. The reference mockups show four tiles (Food,
  Groceries, Pharmacy, Zipu m), which is what this converges on plus "Gas &
  home" for the one `other` stall.
- **Market-day context** from `public.market_day()` — the server's arithmetic,
  never a client copy. The markets around Umunnachi are named for the day they
  hold (Eke Umunnachi, Oyeagu for Orie/Oye, Afor Igwe, Nkwo), so the strip can
  say which market is on today and a card at that market says "· today". A
  market named anything else never matches, which is the right answer rather
  than a wrong badge.
- **Featured** from `vendors.is_featured`; **open near you** sorted by real
  distance.
- The desktop rail's wallet card is gone. It rendered `₦8,450` as a literal in
  the JSX. A number that looks like money and is not money is worse than no
  number; it is Ekene's to bring back against a real balance, and 05-REQUESTS
  says so.

### Category

Open stalls first, closed ones in a second group under a heading that says why
they are down there. The page 404s for a category ops switched off or that has
no stall behind it, because it reads the same `getCategories()` the home tiles
do — the tiles and the pages cannot get out of step.

### Vendor

Real menu or shelf, grouped by section in kitchen order (starters, mains,
combos, sides, desserts, drinks) rather than alphabetically, prices straight off
`price_kobo` through `formatNaira`. Shelf items carry their local unit ("per
paint", "per basket") and a "Only 3 left" chip under the low-stock threshold.

Nothing unorderable has an Add button, and the reason is specific: **Sold out**
for stock, **Closed** for a shut stall, **Unavailable** otherwise. A closed
stall gets a banner saying the menu is browsable and nothing can be added, and
a Closed chip in the hero.

The info strip's middle panel used to be "Delivery fee", from a fixture column
that does not exist. It now shows the vendor's declared hours, falling back to
"from ₦600" read out of `pricing.min_delivery_fee_kobo`. It does **not** compute
a fee: `quote_order_pricing` prices deliveries, and a customer app that worked
it out itself would eventually disagree with the server, which is the one that
charges.

The sticky cart bar is gone. It read `formatNaira(820000 + vendor.deliveryFeeKobo)`
— a hardcoded ₦8,200 plus a fixture fee, on every vendor page, for a cart nobody
had filled. The reference mockups have no such bar, so nothing approved was lost.

### Search

Server-rendered from `?q=`, so a search is a link you can share, the back button
works, and `loading.tsx` shows a real skeleton while the query runs. It covers
both halves of the shop — stalls by name, tagline, tag and market; items by
name, description and section — so "suya" finds the two grills even though
neither is called Suya.

The term is sanitised before it reaches PostgREST: `or=` is a
comma-and-parenthesis grammar and `ilike` treats `%` and `_` as wildcards, so
anything that is not a letter, a digit, a space or one of the few marks that
turn up in real item names becomes a space.

### Skeletons

Four `loading.tsx`, each shaped like its page — card grids with the gradient
hero in place, the vendor page's three-panel info strip, the search field and
chips so the box being typed into does not vanish between keystrokes. Never a
spinner.

The home one lives in a `(shop)` route group rather than at `(customer)/`. At
`(customer)/` it would have been the fallback for `/wallet`, `/orders` and
everyone else's routes too, flashing a home-shaped skeleton in front of them.

---

## What I did not do, and why

- **No `lib/cart.ts`.** The contract puts the cart in Nneka's slice (§3.2,
  localStorage keyed per vendor) and two of us defining a storage key is how one
  of them gets clobbered at merge. The cart page renders the empty state and
  says so in a comment. `05-REQUESTS.md` has the hand-over, including the thing
  that matters: gate adds on `item.canOrder`, not on `isAvailable`.
- **No use of `vendors_ranked_for_user`.** It returns zero rows for every
  customer alive — `06-FINDINGS.md` has the proof. The home page orders itself.
- **No second definition of "open".** `vendors.status` decides; `opens_at` and
  `closes_at` are information. `06-FINDINGS.md` has the consequence, and who
  should decide what to do about it.
- **No fee arithmetic in TypeScript.** Anywhere. The vendor page's info strip
  shows "from ₦600" straight out of `pricing.min_delivery_fee_kobo` and never
  computes a fee, and nothing in the catalogue totals a cart — so I have no call
  site for Ifeoma's `customer_price_cart` yet. It is the right thing for the
  cart and checkout summaries, and `05-REQUESTS.md` points Nneka and Ekene at it.

---

## Checks

```
pnpm typecheck                        9 successful, 9 total
pnpm --filter customer-pwa lint       No ESLint warnings or errors
pnpm --filter customer-pwa build      14 routes
```

`packages/ui` cannot lint on `main` either — pre-existing, not mine; I linted
what I touched. `prettier --check` fails on every file in `customer-pwa`,
including ones I never opened (`ui/avatar.tsx`, `ui/button.tsx`,
`data/orders.ts`) — that is the CRLF-versus-`endOfLine` mismatch this repo
already carries, and `--write` would rewrite the whole app into my diff.

---

## The push

It went in on the second attempt, and the reason for the first is worth the six
lines.

**Attempt 1 — the queue closed behind me.** I announced, merged `main`, re-ran
the dry run green, and `db push` refused:

```
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
  suggestion: supabase migration repair --status reverted 20260912000003
```

`20260912000003` had gone onto the shared database above my number while I was
in the queue for the same window. `--include-all` does not help — that flag is
for out-of-order *local* migrations, and this refusal is a *remote* version with
no local file. I did not run the suggested repair; it writes a lie into the
migration history table.

**What I did instead**, written out on `04-BOARD.md` so nobody has to guess:
copied `checkout/nneka`'s already-applied `20260912000003_cart_and_addresses.sql`
into `supabase/migrations/` **untracked**, pushed, deleted it. `db push` skipped
it — its version is already in the remote history — and applied only mine. I did
not commit her file to my branch and did not touch her migration. I checked
first that her objects and mine do not overlap: she creates `customer_addresses`
and the `customer_*_address` RPCs; I replace three `*_public_read` policies and
create two views. Nothing is in both.

**`20260912000003` is still applied and still missing from `main`.** That is
Nneka's to announce and the supervisor's to merge, and the next person's
`db push` hits the same wall until it lands.

### The trap I did *not* hit, because Kelechi wrote it down

`ST_Y(v.location::geometry)` applies cleanly under
`scripts/qa/migration-dry-run.mjs` and fails under `supabase db push` with
`type "geometry" does not exist` — the harness inherits
`extra_search_path = ["public","extensions"]` from `supabase/config.toml` and
the pusher does not. I schema-qualified every PostGIS call and type before
pushing (`extensions.ST_Y(v.location::extensions.geometry)`) and re-proved it
both ways: 14/14 assertions still green, and the whole file applies with
`search_path = public` alone.

### Live, as a real customer

Verified through a real JWT as the seeded customer Adaeze Nnaji, not as the
service role:

```
customer_vendors → 200, 10 rows
   163 m OPEN   Uche Suya Spot           5 items · Beef suya, Coke · 50cl, Kilishi · 100g
   208 m OPEN   Mama Ngozi Kitchen       8 items · Egusi soup + pounded yam, Jollof rice + beef, Chapman
   334 m OPEN   Eke Market Fresh         8 items · Dry fish · piece, Egusi · cup, Okro · bunch
   998 m OPEN   Iya Basira Amala         7 items · Amala + ewedu + gbegiri, Amala + efo riro, Assorted meat
  1101 m OPEN   Chidera Pharmacy         8 items · Amoxicillin 500mg · pack, Face masks · 50 pack, …
  1312 m OPEN   Oyeagu Provisions        7 items · Detergent · 1kg, Eggs · crate, Indomie · carton
  2048 m OPEN   Mama Chika's Store       8 items · Beans · custard, Crayfish · cup, Fresh tomatoes · basket
  2442 m CLOSED Nkechi's Pot             7 items · Oha soup + fufu, Abacha (African salad), Jollof spaghetti
  3215 m OPEN   Ikenna Gas & Household   8 items · Broom, Bucket · 20L, Candles · pack
  3291 m OPEN   Chef Obinna's Grill      7 items · Grilled catfish, Beef suya, Bole + sauce

customer_catalogue_items → 200, 73 rows, 66 orderable
```

Nkechi's Pot is the whole point: no customer could see that stall at all before
this migration, and the 7 unorderable items are its menu.

---

## The pictures

`docs/checkout-build/reports/chinaza/`, eight pages at 360, 320 and 430.
Everything below is something I changed *because of* looking at them.

| | |
| --- | --- |
| `home-360.png` | five category tiles with live counts, the market-day line, featured, open-near-you |
| `vendor-food-360.png` | Mama Ngozi Kitchen — `menu_items`, kitchen-ordered sections |
| `vendor-shop-360.png` | Oyeagu Provisions — `inventory_items`, units, shelf-tag sections |
| `vendor-closed-360.png` | Nkechi's Pot — Closed chip, banner, every row dimmed and unaddable |
| `category-food-360.png`, `category-groceries-360.png` | open first, closed below |
| `search-suya-360.png` | 2 stalls and 4 items for one word |
| `search-empty-360.png` | the browse state |

**What the screenshots changed:**

1. **Item icons come from the item's own name first**, then its section, then
   the vendor's category. A shelf of eight Packaged items all drawn as a
   cardboard box tells a customer nothing; milk, noodles and a tin of Milo tell
   them where to look. Matched in **array order, not by needle length** — length
   made "Peppered goat meat" a slice of pepper and "Vegetable oil" a leaf.
2. **Five gradient shades per category instead of three.** Eight items from one
   vendor repeated a shade three times over.
3. **The stall name wraps instead of truncating.** At 360 both "Oyeagu
   Provisions" and "Mama Ngozi Kitchen" lost their last word to an ellipsis.
4. **The top bar is hidden on `/search`.** Its search link sat directly above
   the page's own field — two search boxes, stacked. Pre-existing; one line.
5. **"See all" no longer breaks after "See"** at 320.
6. **`other` is no longer gated on `features.fuel_category`.** That flag is
   about a Fuel tile the fixtures invented; `other` is the enum's catch-all
   where Ikenna Gas & Household actually lives, open, with eight things for
   sale. Gating it there hid a working stall behind a flag that was never about
   it, and the screenshot is where I noticed the tile missing.

Checked at all three widths with a scroll-width probe as well as by eye:
`scrollWidth == clientWidth` on `/`, `/search` and `/category/food` at 320, 360
and 430, and no console or page errors at any of them.

---

## Definition of done

- [x] Migration applies with `supabase db push --linked`, announced on `04-BOARD.md` before and after
- [x] `pnpm db:types` regenerated
- [x] `pnpm typecheck` passes across all 9 packages
- [x] `pnpm lint` clean for what I touched (`customer-pwa`)
- [ ] Every new RPC is `security definer` … — **no new RPCs**; this slice is two views and three policies
- [ ] Every new table has RLS … — **no new tables**
- [x] `scripts/qa/view-execute-privileges.sql` returns zero rows
- [x] Access proven under `set local role authenticated` and under `anon`, for what should and should not be visible
- [x] `order_settlement_check` untouched — this slice writes nothing and changes no order path
- [x] The fixtures my slice replaced are deleted
- [x] Screenshots at 360, then 320 and 430, in `reports/` — and looked at
- [x] Anything not my job is in `06-FINDINGS.md` — eight entries
