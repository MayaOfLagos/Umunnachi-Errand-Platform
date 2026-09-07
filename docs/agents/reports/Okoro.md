# Report — Okoro · Orders & dispatch

Branch: `agent/okoro` · Worktree: `C:\Users\DELL\errand_app-wt\okoro` · Port: 3102

## Status

`review` as of 08:00 on 2026-09-07. Typecheck: green · Lint: green · Prettier: clean · Last commit: `a9cefb0` "[Okoro] dispatch: pair offers to attempts by attempt_id; sidebar-matching breadcrumbs". Main merged three times (last brought Obi's migration 0004). No dev server running.

## What was built

Four routes, all on real data, plus one shared module they all draw on.

- **`/orders` — Live orders.** `admin_orders` filtered to `is_active`, on the kit `DataTable` with URL state. Facets: status (active subset), type, village, issue, date range; search across ref / customer name / customer phone. Header counts in-flight, waiting-on-a-runner and disputed orders, with a one-click "N orders need someone to look at them" filter. Row click opens the order Sheet; the row menu carries the six actions. **Realtime**: a browser-client subscription on `orders` refreshes the list and washes changed rows amber for 12 s, with a "Live · updated 8s ago" indicator that says "Not live" if the channel drops.
- **`/orders/[id]` — Order detail** (`generateMetadata` → `#<ref>`). Header: ref, status, type, issue badge, placed-at, a primary action chosen for the order's state plus a "More" menu. Two-thirds column: timeline from `admin_order_timeline` (actor + role + relative time, payloads rendered as sentences where the shape is known and as a `JsonViewer` where it is not), items table at snapshot prices, notes thread with an inline composer. One-third column: People (customer/vendor/runner with call + copy), Money (subtotal → total, refunds, payment method and status, link into `/payments`), Delivery (village, address, distance, ETA, pickup code, the M4 map placeholder), Dispatch (recent attempts, offer tallies, link into the monitor).
- **`/orders-all` — Orders (historical).** Same table, every status, sorted newest first. A bare visit redirects to the last 30 days as a *visible* `?from=&to=` filter, so the date picker shows it and Reset widens to all time rather than silently narrowing. Two exports: the page on screen, and everything matching the current filters (server action re-running the same query, capped at 5 000 rows with the cap stated in the header).
- **`/dispatch` — Dispatch monitor.** A "Waiting on a runner" strip listing orders dispatch has not placed, each with Assign runner / Re-dispatch. Below it a `Resizable` split (stacked on phones): left, the last 80 attempts from `admin_dispatch_attempts` with outcome, radius, candidates, offers and latency; right, the selected attempt's offers from `admin_dispatch_offers` with the runner, distance, rating, timings and a plain-English "why not picked". Search by ref, filter by outcome, selection in the URL (`?attempt=`), live on `dispatch_events` + `runner_offers`.
- **`src/components/orders/**`** — the pieces two or more of those routes share: row types, the shared query layer, the six server actions, all six dialogs, the columns, the Sheet, the CSV column set, the dispatch-outcome vocabulary, the realtime hook and the Live indicator.

## Endpoints introduced or requested

Nothing new was needed — the first Okoro's contract section was implemented in full before this session started.

| Kind   | Name                                                                                                                                | Status                                   | Notes                                                                            |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| view   | `admin_orders`, `admin_order_timeline`, `admin_dispatch_attempts`, `admin_dispatch_offers`                                          | implemented by Obi (`20260907000001`)    | Used as generated types; no local copies anywhere.                                |
| table  | `order_items`, `admin_settings`, `admin_runner_fleet`, `villages`                                                                   | pre-existing                             | Read directly (`admin_order_items` was dropped from the contract on purpose).      |
| rpc    | `admin_cancel_order`, `admin_mark_disputed`, `admin_resolve_dispute`, `admin_add_order_note`, `admin_redispatch_order`, `admin_reassign_runner` | implemented by Obi (`20260907000002`)    | All six wired; each writes its own `audit_log` row.                                |
| edge   | `dispatch-order`                                                                                                                     | deployed v1 by Obi                       | Called after `admin_redispatch_order` via `invokeEdgeFunction`.                    |
| action | `exportAllOrders`, `loadOrderSheetDetail`, `loadRunnerOptions`                                                                       | local, in `components/orders/order-actions.ts` | Reads routed through `adminAction` for the same explicit admin check every write gets. |

## Screenshots (looked at, not just taken)

All under `C:\Users\DELL\errand_app-wt\okoro\.qa\shots\`. Every capture also ran the harness's console/page-error/HTTP-500 sweep; none reported a problem.

| Page / state             | Desktop                              | Mobile                                    | Dark                                |
| ------------------------ | ------------------------------------ | ----------------------------------------- | ----------------------------------- |
| `/orders` list           | `okoro-orders.png`                   | `okoro-orders-mobile.png`                 | `okoro-orders-dark.png`             |
| `/orders` row Sheet      | `okoro-order-sheet.png`              | —                                         | `okoro-order-sheet-dark.png`        |
| `/orders/[id]` detail    | `okoro-order-detail.png`             | `okoro-order-detail-mobile.png`           | `okoro-order-detail-dark.png`       |
| Detail, disputed order   | `okoro-order-detail-disputed.png`    | —                                         | —                                   |
| `/orders-all`            | `okoro-orders-all.png`               | `okoro-orders-all-mobile.png`             | `okoro-orders-all-dark.png`         |
| `/dispatch` split        | `okoro-dispatch.png`                 | `okoro-dispatch-mobile.png`, `-full.png`  | `okoro-dispatch-dark.png`           |
| `/dispatch` offers panel | `okoro-dispatch-offers.png`          | —                                         | —                                   |
| Cancel dialog            | `okoro-dialog-cancel.png`            | —                                         | `okoro-dialog-cancel-dark.png`      |
| Mark disputed dialog     | `okoro-dialog-dispute.png`           | —                                         | —                                   |
| Resolve dispute dialog   | `okoro-dialog-resolve.png`           | —                                         | —                                   |
| Re-dispatch confirm      | `okoro-dialog-redispatch.png`        | —                                         | —                                   |
| Reassign runner dialog   | `okoro-dialog-reassign.png` (list open), `okoro-dialog-reassign-picked.png` (option clicked) | `okoro-dialog-reassign-mobile.png` (Drawer) | — |
| Add note dialog          | `okoro-action-note.png`              | —                                         | —                                   |
| Toasts after each action | `okoro-action-*.png`                 | —                                         | —                                   |
| Realtime, two tabs       | `okoro-realtime-before.png` / `okoro-realtime-after.png` | —                      | —                                   |
| CSV export               | `okoro-csv-export.png`               | —                                         | —                                   |

## Actions exercised against seeded data

Every one run for real through the UI against the dev database, with the row re-read afterwards and the `audit_log` entry confirmed by a direct query.

- **Add note** on `#E10590` → `order_events.note_added` with the QA admin as actor; audit `order_note_added`; toast; note visible in both the timeline and the Notes card.
- **Reassign runner** on `#E10588` (was `ready_for_pickup`, unassigned) → `runner_accepted` with Kingsley Agu, timeline row "Assigned by an admin rather than dispatch · Was ready for pickup before this"; audit `runner_reassigned`; toast.
- **Re-dispatch** on `#E10550` (`failed_no_runner`) → RPC reset it to `ready_for_pickup`, then the `dispatch-order` edge function really ran: three widening attempts, a terminal `exhausted` row, and the order back to `failed_no_runner`. Audit `order_redispatched`; warning toast "Still no runner — dispatch widened the search 3 times and nobody accepted." The four new attempts appear on `/dispatch` immediately.
- **Mark disputed** on `#E10581`, then `#E10582` → `disputed`; audit `order_disputed`; toast.
- **Resolve dispute** on the same two → back to `delivered` with a ₦500 refund each; `admin_orders.refunded_kobo` went 0 → 50000; audit `dispute_resolved`; toast quoting the amount the database actually moved.
- **Cancel order** on `#E10593` (`vendor_pending`, wallet-paid, ₦6,125) → `cancelled_by_admin` with a 100 % refund per `cancellation.refund_pct.vendor_pending`; audit `order_cancelled`; toast.
- **CSV export all matching** on a filtered view → `orders-2026-09-07.csv`, 25 rows + header, UTF-8 BOM, kobo converted to naira.
- **Realtime** demonstrated with two tabs in one browser: tab 1 sat on `/orders` and never navigated; tab 2 reassigned the runner on `#E10588`; tab 1 refreshed itself, washed that row amber and moved its indicator to "Live · updated 8s ago" (`okoro-realtime-before/after.png`).

## Decisions I made alone (review these)

1. **`/orders-all` redirects a bare visit to the last 30 days** rather than applying a hidden default. The dates land in the URL, so the picker shows them and Reset widens to all time. A link that already carries params (`?customer=…` from `/customers`) is never redirected.
2. **Re-dispatch waits 25 s for the edge function, then reports "still running"** instead of blocking the page for the full search. The order is already reset by the RPC either way, and the toast never claims a runner was found. The six outcomes (`accepted`, `no_runner`, `running`, `not_configured`, `unreachable`, `failed`) each get their own honest toast.
3. **Ten columns do not fit a laptop beside the sidebar**, so each list starts with the columns its own job needs (live keeps the issue flag, historical keeps the order type) and the rest are one click away in "View". Below `lg`/`md`/`sm` the lower-priority columns drop out by CSS, so a phone shows ref + customer + status and the row's Sheet carries the whole order.
4. **The refund shown in the cancel dialog is this page's reading of the policy; the toast reports what the database actually moved** (the returned row's `refunded_kobo` delta), so a stage change between page load and confirm cannot make the toast lie. Same for the dispute resolution, where the RPC caps the refund at what is left.
5. **`loadOrder` throws on a failed read and returns `null` only for "no such order"**, so an RLS or connection failure shows the error page rather than a 404. A path segment that is not a UUID is treated as a bad link, not a database problem.
6. **The runner picker is the kit `Combobox`.** I had built an inline list first, because R-Ngozi-1 recorded that a Combobox inside a Dialog rendered but could not be clicked. The fix landed on main while I was working; I merged it, put the Combobox back per the task file, and verified a real mouse click selects a runner both in the desktop Dialog and in the mobile Drawer (`okoro-dialog-reassign-picked.png`, `okoro-dialog-reassign-mobile.png`).
7. **One additive edit outside my slice**, as allowed: four labels in `src/lib/order-events.ts` for `cancelled_by_admin`, `dispute_resolved`, `runner_reassigned`, `redispatched`.

