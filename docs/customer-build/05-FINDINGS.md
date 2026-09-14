# Customer rebuild — findings

Things noticed while building that were not the task. One entry each, dated,
with the file. Fixed in passing only when it was a one-line change in a file
already being edited; otherwise left here for whoever owns it.

## 2026-09-14 — Phase 0 and 1 (supervisor)

1. **The notification count was a fixture.** `notificationsCount = 3` in
   `src/data/user.ts`, and `/notifications` renders `src/data/notifications.ts`.
   There is no `notifications` table. Every customer saw a "3" badge, always.
   The badge is gone from the mobile header, the desktop top bar and the
   sidebar; the bell and the route stay. The notifications page itself is
   Phase 5's, and it will need real data or an honest empty state.

2. **`/login` redirects when signed in**, so the harness's `/login` row is
   actually home. The font gate was taken with a session-less shot instead
   (`.qa/shot-login-fonts.mjs`, `.qa/customer/login-390-nosession.png`).

3. **Nine open stalls, not six.** The design assumed three rows; the seed has
   nine open stalls, which is five. Home shows six with "See all 9"; the cap is
   `HOME_STALLS` in `(shop)/page.tsx`. 2,100px → 1,642px at 360.

4. **Pills collide in narrow cells.** "Featured" and the rating both sat
   top-left/top-right on the vendor card's stage; at 1280 inside the two-thirds
   content column a cell is ~150px and they overlapped. The rating is now
   bottom-right. Written back into `01-DESIGN.md`.

5. **`getVendors` returns 10, the database has 12.** Two are `suspended` and
   `pending_review`; the view excludes them. "1 stall closed today" is right.

6. **`vendors_ranked_for_user` still returns nothing** (known from the checkout
   build). Home orders stalls by `getOpenVendors`' nearest-first, which works.

7. **Search matched market _names_, not market _days_.** `searchCatalogue`
   text-matches `marketName` ("Afor Igwe"), so a chip for the day "Afọ" could
   not go through `?q=`. Search now takes `?market=<day>` and filters with
   `marketDayOf`. Phase 2 owns the rest of that page.

8. **`categoryGlyph` in `lib/order-display.ts` returns icon _names_, not
   emoji** — checked because the function name suggested otherwise. Fine.

## 2026-09-14 — Phase 2 (browse)

1. **`position: sticky` does not work anywhere inside `<main>`.** The customer
   layout puts `overflow-x-hidden` on it, and a box whose overflow is not
   `visible` on one axis computes `auto` on the other — so `main` is a scroll
   container, and a sticky child sticks inside a box that never scrolls.
   Measured at 360 on `/vendor/e4aeac0d…`: `getComputedStyle(main).overflowY`
   is `auto`, and a sticky probe inserted into `main` reads `top: -900px`
   after a 900px scroll. This is why `TopBar`'s search field is rendered
   outside `main` and works. The vendor page's section chips pin themselves
   with `position: fixed` + a spacer until `main` changes; `overflow-x-clip`
   is the one-word fix and is asked for in `06-REQUESTS.md`.

2. **`vendorGradient`, `itemGradient` and the `CATEGORY_GRADIENTS` table have
   no callers left**, nor does the `.grid-lines` utility in `globals.css`.
   The vendor hero, the category hero and the search item row were the last
   four, and all of them are now tinted stages. Left in place rather than
   deleted: Phases 3–5 are in flight and `presentation.ts` is shared. If none
   of them wants a gradient, about 60 lines come out with it.

3. **`MenuItemRow` and `MenuItemRowSkeleton` now have no callers either.** The
   design kept the row variant "for search results, where a list is the right
   shape", but search's row is `_components/item-result.tsx` — it carries the
   vendor name and links to the stall instead of adding to a cart, which
   `MenuItemRow` cannot do. Same note as above: left for whoever owns Phase 5.

4. **The vendor page's "delivery from ₦X" was filler.** In the three-panel
   info strip it only ever appeared in the middle box when the stall had
   declared no hours, i.e. to stop a box being empty. With the strip gone it
   now appears only when we do not know where the customer lives and so
   cannot say a time, which is the one case where it tells them something.
   `getPublicSettings` is still read.

5. **Item names carry their own size, and then the unit is appended again.**
   On `/vendor/6bc370a3…` the grid reads "Indomie · carton · per crate",
   "Detergent · 1kg · per pack", "Milo · 400g tin · per tin". The unit column
   and the name disagree in the first case. That is `menu_items.name` /
   `inventory_items.name` in the seed plus `ProductCard`'s `name · unit`, not
   a layout bug — but a vendor typing the unit into the name is going to keep
   happening, so the card may eventually have to drop the unit when the name
   already ends in one.

6. **Two search placeholders are visible at once on desktop.** The search
   field now says "What do you need today?", the same words the mobile header's
   search link uses, so the box does not change its wording under a customer
   who tapped it — but `DesktopTopBar` still says "Search vendors, food,
   groceries…" above it, and both are on screen at 1280. `layout/*` is frozen;
   one of the two should give.

7. **`getVendorsByCategory` returns the closed stalls too**, so the category
   page shows "Closed today" as a full grid rather than the folded
   `ClosedStalls` line home uses. Left as a grid: home caps at six open
   stalls and folds the rest away because it is a home screen, while a
   category page is the place you go to see everything in it.

## 2026-09-14 — Phase 3 (cart and checkout)

