# Ifeoma - order creation core

Branch `checkout/ifeoma` · migration `20260912000001_order_creation.sql` · **applied to the shared database 2026-09-12**

---

## What this slice does

Errand could not take an order from a customer. There was no order-creating RPC in thirty-nine migrations, `orders` has read policies and deliberately no insert policy, and every one of the 404 orders in the database was written by the seed or a QA script holding the service key.

There is now a front door. `place_order(jsonb)` takes a cart, prices it on the server, writes the order, its items and its timeline in one transaction, and hands the money to a seam Ekene will implement. `quote_order_pricing`, which Nkiru built during the money build and which had no consumer anywhere in the platform, now has one.

### Shipped

| Function                                                                                                                          | Grant                        | What it is                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `place_order(jsonb)`                                                                                                              | `authenticated`              | Contract section 2. The front door.                                                                           |
| `customer_price_cart(jsonb)`                                                                                                      | `authenticated`              | The checkout summary: the same numbers, from the same path, writing nothing. Not in the contract - see below. |
| `admin_order_price_check(uuid)`                                                                                                   | `authenticated`, admin-gated | Audits one order's pricing without raising.                                                                   |
| `order__validate_cart(uuid, jsonb)`                                                                                               | internal                     | **Seam 1.** Every price read from `menu_items`.                                                               |
| `order__price(jsonb, jsonb)`                                                                                                      | internal                     | **Seam 2.** Delegates to `quote_order_pricing`. Adanna replaces the body for custom errands.                  |
| `order__take_payment(uuid, payment_method, bigint, text)`                                                                         | internal                     | **Seam 3, stub.** Returns `{"state":"pending"}`. Ekene replaces the body.                                     |
| `order__price_check(uuid)`                                                                                                        | internal                     | Contract section 2.2. Runs inside `place_order` and stands alone.                                             |
| `order__prepare`, `order__resolve_dropoff`, `order__scan_client_prices`, `order__payment_view`, `order__response`, `order__audit` | internal                     | Supporting.                                                                                                   |

New column `orders.idempotency_key` with a partial unique index on `(customer_id, idempotency_key)`. New settings `orders.max_items_per_order` = 40 and `orders.allow_scheduled` = false, both with `key-meta.ts` entries in the `timings` group. **No `orders.min_basket_kobo`** - the contract's own default for it is "reuse existing `pricing.min_order_kobo`", so I reused it rather than creating a second answer to one question (`07-LOG.md`).

**`orders` RLS is unchanged and still has no insert policy.** `place_order` is the only writer.

---

## The three rules

**The client never sends a price.** `order__scan_client_prices` walks the whole payload recursively - not just the keys `place_order` happens to read - and refuses it outright if any key ending in `kobo` appears anywhere except the exact dotted paths `tip_kobo` and `errand.budget_kobo`. Ignoring an unknown key is safe today and becomes a silent acceptance the moment somebody adds a field that reads it; refusing means the client cannot even ask. Proved two ways: a payload carrying `items[].unit_price_kobo` is refused, and so is a top-level `total_kobo`.

**Idempotency is not optional.** The key is required, scoped to the customer, and a repeat returns the existing order having written nothing - not even an audit row. Two mechanisms: a `pg_advisory_xact_lock` on `(customer, key)` so the second of two simultaneous taps waits for the first and takes the replay path, and the partial unique index underneath as the structural guarantee. The replay's `payment` block is rebuilt from `orders.status` and the order's latest `payment_intents` row rather than cached, so a double-tapped Pay gets the same checkout url the first tap did, not a stale copy of the first reply.

**An order never reaches a vendor before its money is real.** `settled` moves the order to `vendor_pending` in the same transaction, notifies the vendor owner and audits `order.payment_settled`. Anything else leaves it `created`. `vendor_orders_queue` already ended `where o.status <> 'created'`, written months before `created` meant anything - so giving it meaning cost zero lines in the vendor app.

---

## Evidence

### A real order, committed to the shared database

Placed through `place_order` as a real seeded customer, under `set local role authenticated` with that customer's uid in `request.jwt.claims`. Not from a superuser connection.

```
who: auth.uid() = 5586eb20-7235-492c-b09a-64109c30bdd8 (Chiamaka Nwachukwu)
     current_user = authenticated
     vendor = Mama Ngozi Kitchen
```

**`place_order` returned**

```json
{
  "ref": "E14409",
  "status": "created",
  "order_id": "4a6dddc1-64a7-448a-b916-01ce14a8deca",
  "subtotal_kobo": 580000,
  "delivery_fee_kobo": 113100,
  "service_fee_kobo": 14500,
  "tip_kobo": 30000,
  "total_kobo": 737600,
  "currency": "NGN",
  "replayed": false,
  "payment": {
    "state": "pending",
    "method": "card",
    "authorization_url": null,
    "reference": null,
    "intent_id": null
  }
}
```

**`orders`**

