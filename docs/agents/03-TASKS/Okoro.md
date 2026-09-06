# Okoro — Orders & dispatch

Port 3102 · Branch `agent/okoro` · Worktree `C:\Users\DELL\errand_app-wt\okoro`

The ops team lives on these pages. Load `nextjs-developer`, `react-expert`, the Vercel `shadcn` skill.

## You own

`src/app/(admin)/orders/**` (replace the placeholder list) · `src/app/(admin)/orders-all/**` · `src/app/(admin)/dispatch/**` · `src/components/orders/**` (only if something is shared by two of your routes; otherwise keep it in `_components`).

## Contract items you own (see 02-CONTRACT → Orders & Dispatch)

Views `admin_orders`, `admin_order_items`, `admin_order_timeline`, `admin_dispatch_attempts`, `admin_dispatch_offers` · RPCs `admin_cancel_order`, `admin_mark_disputed`, `admin_resolve_dispute`, `admin_add_order_note`, `admin_redispatch_order`, `admin_reassign_runner`. Refine the shapes in the contract in your first 30 minutes; Obi builds from what is written there.

## Deliverables

### `/orders` — Live orders (metadata title "Live orders")

Default filter: active statuses (everything except delivered/cancelled/failed). `DataTable` on `admin_orders`: ref (mono, link), customer, vendor, runner (or "—" with an "unassigned" tone when past `ready_for_pickup`), status badge, total, placed (relative), has-issue indicator. Facets: status, type, village, has-issue; date range; search on ref/customer/phone. Row click → `Sheet` with the summary (parties with phones + copy, items, money, last 5 events) and the same actions as the detail page. **Realtime**: subscribe (browser client) to `orders` changes and refresh the list (router.refresh or refetch) with a brief row highlight for changed refs; a small "Live" indicator with last-update time.

### `/orders/[id]` — Order detail (`generateMetadata` → "#<ref>")

Header: ref, status badge, type badge, placed-at, actions (Add note · Reassign runner · Re-dispatch · Mark disputed · Resolve dispute · Cancel). Body `lg:grid-cols-3`: timeline (2/3, from `admin_order_timeline`, actor + relative time, payload rendered sensibly) and cards for customer / vendor / runner (1/3, `UserChip` + contact + links to their pages). Below: items table (snapshot prices), money breakdown (subtotal, delivery, service, tip, total, payment method + status, refunds). Notes thread = `note_added` events with an inline add-note form. Map placeholder card when in progress ("Live map arrives with Google Maps in M4").

### `/orders-all` — Orders (historical)

Same table, all statuses, default sort placed desc, date range required-ish (default last 30 days), CSV export of the current filter (client-side from the loaded page plus a "export all matching" that loops pages up to 5k rows).

### `/dispatch` — Dispatch monitor

`Resizable` split: left list of recent attempts (`admin_dispatch_attempts`, newest first, live via `dispatch_events` subscription): order ref, attempt #, radius, candidates, outcome badge, latency, when. Right: selected attempt → offers (`admin_dispatch_offers`) with runner, distance, status, timings, plus "why not picked" derived from status. Header actions: Re-dispatch (for orders stuck in `ready_for_pickup`/`failed_no_runner`), filter by outcome. Empty state explains what dispatch is when nothing has run.

### Actions (all via `adminAction` + RPC, all confirmed)

Cancel (destructive, reason required, shows refund % by stage from `admin_settings.cancellation.*`) · Mark disputed (reason) · Resolve dispute (Dialog: resolution text + optional refund amount) · Add note · Reassign runner (`ResponsiveDialog` with a `Combobox` of online runners from `admin_runner_fleet`) · Re-dispatch (confirm; server action calls the RPC then `invokeEdgeFunction('dispatch-order', { order_id })`, degrading gracefully if the function is not deployed).

## Order of work

1. Refine your contract section; append requests to Obi. 2. Scaffold routes with local types + `loading.tsx` + queries against `orders` directly so pages render today. 3. Build the detail page and actions first (most value), then the live list, then `/orders-all`, then `/dispatch`. 4. Merge `main` when Amara's batch 1 lands and switch to the kit; merge again when Obi's views land and switch types. 5. Realtime last. 6. Screens, actions exercised, report.

## Acceptance

All four routes on real data · every action changes the row, writes audit, toasts · realtime demonstrably updates the list (open two tabs) · desktop + mobile + dark screenshots of list, sheet, detail, each dialog, dispatch split · typecheck/lint green.