1. **There is no tip control at checkout to restyle.** The task file asks for
   "tip (the existing control restyled as chips)"; there is none.
   `tip_kobo: 0` is hardcoded in the payload both `customer_price_cart` and
   `place_order` are given (`checkout/_components/checkout-view.tsx`), and the
   only tip surface in the app is `orders/[id]/_components/rate-and-tip.tsx`,
   which tips the _rider_ after delivery through `tipOrder`. The summary
   already renders a Tip row whenever the quote comes back with one, so the
   display side is ready; a pre-order tip needs a new control and a new value
   in the payload, which is behaviour, not surface. Left for whoever decides
   whether Errand wants the tip before the ride or after it.

2. **A line total is the server's or it is nothing.** `useCartPrice` returns
   `lines[].line_total_kobo`, so a cart row shows that once there is an address
   to price against and shows nothing before it. `qty × price_kobo` would have
   been one line of TypeScript and the first place the cart could quietly
   disagree with `place_order`.

3. **The cart cannot tint or ice a row properly, because it does not read the
   columns.** `cart-view.tsx` reads `menu_items` for `id, name, description,
price_kobo` and `vendors` for `id, name, slug`. `itemIcon` wants `section`
   and `vendorCategory` for its two later fallbacks and gets neither, so the
   glyph comes from the item's name alone — good for "Grilled catfish", a fork
   and knife for anything the name table misses — and the 56px tile is a
   neutral `cream-100` rather than the category tint the grid cards use. Two
   more columns on two queries that already run would fix it; that is a data
   layer change this build does not make.

4. **At 360px a cart row's stepper cannot share a line with the item name.**
   With a 56px tile, a 104px stepper and the remove button, the name column is
   116px — three lines for "Chicken suya platter". So the stepper and the line
   total sit on their own row under the name, and only from `lg` do they move
   up beside it. Not `md`: at 768 the desktop sidebar takes 256px, so the `md`
   variant was squeezing the name harder than the mobile one did. Same
   measurement that put the product card's add button on its stage.

5. **Two payment hints trimmed, measured not guessed.** At 360px a payment row
   leaves its hint 202px once the icon tile and the radio mark have their
   space. "Pay on Paystack's secure page" wants 223px and "Transfer from your
   bank app" 205px, so both wrapped and the rows stopped being the same height.
   They are now "Pay on Paystack's page" and "From your bank app". The radio
   mark is also drawn on every row, empty or filled: a mark that appears only
   on the chosen row reflowed that row's hint onto a second line as you tapped
   it. The wallet's own wording — the balance, and "₦1,944 — ₦19,282 short" —
   is untouched.

6. **`customer-widths.mjs` screenshots `/checkout` with no `?vendor=`,** so its
   `checkout` and `checkout-address-drawer` frames are both the "There is no
   cart to check out" empty state and the Change click never finds a button.
   Presumably since checkout started reading the vendor off the query string.
   Not fixed here — Phase 3 took its interaction frames with its own script —
   but do not trust those two frames.

7. **The demo customer this phase was given had no address.** Ijeoma Eze
   (`--who 2`) had no `customer_addresses` row and ₦1,943 in her wallet, and
   neither a cart nor a checkout can show a total without a dropoff. Added one
   through `customer_add_address` with her own JWT — the app's own path, no
   service role — and topped the wallet to ₦30,000 through `admin_adjust_wallet`,
   the audited RPC `loop-end-to-end.mjs` already uses for the same reason. Both
   are preconditions, not part of any proof; the insufficient-funds frame was
   captured before the top-up and kept
   (`reports/phase-3/states/checkout-wallet-short-360.png`). Of the seeded
   customers only Chidi Agu shipped with a saved address, which is why every
   agent that needs a priced screen lands on the same account.

8. **Copy: "Note for the vendor" is now "Note for the stall".** The rebuilt
   app calls them stalls everywhere else — the home screen's count, the cart's
   own section heading — and the label was the last place it said vendor to a
   customer. The placeholder and every other string on the screen are as they
   were.

## 2026-09-14 — Phase 5 and the errand screen (supervisor)

1. **The profile page was a fixture, whole.** `src/data/user.ts`: every
   customer was Nzube Okeke, +234 803 555 0104, rated 4.9, 24 errands, member
   since 2024, code NZUBE2027, "₦1,500 earned from 3 friends". Now
   `getViewer()` (with a new `createdAt`), `getOrders()` for the completed
   count, and `getReferral()` for a real code. Both fixture files are deleted.

2. **Referral codes exist but are not issued.** `referral_codes` has a
   self-read policy and 15 rows; there are 40 customers and nothing in the
   migrations or `handle_new_user` mints a code. The profile shows the block
   only for a customer who holds one. Whoever owns referrals needs to decide
   when a code is issued; the reward keys (`referral.reward_referrer_kobo`,
   `referral.reward_invitee_kobo`, `referral.min_order_kobo`) are already
   public settings and the card reads them.

3. **Profile rows that led nowhere are gone**, not restyled: "Personal info",
   "Verification", "Language (Igbo coming soon)", "Help center", "Privacy".
   The header is the personal info; the rest were chevrons over nothing.

4. **`/support` does not exist.** The home screen's desktop rail links to it
   ("Chat with support"). Left as is — it is a rail card, not a nav item —
   but it is a 404 until there is a support channel to point at.

5. **The wallet's "Withdraw" drawer is still an honest empty state** (no
   payouts RPC), unchanged. The referral banner is gone (see 2).

6. **The errand form's inputs were three copies of one class string** and the
   textarea a fourth style; all four are the shared 52px field now. The
   `Input` primitive itself went from 48px to 52px, which also moved the
   address form and checkout's fields.

7. **The errand screen's identity was purple** (the diaspora gradient on its
   header tile) while the card and the nav action that lead to it are orange.
   It is orange now. `CATEGORY_META.errand` still carries the diaspora
   gradient for the category tile that no longer renders it — dead with the
   rest of `CATEGORY_GRADIENTS` (Phase 2, finding 2).