```json
{
  "id": "4a6dddc1-64a7-448a-b916-01ce14a8deca",
  "ref": "E14409",
  "type": "vendor_order",
  "status": "created",
  "currency": "NGN",
  "customer_id": "5586eb20-7235-492c-b09a-64109c30bdd8",
  "vendor_id": "e4aeac0d-0652-43cc-a297-0f0e2aad6f6d",
  "subtotal_kobo": 580000,
  "delivery_fee_kobo": 113100,
  "service_fee_kobo": 14500,
  "tip_kobo": 30000,
  "total_kobo": 737600,
  "runner_fee_kobo": 113100,
  "distance_meters": 1800,
  "payment_method": "card",
  "delivery_village_id": "49d94153-559f-4783-a0e4-72cd72f440df",
  "dropoff_address_line1": "7 Nkwo Market Road",
  "dropoff_address_line2": "Opposite the water tank",
  "dropoff_label": "Home",
  "notes_for_vendor": "Please pack the stew separately.",
  "notes_for_runner": "Green gate.",
  "idempotency_key": "ifeoma-evidence-2026-09-12",
  "placed_at": "2026-09-12T02:22:06.989456+00:00",
  "runner_id": null,
  "pickup_code": null,
  "eta_minutes": null
}
```

`ref` was never sent and never set by me - `generate_order_ref` is a before-insert trigger. `distance_meters` is PostGIS measuring the vendor's stored point to the dropoff, not a number the client supplied.

**`order_items`** - both prices read from `menu_items`, neither from the payload:

```json
[
  {
    "name": "Ofe nsala + fufu",
    "qty": 1,
    "unit_price_kobo": 420000,
    "subtotal_kobo": 420000,
    "notes": "no pepper",
    "source_type": "menu_item",
    "source_id": "66ff3203-74bd-463c-85b3-43ee9830ef18"
  },
  {
    "name": "Moi moi",
    "qty": 2,
    "unit_price_kobo": 80000,
    "subtotal_kobo": 160000,
    "notes": null,
    "source_type": "menu_item",
    "source_id": "09187f1f-d80c-407f-be51-ca8c08d5fa7a"
  }
]
```

**`order_events`** - one row, the type the seed and every other writer on this platform use for this moment:

```json
[
  {
    "type": "created",
    "actor_id": "5586eb20-7235-492c-b09a-64109c30bdd8",
    "payload": {
      "source": "place_order",
      "type": "vendor_order",
      "items": 2,
      "units": 3,
      "subtotal_kobo": 580000,
      "delivery_fee_kobo": 113100,
      "service_fee_kobo": 14500,
      "tip_kobo": 30000,
      "total_kobo": 737600,
      "distance_meters": 1800,
      "payment_method": "card",
      "idempotency_key": "ifeoma-evidence-2026-09-12"
    }
  }
]
```

**`audit_log`** - `order.placed` and `order.payment_initiated`, actor resolved from the JWT.

### The double-tap

The identical payload, sent again:

```json
{
  "same_order": true,
  "replayed": "true",
  "orders_with_this_key": 1,
  "order_items": 2,
  "order_events": 1,
  "audit_rows": 2
}
```

Same `order_id`, same `ref`, same total, `replayed: true`, and every count unchanged. Nothing was written - not an order, not an item, not an event, not an audit row.

### `order__price_check` on that order

```json
{
  "balanced": true,
  "ref": "E14409",
  "lines": 2,
  "items_sum_kobo": 580000,
  "subtotal_kobo": 580000,
  "delivery_fee_kobo": 113100,
  "service_fee_kobo": 14500,
  "tip_kobo": 30000,
  "total_kobo": 737600,
  "runner_fee_kobo": 113100
}
```

### Arriving in `vendor_orders_queue`

This is the half the stub cannot reach, so it is proved in a transaction that ends in `rollback`, with seam 3 temporarily returning `settled` - the only way to exercise my transition before Ekene's migration lands. Read **as the vendor's own owner**, under RLS, not from the superuser connection.

`place_order` returned:

```json
{
  "ref": "E14408",
  "status": "vendor_pending",
  "payment": { "state": "settled", "method": "wallet", "reference": "QA_qa-settled-1" },
  "subtotal_kobo": 1605500,
  "delivery_fee_kobo": 125385,
  "service_fee_kobo": 30000,
  "tip_kobo": 20000,
  "total_kobo": 1780885
}
```

and `select * from public.vendor_orders_queue` as the owner:

```json
[
  {
    "ref": "E14408",
    "stage": "new",
    "customer_name": "Somto Igwe",
    "items_summary": "2x Chicken suya platter, 1x Grilled catfish",
    "items_count": 2,
    "units_count": 3,
    "total_kobo": 1780885,
    "dropoff_address": "12 Afor Igwe Road",
    "village_name": "Nkwelle",
    "distance_meters": 2430,
    "age_seconds": 0,
    "accept_seconds_left": 300
  }
]
```

and the vendor was told:

```json
[
  { "channel": "in_app", "template_key": "order_placed", "status": "sent" },
  { "channel": "push", "template_key": "order_placed", "status": "pending" }
]
```

The same order at `status = 'created'` is **absent** from that view, asserted separately.

### The acceptance suite

`scripts/qa/place-order.test.sql` - **39 assertions, 39 pass, 0 fail.**

```
node scripts/qa/migration-dry-run.mjs   supabase/migrations/20260912000001_order_creation.sql   scripts/qa/place-order.test.sql
```

Everything the task asked for, plus the access proofs:

