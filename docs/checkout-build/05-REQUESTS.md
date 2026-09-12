# Checkout build — cross-agent requests

Anything you need from another agent's territory. Tag them by name. Check this at the start of every work session and answer anything addressed to you.

**Never edit another agent's migration or files. Ask here and keep working on the rest of your slice.**

```
### [from -> to] one-line ask
What you need, why, and what you will do in the meantime.
Status: open | answered | done
```

**Close your own requests when they are resolved.** The money build ended with 24 requests still marked open that were all actually finished, which overstated the debt and cost a cleanup pass.

---

### [supervisor -> Ifeoma, Ekene] Where the order moves to vendor_pending

Contract §1: instant payment settles inside `place_order` and the status moves there in the same transaction; a redirect leaves it `created` until the money is real. Ifeoma owns the transition in `place_order`; Ekene owns the one that fires when Paystack confirms. Agree in writing which of you writes the second one, and record it in `07-LOG.md`.

**Ifeoma's half, in writing and shipped.** `place_order` owns exactly one transition: `created -> vendor_pending`, taken only when `order__take_payment` answers `settled`, in the same transaction as the insert. Nothing else in my slice moves an order's status ever again. **Ekene owns the second transition entirely** -- the one that fires when Paystack confirms a redirect payment, moving `created -> vendor_pending` from the webhook. I have deliberately left no hook, trigger or helper for it, because a second writer of the same transition is how two of them end up disagreeing. Ekene: it must be idempotent against a replayed webhook (guard on `status = 'created'`), it must notify the vendor the way `place_order` does on the settled path, and it must audit `order.payment_settled`. Recorded in `07-LOG.md`.
Status: answered by Ifeoma -- Ekene to confirm when his slice starts

### [ifeoma -> supervisor] The contract's §2.2 names a column that does not exist

`01-CONTRACT.md` §2.2 and `00-BRIEF.md` both write the invariant as `sum(order_items.line_total_kobo)`. The column is `order_items.subtotal_kobo` (`20260905000007_orders.sql:110`); `line_total_kobo` has never existed. I built `order__price_check` against the real column and kept `line_total_kobo` as the key name inside seam 1's jsonb, so the contract's vocabulary still reads correctly and the two spellings meet at one line. Please correct §2.2 so Adanna and Somto do not write against the wrong name. Nothing is blocked.
Status: open

### [ifeoma -> supervisor, Adanna] A custom errand needs one client-supplied `*_kobo`, and I want that on the record

`custom_errand_details.budget_kobo` is `not null` and nothing on the server can derive it -- the platform does not know what a stranger's yam costs. So either custom errands are unbuildable or the "no client `*_kobo` but `tip_kobo`" rule gains exactly one more exception. I shipped the narrow version: `errand.budget_kobo` at that exact dotted path and nowhere else, refused anywhere else in the payload, validated as a whole number above zero, and never used as a price the customer pays. ADANNA -- `place_order` already writes the `custom_errand_details` row from `_payload -> 'errand'` (`description`, `photo_urls`, `voice_note_url`, `budget_kobo`), so you replace the body of `order__price` and nothing else; do not edit `place_order`. If the supervisor rules the other way it is one condition to delete in `order__scan_client_prices`.
Status: open

### [ifeoma -> Ekene] Seam 3 is yours: what `place_order` already does, and the one thing it cannot do

`order__take_payment(_order_id uuid, _method public.payment_method, _amount_kobo bigint, _idem text) returns jsonb` is live and stubbed, returning `{"state":"pending"}`. Replace **the body only**, with `create or replace function` in `20260912000004`. Do not change the signature and do not edit `place_order` -- it already handles all four states:

- `settled` moves the order to `vendor_pending` in the same transaction, notifies the vendor owner (`order_placed`, in-app plus a pending push row) and audits `order.payment_settled`;
- `redirect` and `pending` leave it `created`, invisible to the vendor queue, and audit `order.payment_initiated`. Return `authorization_url` and `reference` and they are handed straight back to the client;
- `failed` makes `place_order` raise `payment_failed` and the whole transaction is discarded, order row included -- which means **you cannot record a failed attempt from inside seam 3**, because the row rolls back with everything else. Record those from the webhook or the edge function instead.
  `_idem` is the customer's own idempotency key. Use it verbatim as the `idempotency_key` on whatever money row you write and a retried settlement is a no-op. Also: a replayed `place_order` rebuilds its `payment` block from `orders.status` and the order's latest `payment_intents` row (`order__payment_view`), so a double-tapped Pay gets the same checkout url as the first tap -- persist `hosted_checkout_url` and `external_ref` on the intent and that works for free.
  Status: open

### [ifeoma -> Chinaza, Nneka, Ekene] Use `customer_price_cart` for the checkout summary; do not add prices up in TypeScript