## 2026-09-14 — Phase 4 (orders)

1. **A customer cannot cancel an order, and cannot raise a dispute.** The task
   named four confirmations to keep as drawers — cancel, rate, tip, dispute —
   and only two of them exist: `lib/order-actions.ts` is `rateOrder` and
   `tipOrder`, and nothing under `apps/customer-pwa/src` calls a cancel or a
   dispute RPC from anywhere. The 40 `cancelled_by_customer` rows are written
   by `scripts/seed-demo.mjs`, not by anything a customer can reach. So the
   gate passes by construction — both surviving confirmations were already
   drawers and still are — but the honest reading is that an order sitting at
   `awaiting_payment` has exactly one way out of the tracking page, and it is
   "Finish paying". Worth a phase of its own rather than a restyle.

2. **`buildTimeline` marks "Order placed" as the CURRENT step on an unpaid
   order.** `out[lastDone].state = 'active'` fires whenever `o.is_active`, and
   `customer_orders.is_active` is true at `created` — correct as data, since
   that is the furthest thing that has happened. Drawn in the rebuild's
   vocabulary it was wrong: the live colour, on the one screen where nothing is
   live and the whole point is that the customer has to act. Handled in the
   renderer instead of the frozen lib — `order-timeline.tsx` picks its accent
   from the stage (orange only while moving, emerald when delivered, grey
   otherwise), which is also what stops a three-week-old delivered order
   drawing an orange rail.

3. **A refund is filed as a problem.** Every entry in `NOTABLE` comes back from
   `buildTimeline` as `state: 'problem'`, `refunded` included, so a
   vendor-cancelled order rendered three identical black crosses in a row —
   "Vendor could not take it", "The vendor cancelled", "Refunded" — and the
   money coming back read as a third thing going wrong. The timeline now draws
   a `refunded-*` entry as an emerald check. The state itself is the frozen
   lib's; a `state: 'resolved'` there would be the real fix.

4. **`categoryGlyph` answers `store` for the `other` category**, where the rest
   of the app draws a flame (`CATEGORY_META.other.icon`, the vendor card, the
   category tile). Ikenna Gas & Household is the stall that lives in `other`,
   so its row and its stall card disagreed about what it sells. Overridden in
   `orders/_lib/stage-visuals.ts`; the one-line fix belongs in
   `lib/order-display.ts`, which is frozen this phase.

5. **"Rate your rider" was orange in every row that offered it** — fifteen
   orange prompts on a list whose one loud thing is meant to be the order in
   flight. It is now a quiet star and label in the row's meta line; the orange
   rating card on the order's own page is where the ask belongs and where it
   still is. The refund line keeps its emerald: it is money, not a prompt.

6. **The list was 2,674px at 360 and is 2,076px**, with eighteen orders, and
   the three that are moving are now the first thing on it rather than the
   fourth, ninth and sixteenth identical white card. The past ones are one
   hairlined panel of divided rows instead of eighteen floating cards, which is
   most of the difference.

## 2026-09-14 - Finishing sweep, Lot A (login, home, search, category, vendor, header, nav)

1. **The QA harness passes a 404.** `reports/*/vendor-eb5a91f6...` has been a
   tick at every width in every phase's report, and it is Next's own "404 - This
   page could not be found": Ozzuh HealthPlus is `suspended` in the seed and
   `vendors_public_read` shows customers only `open` and `closed`, so `getVendor`
   returns null and the page calls `notFound()`. A 404 does not overflow and logs
   no console error, so `customer-shots.mjs` cannot tell it from a page. Anyone
   reading a report row for `/vendor/<id>` should check the id is one of the ten
   a customer can see; the twelve rows in `vendors` are not the ten in
   `customer_vendors`. Fixed for the customer - `(customer)/not-found.tsx` now
   catches it - but the harness will still say tick for a route rendering nothing.

2. **The seed has no visible sold-out item.** The only inventory row with
   `stock_qty = 0` is Oyeagu Provisions' "Bread - loaf", and it is also
   `is_available = false`, which `inventory_items_public_read` hides outright. So
   `ProductCard`'s "Sold out" pill has no data behind it anywhere in the app and
   cannot be photographed; the only `canOrder === false` a customer can reach is
   a closed stall, which draws "Closed". Same for `menu_items`: "Suya combo" at
   Uche Suya Spot is the one unavailable row and it is hidden. Whoever wants that
   state proved needs a seed row that is available and out of stock.

3. **There is no stall with one section**, so `SectionTabs`' `tabs.length < 2`
   branch - the one where the chip row is not rendered at all - has no page to
   render on. The thinnest is Ikenna Gas & Household with two (fuel, household).
   Checked because 07-FINISH asks for that state.

4. **"Off a market day" is not a state.** `market_day()` is (days since the
   epoch) mod 4 over four days, so it returns one of Eke, Orie, Afo or Nkwo for
   every date there has ever been. The `today === null` branches in `MarketStrip`
   ("Market days", no lit chip) and on `/search` ("Market day") are reachable only
   if the RPC itself errors, which `getMarketDay` swallows with `warn`. The
   market-day pair that _is_ real is per stall: today is Orie, so Oyeagu's stalls
   carry the "Today" pill and the orange note on their own page and the
   Eke/Afo/Nkwo ones do not. Both halves are in `reports/finish-a/states`.

5. **The unit is still printed twice, and it is at its worst on a grocer.** The
   Phase 2/5 finding (`ProductCard` renders `name` then `unit`, and the seeded
   names already end in the unit) is assigned to Lot D by 07-FINISH, so it is not
   fixed here, but the size of it is worth recording: at Eke Market Fresh seven of
   eight cards read "Egusi - cup - per cup", "Okro - bunch - per bunch",
   "Plantain - bunch - per bunch", "Dry fish - piece - each", "Stockfish - piece -
   each". At Oyeagu Provisions the two disagree: "Indomie - carton - per crate".
   Screenshot: `reports/finish-a/states/vendor-grocer-stock-360.png`.

