# Finishing sweep - Lot C (after buying)

`/orders`, `/orders/[id]` in every stage the data can put it in, its cancel and
dispute drawers, and `/wallet` with its top-up, transaction and withdraw
drawers. Swept 2026-09-14 against `07-FINISH.md`, on port 3053, worktree
`finish-c`, branch `finish/c`.

Four demo customers, because no single one holds the states this lot has to
draw. Signed in as each with `customer-login.mjs --who "<name>"` into its own
storage state; every order below was found read-only in the database and
belongs to the customer it is shot as.

| who                    | id                                     | what they hold                                                                    |
| ---------------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| **Tobenna Nwosu**      | `42db89c3-63ef-4b48-a47c-9b3a824570b4` | the lot's own customer: one order preparing, four delivered, a real ledger        |
| **Chiamaka Nwachukwu** | `5586eb20-7235-492c-b09a-64109c30bdd8` | awaiting payment, delivering (rider accepted), disputed, cancelled by stall       |
| **Nneka Okeke**        | `239b2d17-2ccc-4c55-8f06-860e069f02c7` | two custom errands, no rider, cancelled by customer/vendor/admin, delivered today |
| **Ogechi Okeke**       | `877bfea4-6e33-436e-8e85-c99aaf48bbfc` | nothing at all: the empty orders list and the empty wallet                        |

## Widths - the harness gate

Three runs into this folder, one per customer, because an order that is not
yours does not come back and the harness now fails that honestly.

```
MSYS_NO_PATHCONV=1 node scripts/qa/customer-shots.mjs --base http://localhost:3053   --state .qa/customer-state.json   --routes '/orders,/orders?tab=active,/wallet,/orders/<preparing>,/orders/<delivered>'   --widths 320,360,390,430,768,1280 --out docs/customer-build/reports/finish-c
```

| run                                                                    | rows  |
| ---------------------------------------------------------------------- | ----- |
| Tobenna: list, tabs, wallet, preparing, delivered                      | 30/30 |
| Chiamaka: awaiting payment, delivering, disputed, cancelled by stall   | 24/24 |
| Nneka: errand placed, no rider, cancelled by customer, delivered today | 24/24 |

**78/78.** Heights at 360: orders 985px, `?tab=active` 780, wallet 1,533,
preparing 1,678, delivered 1,787, delivering 1,935, awaiting payment 1,680,
disputed 1,836, errand 1,509, no rider 1,393, cancelled 1,261-1,292.

## States - `states/`, all at 360 unless the name says otherwise

### The orders list

| frame                                             | what it is                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| `orders-tobenna`                                  | one live order and four past ones: a rail card over a quiet panel |
| `orders-tab-active` / `-completed` / `-cancelled` | the three `?tab=` variants                                        |
| `orders-several-live`                             | Nneka's two live errands, both rail cards                         |
| `orders-long-list`                                | 29 orders, 3,520px                                                |
| `orders-only-past`                                | Completed only, no live group and so no headings                  |
| `orders-nothing-of-that-kind`                     | a tab with nothing in it, on a customer who has other orders      |
| `orders-empty` / `-empty-tab`                     | a customer with no orders at all                                  |

### The order page, one per stage

`order-awaiting-payment`, `order-placed-errand` (a custom errand at
`vendor_pending`), `order-preparing`, `order-delivering` (map, rider card,
pickup code), `order-delivered`, `order-fresh-delivered` (inside the dispute
window), `order-delivered-old` (window closed), `order-disputed`,
`order-no-rider`, `order-cancelled-customer` (with the refund line),
`order-cancelled-vendor`, `order-cancelled-vendor-2`, `order-cancelled-admin`.
`call-button` and `timeline-vendor-cancel` are crops of two fixes.

### The drawers, as viewport captures

| frame                             | what it is                                                         |
| --------------------------------- | ------------------------------------------------------------------ |
| `drawer-cancel-refund`            | cancel at `preparing`: "You get N10,350 back", 50% of N20,700      |
| `drawer-cancel-reason-picked`     | a reason chosen, the button armed                                  |
| `drawer-cancel-unpaid`            | cancel at `created`: no refund block, nothing was charged          |
| `drawer-cancel-no-refund`         | the zero-refund branch, **forced for one frame** - see FINDINGS 5  |
| `drawer-dispute`                  | opened from `?dispute=1`                                           |
| `drawer-dispute-filled`           | a reason and enough detail                                         |
| `drawer-dispute-photo(-bottom)`   | a real photo uploaded to `order-media`, signed back and rendered   |
| `drawer-rate`                     | the rating sheet on a delivered order                              |
| `drawer-topup` (+ `-320`, `-768`) | the top-up drawer at its narrowest, at 360 and as a desktop dialog |
| `drawer-transaction`              | one wallet movement in full                                        |
| `drawer-withdraw`                 | the honest empty state                                             |

### The wallet

`wallet-tobenna` (a real ledger), `wallet-320` (the narrowest), `wallet-long`
(3,663px), `wallet-empty`, `wallet-filter-refunds`, and
`wallet-topups-paused` - **forced for one frame**, see FINDINGS 6.

## `requests/`

`call-button-invisible-768.png` and `add-an-address-ink-on-orange-390.png` are
the two visible casualties of the `cn` fault in `06-REQUESTS.md`;
`call-button-fixed-locally-360.png` is the same button with the one class this
branch adds. `thin-space-breaks-320.png` is the naira sign wrapping away from
its own number.