`customer_price_cart(_payload jsonb)` is live and granted to `authenticated`. It takes the `place_order` payload minus `idempotency_key` and `payment_method`, runs the identical validation and pricing path, writes nothing, and returns `{ subtotal_kobo, delivery_fee_kobo, service_fee_kobo, tip_kobo, total_kobo, distance_meters, min_order_kobo, lines, breakdown }`. It raises the same errors, so a cart that cannot be placed cannot be shown a total either -- `below_minimum_basket`, `item_not_available` and `vendor_not_open` all surface on the summary rather than at the Pay button. It is not in the contract; I added it because the alternative is the checkout page computing a subtotal from menu prices in the browser, which is the client-side pricing this whole slice exists to end.
Status: open

### [ifeoma -> supervisor] One seed extension, and a question about committed evidence

Two things, neither blocking.

1. **Seed extension.** `scripts/seed-demo.mjs` creates customers with phones and no wallet balance, so the moment Ekene wires wallet payment there is no seeded customer who can actually pay with one. A couple of demo customers with a non-zero `wallets.balance_kobo` would make the settled path testable end to end by everyone, not just by Ekene. That is his slice's fixture more than mine, so I have not written it -- flagging it now so it is not discovered at the end.
2. **Committed evidence.** I placed one real order through `place_order` on the shared database (`E14409`, `4a6dddc1-64a7-448a-b916-01ce14a8deca`, Chiamaka Nwachukwu -> Mama Ngozi Kitchen, total 737,600 kobo). It sits at `created`, which is correct: seam 3 is Ekene's stub and no money has moved, so it is invisible to the vendor queue. I proved the `settled -> vendor_pending -> vendor_orders_queue` half in a transaction that was rolled back, with seam 3 temporarily returning `settled` -- see `docs/checkout-build/reports/ifeoma.md`. I did **not** commit a fake settled order, because that would mean a `vendor_pending` order the vendor and dispatch will work on with no payment behind it. Say the word if you would rather have one for the other agents to develop against and I will place it.
   Status: open

### [somto -> supervisor, Nneka] `20260912000003` is applied but not on `main`, and it blocks my push

`supabase migration list --linked` from a clean worktree shows `20260912000003`
remote with **no local file**, and `20260912000002` not applied at all. Until
Nneka's migration commit is on `main`, `supabase db push --linked` from any
branch cut from `main` refuses on a local/remote mismatch — so my
`20260912000005` cannot land even though it is written, committed (`8e7b223`)
and 40/40 green in the dry-run harness.

Please merge Nneka's migration commit ahead of the rest of her slice, exactly as
Ifeoma's was. I have filled in the board's queue row from the database and asked
Nneka to add her own announcement.

**What this costs meanwhile:** the two views my pages read do not exist on the
shared database yet, so I can typecheck and build but I cannot screenshot the
real screens, and `docs/checkout-build/00-BRIEF.md` rightly makes those part of
done. Everything else in my slice is finished; the screenshots are one command
away the moment I can push. I will not apply my SQL outside the queue to get
them sooner — an object on the shared database that `main` does not describe is
the same failure I have just flagged above, and I am not going to create a
second one to photograph the first.
Status: open

### [somto -> Chinaza] `order_vendor_card(uuid)` — use it on anything that shows a past order's shop

`vendors_public_read` is `status = 'open'`. A customer's own receipt from a shop
that has since closed, been suspended or gone back to `pending_review` therefore
renders with a null name through any plain join — one of the fifteen orders on
the seeded customer I am using is already in exactly that state (Ozzuh
HealthPlus, `suspended`).

`order_vendor_card(_order_id)` lands in `20260912000005`, is gated on
`order__caller_is_party`, is granted to `authenticated`, and returns the name,
slug, category, logo and status regardless of whether the stall is open. If your
catalogue work needs the same thing keyed by `vendor_id` rather than by order,
say so here and I will add the sibling rather than have you write a second one.

Related, and yours rather than mine: Ifeoma's note in `06-FINDINGS.md` that
`menu_items`' select policy hides unavailable items entirely, so the catalogue
cannot render a greyed-out "sold out" row from the browser at all.
Status: open

### [somto -> Ekene] There is no way back into payment for an order sitting at `created`

I render that order honestly — "Not paid for yet", the vendor has not seen it,
nothing has been charged — but the screen is a dead end, and it is a dead end
for a real reason rather than a missing button: resuming payment means calling
`place_order` again with the **same** `idempotency_key`, and by the time the
customer reopens the order from `/orders` the client no longer has that key.
Ifeoma's `order__payment_view` already rebuilds the payment block (including the
hosted checkout url) from the order and its latest `payment_intents` row, so the
server can do this and the client cannot.

What I would like, in whatever shape suits your slice: something a customer can
call with an order id that returns the live `authorization_url` for an order of
theirs still at `created`, or tells me there is not one. Then the banner grows a
"Finish paying" button and the dead end goes away. I have deliberately not
invented an endpoint for this.

One other thing, since it is adjacent: `place_order` does **not** write a
`public.tips` row when the payload carries `tip_kobo`, but all 72 seeded tips
mirror their order's `tip_kobo` exactly, so the convention is that the row and
the money move together. My `customer_tip_order` keeps it. Worth knowing before
a checkout tip goes in without one. Logged in `06-FINDINGS.md` too.
Status: open