6. **The tags join is ambiguous, because the tags contain its separator.** Tags
   are item names and the seed writes sizes into them with the same middle dot,
   so the vendor page's "known for" line reads "Detergent - 1kg - Eggs - crate -
   Indomie - carton" (with middle dots): six things where there are three. The
   same join is on the stall card, where truncation hides it. Not changed: the
   separator is written into `01-DESIGN.md` for the card, and a comma-join would
   have to change both places at once. It goes away on its own if Lot D's unit
   fix normalises the names.

7. **The 36px chip family.** `01-DESIGN.md` sets 44px as the minimum tap target
   and names one exception, "the stepper's buttons are 36px inside a 44px row".
   Measured at 360, these are 36px tall and not inside a 44px row: the market
   strip's four day chips, `/search`'s seven category chips and four day chips,
   the vendor page's section chips, and the category page's "Home" back pill.
   That is four screens and three components, so re-proportioning them is a
   redesign rather than a sweep and it should be one decision, not four. Raised
   under the tap-target request in `06-REQUESTS.md`; the four frozen controls in
   the header and `SectionHeader` are asked for there, because those are padding
   changes with no shape to re-proportion.

8. **`(customer)/error.tsx` is off the type scale** - `text-2xl` on its heading
   and `text-sm` on its body, where the rest of the app is `display-*` / `body-*`.
   It is the error state of every screen in every lot, which is why it is here
   rather than edited from one worktree mid-sweep. One line each.

9. **Nothing outside the desktop right rail links to `/support`.** The rail is
   the only place in the app that does (Phase 5, finding 4) and the page now
   exists; this sweep moved that rail from a column to a stacked block below the
   content between 768 and 1023, where it still links. Recording it because Lot D
   owns "the desktop rail's support link, the sidebar's items and the mobile nav
   agree about what exists", and neither the sidebar nor the mobile nav mentions
   support at all.

10. **The errand flow has four names.** The desktop sidebar says "Custom
    errand", the bottom nav says "Errand", the home card says "Send a runner",
    the category tile says "Zipu m" - two of them on screen at once at 1280.
    `layout/desktop-sidebar.tsx` is frozen and the seam is Lot D's; not requested
    from here, so that one lot answers for it.

11. **The `sm` stepper's new 44px row is tight on a product card at 320.**
    Lot B's request (granted on `main`, `26ea5f6`) was measured against a cart
    row; the same variant is the control the product card swaps its add button
    for. Measured after merging: the stepper is 112 x 44 where it was 104 x 40,
    and at 320 a grid cell is 134px, so the stepper plus its 8px inset leaves
    14px between the minus button and the card's left edge - `01-DESIGN.md`
    budgeted "a 92px stepper" on a 154px cell. It does not overflow or clip at
    any of the six widths and it is comfortable from 360 up (34px of slack), so
    nothing is changed here; recorded because the product card was not the
    surface that decision was taken on. Screenshot:
    `reports/finish-a/states/vendor-stepper-in-cart-320.png`.

12. **`components/ui/skeleton.tsx`'s `CategoryTileSkeleton` still has `p-3`**
    where the tile it stands in for is now `px-2 py-3 sm:px-3`. Four pixels of
    side padding on a block whose height is fixed at 84px, so it shifts nothing;
    left alone rather than spend a request on it.

## Tooling traps (for the agents)

- **Git Bash heredocs break on `→`** (and any character whose UTF-8 bytes
  include `0x91`/`0x92`, which the shell reads as a quote under this locale):
  "unexpected EOF while looking for matching `''". Emoji trip it the same way.
Use the Write tool for files that carry arrows; `₦`, `ọ`, `·`, `–` are fine.
- **Two worktrees signing in as the same demo customer rotate each other's
  password.** `customer-login.mjs` keeps its minted credentials in the
  worktree's own git-ignored `.qa/customer-credentials.json`; a worktree with
  no entry mints a fresh password through the admin API, and every other
  worktree's stored one stops working ("Invalid login credentials", 400).
  Use a distinct customer per phase: supervisor `--who 1`, Phase 3 `--who 2`,
  Phase 5 `--who 3`, Phase 4 whichever customers own the order states it
  needs. If you get the 400, delete that customer's entry from your
  `.qa/customer-credentials.json` and run the login again.
- **The sign-in state expires after an hour.** Every harness row then reads
  "landed on /login". Re-run `node scripts/qa/customer-login.mjs --base
http://localhost:<port> --no-verify`; it reuses the minted credentials.
- **A bare `/` argument becomes `C:/Program Files/Git/`** under MSYS path
  conversion. `MSYS_NO_PATHCONV=1 node scripts/qa/customer-shots.mjs --routes /`.
- **The dark "N" circle bottom-left of every dev screenshot is Next's dev
  indicator**, not the app. The harness hides `nextjs-portal`.
- **Two `next dev` processes sharing one `.next` hang the second at
  `Starting...` forever.** Check `netstat -ano | grep LISTEN` before starting
  one; a leftover from a previous session was on 3021.
- **`next build` and `next dev` share `.next`.** Do not build while the dev
  server is up; stop it, build, restart.

## 2026-09-14 — Finishing sweep — Lot B (cart, checkout, payment return, errand)

