# Finishing sweep — Lot B (buy)

`/cart`, `/checkout`, `/payment/return`, `/errand/new` and the floating cart
bar, swept 2026-09-14 against `07-FINISH.md`. Signed in as **Chinwe Okoro**
(`3e128e82-385a-48c0-a6cd-f3a49fcadf3a`) on port 3052, worktree `finish-b`,
branch `finish/b`.

## Widths — the harness gate

```
MSYS_NO_PATHCONV=1 node scripts/qa/customer-shots.mjs \
  --base http://localhost:3052 --seed-cart \
  --routes '/cart,/cart?vendor={vendor},/checkout?vendor={vendor},/errand/new,/payment/return' \
  --widths 320,360,390,430,768,1280 \
  --out docs/customer-build/reports/finish-b --settle '[aria-busy="true"]'
```

30/30 rows passed. `--seed-cart` is new in this sweep: it reads a real open
stall and three of its real available items out of the database, writes the
cart into the Playwright storage state, and replaces `{vendor}` in a route
with that stall's id — so `/cart` and `/checkout` render a basket instead of
their empty states. This run seeded from **Chef Obinna's Grill**
(`cf720102-9585-4d24-ab98-478940578a23`): Grilled catfish x2, Chicken suya
platter x1 ("no pepper"), Beef suya x1, with a note for the stall.

Page heights at 360: cart 1,215px, checkout 1,156px, errand 1,987px, payment
return 780px.

## States — `states/`, all at 360, viewport captures

The calls to action on these screens are `position: fixed`, so a full-page
capture stamps them across whatever the viewport happened to be over. These
are viewport frames, which is what a customer actually sees; `*-pinned-*` is
the same screen scrolled to the bottom, which is where the button belongs.

### Cart

| frame                   | what it is                                                                 |
| ----------------------- | -------------------------------------------------------------------------- |
| `cart-empty`            | no cart in localStorage at all                                             |
| `cart-one-line`         | one line, priced                                                           |
| `cart-many-lines`       | three lines, one with a note, plus the note for the stall                  |
| `cart-two-stalls`       | two carts; the switcher names both and scrolls the chosen chip into view   |
| `cart-item-unavailable` | a line the menu no longer has: dropped, said so, re-priced                 |
| `cart-no-address`       | the customer has no saved address                                          |
| `cart-pinned`           | scrolled to the bottom; the Checkout button clears the summary and the nav |
| `cart-bar-one-cart`     | the floating bar on a stall page, where it belongs                         |
| `cart-bar-on-home`      | the bar with two carts: "5 items · 2 carts"                                |

### Checkout

| frame                        | what it is                                                   |
| ---------------------------- | ------------------------------------------------------------ |
| `checkout-address`           | the settled screen with a saved address                      |
| `checkout-no-address`        | no saved address — both panels say so rather than shimmering |
| `checkout-no-address-button` | the Pay button pressed with no address: it opens the drawer  |
| `checkout-address-drawer`    | "Change" — the address drawer                                |
| `checkout-items-open`        | "See them" — the folded basket, opened                       |
| `checkout-card`              | bank transfer chosen                                         |
| `checkout-wallet`            | wallet covers it: "Instant", "Place order · ₦7,756"          |
| `checkout-wallet-short`      | nine items against ₦50,000: "₦50,000 — ₦9,894 short"         |
| `checkout-topup-drawer`      | "Add ₦x to your wallet" from the payment picker              |
| `checkout-pinned`            | scrolled to the bottom; the Pay button above the nav         |
| `checkout-no-cart`           | `/checkout` with no `?vendor=`                               |
| `checkout-empty-basket`      | `?vendor=` with nothing in that cart                         |

### Payment return

| frame                              | what it is                                           |
| ---------------------------------- | ---------------------------------------------------- |
| `payment-return-no-reference`      | Paystack sent nothing back                           |
| `payment-return-unknown-reference` | a reference Paystack has never heard of              |
| `payment-return-unpaid`            | a real top-up intent that was started and never paid |

The three outcomes that need a completed charge — the paid order, the
topped-up wallet, and `amount_mismatch` — are not here; see `05-FINDINGS.md`,
Lot B, item 8.

### Errand

| frame                              | what it is                                                        |
| ---------------------------------- | ----------------------------------------------------------------- |
| `errand-empty`                     | the form as it opens                                              |
| `errand-filled`                    | described, ₦4,000 limit, address in — priced at ₦5,119            |
| `errand-over-budget`               | a limit outside the server's range                                |
| `errand-no-location`               | permission refused: the village centre is used                    |
| `errand-with-a-cart`               | a basket in localStorage — the cart bar used to sit on the button |
| `errand-placed-unpaid-card-before` | the fault: an emerald tick over an unpaid errand                  |
| `errand-placed-unpaid-card`        | the fix: a clock, and "Finish paying"                             |
| `errand-placed-paid-wallet`        | settled from the wallet                                           |
| `errand-unpaid-order-page`         | where "Finish paying" lands (Lot C's screen)                      |
| `errand-focus-description`         | keyboard focus: both borderless fields had no visible ring        |