| #     | What                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1-6   | Grants, policies and settings read from `pg_*`, so a superuser connection cannot make them look right. `authenticated` may execute `place_order`, `customer_price_cart` and `admin_order_price_check` and nothing else; `anon` may execute none; every `order__*` is unreachable from both; every new function is `security definer` with a pinned `search_path`; `orders` still has zero insert policies; the unique index is per customer. |
| 7     | `auth.uid()` is the customer and `current_user` is `authenticated`.                                                                                                                                                                                                                                                                                                                                                                          |
| 8-12  | The good order: `customer_price_cart` and `place_order` agree to the kobo; the row, the items and the event.                                                                                                                                                                                                                                                                                                                                 |
| 13    | **The double-tap** - same order back, `replayed: true`, counts unchanged.                                                                                                                                                                                                                                                                                                                                                                    |
| 14-15 | **A cart carrying a price** - `items[].unit_price_kobo` and a top-level `total_kobo`, both `client_price_forbidden`.                                                                                                                                                                                                                                                                                                                         |
| 16    | **An item belonging to another vendor** - `item_wrong_vendor`.                                                                                                                                                                                                                                                                                                                                                                               |
| 17    | **The item cap** - `too_many_items`.                                                                                                                                                                                                                                                                                                                                                                                                         |
| 18-21 | No idempotency key; cash while `runner.cash_enabled` is off; a dropoff with no point; someone else's saved address.                                                                                                                                                                                                                                                                                                                          |
| 22-24 | A customer calling `order__validate_cart` or `order__price_check` directly gets `permission denied`; a customer calling the admin wrapper gets `forbidden`. Runtime, not catalogue.                                                                                                                                                                                                                                                          |
| 25    | A `created` order is invisible to `vendor_orders_queue`.                                                                                                                                                                                                                                                                                                                                                                                     |
| 26    | **A stale price** - the menu price moves between the cart being built and Pay being pressed; the customer is charged today's price.                                                                                                                                                                                                                                                                                                          |
| 27-28 | **A basket under the minimum**; an item taken off the menu.                                                                                                                                                                                                                                                                                                                                                                                  |
| 29    | Every refused payload left nothing behind.                                                                                                                                                                                                                                                                                                                                                                                                   |
| 30-32 | The settled path, the queue arrival under the vendor's own JWT, the notification.                                                                                                                                                                                                                                                                                                                                                            |
| 33-36 | The audit trail; `order__price_check` green on all three orders, and raising `price_mismatch` on a tampered total and on items that do not add up.                                                                                                                                                                                                                                                                                           |
| 37    | **`order_settlement_check` passes on all 316 delivered orders.**                                                                                                                                                                                                                                                                                                                                                                             |
| 38    | Nothing outside this file's own three orders was written.                                                                                                                                                                                                                                                                                                                                                                                    |

Most of these run under `set local role authenticated`. A dry run proves arithmetic, not access.

### PostgREST actually routes it

The one class of bug a SQL-only test cannot see is the schema cache. `node .qa/rest-probe.mjs`:

```
anon key, no user session      HTTP 401  permission denied for function place_order
service role, no JWT subject   HTTP 403  not_authenticated  (hint: place_order resolves the
                                         customer from the JWT. It never takes a customer id.)
customer_price_cart, anon      HTTP 401  permission denied for function customer_price_cart
```

Routed, not 404. `anon` refused at the grant. A caller with no JWT subject reaches the function and is refused by its own guard.

### The other checks

- `scripts/qa/view-execute-privileges.sql` - **zero rows.** I add no views, but a view of somebody else's over my revoked internals would show here.
- `pnpm db:types` regenerated.
- `pnpm typecheck` - **9 of 9 packages pass.**
- `pnpm --filter @errand/admin-web lint` - clean, and `prettier --check` clean on `key-meta.ts` and every doc I touched. `packages/ui` and `prettier --check scripts/seed-demo.mjs` fail on `main` and I touched neither.

---

## Judgement calls, all logged in `07-LOG.md`

- **No `orders.min_basket_kobo`.** The contract's default for it is "reuse `pricing.min_order_kobo`". Seam 1 enforces the vendor's own floor (early, no dropoff needed); seam 2 enforces the quote's `meets_minimum`, the stricter of vendor and category. One error code, `below_minimum_basket`.
- **Seam 2's `total_kobo` excludes the tip**, and `place_order` recomputes the sum rather than trusting it. Seam 2 is the one part of this path somebody else rewrites; a body that folded the tip into its total would overcharge silently. It raises `price_mismatch` naming both figures instead.
- **`customer_price_cart` is an addition nobody asked for.** Without it the checkout page has one way to show a total: add menu prices up in TypeScript, which is exactly the client-side pricing this slice exists to end. Logged, and announced to Chinaza, Nneka and Ekene in `05-REQUESTS.md`.
- **`place_order` writes `custom_errand_details` itself.** Otherwise Adanna would have to edit `place_order` to write it, and one editor of that function is what makes the seams safe. She replaces the body of `order__price` and nothing else.
- **A saved address is resolved through `to_regclass` and dynamic SQL**, because `customer_addresses` is `20260912000003` and mine is `20260912000001`. No dependency on a higher number; the branch starts working the moment Nneka lands, with no line changing in my file. Until then it raises `addresses_not_available` and names her migration.
- **The item cap counts units, not lines.** Forty lines of one is a shopping list; one line of forty is the abuse.
- **`orders.max_active_per_customer` is not enforced.** It exists, ships at 3, and nothing reads it - but it is not in my contract and enforcing it silently would break the next agent who places four test orders. In `06-FINDINGS.md`.