## Known gaps / follow-ups

- ~~`admin_dispatch_attempts.offers_count` over-counts after a re-dispatch.~~ **Fixed.** Obi's migration `20260907000004` added `runner_offers.dispatch_event_id` and a resolved `attempt_id` on `admin_dispatch_offers`; `/dispatch` now selects the panel's offers by `attempt_id`, and the detail page's Dispatch card shows each attempt's own `offers_count`. Verified by re-dispatching `#E10846` through the UI: run 1's attempt 1 lists its four offers with declines and timings, run 2's attempt 1 — same order, same `attempt_number` — shows "0 offers" and "No offer was sent" (`.qa/shots/okoro-attempt-run1.png`, `okoro-attempt-run2.png`).
- **The order table still scrolls sideways by ~40 px on a 390 px phone.** The page itself does not scroll horizontally (`document.scrollWidth === clientWidth`, measured); only the table does, inside its own container, which is the kit's designed behaviour.
- **No map.** `/orders/[id]` ships the designed "the live map arrives with Google Maps in M4" card with the drop-off coordinates, per the task file.
- **Seed state changed by this QA pass** (see below).

## Follow-ups completed after the first hand-off

- **Offer-to-attempt attribution** (above) — merged migration 0004, switched `/dispatch` off the `(order_id, attempt_number)` pairing, verified with a real second dispatch run.
- **Breadcrumbs match the sidebar groups**: `Overview` on `/orders` and `/orders/[id]`, `Fulfillment` on `/orders-all` and `/dispatch`, across all twelve page / loading / error files.
- **The order detail's Dispatch card** now shows each attempt's own offer count, on two deliberate lines so the third-width column stops wrapping badly.

## Notes for the supervisor

- **Seed changes from exercising the actions**, all deliberate and all leaving sensible demo states: `#E10593` is now `cancelled_by_admin` with a full refund (live orders: 10 → 9); `#E10588` is `runner_accepted` rather than stuck; `#E10581` and `#E10582` are back to `delivered` with a ₦500 refund each; `#E10550` has four extra dispatch attempts from a real re-dispatch. The two seeded `disputed` orders (`#E10574`, `#E10566`) and the three `failed_no_runner` orders were left intact for demos.
- **`admin_settings.dispatch.offer_ttl_seconds` is 20** (Ifeoma's approved demo), which is why a re-dispatch that finds candidates can outlast the 25 s window and report "still running".
- **No new requests are open.** R-Okoro-1 and R-Okoro-2 were closed by Obi before this session; R-Ngozi-1 was fixed on main and I have verified the fix in a Dialog and in a Drawer.
- Nothing under `components/ui/**`, `components/admin/**`, other shared `lib/*`, the shell, migrations, types, the seed or any `package.json` was touched.