1. **A card errand never reaches Paystack.** `placeErrand` in `lib/errand.ts`
   calls `place_order` directly, and the RPC has no way to mint a hosted
   checkout — only the `payments-checkout` edge function does, which is what
   `payForOrder` uses for a vendor order. So the branch in the errand form's
   `submit()` that reads `if (result.paymentState === 'redirect' &&
result.authorizationUrl) window.location.assign(...)` cannot fire: the RPC
   answers with no url. A customer who picks "Card or bank transfer" gets an
   order at `created` and a panel saying so, and the only way to pay for it is
   `/orders/[id]`, where "Finish paying" does go through `payments-checkout`.
   Proved with E14659 and E14661 (both `created`, nothing charged) against
   E14660, which settled from the wallet. The panel's copy is honest about it
   and its button now goes straight to that order, so nothing is broken for a
   customer — but the comment above the dead branch says "Sending them to
   Paystack IS the rest of the flow", and it is not. Either `placeErrand` goes
   through the edge function the way checkout does, or the branch and its
   comment come out. `lib/errand.ts` is frozen this sweep.

2. **`formatNaira` rounds, and it rounds up.** `maximumFractionDigits: 0` on
   `toLocaleString` is half-up, so Chinwe Okoro's wallet of 670,950 kobo was
   drawn as "₦6,710 available" — fifty kobo more than she had. On a balance,
   rounding up is the one direction that can lie in the customer's favour and
   then be refused by the server: a wallet showing ₦6,710 against an ₦6,710
   order looks like it covers it and `insufficient_wallet_balance` says
   otherwise. Floor on a balance and ceil on a shortfall would be the honest
   pair. Not fixed here: `lib/format.ts` is read by the wallet, the orders
   list, the order page and every price in the app, so it is a one-line change
   with an app-wide blast radius and it belongs to whoever owns money display
   rather than to one lot. Seen on
   `reports/finish-b/states/checkout-items-open-360.png`.

3. **The top-up drawer is off the type scale.** `components/payment/top-up-drawer.tsx`
   uses `text-xs`, `text-sm`, `text-2xl` and `text-4xl` — eight raw Tailwind
   sizes, none of them in `01-DESIGN.md`'s scale. It is reachable from checkout
   ("Add ₦14,684 to your wallet") and from `/wallet`, which is Lot C's, so it is
   left for whoever sweeps the shared payment components rather than changed by
   two lots at once. Frame:
   `reports/finish-b/states/checkout-topup-drawer-360.png`.

4. **`/orders/[id]` calls a custom errand a stall.** On E14661 the tracking page
   reads "Custom errand has not seen this order and nobody has started on it",
   and the dropoff card says "129 m from the vendor". The first is the
   stall-name slot filled with the order's type; the second is the last
   "vendor" a customer reads on that screen. Lot C's page, noted here because
   Lot B is what puts a custom errand on it.
   `reports/finish-b/states/errand-unpaid-order-page-360.png`.

5. **The errand form's fields are placeholders with `sr-only` labels.** Once
   "14 Ozzuh Road" is in the first box, nothing on screen says what the second
   and third are for beyond their own placeholder, and a filled field has no
   label at all. Screen readers are fine — every input has a real `label` — but
   a sighted customer checking a filled form has only the "Deliver to" heading
   to go on. Four visible labels is a layout change rather than a repair, so it
   is written down rather than done.
   `reports/finish-b/states/errand-filled-360.png`.

6. **A cart holding an item the menu no longer has raises a 400 before it
   heals.** `customer_price_cart` is called with the stale line, refuses it,
   and the reconcile pass then drops the line and re-prices — so the customer
   sees the notice, the corrected rows and the right total, and never sees an
   error. The only trace is one `400` in the console, which a harness run with
   a deliberately stale cart will report. The behaviour is right; the order of
   the two calls is what makes the noise.
   `reports/finish-b/states/cart-item-unavailable-360.png`.

7. **Demo data this lot changed**, all as Chinwe Okoro
   (`3e128e82-385a-48c0-a6cd-f3a49fcadf3a`), none of it with the service role:
   - a default address through `customer_add_address` with her own JWT — Home,
     14 Ozzuh Road, "Green gate, opposite the borehole", Ozzuh. Deleted and
     re-added once so the no-address frames could be taken; the live row is
     `c058bf2a-231a-4611-aa93-31b98b4d5bf9`.
   - `admin_adjust_wallet` +₦43,290.50 as the QA admin, taking her from
     ₦6,709.50 to ₦50,000 so that the wallet-with-enough frame had a wallet
     with enough. The wallet-short frames were taken before the top-up and
     again after it against a nine-item basket.
   - three real errands placed through the form: **E14659** and **E14661** by
     card (both at `created`, nothing charged, still unpaid) and **E14660**
     from the wallet, which settled and took ₦5,119 out of it.
   - **E14662** and **E14663**, placed by `scripts/qa/loop-end-to-end.mjs` and walked all the
     way to `delivered`. The loop takes the first entry in the worktree's
     `.qa/customer-credentials.json`, and a sweep worktree only ever holds its
     own lot's customer, so it ran as Chinwe rather than as Nneka Okeke the way
     it does in the main checkout: ₦12,568.65 out of her wallet each time,
     settlement
     drift 0 kobo both times. Her balance is ₦19,743.35.
   - one abandoned Paystack top-up intent,
     `tup_5f379d7146bd4f4d80cddea5d4def165` for ₦1,000, status `processing` —
     started through the real drawer so the payment-return "did not go through"
     frame had a real reference behind it. Nothing was charged; same shape as
     the two the vendor build left behind.

8. **Paystack's hosted page cannot be driven from a headless browser.**
   `checkout.paystack.com` puts a Cloudflare "verify you are human"
   interstitial in front of the checkout, so the three payment-return outcomes
   that need a _completed_ charge — the paid order, the topped-up wallet, and
   `amount_mismatch` — could not be photographed by this harness, and defeating
   a bot check to take a screenshot was not something to do. The four reachable
   ones are captured for real (no reference, unknown reference, a real unpaid
   reference, and a verify failure). Whoever demos the paid path should do it
   by hand the way the vendor build did (`docs/vendor-build/05-LOG.md`, 09:48).

