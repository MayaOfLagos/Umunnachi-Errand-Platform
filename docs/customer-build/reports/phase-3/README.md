# Phase 3 — cart, checkout, payment return

Taken against the dev server on 3032 from the `customer/checkout-restyle`
worktree, signed in as the seeded demo customer Ijeoma Eze with a real cart in
localStorage: Chef Obinna's Grill, 2× Grilled catfish, 1× Chicken suya platter
(note "no pepper"), 1× Beef suya. Real vendor and item ids read from the
database at capture time — the cart holds ids and quantities, and every figure
on these screens came back from `customer_price_cart`.

## The harness frames

`scripts/qa/customer-shots.mjs --widths 360,390,768,1280 --settle ".animate-pulse-soft"`,
12 rows, all ✓ — no horizontal overflow, no console or page errors, no
redirect to `/login`.

| Route | 360 | 390 | 768 | 1280 |
|---|---|---|---|---|
| `/cart?vendor=…` | 1215px | 1193px | 1167px | 1040px |
| `/checkout?vendor=…` | 1140px | 1140px | 1114px | 1114px |
| `/payment/return` | 780px | 780px | 780px | 780px |

These are `fullPage` captures, so the pinned pay button is stamped wherever the
viewport happened to be — across the middle of the page. That is the capture,
not the layout. The frames in `states/` are viewport captures and show where
the button really sits.

## states/

Viewport frames at 360, the width a customer in Umunnachi is actually holding.

| File | What it shows |
|---|---|
| `cart-pinned-360.png` | The cart scrolled to the end: the summary, and the checkout button pinned above the nav. |
| `cart-empty-360.png` | The empty cart, keeping its copy, with the errand card as the alternative. |
| `checkout-pinned-360.png` | Checkout scrolled to the end: payment rows, the total, the pay button above the nav. |
| `checkout-items-open-360.png` | The order fold opened in place. |
| `checkout-address-drawer-360.png` | "Change" — the existing drawer, restyled. |
| `checkout-card-360.png` | Bank transfer chosen; the button becomes "Pay … on Paystack". |
| `checkout-wallet-short-360.png` | The wallet short of the total, in its own words, with card picked instead. Captured before the QA wallet was topped up. |
