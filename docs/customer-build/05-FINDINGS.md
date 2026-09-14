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

7. **Search matched market *names*, not market *days*.** `searchCatalogue`
   text-matches `marketName` ("Afor Igwe"), so a chip for the day "Afọ" could
   not go through `?q=`. Search now takes `?market=<day>` and filters with
   `marketDayOf`. Phase 2 owns the rest of that page.

8. **`categoryGlyph` in `lib/order-display.ts` returns icon *names*, not
   emoji** — checked because the function name suggested otherwise. Fine.

## 2026-09-14 — Phase 3 (cart and checkout)

1. **There is no tip control at checkout to restyle.** The task file asks for
   "tip (the existing control restyled as chips)"; there is none.
   `tip_kobo: 0` is hardcoded in the payload both `customer_price_cart` and
   `place_order` are given (`checkout/_components/checkout-view.tsx`), and the
   only tip surface in the app is `orders/[id]/_components/rate-and-tip.tsx`,
   which tips the *rider* after delivery through `tipOrder`. The summary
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

## Tooling traps (for the agents)

- **Git Bash heredocs break on `→`** (and any character whose UTF-8 bytes
  include `0x91`/`0x92`, which the shell reads as a quote under this locale):
  "unexpected EOF while looking for matching `''". Emoji trip it the same way.
  Use the Write tool for files that carry arrows; `₦`, `ọ`, `·`, `–` are fine.
- **A bare `/` argument becomes `C:/Program Files/Git/`** under MSYS path
  conversion. `MSYS_NO_PATHCONV=1 node scripts/qa/customer-shots.mjs --routes /`.
- **The dark "N" circle bottom-left of every dev screenshot is Next's dev
  indicator**, not the app. The harness hides `nextjs-portal`.
- **Two `next dev` processes sharing one `.next` hang the second at
  `Starting...` forever.** Check `netstat -ano | grep LISTEN` before starting
  one; a leftover from a previous session was on 3021.
- **`next build` and `next dev` share `.next`.** Do not build while the dev
  server is up; stop it, build, restart.