9. **The four titles in this lot use three conventions.** `Your cart — Errand`,
   `Checkout — Errand`, `Confirming your payment · Errand` and
   `Zipu m · Custom errand`, which carries no app name at all. Every route has
   a title, which is what 07-FINISH asks for, so nothing is missing — but Lot
   D is doing the one pass over every `page.tsx` for metadata and should pick
   one separator and one shape for the whole app rather than have four lots
   each settle it locally. Not changed here for that reason.

## 2026-09-14 - Finishing sweep, Lot D (profile, addresses, notifications, support, the referral seam, the audit)

1. **Two rows where the name and the unit genuinely disagree.** The unit rule
   (`unitSuffix`) drops the suffix when the name already ends in the unit and
   prints both when it does not, so twenty-seven of the seed's forty-three units
   come off and sixteen stay. Two of the sixteen are the stall and the price
   list contradicting each other and want a human: Oyeagu Provisions'
   **"Indomie · carton" priced `per crate`**, and Ikenna Gas & Household's
   **"Cooking gas · 12.5kg refill" priced `per kg`** — the second is the worse
   of the two, because a single price for a 12.5 kg refill drawn as "per kg"
   invites a customer to multiply it by twelve. Both are `inventory_items` rows,
   not a layout bug. Frames: `reports/finish-d/vendor-6bc370a3…-360.png` and
   `-320.png`.

2. **Abbreviated units are not caught, deliberately.** "Vegetable oil · 1L ·
   per litre", "Kerosene · 4L · per litre": the name ends in an abbreviation of
   the unit rather than the unit, so the rule leaves both. Matching "1L" to
   "litre" means a table of abbreviations that a vendor typing free text will
   always out-run, and the pair is at worst redundant rather than wrong.
   "Sugar · 1kg · per pack" is the case that proves the rule should stay
   conservative: the name is the size, the unit is what you buy, and printing
   both is right.

3. **Two of the five referral refusals cannot be produced from the profile.**
   The entry row renders only when `getInvitedBy()` is null AND
   `orders.length === 0`; `customer_apply_referral_code` refuses
   `already_referred` when a `referrals` row exists and `not_a_new_customer`
   when any non-cancelled order does. The page's gate is strictly narrower than
   the RPC's on both, so neither message can reach a customer through this
   screen. Both were proved against the RPC instead, as Amaka Chukwu with her
   own JWT: `not_a_new_customer`, `P0001`, hint "A friend's code goes in before
   your first order." The mapping in `lib/referral-actions.ts` is right and
   worth keeping — it is the guard for a second tab, and for whoever puts the
   entry somewhere else — but `07-FINISH`'s checklist asks for a frame of it and
   there is not one to take. `own_code` and `code_not_found` are both real and
   both photographed.

4. **Nobody is without a referral code any longer, so the profile's no-code
   branch is unreachable.** Phase 5 found 15 of 40 customers holding one and
   built the card to render only for those; the care build then put a trigger on
   the customer role and backfilled, and every customer on the project — plus
   every throwaway the QA scripts mint — now holds one. The `referral === null`
   branch stays as a guard, because a page that assumes a row exists is one
   migration from a blank profile, but it is not a state anybody reaches. The
   comment in `lib/referral.ts` that still described the old world is corrected.

5. **The invitee CAN read the referrer's name now.** `customer_my_referral`
   (`20260915000009`) returns `referrer_first_name`, measured as Chinedu Mbah:
   "Ifeoma". So the care build's finding 5 and its `05-REQUESTS.md` entry are
   answered, and the line reads "Invited by Ifeoma" rather than "Invited with
   IFEOMA70". Two comments that said otherwise are fixed. The fallback to the
   code stays for a row whose referrer has since gone.

6. **A ruled-out referral was still promising money.** `InvitedBy` tested for
   `credited` and drew everything else as pending, and `referrals.status` has
   four values: the seed holds five `ineligible` rows and six `fraud_flagged`
   ones. So Nkiru Nnaji, whose ADAEZE32 row was ruled ineligible on 26 August,
   was being told "₦500 lands after your first order of ₦1,000 or more" — for
   ever, about money nothing will ever pay. Fixed in this lot: ineligible says
   it did not qualify, flagged says Errand is checking it, and neither draws a
   figure. Frame:
   `reports/finish-d/states/profile-invited-by-ineligible-360.png`.

7. **The desktop sidebar's "Delivery to" block is a `<button>` with no
   handler.** `grep -n "onClick" components/layout/desktop-sidebar.tsx` is
   empty. It has a hover state, sits under an eyebrow promising it sets where
   orders go, and is on every desktop screen in the app. Its mobile twin, the
   header's location pill, links to `/profile/addresses`. Frozen file, so it is
   in `06-REQUESTS.md` with the diff. Frame: `reports/finish-d/profile-1280.png`.

8. **The header's location pill links to the page it is standing on.** On
   `/profile/addresses` the mobile top bar renders, and the one control on it
   that is about addresses goes to `/profile/addresses`. Same shape as the bell
   on `/notifications`, which is why `/notifications` is on `HIDE_ON_PREFIXES`
   and this is not. One request was spent on `/support`, which is the version of
   this that actually costs something — a shopping search field over the screen
   where an order has gone wrong; this one is a shrug and is recorded rather
   than asked for.