---

## Definition of done

- [x] Migration applies with `supabase db push --linked`, announced on `04-BOARD.md` before and after
- [x] `pnpm db:types` regenerated
- [x] `pnpm typecheck` passes across all 9 packages
- [x] `pnpm lint` clean for what I touched (`admin-web`; `packages/ui` and `seed-demo.mjs` fail on `main` and are not mine)
- [x] Every new RPC is `security definer`, sets `search_path`, resolves the caller itself, and writes an audit row - asserted from `pg_proc`, test 3
- [x] Every new table has RLS with real policies - **no new tables**; one new column on `orders`, whose RLS is unchanged
- [x] `scripts/qa/view-execute-privileges.sql` returns zero rows
- [x] Access proven under `set local role authenticated`, for roles that should and should not have it
- [x] `order_settlement_check` still passes on every delivered order (316 of them, test 37)
- [x] Anything outside my slice is in `06-FINDINGS.md` - eleven entries
- [x] `place_order` to contract section 2, one transaction, idempotent
- [x] Seams 1 and 2 real; seam 3 stubbed and commented with Ekene's name
- [x] `order__price_check` raising `price_mismatch` and naming each component
- [x] Settings and `key-meta.ts` entries for the `orders.*` keys
- [x] RLS on `orders` unchanged - no insert policy added
- [x] Audit action `order.placed`
- [x] `scripts/qa/place-order.test.sql` proving all six named cases and thirty-three more

**Not done, and why:**

- **Screenshots at 360 / 320 / 430.** My slice has no UI. I touched one TypeScript file, `key-meta.ts`, which adds two rows to the admin settings table; the page renders them through the same integer and boolean editors every other row uses. There is nothing of mine to photograph.
- **"The fixtures your slice replaced are deleted."** I replaced none. `apps/customer-pwa/src/data/` is untouched because I built no page - Chinaza, Nneka, Ekene and Somto own the pages that will delete those. Noted in `06-FINDINGS.md` so nobody ticks this box on my behalf.
- **The committed settled order.** The order I placed for real sits at `created`, which is correct: seam 3 is a stub and no money has moved. I proved the settled half in a rolled-back transaction rather than committing a `vendor_pending` order with no payment behind it, which the vendor app and dispatch would then work on for real. Asked the supervisor in `05-REQUESTS.md` whether they would rather have one.
- **Custom errands cannot yet be placed.** `order__price` raises `custom_errand_pricing_not_implemented` naming Adanna and her migration. Everything else on that path - the payload scan, the `custom_errand_details` row, the validation - is built and waiting.

---

## For whoever picks this up

`place_order` is the one function only I edit. Everything another slice needs is behind a seam:

- **Ekene** replaces the body of `order__take_payment`. Full brief in `05-REQUESTS.md`, including the one thing he cannot do from inside it - record a failed attempt, because the transaction is discarded.
- **Adanna** replaces the body of `order__price`. `place_order` already writes her detail row.
- **Nneka** needs to do nothing; `address_id` starts resolving the moment `customer_addresses` exists.
- **Chinaza, Nneka, Ekene** should call `customer_price_cart` for the checkout summary rather than pricing anything in TypeScript.

---

# Addendum · `20260912000007_order_cart_inventory.sql` — a cart line may name an inventory item

Contract §5b, correction 2, raised by me while building `000001` and confirmed by the supervisor. **Written, proven, committed (`388f7c6`) — and not yet pushed, because the push queue is stuck on somebody else's migration. See "Blocked" below.**

## What was wrong

`20260912000001` shipped a menu-only cart because the frozen contract's payload carried only `menu_item_id`. That left **five of the nine open vendors unorderable** — I reported four; the supervisor corrected me, and Ikenna Gas & Household is the fifth:

| Vendor                                                                       | Category  | Menu items | Inventory items |
| ---------------------------------------------------------------------------- | --------- | ---------- | --------------- |
| Eke Market Fresh                                                             | groceries | 0          | 8               |
| Mama Chika's Store                                                           | groceries | 0          | 8               |
| Oyeagu Provisions                                                            | groceries | 0          | 8               |
| Chidera Pharmacy                                                             | pharmacy  | 0          | 8               |
| Ikenna Gas & Household                                                       | other     | 0          | 8               |
| Chef Obinna's Grill · Mama Ngozi Kitchen · Uche Suya Spot · Iya Basira Amala | food      | 6–8        | 0               |

The strongest evidence that this was an oversight and not a scope decision is in the data: `order_items` has checked `source_type in ('menu_item','inventory_item','custom')` since the first schema, and the seeded database already held **429 inventory order lines against 375 menu ones**. More of this platform's order history is groceries than is food. Only the front door disagreed.

## What changed

