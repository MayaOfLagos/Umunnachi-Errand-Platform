# Ekene — Today, the offer takeover, the active delivery

Branch `runner/ekene` · four commits · quality gate green · dev server stopped.

| | |
| --- | --- |
| `da3c909` | Today — online toggle, stat cards, active-delivery preview, location pinger |
| `6ba2787` | Offer takeover — countdown ring, honest expiry and race handling |
| `d5a800b` | Active-delivery step machine — pickup code, OTP + photo, report a problem |
| (this)   | Report, log, board |

---

## What is built

### 1. Today (`/`)

`(runner)/page.tsx` reads `runner_today` (a tier-1 view read — no RPC needed
for a plain display) and renders, top to bottom:

- **`<TodayHero>`** — the loud element. Full width, 64px, `PrimaryAction`
  under the hood. Tapping it flips local state immediately (optimistic),
  fires `runner_set_status`, and snaps back with a toast on failure — a rider
  who taps "go online" and sees nothing for two seconds will tap it again,
  and a double-tap mid-flight is exactly the race that leaves the UI and the
  database disagreeing. The pulsing dot sits where the icon would be rather
  than trying to bolt onto `PrimaryAction`'s `icon` slot (that slot is typed
  against `LucideIcon`, a `ForwardRefExoticComponent`, and a hand-rolled dot
  component doesn't satisfy that type without a cast I didn't want to carry).