9. **`/support?order=` prints whatever it is given.** The reference is trimmed
   to twenty characters and dropped into the WhatsApp message and the subtitle
   ("Your name and order #E14068 are already typed in") without being checked
   against the customer's own orders. Nothing escapes — React encodes it and
   `encodeURIComponent` handles the URL — so it is cosmetic: a hand-typed
   `?order=banana` claims banana is an order. The page now resolves the
   reference against the five orders it already loads, in order to point its
   back button, so the check is one line away if anyone wants the subtitle to
   fall back too.

10. **Toasts paint over an open drawer.** Saving or deleting an address leaves
    its toast on screen for four seconds, and a drawer opened inside that window
    has the toast across its buttons — visible in the first pass of the address
    captures, which is why the final ones wait it out. The z-order is defensible
    (a toast is meant to be the top thing) and nothing is unreachable, but the
    address screen is the one place in the app where a customer plausibly opens
    a second drawer straight after a save.

11. **A ref that is only cleared on unmount is dead after strict mode.**
    `AddressForm` did `useEffect(() => () => void (alive.current = false), [])`,
    and React 18's strict mode mounts, unmounts and mounts again, so from the
    second mount that ref was false and every guarded callback in the form was a
    no-op: the location button never came back from "Finding you…", and a save
    that failed showed nothing at all. `lib/cart-pricing.ts` and
    `lib/use-addresses.ts` re-arm on mount and are correct. Fixed here; recorded
    because it is a copyable pattern and those two are the ones to copy.

12. **`/notifications` is still an honest empty state with nothing behind it.**
    There is no `notifications` table, so nothing changed but the missing
    `loading.tsx`, which it now has. Whoever builds the real thing inherits a
    screen that promises three things — a rider on the way, an order changing,
    money moving — and should either build those three or change the sentence.

13. **Demo data this lot changed.**
    - **Amaka Chukwu** (`494f7713-65e7-4dc9-b9a6-aeb85dc20781`) had no saved
      address at all. Three were added through the drawer and two of them
      deleted again through the delete drawer, to photograph the one-address
      state, so she now holds one: Home, "Behind the primary school", Nagbana,
      default. All of it through the app's own server actions with her own JWT;
      no service role, nothing else touched. One `customer_apply_referral_code`
      call as her, which refused `not_a_new_customer` and so wrote nothing.
    - **Chinedu Mbah** (`264bd8ed-f27e-4c38-bea1-c510da6dcc9d`): his seeded
      `referrals` row (IFEOMA70, pending) was deleted with the service role and
      put back through the drawer, exactly as the care build did it and for the
      same reason — he is the only seeded customer who can see the entry row at
      all, and it cannot be photographed while he holds a row. He ends with one
      pending IFEOMA70 row written by the RPC (`39295225-8532-489a-866e-1a118167686f`),
      and `applied_at` is the only thing that differs from the seed's.
    - **QA email identities** were attached by `customer-login.mjs` to Amaka
      Chukwu, Chinedu Mbah, Nnamdi Agu and Nkiru Nnaji. The last two were signed
      in only to photograph the credited and the ineligible "invited by" lines;
      nothing was written as either of them.

14. **No seeded customer has both a credited invitation and an empty order
    list**, so the two halves of that row come from two people: Nnamdi Agu
    (AMAKA41, credited, ₦500 landed) and Chinedu Mbah (IFEOMA70, pending). The
    row does not depend on the order count, so nothing is untested — but it is
    worth knowing the seed has no customer who was credited before their orders
    were backdated.

15. **The thin space after the naira sign is a breaking space, and it broke.**
    Lot A asked for one so the sign's crossbars stop landing on the first digit,
    and `main` shipped U+2009. U+2009 is breakable, so wherever a price falls at
    the end of a line the sign goes on one line and the money on the next: at
    320 the profile's referral pitch read "…completes their first order of ₦"
    and then, on the next line, "1,000 or more, and they get ₦" — twice in one
    sentence, and the second one before "500.". It is worst on the narrowest
    phone, which is the one most likely to wrap a price at all. Changed to
    U+202F, the narrow no-break space: identical width, same fix for the
    crossbars, and a price can no longer be cut in half.

    `lib/format.ts` is not on this sweep's frozen list, so it is fixed here
    rather than requested — but it is the one change in this lot that touches
    every screen of every other lot, and it arrived on `main` this morning, so
    it is written down here rather than only in a commit message. Before:
    `reports/finish-d/before/profile-320.png`. After: `reports/finish-d/profile-320.png`.

16. **The stall page's "known for" line is not fixed by the unit rule, and Lot
    A expected it might be.** Lot A's finding 6 hoped the ambiguous tags join
    would "go away on its own if Lot D's unit fix normalises the names". It does
    not: `unitSuffix` decides what a _card_ prints beside a name and changes no
    row, so Oyeagu Provisions still reads "Detergent · 1kg · Eggs · crate ·
    Indomie · carton" — six things where there are three, because the tags are
    item names and the names contain the separator the join uses. Fixing it
    means either a different separator on that line, or names without middle
    dots in them. Both are somebody's decision rather than a sweep's, and the
    second one would take findings 1 and 2 above with it.
    Frame: `reports/finish-d/vendor-6bc370a3…-1280.png`.
## 2026-09-14 - Finishing sweep - Lot C (orders, the order page, the wallet)

1. **`cn` is throwing away half the type scale, and every md Button's text
   colour.** tailwind-merge files any `text-*` value it does not recognise
   under `text-color`, so `text-body`, `text-body-sm`, `text-display-md`,
   `text-caption` - the whole scale `01-DESIGN.md` requires - collide with
   `text-white` and `text-ink`, and whichever is written last deletes the
   other. Two consequences, measured: `variant="dark"` at the default size is
   ink on ink (the **Call** button on the rider card is a black slab with no
   word on it) and `variant="primary"` is ink on orange ("Add an address" on
   `/profile/addresses`); and every chip in the app computes `font-size: 16px`
   instead of 13px, because the chip strings write the size first and the
   colour second. `06-REQUESTS.md` has the measurements, the two screenshots
   and the four-line fix (`extendTailwindMerge` in `packages/ui/src/cn.ts`). It
   became a regression this afternoon: `ui/button.tsx`'s `text-[15px]` parsed
   as a length and survived the merge; `text-body` does not.

