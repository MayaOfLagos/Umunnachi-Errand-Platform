# Nneka — cart and addresses

Migration: `supabase/migrations/20260912000003_cart_and_addresses.sql` · Branch: `checkout/nneka`

## What you own

1. **`customer_addresses`** — contract §3.1, with RLS and four audited RPCs.
2. **One default address per customer**, enforced by a partial unique index — not by application code, which two concurrent requests defeat.
3. **The cart** — `localStorage`, keyed per vendor, every read and write wrapped in `try/catch`.
4. **The address picker** at checkout — a drawer, never a centred dialog, never a browser dialog.

## What matters

**The cart is deliberately not a table** (contract §3.2). It is a per-viewer convenience. It can come back empty — a private window, cleared site data, a different phone — and the page must render correctly when it does. And a stale cart must never carry a stale price: the server prices at checkout, every time.

**An address is a point, not a string.** `location geography(point,4326)` is what dispatch measures against; the text lines are for the rider's eyes. An address saved without a usable point is worse than no address at all, because it still produces a delivery fee for a place nobody can find.

Umunnachi is a village cluster, not a grid. Expect *"behind the school, Umueze"* rather than a street number, and design the picker for that rather than for a postcode. The `villages` table is the structure that actually exists here — use it.

## Checklist

- [ ] `customer_addresses` with RLS and a partial unique index for the default
- [ ] `customer_add_address`, `customer_update_address`, `customer_delete_address`, `customer_set_default_address` — all audited
- [ ] Cart in localStorage, per vendor, `try/catch` throughout, empty state correct
- [ ] Address picker as a drawer; **no browser dialogs anywhere**
- [ ] Access proven under `set local role authenticated` — one customer must not be able to read another's addresses, and you must demonstrate that, not assert it
- [ ] Screenshots at **360px**, then 320 and 430, in `reports/`