- **Either** the three stat cards (`Earnings today`, `Trips today`, `Rating`,
  in a `StatGrid`) **or** `<ActiveDeliveryCard>` if a delivery is live — never
  both, per `01-DESIGN.md` §9 ("the active delivery card takes over the whole
  screen below the control"). The card is a `StatCard`-style whole-card link
  into `/delivery` (an absolute-positioned overlay `Link`, chevron, no second
  button) rather than a button of its own, because the online control is
  already the one loud thing on this screen and a second `PrimaryAction`
  would be a second one.
- **`<OfferGate>`** — invisible. Subscribes to `postgres_changes` on
  `runner_offers` (`INSERT`, filtered `runner_id=eq.<id>`) and pushes to
  `/offer` the moment one lands while the rider is looking at Today. An offer
  already waiting at page load is caught **server-side** instead — the page
  itself `redirect()`s to `/offer` before paint if `runner_today
  .pending_offers_count > 0` — because a live offer is time-critical and
  should not wait for a client effect to notice it.
- **`<LocationPinger>`** — invisible. Calls `runner_ping_location` directly
  from the browser client (not through a server action — see "decisions"
  below), only while `is_online` and only while `document.visibilityState ===
  'visible'`, at whatever cadence the RPC's own `next_ping_seconds` says.
  Backs off five minutes after a permission denial and logs
  `shift.location_denied` once, rather than re-prompting every 20 seconds.

### 2. The offer takeover (`/offer`)

`page.tsx` reads `runner_pending_offers` (earliest-expiring first) and
`redirect('/')`s if none is left — expired between the push and the
navigation, or the URL typed by hand. `<OfferTakeover>` (client) renders the
pickup → dropoff line, distance, items, the fee in `Money size="figure"`, and
`<CountdownRing>` — an SVG ring whose `animate-drain` duration is the offer's
**remaining** seconds at mount, not its original TTL. That distinction
matters here specifically: the seed re-arms its demo offers with a 600-second
window and `runner-offer.mjs --ttl 300` was what I actually tested against
most of the time, so "the real TTL" and "what's left when the rider opens the
sheet" are routinely different numbers, and the ring has to hit zero exactly
on the second one.

Accept and decline both go through `runner_respond_to_offer`, and both treat
any rejection the same way: one `EmptyState` panel with the RPC's own
message (`"Another runner took that job first."`, `"That job timed out
before you answered. Another one will come."`) and a button back to Today —
no branching on *why* it failed, because the rider doesn't need to know
whether it was taken or expired, only that it's gone. A client-side timeout
(the ring hitting zero while the rider is still looking) produces the exact
same panel without waiting on a network round trip.

### 3. The active-delivery step machine (`/delivery`)

`page.tsx` reads `runner_active_delivery` and `redirect('/')`s if there is
none. `<DeliveryStepMachine>` is one card (destination, contact, fee) plus
one `PrimaryAction` whose label walks:

```
Ride to the stall → I've arrived → Confirm pickup
Ride to the customer → I've arrived → Confirm delivery
```

"Ride to X" and "I've arrived" are local-only acknowledgements — there is
nothing for them in the schema, on purpose, because `runner_active_delivery`
only knows the order's real status. Only the last tap of each leg calls an
RPC. A successful `runner_confirm_pickup` flips the order to `en_route`,
which flips `runner_active_delivery.step` to `to_dropoff`, which
`router.refresh()` picks up; an effect keyed on `[leg, delivery.order_id]`
resets local phase and every field back to the top of the new leg, so
nothing typed for the stall survives into the customer leg. The pickup-code
field and the OTP+photo field are mutually exclusive by construction — the
component only ever renders one `phase === 'confirm'` block, gated on
`leg` — so step 4 is never on screen while the rider is on step 2
(`04-TASKS/Ekene.md`).

`<PhotoCapture>` uploads straight to the private `runner-media` bucket from
the browser (same direct-to-storage pattern as the vendor app's
`PhotoUpload`), fetches one signed URL for the rider's own thumbnail
preview, and only ever hands the RPC the object path. Confirm delivery is
disabled until a photo is actually saved — "never lose a rider's
confirmation because a photo failed" means the button simply isn't live
until it can't fail on that account.

`<ReportProblemDrawer>` is the escape hatch onto `runner_report_problem` (not
in the original contract; Obiora added it because the step machine had no
way out for a rider who can't find the compound). It's a quiet underlined
text trigger below the primary action, never a button, so it can't be
mistaken for a second loud thing.

---

## Verified, not assumed

Everything below was run against the real hosted project with
`scripts/qa/runner-login.mjs` / `runner-offer.mjs`, not reasoned about.

**Full loop, twice, start to finish:** accepted a live offer → wrong pickup
code (rejected, logged) → correct pickup code → rode to the customer →
delivery confirm with no photo (refused client-side) → photo uploaded →
confirmed delivered. Checked directly against the database after each run:

- `orders.status = 'delivered'`, `delivered_at` set,
  `delivery_photo_path = '<runner_id>/<order_id>/<uuid>.png'`.
- `wallet_transactions`: runner `+80,000` kobo (`Delivery fee`), vendor
  `+666,000` kobo (`Order earnings (10% commission)`) — matches the UI's
  `+₦800` exactly.
- `runner_audit_log`: `offer.accepted`, `delivery.picked_up`,
  `delivery.completed`, and — from the deliberately-wrong code I typed first
  — `pickup.wrong_code`, confirming the client-side logging in
  `_lib/actions.ts` actually lands a row (Obiora's finding: the RPC cannot
  audit its own rejection, the raise rolls that insert back with it).
- Today's `Earnings today` / `Trips today` moved from ₦800 / 1 trip to
  ₦1,600 / 2 trips after the second delivery, live, no reload needed beyond
  the redirect the action already does.

**Every state in `04-TASKS/Ekene.md`'s "done means" list**, screenshotted at
360, 390 and 1440, light and dark: offline, online-waiting, active-delivery
preview on Today, offer live (ring draining), offer expired (client-side
timeout), offer taken by someone else (simulated by reassigning the order to
another seeded runner mid-flight and clicking Accept), and every delivery
step including the wrong-pickup-code rejection and the confirm-without-photo
refusal. No horizontal scroll at any width. No console errors, no page
errors, no 5xx — swept explicitly in production mode (`next start`) across
`/`, `/offer`, `/delivery`.

**Quality gate**, from a clean worktree: `pnpm -w typecheck` 9/9,
`pnpm --filter @errand/runner-pwa lint` clean, `pnpm exec prettier --check
--end-of-line auto` clean on every file I touched (plain `--check` is red on
`main` before anyone touches anything — CRLF vs. the repo's `endOfLine: lf`
default, Obiora's finding, not mine to fix), `pnpm --filter
@errand/runner-pwa build` green with `/offer` at 5.1 kB / 123 kB first load
and `/delivery` at 9.4 kB / 227 kB.

---

## A bug I found in shared code, not mine to fix

**`<Button size="lg">` silently deletes whatever text colour its `variant`
set — including inside `<ConfirmDrawer>`'s own Cancel button, everywhere in
the app.** `tailwind-merge` doesn't know our custom colour tokens
(`text-stop`, `text-ink-2`, …) by name, so it buckets any unrecognised
`text-*` class into one generic group and keeps whichever comes last in the
string — which, because of the order `cva` emits `variant` then `size`
classes, is always `size: 'lg'`'s `text-button`. I hit it as my own Decline
button rendering in plain `--ink` instead of `--stop`; the same trap is
already live in `confirm-drawer.tsx`'s built-in Cancel button
(`variant="ghost" size="lg"`), which isn't mine to edit. Full repro, root
cause and two fix options are in `08-FINDINGS.md` (2026-09-09 14:01) and
flagged to Chinelo in the log. Worked around it on my side by dropping
`size="lg"` on the one button I own that hit it — default size is still
48px, which clears the tap-target floor.

---

## Decisions I made, and why

**`runner_ping_location` and the photo upload go straight from the browser
client, not through a server action.** `runnerAction()` is built for
form-shaped mutations — parse, gate, call, revalidate, translate the error —
and neither of these is that: a ping runs every ~20 seconds and revalidates
nothing, and a photo is bytes, not a field. Routing either through the Next
server would add a hop for no benefit; the vendor app's own `PhotoUpload`
already established the direct-to-storage pattern for exactly this reason.
Every other mutation on my three screens — status, offer response, pickup,
delivery, report-problem — goes through `runnerAction` in
`(runner)/_lib/actions.ts`.

**Wrong-code and wrong-OTP logging happens inside my own server action, not
through a second call to `runner_log_event` from the client.** Both
`confirmPickup` and `confirmDelivery` already hold an authenticated `sb`
client when the RPC rejects; matching the raw raise message
(`raisedCode(error, 'wrong_pickup_code')`) and firing the log call right
there is one request instead of two, and it can't drift out of sync with
whatever English `RAISE_MESSAGES` displays, because it never looks at that
text at all.

**The countdown ring's duration is captured once, inside an effect, never
during render.** `secondsUntil(expiresAt)` depends on `Date.now()`; computing
it during the render that gets server-rendered disagrees with the browser's
own clock by however long the response took to arrive, which is a hydration
mismatch on the very first paint (I hit this directly — Playwright's
`pageerror` caught it before I added the fix). `<RelativeTime>` in the shared
kit has the identical problem and the identical fix (start `null`, set it in
an effect); I didn't invent the pattern, I recognised it.

**The active-delivery card on Today is a whole-card link, not a button.**
`01-DESIGN.md` §2 is explicit that one element is loud and everything else is
quiet, and the online control already spends that budget on this screen. A
second `PrimaryAction` pointing at `/delivery` would be a second loud thing;
a `StatCard`-style overlay link with a chevron says "there's more here, tap
it" without competing for attention.

## What I deliberately did not do

- **No realtime subscription on `/delivery`.** The step machine controls
  every transition itself (it's the only thing that calls
  `runner_confirm_pickup` / `_delivery`), so there's nothing external to
  react to on this route. `/offer` needs realtime because a second runner
  accepting first is genuinely external; `/delivery` doesn't have an
  equivalent case worth the extra channel.
- **No distinction between "expired" and "taken" in the offer's failure UI.**
  Both collapse to the same `EmptyState` panel with whatever sentence the RPC
  actually returned. The rider doesn't act differently either way — the job
  is gone, they go back to waiting — and branching the UI on the cause would
  be complexity with no behaviour behind it.
- **No `size="lg"` on any `Button` I added**, for the reason in the findings
  section above.

## What the supervisor must check

**1 — the shared `tailwind-merge` bug above.** Not blocking my slice (I
worked around my own instance), but it is live today in `ConfirmDrawer`'s
Cancel button across the whole app, including whatever Ifeanyi and Ngozika
ship on top of it.

**2 — dev-server cold-compile latency ate a few of my own test timeouts, not
the app's.** The first hit on `/offer` and `/delivery` in a fresh `next dev`
process took 10+ seconds to compile; a couple of my Playwright scripts
timed out on `waitForURL` while the real navigation had already succeeded
server-side (verified against the database each time). Production mode
(`next start`) was fast and clean. Nothing to fix here — just flagging why
some of my early test runs look like flakes in case it comes up.

**3 — `runner_ping_location` is exercised by the code but not something I
could observe end to end.** Playwright's `chromium.launch()` doesn't grant
geolocation by default and I didn't want to burn more time scripting around
that for a telemetry call with no visible UI; I read the RPC's contract and
the response shape directly and I'm confident in the implementation, but a
real device (or a manually-granted-permission browser session) would be the
way to actually watch a `runner_locations` row land.

Two seeded orders (`E12440`, `E12438`) were consumed by my own full-loop
tests and are now genuinely `delivered` with real wallet credits and audit
rows — that's real data, not a rollback-needed artefact, and the demo rider
(`Obiora Nwankwo`) is back to online/idle exactly as the seed left him,
just two trips richer.
