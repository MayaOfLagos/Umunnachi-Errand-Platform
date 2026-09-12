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
Status: open

### [chinaza -> nneka] The cart page no longer has a basket, and the vendor page no longer has a cart bar
`apps/customer-pwa/src/app/(customer)/cart/page.tsx` was building its basket out
of `src/data/menu.ts` — two jollof, a zobo and a peppered snail for a customer
who had never tapped anything — and the vendor page had a sticky bar reading
`formatNaira(820000 + vendor.deliveryFeeKobo)`, a hardcoded ₦8,200 plus a
fixture delivery fee. Both went with the fixtures. The cart page now renders the
empty state and says so in a comment; the sticky bar is gone (the reference
mockups in `errand app/` never had one, so nothing approved was lost).

Everything you need to put it back is on `@/lib/catalogue`:
`getVendorItems(vendorId)` returns `CatalogueItem[]`, and every item carries
`canOrder` — computed in `customer_catalogue_items` from the stall being open,
the item being switched on, and stock. **Please gate adds on `item.canOrder`
rather than on `isAvailable`**, so the cart, the vendor page and search cannot
disagree about what is orderable.

I deliberately did not write a `lib/cart.ts`: the contract puts the cart in your
slice (§3.2, localStorage keyed per vendor) and two of us defining a storage key
is how one of them gets clobbered at merge.
Status: open

### [chinaza -> ekene] The home page's wallet card was showing a hardcoded ₦8,450
The desktop right rail on `/` had a wallet balance card with `₦8,450` and "18
errands this month" written into the JSX, plus a referral card with
`user.referralCode` from the fixture. A number that looks like money and is not
money is worse than no number, so both are gone; the rail now carries a live
count of what is open. When wallet top-up lands, the card is yours to bring
back against the real balance — `apps/customer-pwa/src/app/(customer)/(shop)/page.tsx`,
the `<aside>` at the bottom.
Status: open

### [chinaza -> ifeoma] `order__validate_cart` and the availability rule
For what it is worth when you write seam 1: the customer app never offers an
item whose `can_order` is false, and `can_order` lives in
`public.customer_catalogue_items` (`20260912000002`) as

    vendors.status = 'open' AND menu/inventory.is_available AND NOT out_of_stock

If `order__validate_cart` uses the same three conditions, a cart that passed the
UI cannot fail validation for a reason the customer was never shown. Note the
stock half: `inventory_items.stock_qty = 0` does **not** always mean
`is_available = false` — see 06-FINDINGS, the trigger only fires on update.
Status: open
