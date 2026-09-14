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