A new migration, because `000001` is applied and a pushed migration cannot be edited. Three function bodies replaced; no signature moved, no table touched, nothing dropped.

- **`order__validate_cart`** — a line names **either** `menu_item_id` **or** `inventory_item_id`. Both is `bad_cart_line` ("A line is one item"), neither is `bad_cart_line`. One order may mix the two where a vendor stocks both.
- **The line is a snapshot.** `name`, `unit` and `unit_price_kobo` are written from whichever catalogue the line came from, because `order_items`' own comment says never join back for historical accuracy. A menu line has no `unit`; an inventory line carries `piece`, `bunch`, `litre` and so on.
- **New error, `insufficient_stock`**, counted **cumulatively across the cart** — two lines of three for one item against a shelf of five is refused, which a per-line check would have let through.
- **`order__price`** reads the line total under its real column name, falling back to the old key.
- **`place_order`** writes `subtotal_kobo` and records `menu_lines` / `inventory_lines` on the `created` event.
- **`customer_price_cart` needed no change** — it returns seam 1's lines untouched, so an inventory line reaches the checkout summary with its unit and price already in it. Asserted anyway.

## Stock: validated, deliberately not decremented

The coordinator asked me to decide and to say so plainly. **I validate stock and do not decrement it.** Four reasons, and they compound:

1. **There is nowhere to give it back.** Nothing expires a `created` order — no job, no cron, no timeout — so an abandoned Paystack redirect would hold its stock permanently. No cancellation path restores inventory either: `vendor_order_decision`, the admin cancel and the customer cancel all end an order without touching it, and `inventory_event_type`'s `return` value is written by nothing.
2. **A decrement with no release is worse than none.** The `inventory_items_availability` trigger flips `is_available` to false the moment stock hits zero, so a handful of abandoned checkouts would remove a well-stocked item from the catalogue for every other customer until the vendor restocked by hand. A phantom stock-out is a bigger problem than the one it solves.
3. **Every correct place to record the sale belongs to somebody else** — the vendor accepting and packing (`vendor_order_decision`), or the rider delivering (`runner_confirm_delivery`). Both are outside this build, which `00-BRIEF.md` says does not change vendor or settlement behaviour.
4. **Nothing here has ever decremented stock for an order.** All 429 existing inventory order lines were written without one and `inventory_events` holds zero `sale` rows. Making `place_order` the single exception would leave the catalogue disagreeing with itself depending on which path wrote the order.

What stays open: two customers racing for the last unit. The platform already answers that — the vendor has five minutes, is looking at their own shelf, and declining refunds the customer in full.

What a complete answer needs, for whoever builds it: decrement in `vendor_order_decision` on accept, writing `inventory_events` (`sale`, `related_order`) in the same transaction; restore on every terminal cancellation with a matching `return`; and expire `created` orders on a timer. Four owners. In `06-FINDINGS.md`.

**Test 5 asserts the non-decrement**, so changing this decision fails a test rather than passing quietly.

## Evidence

`scripts/qa/order-cart-inventory.test.sql` — **24 assertions, 24 pass, 0 fail**, against the live database in a rolled-back transaction, behavioural ones under `set local role authenticated`.

