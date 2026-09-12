# Checkout build — contract

**This file is law.** Every signature, column name, setting key and status transition below is frozen. Build against it exactly. If something here is wrong or will not work, write it in `05-REQUESTS.md` and carry on with the rest of your slice — **never change a signature here yourself, and never edit another agent's migration.**

---

## 0. Migration allocation

| Agent | File |
| --- | --- |
| Ifeoma | `supabase/migrations/20260912000001_order_creation.sql` |
| Chinaza | `supabase/migrations/20260912000002_catalogue_reads.sql` |
| Nneka | `supabase/migrations/20260912000003_cart_and_addresses.sql` |
| Ekene | `supabase/migrations/20260912000004_order_payment.sql` |
| Somto | `supabase/migrations/20260912000005_order_tracking.sql` |
| Adanna | `supabase/migrations/20260912000006_custom_errand.sql` |

They apply in numeric order against **one shared hosted database**. Anything at a lower number you may assume exists; anything higher you must not depend on. Announce every push on `04-BOARD.md` **before and after**, and `main` must contain every migration that is applied — a push that lands on the database but not on `main` blocks everybody behind you. That cost the money build twice.

---

## 1. The order lifecycle this build creates

```
place_order
   │
   ├─ payment settles instantly (wallet, or cash when enabled)
   │     └─ status = 'vendor_pending'   → appears in vendor_orders_queue
   │
   └─ payment needs the customer to leave (Paystack)
         └─ status = 'created'          → NOT in the vendor queue yet
               └─ on captured payment   → 'vendor_pending'
```

**`created` means "not paid for yet" and is invisible to the vendor.** It already exists in `order_status` and nothing uses it; this is what it is for. An order must never reach a vendor before its money is real.

From `vendor_pending` onward, everything already works and nobody in this build touches it.

---

## 2. The core RPC — frozen

```sql
create or replace function public.place_order(_payload jsonb)
returns jsonb
```

**Payload** (anything else is ignored):

```jsonc
{
  "type": "vendor_order",              // or "custom_errand" (Adanna)
  "vendor_id": "uuid",                 // null for custom_errand
  "items": [
    { "menu_item_id": "uuid", "qty": 2, "note": "no pepper" },
    { "inventory_item_id": "uuid", "qty": 1 }
  ],
  "dropoff": {
    "address_id": "uuid",              // OR the four fields below
    "line1": "…", "line2": "…", "label": "Home",
    "lng": 6.9089, "lat": 6.1823,
    "village_id": "uuid"
  },
  "tip_kobo": 0,
  "payment_method": "wallet",          // wallet | card | transfer | cash
  "notes_for_vendor": "…",
  "notes_for_runner": "…",
  "idempotency_key": "client-generated"
}
```

**Returns:**

```jsonc
{
  "order_id": "uuid", "ref": "E13270", "status": "created",
  "subtotal_kobo": 1100000, "delivery_fee_kobo": 96450,
  "service_fee_kobo": 27500, "tip_kobo": 0, "total_kobo": 1223950,
  "payment": { "method": "card", "state": "redirect",
               "authorization_url": "https://…", "reference": "…" }
}
```

**Rules that are not negotiable:**

- **The client never sends a price.** It sends a cart; the RPC prices it through `quote_order_pricing`. A payload containing any `*_kobo` other than `tip_kobo` is rejected.
- **`ref` is never set by you.** `generate_order_ref` is a trigger.
- **`idempotency_key` is required.** A repeat with the same key and the same customer returns the *existing* order untouched. A double-tapped button must not create two orders.
- One transaction. If payment initiation fails, no order row survives.

### 2.1 The seams

Ifeoma ships `place_order` calling all three, with correct working stubs for the two she does not own. **Only Ifeoma edits `place_order`.**

```sql
-- Seam 1 · IFEOMA. Validates the cart: items exist, belong to the vendor,
-- are available, quantities sane, minimum basket met. Raises, or returns
-- the normalised lines with unit prices read from the database.
--
-- CORRECTED 2026-09-12. A line carries EITHER menu_item_id OR
-- inventory_item_id, never both. `order_items.source_type` has accepted
-- 'menu_item' | 'inventory_item' | 'custom' since the first schema, and the
-- original contract's menu-only cart left FIVE of the nine open vendors
-- unorderable -- every grocery, the pharmacy and Ikenna Gas & Household stock
-- inventory_items and have no menu row at all. Found by Ifeoma.
create or replace function public.order__validate_cart(_vendor_id uuid, _items jsonb)
returns jsonb

-- Seam 2 · IFEOMA for vendor orders, ADANNA replaces for custom errands.
-- Returns the priced lines. Vendor orders delegate to quote_order_pricing.
create or replace function public.order__price(_payload jsonb, _lines jsonb)
returns jsonb
-- => { subtotal_kobo, delivery_fee_kobo, runner_fee_kobo, service_fee_kobo,
--      total_kobo, distance_meters, breakdown }

-- Seam 3 · stub by IFEOMA (returns {"state":"pending"}), implemented by EKENE.
create or replace function public.order__take_payment(
  _order_id uuid, _method public.payment_method, _amount_kobo bigint, _idem text
) returns jsonb
-- => { state: "settled" | "redirect" | "pending" | "failed",
--      authorization_url, reference, intent_id }
```