2. **`runner_accepted` is drawn as "On the way".** `customer_orders.stage`
   folds `runner_accepted`, `picked_up` and `en_route` into `delivering`, so a
   rider who has accepted a job and is riding to the stall gives the header
   "ON THE WAY" and "Arriving in 12 min" over a timeline that says, correctly,
   "Rider assigned - Emeka Ude is on the way to collect it". Both are
   defensible readings of "on the way" and the precise one sits directly under
   the loose one, so it is left alone: making the header status-aware means a
   third argument to `stageMeta` for one label, which is more than a sweep.
   `reports/finish-c/states/order-delivering-360.png`.

3. **The seed writes customer-facing prose into `orders.cancel_reason`, and
   three of its sentences say "vendor" or "runner".** "Vendor did not accept in
   time" (9 orders), "Vendor unreachable" (1), "No runner accepted within
   radius expansion" (3). `reasonLabel` turns the sixteen RPC tokens back into
   the customer's own words and passes free prose through unchanged, which is
   right - `admin_cancel_order` stores real sentences - so these print as
   written, in italics under the heading and again in the timeline. It is the
   seed's copy, not the app's.
   `reports/finish-c/states/order-cancelled-vendor-360.png`.

4. **A cold `/orders?tab=cancelled` lands with the active chip half off the
   screen**, because the strip is a scroller and nothing scrolls the current
   chip into view on mount. The path a customer actually takes is fine -
   measured at 360: tapping "Cancelled" leaves `scrollLeft: 81` with the chip
   at 253-360px, fully visible, because the browser scrolls the focused link
   into view. Only a deep link or a harness sees it cut, and nothing in the app
   links to `?tab=`. Left as is rather than adding a client component to a
   server-rendered strip. `reports/finish-c/states/orders-tab-cancelled-360.png`.

5. **"No refund at this stage" cannot be reached with today's policy.**
   `cancellation.refund_pct` is `{created:100, vendor_pending:100,
vendor_accepted:50, preparing:50, ready_for_pickup:20, picked_up:0}` and
   `picked_up` is the only zero - a status `isCancellable` excludes, and which
   `refundPctKey` only ever maps `en_route` onto. Every stage a customer can
   actually cancel from pays something. The branch is right and stays (ops can
   price a stage at zero tomorrow); the frame in the report is that branch
   forced for one screenshot, `states/drawer-cancel-no-refund-360.png`, and is
   labelled as such. Nothing in the database was touched to take it.

6. **"Top-ups are paused" is the same shape.** It renders when
   `payments.card_enabled` is false, and that setting is `true`; flipping a
   public setting mid-sweep is a data-layer change this lot does not make, and
   it would also turn the card off at checkout for whoever else is looking. The
   frame `states/wallet-topups-paused-360.png` is `topUpAvailable={false}`
   forced in `wallet/page.tsx` for one screenshot and reverted, not a settings
   change.

7. **Every drawer in the app puts the page behind it first in the tab order.**
   `components/drawer.tsx` prevents Radix's `onOpenAutoFocus`, so focus stays on
   the trigger, which is outside the dialog - opening the cancel sheet and
   pressing Tab walks the receipt's fold-out and all five nav items before
   reaching "Close". Escape closes, the trap does hold once focus is inside,
   and every control in this lot has a visible ring (21 of 21 on `/orders`, 22
   of 22 on `/wallet`, 20 of 20 on a tracking page). The prevention is probably
   there for the top-up drawer's own `autoFocus`; the fix is to focus the
   content element rather than nothing. Shared by four lots, so it is written
   here rather than changed in one.

8. **A delivered order can carry a step drawn as still-to-come.**
   `buildTimeline` keeps `upcoming` entries on a delivered order (it only drops
   them when the order ended badly), so E14658 - walked to delivered by
   `loop-end-to-end.mjs`, which never writes `preparing_started` - shows "Being
   prepared" greyed between two green steps. It is honest about the event that
   is missing and wrong about the tense. Left: dropping it would make the rail
   jump from "The stall accepted" to "Ready" with nothing said, which is worse.
   `reports/finish-c/states/order-fresh-delivered-360.png`.

9. **`stageMeta` now takes the order's type**, and two callers outside this lot
   do not pass it: `components/active-order-banner.tsx` does (fixed in passing,
   one token) and `app/(customer)/support/page.tsx` does not - Lot D was in that
   file this afternoon and a one-token edit there is a conflict waiting to
   happen. Until it passes `o.type`, the support page's order list calls a
   custom errand at `vendor_pending` "Sent to the stall".

10. **One order does hold `status = 'picked_up'`.** The care build's finding 4
    says no order ever does, because `runner_confirm_pickup` writes `en_route`
    directly - true of the application, but the seed writes the status itself:
    E14076 (Emeka Ude) is sitting at `picked_up` right now. Nothing in the
    customer app depends on it either way - it is outside `CANCELLABLE_STATUSES`
    and `stage` folds it into `delivering` - but anything that filters on it
    will find exactly one row.

11. **`components/drawer.tsx`'s own title and description are off the scale**
    (`text-xl`, `text-sm`), which is every drawer in the app including the four
    in this lot. Not changed for the same reason as 7: one shared primitive,
    four lots. `display-lg` and `body-sm` are the tokens it wants.
