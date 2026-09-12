# Ifeoma — order creation core

**Everything in this build stands on your slice.** Five agents call functions you ship, and you are the only person who ever edits `place_order`.

Migration: `supabase/migrations/20260912000001_order_creation.sql` · Branch: `checkout/ifeoma`

## What you own

1. **`place_order(_payload jsonb)`** — contract §2, exactly: the frozen payload, the frozen return, one transaction.
2. **The three seams** (§2.1) — real implementations for 1 and 2, a correct working stub for Ekene's payment seam.
3. **`order__price_check`** (§2.2) — the invariant, callable standalone, run inside `place_order`.
4. **The status transition** — a `settled` payment moves the order to `vendor_pending` in the same transaction; a `redirect` leaves it `created`.
5. **`order_items`** — written from the database's own prices, never the client's.
6. **`order_events`** — a `placed` event matching the shape the rest of the platform already writes.

## The rules that matter most

**The client never sends a price.** It sends `{menu_item_id, qty}` and you read the price from `menu_items`. Reject any payload carrying a `*_kobo` other than `tip_kobo`. This is the whole difference between a checkout and a shop where customers set their own totals.

**Idempotency is not optional.** A repeat with the same key and the same customer returns the existing order untouched, writing nothing. Someone on a bad connection double-taps Pay; two orders is a real bug with real money.

**Never set `ref`.** `generate_order_ref` is a trigger and will do it.

**An order must never reach a vendor before its money is real.** That is what `created` is for — it has sat in `order_status` unused since the first schema, and this build finally gives it a meaning.

## Checklist

- [ ] `place_order` to contract §2, one transaction, idempotent
- [ ] Seams 1 and 2 real; seam 3 stubbed and commented with Ekene's name
- [ ] `order__price_check` raising `price_mismatch` and naming each component
- [ ] Settings + `key-meta.ts` entries for the `orders.*` keys (§4)
- [ ] RLS on `orders` unchanged — **do not add an insert policy**; your RPC is the only writer
- [ ] Audit action `order.placed`
- [ ] `scripts/qa/place-order.test.sql` proving: a good order, a double-tap, a cart carrying a stale price, a basket under the minimum, an item belonging to another vendor, and the item cap
- [ ] `order_settlement_check` still passes on every delivered order

## Evidence

Place a real order end to end through the RPC as a seeded customer and paste the `orders`, `order_items` and `order_events` rows into your report. Call it again with the same idempotency key and show that nothing changed. Then show it arriving in `vendor_orders_queue` — that is the moment this build's whole purpose is proven.

Push early. You are the head of the queue and five agents are behind you; announce on `04-BOARD.md` the moment it lands, even if the rest of your slice is unfinished.
