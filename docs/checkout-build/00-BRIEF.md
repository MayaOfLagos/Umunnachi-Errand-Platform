# Checkout build — brief

Read this, then `01-CONTRACT.md` in full, then `02-GUIDELINES.md`, then your own file in `03-TASKS/`.

**Do not write code until you have read the contract.** It is the reason six people can build one ordering path at the same time without corrupting it. The money build proved the method; this build reuses it.

---

## What we are building

**Errand cannot take an order from a real customer.** That is the whole of it.

There is a vendor app, a runner app, an admin console, a dispatch engine, and a settled money system with commission, plans, debt and a platform ledger. There is no front door. Verified on 2026-09-12:

- **No order-creating RPC exists** anywhere in nine migrations.
- **`orders` has read policies and no insert policy**, so nothing can write one without an RPC.
- The customer checkout, cart, home, category, vendor and search pages all run on **static fixtures** in `apps/customer-pwa/src/data/`.
- **Nothing calls `quote_order_pricing`** — the pricing engine Nkiru built has no consumer.
- Every one of the 404 orders in the database was written by the seed or a QA script.

By the end of this build a real customer signs in, browses real vendors, fills a cart, picks an address, pays, and the order lands in the vendor's queue as `vendor_pending` — and from there the machinery that already exists takes over: vendor accepts, dispatch offers it, a runner delivers it, and settlement pays everyone.

## What already works — do not rebuild it

- **Customer auth is real.** `apps/customer-pwa/src/app/login` already uses `signInWithPhone` / `verifyPhoneOtp` from `@errand/api-client/auth`. Only the shopping is mock.
- **`generate_order_ref`** is a trigger that assigns `E<n>` automatically. Never set `ref` yourself.
- **`quote_order_pricing`** returns every customer line and the runner's fee. Call it; do not price anything in TypeScript.
- **`vendor_orders_queue`** is how the vendor app sees new work. An order with the right status appears there with no further wiring.
- **Settlement, commission, the platform ledger and dispatch** are finished. Your order flows into them.

## What this build is not

It is **not** a redesign of the customer app's look. It is **not** a change to settlement, dispatch, or runner/vendor behaviour. If your slice makes `order_settlement_check` fail on any order, your slice is wrong.

---

## Two gaps you will hit, named up front

1. **There is no customer wallet top-up.** Only `admin_adjust_wallet` and the refund path write a customer balance. So "Pay with Errand wallet" works today only for a customer who already has one. Funding is part of the payment slice, not an afterthought.
2. **There is no addresses table.** The checkout fixture has saved addresses; the schema has only `orders.dropoff_address_line1 / _line2 / _label / dropoff_location`. Saved addresses need building.

## The cash question, settled by a setting

`runner.cash_enabled` ships **`false`**. Emeka built the entire cash and debt path during the money build, proved it, and shipped the switch off.

**Checkout reads that setting.** When it is false, the cash option is not rendered at all — not disabled, not greyed, absent. When someone turns it on, cash appears and the debt ledger behind it already works. Nobody in this build hardcodes cash on or off, and nobody deletes the option.

---

## Non-negotiables

1. **Every secret lives in `.env.local` or Supabase function secrets.** Never in the database, never in `admin_settings`, never committed.
2. **Money is integer kobo**, and the server prices the order. A client never sends a price — it sends a cart, and the RPC prices it. Anything else lets a customer set their own total.
3. **Every mutation is an audited RPC.** `orders` has no insert policy on purpose.
4. **No browser dialogs.** Never `window.confirm` / `window.alert`.
5. **Drawers, not centred dialogs**, for every modal.
6. **Toasts:** customer and runner use `react-hot-toast`; admin uses `components/base/toast`. Never sonner.
7. **shadcn is admin-only.** The customer app is pure Tailwind v4.
8. **Real SVG icons only** (`lucide-react`). No emoji as iconography.
9. **A matching skeleton for every route you touch**, shaped like the real page. Never a spinner.
10. **Plain English.** No Igbo strings in this build.
11. **Real data end to end.** When your slice is done, the fixtures it replaced are deleted, not left beside it.

---

## The invariant

> **A customer is charged exactly what the server priced, and the order that reaches the vendor is the order the customer saw.**

Concretely: `orders.total_kobo` equals the total returned by `quote_order_pricing` for that cart, and `sum(order_items.line_total_kobo) = orders.subtotal_kobo`. `order__price_check(_order_id)` enforces it. And every existing settled order must still pass `order_settlement_check` when you are finished.

---

## Who is building what

| Agent | Slice | Migration |
| --- | --- | --- |
| **Ifeoma** | Order creation core — `place_order`, items, events, the seams | `20260912000001` |
| **Chinaza** | Catalogue and browsing — home, category, vendor, search on real data | `20260912000002` |
| **Nneka** | Cart and addresses — persisted cart, `customer_addresses` | `20260912000003` |
| **Ekene** | Payment — wallet, top-up, Paystack, cash behind the setting | `20260912000004` |
| **Somto** | Order tracking — the customer's orders list, detail, live status | `20260912000005` |
| **Adanna** | Custom errand — the errand flow, and pricing that can price one | `20260912000006` |

You own exactly one migration file. **You never edit another agent's migration.** Needs go in `05-REQUESTS.md`.

---

## Definition of done

- [ ] Migration applies with `supabase db push --linked`, and you announce it on `04-BOARD.md` **the moment it lands**, even if the rest of your slice is unfinished
- [ ] `pnpm db:types` regenerated
- [ ] `pnpm typecheck` passes across all 9 packages
- [ ] `pnpm lint` clean **for what you touched** — `packages/ui` cannot lint on `main` and `prettier --check scripts/seed-demo.mjs` fails there too; both pre-existing, neither yours
- [ ] Every new RPC is `security definer`, sets `search_path`, resolves the caller itself, and writes an audit row
- [ ] Every new table has RLS with real policies, not `using (true)`
- [ ] `scripts/qa/view-execute-privileges.sql` returns zero rows
- [ ] Access proven under `set local role authenticated` — **a dry run proves arithmetic, not access** (`02-GUIDELINES.md`)
- [ ] `order_settlement_check` still passes on every delivered order
- [ ] The fixtures your slice replaced are **deleted**
- [ ] Screenshots at **360px**, then 320 and 430, in `reports/` — and looked at
- [ ] Anything you found that is not your job is in `06-FINDINGS.md`
