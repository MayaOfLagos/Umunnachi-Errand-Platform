# Runner PWA — build brief

Start here, then read `01-DESIGN.md` in full, then `02-GUIDELINES.md`, then your own file in `04-TASKS/`.

## What we are building

`apps/runner-pwa` — the app a dispatch rider in Umunnachi uses to earn money. Today it is an auth shell: seven files, a login page, and a placeholder home screen. By the end of this build it is a complete, seeded, mobile-first PWA covering the whole rider loop:

**go online → receive a time-boxed offer → accept → ride to the stall → confirm pickup with a code → ride to the customer → confirm delivery with an OTP and a photo → get paid into a wallet → withdraw to a bank account.**

## Why it matters that this one is right

The platform already has a customer app, a vendor app and an admin console. **The runner is the missing link that closes the order loop.** Until a runner can accept and deliver, no order on Errand can reach `delivered`, no vendor gets paid, and the dispatch engine — which is written, deployed and working — has nobody to dispatch to.

## What already exists (do not rebuild it)

The database foundation for runners is already in place and is good:

- `runners` — vehicle, plate, licence and vehicle photos, bank details, `rating_avg`, `trips_count`, `verified_at`
- `runner_status` — online/offline plus `last_seen_at`
- `runner_locations` — day-partitioned, PostGIS `geography(point)`, 30-day retention
- `runner_offers` — order, runner, status, `expires_at`, `distance_meters`, `attempt_number`, `radius_km`
- `dispatch_events` — the admin dispatch monitor reads this
- RLS on every one of them
- `find_dispatch_candidates` and `advance_order_to_runner_accepted` RPCs
- The `dispatch-order` Edge Function, deployed and verified working

**What is missing is everything on the runner's side of the glass:** there is not one `runner_*` RPC in the database, and no UI at all.

## The shape of the app

Four tabs — **Today · Trips · Wallet · Account** — with a rounded-top footer nav, plus two full-screen states that take over: the **offer** and the **active delivery**. `01-DESIGN.md` specifies all of this precisely; follow it rather than inventing.

## Non-negotiables

These come directly from the platform owner. Breaking one means the work comes back.

1. **Mobile-first and genuinely optimised.** Test at 360px, not 390. Below `sm`, every card is full width — never two cards on one row.
2. **Real SVG icons only** (`lucide-react`). No emoji as iconography, anywhere.
3. **Drawers, not dialogs**, for every modal on mobile.
4. **No browser dialogs.** Never `window.confirm` or `window.alert`; use our own drawer confirmation.
5. **A matching skeleton for every route**, shaped like the real page. Never a spinner.
6. **Tailwind v4.** The runner app is on v3.4 today and must be migrated — see `03-CONTRACT.md`.
7. **Every secret lives in `.env` or Supabase function secrets.** Never in the database, never in `admin_settings`, never committed. This is absolute.
8. **Real seeded data end to end.** No stubs, no placeholder arrays, no `TODO: wire this up`. Every screen renders real rows that the admin console can also see.
9. **Every mutation is an audited RPC.** Same rule the vendor build followed.
10. **Toasts are `react-hot-toast`**, matching the vendor app.

## Definition of done for your slice

- Every page you own renders real seeded data at 360, 390 and 1440, in both light and dark.
- No horizontal scroll at any width. No console errors. No 5xx.
- `pnpm -w typecheck` green, `pnpm lint` clean, Prettier formatted with **the repo's own** Prettier (`pnpm exec prettier`, never `npx prettier`).
- Every mutation you added is audited and you have seen the audit row.
- Your skeletons match your real layouts.
- Your report is written at `docs/runner-build/reports/<You>.md`.
- Your board row is set to `review` and your branch is pushed.

The supervisor reviews and merges. Nobody merges their own work into `main`.
