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
