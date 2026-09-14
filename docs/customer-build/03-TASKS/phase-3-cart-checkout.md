# Phase 3 — cart and checkout

Worktree `C:\Users\DELL\errand_app-wt\customer-checkout`, branch `customer/checkout-restyle`, port 3032.

Restyle only. `place_order`, the cart store (`lib/cart.ts`, `lib/use-cart.ts`),
the payment picker's behaviour, the address picker's behaviour and every
server action stay exactly as they are. This is the money path; the
end-to-end loop proves it still works and that proof is your last gate.

## Cart — `app/(customer)/cart/` and `components/cart/cart-view.tsx`

Lines become the row shape: a 56px tint tile with the item icon, name in
`text-body font-medium`, unit muted, the stepper (`size="sm"`) on the right,
line total in `font-display tabular-nums`. One vendor per section with the
vendor name as a `text-display-md` heading and "Order from this stall" as the
section's action. The summary (subtotal, delivery, service, total) is a quiet
list with hairlines and the total in `text-display-lg`. The pay/continue
button is the loud thing: full width, orange, 52px, `shadow-glow`. Empty cart
keeps its copy and gets the errand card's language for the "send a runner"
alternative.

## Checkout — `app/(customer)/checkout/` and `components/payment/payment-picker.tsx`, `components/address/address-picker.tsx`

Sections in order, each a heading + content, not each a card: delivery
address (the chosen one with "Change" opening the existing drawer), the
items (collapsed to "3 items · ₦12,400" that expands), tip (the existing
control restyled as chips), payment method (radio rows with the hairline,
the selected one with an orange ring), then the total and the pay button.
The pay button is the one orange thing; it stays pinned above the nav on
mobile the way the cart bar is (`fixed`, `bottom-[calc(6rem+env(safe-area-inset-bottom,0px))]`).
Wallet balance shown inline on the wallet option in `tabular-nums`; the
insufficient-funds state keeps its wording.

`payment/return` is a status screen: restyle to the live-order bar's
language (rail + eyebrow + title) with the same three states it has.

`loading.tsx` for cart and checkout match.

## Gates

- Harness at 360/390/768/1280 for `/cart`, `/checkout`, `/payment/return`
  — with a real cart. Seed it the way `scripts/qa/customer-widths.mjs` does
  (real vendor and item ids from the database, into localStorage), or reuse
  that script's `--cart` mechanism.
- `node scripts/qa/loop-end-to-end.mjs` completes with all checks passed
  (it places a real order on the demo database; that is what it is for).
- One screenshot of checkout with the pay button pinned above the nav at 360.
