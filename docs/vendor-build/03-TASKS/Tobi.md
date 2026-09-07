# Tobi — Today dashboard, orders (vendor build)

Port 3202 · Branch `vendor/tobi` · Worktree `C:\Users\DELL\errand_app-wt\tobi` · Wave 2 (starts when Amara's and Obi's batch 1 are on main)

## You own

`src/app/(vendor)/page.tsx` (+ `loading`, `error`), `src/app/(vendor)/orders/**`, `src/components/orders/**`.

## Deliverables

- **`/` Today.** `MarketDayHero` (day, stall state, one attention sentence), the stall control's wiring if Amara left it stubbed (`vendor_set_open` through `vendorAction`, toast, audit), 4 `StatCard`s from `vendor_dashboard_today` (orders today, revenue today, waiting/preparing/ready, rating), a 7-day earnings `Chart` and an orders-by-hour bar (gated by `analytics` — locked state shows a designed teaser), "Needs attention" list (orders past their accept deadline, low stock, KYC/billing notices), recent orders table. Every card links somewhere.
- **`/orders`.** Tabs Waiting / In progress / Ready / History with counts; each waiting order shows a live countdown to `accept_deadline_at`; Accept / Decline (decline = `ConfirmDialog` with reason) via `vendor_respond_to_order`; Start preparing / Ready for pickup via `vendor_advance_order` (ready also fires `dispatch-order` through `invokeEdgeFunction` with the user token; degrade gracefully); realtime on `orders` for this vendor with a row highlight and a sound-free toast on new orders. Phone: cards, not a table; big thumb-sized buttons.
- **`/orders/[id]`.** Items, customer (phone with call/copy), timeline, **pickup code** large and copyable once ready, runner card when assigned, money (what the vendor earns after fee, from `vendor_billing_state.fee_pct`), Report a problem (`vendor_report_issue`, confirm).

## Order of work

Merge main; read the kit README and `/kit`; scaffold `/` on `vendor_dashboard_today`; then `/orders` queue with the timer; then detail; then realtime; screenshots at 360/390/1440 light+dark; exercise accept → preparing → ready → dispatch fired on a seeded `vendor_pending` order and confirm the audit rows in the admin's vendor Logs tab (Adaeze's tab may not exist yet — query `admin_vendor_audit_log` through PostgREST as the QA admin instead).

## Acceptance

All three routes on real data · timer accurate · every transition audited and toasted · realtime shown with two tabs · locked analytics state designed · screenshots reviewed · typecheck/lint green.
