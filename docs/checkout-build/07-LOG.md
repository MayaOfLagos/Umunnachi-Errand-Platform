# Checkout build — decision log

Append-only. Sign every entry `-- <name>, <date>`. Decisions worth remembering and the reasoning, not a diary.

---

### Why the client never sends a price
`place_order` takes a cart and prices it server-side through `quote_order_pricing`. Any payload carrying a `*_kobo` other than `tip_kobo` is rejected. A checkout that accepts a client total lets a customer set what they pay, and no amount of UI validation closes that.
-- supervisor, 2026-09-12

### Why `created` finally has a use
`order_status` has carried `created` since the first schema with nothing using it. It now means "placed but not paid for", and it is invisible to the vendor queue. An order must never reach a vendor before its money is real.
-- supervisor, 2026-09-12