| #     | What                                                                                                                                                                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Five open vendors stock inventory and have no menu row; four have menus. Read from the live catalogue, not asserted from memory.                                                                                                                                                                        |
| 2-4   | **A grocery order can be placed** — priced from `inventory_items`, and the `created` event counts each catalogue separately.                                                                                                                                                                            |
| 3     | `order_items` are inventory snapshots: `source_type`, `unit`, `name` and `unit_price_kobo` all from `inventory_items`.                                                                                                                                                                                  |
| 5     | **Stock is validated and not decremented**, and no `inventory_events` row is written. (First written as a customer, where `inventory_events` is invisible under RLS and the count came back zero — it now runs as the superuser. A test that passes for the wrong reason is worse than one that fails.) |
| 6     | `customer_price_cart` renders an inventory line with its unit and both total keys.                                                                                                                                                                                                                      |
| 7-8   | `insufficient_stock`, per line and **cumulatively across two lines of the same item**.                                                                                                                                                                                                                  |
| 9     | A sold-out item gives `item_not_available`.                                                                                                                                                                                                                                                             |
| 10-11 | A line naming both catalogues, and one naming neither.                                                                                                                                                                                                                                                  |
| 12-13 | A menu uuid sent as an inventory id gives `item_not_found`; another vendor's inventory item gives `item_wrong_vendor`.                                                                                                                                                                                  |
| 14    | A client price on an inventory line is still `client_price_forbidden`.                                                                                                                                                                                                                                  |
| 15    | Every refused payload left nothing behind.                                                                                                                                                                                                                                                              |
| 16    | **One order mixing a menu line and an inventory line** — against a vendor given both catalogues inside the transaction, since no seeded vendor has both.                                                                                                                                                |
| 17    | The grocery category floor (200,000 kobo, twice food's) bites even with the vendor's own floor set to zero.                                                                                                                                                                                             |
| 18-19 | A paid grocery order reaches `vendor_pending` and appears in the grocer's own queue under RLS.                                                                                                                                                                                                          |
| 20-21 | `order__price_check` balances all three orders; `order_settlement_check` still passes on every delivered order.                                                                                                                                                                                         |
| 22    | The three replaced functions kept their grants — `create or replace` preserves the ACL, and this proves it rather than assuming it.                                                                                                                                                                     |

**Regression: `scripts/qa/place-order.test.sql` — 39/39 still green** with `000007` on top. Food orders are unaffected.

## Blocked, and not by this code

`20260912000007` cannot be pushed. `supabase migration list --linked`:

```
local=20260912000001   remote=20260912000001
local=(none)           remote=20260912000003     <- applied, but not on main
local=20260912000007   remote=(none)             <- mine, ready
```

`20260912000003` is applied to the shared database and its file exists only on `checkout/nneka`, so every agent whose branch lacks it now gets `LegacyDbPushMissingLocalError` on `db push` — me included. This is the exact hazard `04-BOARD.md` warns about in bold.

**The fix is one merge:** `checkout/nneka` into `main`, then everyone runs `git merge main` and pushes.

I did not work around it. In particular I did not run the CLI's own suggestion, `supabase migration repair --status reverted 20260912000003`, which would record an applied migration as reverted while its tables still exist — and I did not copy her file into my branch, which would collide with the supervisor's merge of hers. Raised on the board, in `05-REQUESTS.md` and in `07-LOG.md`. I will push and announce the moment `main` has it.

Second hazard flagged for the supervisor: with `000001`, `000003` and then `000007` applied, the remaining `000002` and `000004`-`000006` are all numbered below the highest applied migration, and CLI 2.117 may need `--include-all`. Worth deciding before four more agents hit it and reach for `repair`.

## Still outstanding after this addendum

- **`pnpm db:types` deliberately not regenerated.** `000007` changes no signature and no column, so nothing of mine moved — and regenerating now would be actively wrong: `db:types` reads the live database, where `20260912000003` is already applied, so it would write Nneka's `customer_addresses` types into my branch (I checked: line 567 of a throwaway generation). `packages/db-types/src/database.ts` on this branch stays as it was after `000001`. In `06-FINDINGS.md`, with a suggestion that the supervisor regenerate once per wave instead of each agent regenerating.
- Everything in the main report's "Not done, and why" still stands.

---

# Addendum 2 · `20260912000007` is applied, and the pre-push guard

## `20260912000007_order_cart_inventory.sql` — **APPLIED 2026-09-12**

`main` merged first (doc-only conflicts in the three append-only coordination
files, resolved by keeping both sides; the board's status table had a duplicated
Chinaza/Nneka row pair from an earlier merge, de-duplicated). Both suites re-run
against the database **as it now stands**, with Chinaza's `000002` and Nneka's
`000003` applied:

- `scripts/qa/order-cart-inventory.test.sql` — **26/26**
- `scripts/qa/place-order.test.sql` — **39/39** (regression)
- `scripts/qa/view-execute-privileges.sql` — zero rows
- `supabase migration list --linked` — `000001`, `000002`, `000003`, `000007` all local **and** remote

Announced on `04-BOARD.md` before and after. **Five vendors — Eke Market Fresh,
Mama Chika's Store, Oyeagu Provisions, Chidera Pharmacy and Ikenna Gas &
Household — can be ordered from for the first time.**

Worth noting: Nneka's `customer_addresses` now exists, so the `to_regclass`
branch in `order__resolve_dropoff` has gone live on its own, exactly as designed
— test 21 now returns `address_not_found` where it previously returned
`addresses_not_available`, and the assertion accepted either from the start.

## `scripts/qa/prepush-migration-guard.mjs` — the rule, enforced

```
node scripts/qa/prepush-migration-guard.mjs && npx supabase db push --linked
```

Exit **0** safe to push · **1** the queue is broken · **2** could not check.

It refuses when a version applied to the database has no local file (you are
already blocked) or has one that is not on `main` (everyone else is, or is about
to be). Those are the same rule from two sides, and the second is the one worth
catching because it fires while the damage is still one merge away.

Three decisions inside it:

- **It fails closed.** If the remote state cannot be read — not linked, no
  network, CLI error — it exits 2 and says it did not check. A guard that returns
  green when it is broken launders "I did not check" into "I checked and it is
  fine", which is worse than no guard.
- **It names the trap it must never recommend.** The CLI offers
  `migration repair --status reverted` at exactly the moment that looks sensible,
  and the suggestion grows an argument every time another agent pushes. The
  guard's failure text says the fix is a merge, and the self-test asserts that
  text is there so it cannot be quietly dropped.
- **It does not fire on your own unpushed migration.** A guard that cried wolf
  about the file you are about to push would be switched off within a day.

### The self-test

`node scripts/qa/prepush-migration-guard.selftest.mjs` — **10/10.**

It runs the shipped script as a child process through `--fixture`, so exit codes
and the wording an agent actually reads are covered rather than a
re-implementation of the rule that could drift from it.

| Case                                  | Expect                                         |
| ------------------------------------- | ---------------------------------------------- |
| Aligned, nothing to push              | pass                                           |
| Your own unpushed migration           | pass, and names what it will apply             |
| On `main`, not yet applied anywhere   | pass                                           |
| Applied with no local file            | **caught**, says you are blocked               |
| Applied, file local but not on `main` | **caught**, says every agent is blocked        |
| The real incident, the moment before  | green                                          |
| The real incident, one branch in      | red, naming `000003`                           |
| The real incident, both branches in   | red, naming **both**, and "The fix is a merge" |
| After the two merges                  | green, `000007` ready                          |
| Remote state unreadable               | **exit 2**, "not a pass" — never 0             |

The three healthy cases are there deliberately: a guard hard-wired to fail passes
every "it catches the bug" test and no others.

**Verified live.** Run against this worktree right now it goes red on
`20260912000007`, which I pushed minutes ago and which is not yet on `main`. That
is correct, not a false positive — during that window every agent whose branch
lacks the file is genuinely blocked, and being told so is the nudge that would
have prevented the incident. It goes green the moment this branch is merged. The
one risk, noted in `06-FINDINGS.md`: if that window is routinely long the guard
will be red often enough that people stop reading it, and the answer to that is
faster merges, not a quieter guard.

## Chinaza's two questions, answered

- **`can_order` and seam 1.** All three of her conditions match mine
  (`vendor_not_open`, `item_not_available`, stock), so nothing can pass her UI
  and then fail for a reason the customer was never shown. She was right about
  the availability trigger firing only on update, and seam 1 checks availability
  before stock so an item created at zero gives `insufficient_stock` rather than
  falling through. One extra rule only checkout can apply: **quantity**, counted
  cumulatively across the cart. Full answer in `05-REQUESTS.md`.
- **Opening hours.** My decision: **`place_order` does not enforce them**, and
  `vendors.status` stays the only rule. The platform already answers "it is late"
  with `pricing.night_multiplier` rather than refusal — my first real order was
  priced at 03:17 Lagos with the ×1.3 on it — and a pharmacy at 03:00 is exactly
  the order a hard hours rule would wrongly refuse. If hours are ever enforced it
  belongs in a job flipping `status`, so the vendor's screen and checkout tell the
  same story. Reasoning in `07-LOG.md`.

## State of the checklist

- `pnpm typecheck` — **9/9.** It failed once immediately after merging `main` on
  a missing `react-hot-toast`; that was Chinaza's merged `package.json` declaring
  a dependency I had not installed yet, fixed by `pnpm install`. I changed none of
  her code.
- `prettier --check` — clean on everything I touched. `00-BRIEF.md`,
  `01-CONTRACT.md` and `02-GUIDELINES.md` are unformatted on `main`; they are the
  supervisor's files and I left them alone.
- **`pnpm db:types` deliberately not regenerated**, per the supervisor — it is now
  a once-per-wave supervisor action.
- Requests: mine that are resolved are now closed, including the two about the
  stuck queue. Chinaza's to me is answered and closed.

---

# Addendum 3 · `20260912000008` — the client could choose its own surge

Found by Nneka. **Written, 15/15 green, committed, and blocked on the push queue for the third time.**

## The bug

`place_order` took `dropoff.village_id` from the payload and handed it to `quote_order_pricing`, which applies `pricing.surge_zones` **by village**. A customer ordering into a surged village could name a cheaper one and pay the lower delivery fee. The rider still rides to the real address; only the price moves.

Measured on the live database with a ×2.0 surge armed on Nkwelle:

|                                              | delivery fee     |
| -------------------------------------------- | ---------------- |
| Honest — the point really is in Nkwelle      | **250,770 kobo** |
| Naming Mgbuke instead, same point, same cart | **125,385 kobo** |

Half off, for one field in a JSON body. It is harmless today only because `pricing.surge_zones` ships `{}` — that is a fuse, not a mitigation. The first operator who surges a village during a downpour arms it, using a feature that already exists, with no code change anywhere.

**This is the same rule as "the client never sends a price", failed on the input side.** `20260912000001` walks the whole payload recursively to refuse any `*_kobo`, on the reasoning that an unknown key becomes a silent acceptance the moment something reads it — then fed a client-supplied village straight into the multiplier. A client that can choose an _input_ to the price has chosen the price, and guarding the output while leaving the input open is the more embarrassing half of the same mistake.

## The fix

The village is derived from the point, **in two places on purpose**:

- `order__resolve_dropoff` derives it — from the saved address's stored village when `address_id` is given (Nneka derives that from the point on every write), and from `address__village(point)` otherwise.
- `order__price` derives it **again** from the point it is pricing, ignoring any village in the payload it was handed. Seam 2 is the one function here somebody else replaces (Adanna), and a seam that trusts its caller would reopen the hole sideways with `place_order` unchanged and every test still green.

I call **Nneka's** `address__village` rather than writing a second resolver, for the same reason a second minimum-basket key was refused earlier in this build: two functions answering "which village is this point in" will eventually disagree, and then an address and the order placed against it disagree about where the customer lives.

The claim is **ignored, not rejected** — rejecting would break apps that send it for display, for no security gain — and recorded as `village_claimed` / `village_overridden` on the `created` event and the `order.placed` audit row, so a probe leaves a trail instead of a silent discount.

`place_order` differs from its `20260912000007` text by **six added lines**, all of them that record. The diff was generated mechanically and checked before splicing.

## A second thing, while I was in there

`order__resolve_dropoff` validated `lng`/`lat` only against the coordinate bounds. That waves through the two cases that actually happen: `0,0` from a dropped form field, and **lng/lat the wrong way round** — for Umunnachi (6.90, 6.18) that is a valid, plausible-looking point about 100 km away, and it would have produced a large delivery fee for a place no runner can reach. It also meant you could not _save_ such an address but you could _order_ to one. Both paths now go through Nneka's `address__point`, raising `invalid_point` or `point_outside_service_area`. Unasked; logged in `06-FINDINGS.md` as the guidelines require.

## Evidence — `scripts/qa/order-village-from-point.test.sql`, 15/15

| #     | What                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------- |
| 1     | The surge is armed on the real village and not the claimed one.                                                           |
| 2     | **The hole was real** — the old path really was cheaper (125,385 vs 250,770). Without this the test could pass vacuously. |
| 3     | An honest cart is surged, because the point really is in the surged village.                                              |
| 4     | **THE EXPLOIT** — naming a cheaper village does not move the price by one kobo.                                           |
| 5     | The order is charged the surged fee and filed under the real village.                                                     |
| 6     | The lie is recorded: `village_overridden: true`, both ids kept.                                                           |
| 7     | An honest order is not flagged and pays the same fee, so the signal means something.                                      |
| 8     | Claiming a _surged_ village from an unsurged point does not raise the price either — the field cannot be used to grief.   |
| 9     | The saved-address path prices on the stored village, not a claim sent beside it.                                          |
| 10–11 | `order__price_check` still balances; the internals stay internal.                                                         |
| 12–14 | Swapped coordinates, null island, and an order to Lagos — all refused.                                                    |

Regressions: `place-order` **39/39**, `order-cart-inventory` **26/26**. `internal-function-grants.sql` returns three `admin__*` rows and **no `order__*`**. `settlement-still-balances.sql`: **316 checked, 0 failed** — using Nneka's call-and-catch script, and both my suites now use that pattern internally instead of my own sweep.

## Ekene's migration landed mid-run, and the seam held

While I was working, `20260912000004` replaced `order__take_payment`. Two of my assertions failed — and they were **my** fault, not his: they hard-coded the stub's `pending`, which is the one part of this path guaranteed to be replaced. They now assert the invariant I actually own: whatever state seam 3 returns, the status must agree with it — `settled` ⇒ `vendor_pending`, anything else ⇒ `created`, and the queue shows an order if and only if its money is real.

`place_order` was not touched. Card → redirect → `created`; wallet → settled → `vendor_pending`. The seam pattern did exactly what it was for.

## Blocked

```
$ node scripts/qa/prepush-migration-guard.mjs
✗ the push queue is broken — do not push
  · 20260912000004 is applied to the database but there is no migration file for it in your working tree.
  · 20260912000007 is applied to the database but its file is not on `main`.
```

`db push` then refuses with `LegacyDbPushMissingLocalError`, confirmed. **Supervisor: merge `checkout/ekene` and `checkout/ifeoma`** and I push immediately. Third occurrence; the first one diagnosed before anyone lost time to it.

---

# Closing note

**`20260912000008` is applied.** `supabase migration list --linked` shows `000001`-`000004`, `000007` and `000008` all local and remote.

The exploit was re-proved against the **applied** function rather than a dry run: naming a different village for the same point and the same cart now costs **250,770 kobo either way**, where before it saved 125,385. 15/15, with `place-order` 39/39 and `order-cart-inventory` 26/26 alongside it.

The pre-push guard was **green before this push** — `44 applied, all present on main · about to apply: 20260912000008`. That is the first push in this build that went out with the queue provably intact beforehand rather than discovered afterwards.

## What I shipped

| Migration        | What                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `20260912000001` | `place_order`, the three seams, `order__price_check`, `customer_price_cart`, idempotency |
| `20260912000007` | A cart line may name an inventory item — five vendors became orderable                   |
| `20260912000008` | The delivery village is derived from the point, never taken from the client              |

**80 assertions across three suites, all green**, most of them under `set local role authenticated` with a real uid. Plus `scripts/qa/prepush-migration-guard.mjs` and its 10/10 self-test.

## Handover

`place_order` and `customer_price_cart` are stable and I plan no further migrations. Everything another slice needs is still behind a seam — Ekene has already replaced `order__take_payment` without touching `place_order`, which is the pattern working exactly as intended. **Adanna**: `order__price`'s body is yours for custom errands; `place_order` already writes the `custom_errand_details` row, and your replacement must keep deriving the village from the point rather than reading it from the payload.

## Open and not mine

- **The dropoff point and the address text are independent client inputs.** Bounded to the 10 km service area now; closable only by requiring `address_id` at checkout, which is a contract change. `06-FINDINGS.md`.
- **`errand.budget_kobo`** is still the one client-supplied `*_kobo` besides the tip, awaiting a ruling.
- **Stock is validated and never decremented**, and nothing in this platform ever has. `06-FINDINGS.md` names the four owners a complete answer needs.
- **`line_total_kobo`** is a deprecated alias beside `subtotal_kobo` on every cart line; delete it when the build closes.
- **`orders.max_active_per_customer`** ships at 3 and nothing reads it.
