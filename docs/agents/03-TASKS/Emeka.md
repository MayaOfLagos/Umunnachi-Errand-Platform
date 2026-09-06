# Emeka — Fulfillment & people

Port 3104 · Branch `agent/emeka` · Worktree `C:\Users\DELL\errand_app-wt\emeka`

The runner fleet, the customer directory, and who can do what. Load `nextjs-developer`, `react-expert`, the Vercel `shadcn` skill.

## You own

`src/app/(admin)/runners/**` (replace the placeholder list) · `src/app/(admin)/customers/**` · `src/app/(admin)/roles/**` · `src/components/people/**` (shared pieces only).

## Contract items you own (02-CONTRACT → Fulfillment & People)

Views `admin_runner_fleet`, `admin_runner_trips`, `admin_customers`, `admin_users_roles` · RPCs `admin_set_runner_suspended`, `admin_force_runner_offline`, `admin_adjust_wallet`, `admin_set_user_banned`, `admin_grant_role`, `admin_revoke_role`. Refine in your first 30 minutes (e.g. does `admin_customers` need `is_banned` — where does it live? propose `profiles.banned_at timestamptz` + reason).

## Deliverables

### `/runners` — Runners

Tabs **Fleet** and **Map**. Fleet: `DataTable` on `admin_runner_fleet`: runner (`UserChip`), status badge (online / on delivery / offline / suspended), rating, trips, active order (link), last seen (relative; stale > 90 s flagged), village. Facets: status, village, min rating, has active order, suspended. Row actions: View profile · View earnings · View trips · Force offline (confirm) · Suspend / Reinstate (destructive confirm with reason) · Grant / revoke runner role. Map: if `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is set, a Google map with pins for online runners (load the JS API with a script tag or `@googlemaps/js-api-loader` — request the package from `main` only if you get that far); if not set, a designed "Map not configured" empty state that lists online runners with their last coordinates and a copy button. Do not fake a map.

### `/runners/[id]` — Runner profile (`generateMetadata` → name)

Header: avatar, name, phone, status, rating, trips, joined; actions as above plus **Adjust earnings** (Dialog: amount kobo ± with reason → `admin_adjust_wallet`). Cards: earnings summary (today / this week / all-time from `wallet_transactions`), trip history table (`admin_runner_trips`, paginated), ratings received (last 20 with tags), documents card (placeholder cards for licence / vehicle / bank with "not uploaded" states — storage buckets come later; do not invent uploads).

### `/customers` — Customers

`DataTable` on `admin_customers`: customer (`UserChip`), village, joined, orders, LTV, last order, wallet balance, status (active / banned). Facets: village, banned, has orders, joined range. Row click → `Sheet`: profile facts, last 5 orders (links), wallet last 10 transactions, referral code + who they referred. Row actions: View orders (`/orders-all?customer=<id>`) · Credit wallet (Dialog: amount + reason, positive only; debits go through the same RPC with a negative amount behind an extra confirm) · Ban / Unban (destructive confirm with reason).

### `/roles` — Roles & access

`DataTable` on `admin_users_roles`: user (`UserChip`), roles as badges, joined, last sign-in (if Obi can surface it). Search name/phone/email. Header action **Grant role** → `ResponsiveDialog`: user `Combobox` (search profiles), role `Select` (customer / runner / vendor_owner / admin), note. Row actions: Grant… · Revoke <role> (destructive confirm; the UI must refuse revoking your own `admin` and say why — the RPC refuses too). Admin grants show a warning banner in the confirm ("Admins can change money and settings").

## Order of work

1. Refine contract; requests to Obi. 2. `/runners` fleet + profile scaffold on `runners`/`runner_status` today. 3. `/roles` (small, high value). 4. `/customers`. 5. Suspend/ban/adjust dialogs. 6. Merge `main` for kit + types. 7. Map tab last. 8. Screens, exercise actions, report.

## Acceptance

All routes on real data · self-revoke is impossible from the UI and refused by the RPC · wallet adjustment writes a transaction and audit and updates the visible balance · screenshots desktop/mobile/dark for each list, sheet, profile, dialog · typecheck/lint green.