`state = "settled"` moves the order to `vendor_pending` inside the same transaction. `"redirect"` leaves it `created`.

### 2.2 `order__price_check` — Ifeoma

```sql
create or replace function public.order__price_check(_order_id uuid) returns jsonb
```

Raises `price_mismatch` naming each component when:

```
sum(order_items.subtotal_kobo) <> orders.subtotal_kobo
  OR  subtotal + delivery_fee + service_fee + tip <> total_kobo
```

Callable standalone so QA and admin can audit any order. Runs at the end of `place_order`, inside the transaction.

---

## 3. Tables

### 3.1 `customer_addresses` — Nneka

```sql
create table public.customer_addresses (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.profiles(id) on delete cascade,
  label        text not null,
  line1        text not null,
  line2        text,
  village_id   uuid references public.villages(id),
  location     geography(point, 4326) not null,
  is_default   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
```

**RLS:** a customer reads and writes only their own; admins read all. Writes go through `customer_add_address`, `customer_update_address`, `customer_delete_address`, `customer_set_default_address` — all audited. **One default per customer**, enforced by a partial unique index, not by application code.

### 3.2 The cart is **not** a table

Cart lives in `localStorage`, keyed per vendor, and is priced by the server at checkout. It is a per-viewer convenience, not shared state: wrap every read and write in `try/catch` and render correctly when it comes back empty. A cart table would buy cross-device sync and cost a whole synchronisation problem the platform does not need on a one-phone-per-rider market.

---

## 4. Settings

| Key | Default | Public | Owner |
| --- | --- | --- | --- |
| `orders.min_basket_kobo` | reuse existing `pricing.min_order_kobo` | — | Ifeoma |
| `orders.max_items_per_order` | `40` | false | Ifeoma |
| `orders.allow_scheduled` | `false` | true | Ifeoma |
| `payments.wallet_enabled` | `true` | true | Ekene |
| `payments.card_enabled` | `true` | true | Ekene |
| `payments.min_topup_kobo` | `50000` | true | Ekene |

**`runner.cash_enabled` already exists and ships `false`.** Checkout reads it. When false the cash option is **not rendered at all**. Nobody hardcodes it either way.

Every new key needs an entry in `apps/admin-web/src/components/settings/key-meta.ts` — the owning agent's job.

---

## 5. RPC naming and audit rules

- Customer-callable: `customer_*` or `place_order`, resolving the caller from the JWT. **Never trust a `_customer_id` argument.**
- Internal helpers: `order__*` — double underscore means not for clients; revoke `execute` from `anon` and `authenticated`.
- Every function: `security definer`, `set search_path = public` (add `, extensions` only where PostGIS or pgcrypto is used).
- Every mutation writes an audit row.

New audit actions, exactly these: `order.placed` · `order.payment_initiated` · `order.payment_settled` · `order.payment_failed` · `address.added` · `address.updated` · `address.deleted` · `wallet.funded`.

**A view does not launder function `EXECUTE`.** That trap bit the money build four times. Run `scripts/qa/view-execute-privileges.sql` before any push that adds or changes a view, and never fix a lockout by granting `execute` on an internal to `authenticated` — use a self- or admin-gated `security definer` wrapper, which still needs its own guard because `security definer` changes the database role, not the JWT.

---

## 5b. Corrections made after the contract was frozen

Both found by Ifeoma while building `20260912000001`, both verified by the supervisor against the live schema.

1. **`order_items.line_total_kobo` does not exist and never has.** The column is **`subtotal_kobo`**. The table also carries `source_type`, `source_id`, `name`, `unit`, `unit_price_kobo` and `notes`, and its own comment says the row is a **snapshot** — *never join back to `menu_items` for historical accuracy*. Write the name and unit price into the order item; do not rely on the catalogue still saying the same thing next year.

2. **A cart line may name an inventory item.** See seam 1 above. Anyone rendering a vendor, pricing a cart or displaying an order line must handle both kinds.

## 6. What you may assume exists

`quote_order_pricing` · `generate_order_ref` (trigger) · `vendor_orders_queue` · `order_settlement_check` · `settle__components` · `platform_ledger` + `record_platform_ledger` · `runner_confirm_delivery` and the whole settlement path · `dispatch-order` edge function · `payment_intents` · `ensure_wallet` · `has_role` · `billing-checkout` / `billing-verify` / `paystack-webhook` (all deployed 2026-09-12).

**Read a function before you assume its behaviour.** Three agents were wrong about existing behaviour during the money build by assuming.

---

## 7. The seed

`pnpm db:seed:demo --reset` is the supervisor's to run, not yours — it wipes the shared database every other agent is working against. Extend the seed for your slice and ask.

Two landmines already fixed there, worth knowing so you do not reintroduce them: the `insert` helper groups rows by key signature so an absent column takes its **default** rather than being written as `null`, and `runner_offers` is deduped per `(order_id, runner_id)`. Both were discovered when a `--reset` deleted every demo row and then died.
