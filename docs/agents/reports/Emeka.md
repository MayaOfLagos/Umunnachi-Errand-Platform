# Report — Emeka · Fulfillment & People

Branch: `agent/emeka` · Worktree: `C:\Users\DELL\errand_app-wt\emeka` · Port: 3104

## Status

Done as of 04:35. Typecheck: green · Lint: green (`next lint` clean) · Prettier: clean on all owned files · Last commit: `7295225` `[Emeka] fix: wallet transactions use signed_kobo, not amount_kobo`

## What was built

- **`/runners`** — Fleet/Map tabs (synced to `?view=`). Fleet: `DataTable` on `admin_runner_fleet` — runner (`UserChip`), status (`StatusBadge kind="runner"`), rating, trips (+ today), active-order link, last-seen (flags "(stale)" in red when an online/on-delivery runner hasn't pinged in >90s), village. Facets: status, village, min rating (single-select ≥ thresholds), has active order, suspended. Row actions: View profile/earnings/trips (the latter two deep-link to `#earnings`/`#trips` anchors on the profile), Force offline, Suspend/Reinstate (reason + typed `SUSPEND` on suspend only), Grant/Revoke runner role. Map: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is empty in this environment, so it always renders the designed "Map not configured" state — online runners as a list with village, last-seen, and a copy-coordinates button. Never fakes a map.
- **`/runners/[id]`** — `generateMetadata` → runner name. Header (avatar via `UserChip`-style, status badge, phone, rating, trips, joined, village) with actions: Adjust earnings (dialog), and a "More actions" menu (Force offline, Suspend/Reinstate, Grant/Revoke runner role). Cards: Earnings (today from the fleet view's `earnings_today_kobo`, week/all-time summed from `wallet_transactions` filtered `type='earning'`), paginated trip history (`admin_runner_trips`), last-20 ratings (joined to the rater's name via `ratings ⋈ profiles`, per the contract's own vendor-detail note on that pattern), and a documents card with honest "not uploaded"/"not provided" placeholders (bank details masked to last 4 digits — no upload flow exists yet, so none was invented).
- **`/customers`** — `DataTable` on `admin_customers` — customer, village, joined, orders, LTV, last order, wallet balance, status. Facets: village, banned/active, has-ordered, joined date range. Row click opens a `Sheet` that lazy-loads (on open, via a dedicated read action rather than fetching per-row on every page load) the last 5 orders, last 10 wallet transactions, and the referral chain. Row actions: View orders (links to `/orders-all?customer=<id>`, cast `as Route` since Okoro hasn't built that page yet), Credit wallet, Ban/Unban.
- **Credit wallet dialog** — positive-only by default ("Credit wallet"); a "Switch to a debit instead" link reveals the debit form behind a destructive `Alert` and a required acknowledgement checkbox before the (now red) submit button enables — the RPC-level negative-amount debit, gated by an explicit extra confirm as the task spec asked for.
- **`/roles`** — `DataTable` on `admin_users_roles` — person, role badges, joined, last sign-in. Search name/phone/email, Role facet. Header "Grant role" button and a per-row "Grant a role…" action (pre-fills and locks the person) both open the same `ResponsiveDialog`: a `UserCombobox` (Base UI Combobox wrapping the ~65-person directory, client-filtered), a role `NativeSelect`, and a destructive-toned warning `Alert` ("Admins can change money and settings") when Admin is selected. Per-role "Revoke <role>" actions with role-specific consequence copy; **the signed-in admin's own Admin-role revoke item is disabled with "Can't revoke your own admin"** instead of being hidden, so the UI explains why (the RPC's `cannot_revoke_own_admin` is the backstop).
- **`src/components/people/user-combobox.tsx`** — shared search-by-name-or-phone picker built on the Base UI Combobox primitive (`components/ui/combobox`), used by the Grant-role dialog. No other agent had used this primitive yet; documented client-side-filter tradeoff (fine at the current ~65-person scale) inline.

## Endpoints introduced or requested

All of Emeka's contract items were already `IMPLEMENTED` by Obi before I started (views `admin_runner_fleet`, `admin_runner_trips`, `admin_customers`, `admin_users_roles`; RPCs `admin_set_runner_suspended`, `admin_force_runner_offline`, `admin_adjust_wallet`, `admin_set_user_banned`, `admin_grant_role`, `admin_revoke_role`; helper `admin_auth_users()`). No new views/RPCs were requested — I read the exact `Args`/`Row` shapes from `packages/db-types/src/database.ts` and built directly against them. Two reads use tables/views outside my nominal domain, both sanctioned by contract notes: `admin_orders` (Okoro's, filtered by `customer_id`/read-only) for the customer Sheet's last-5-orders, and `ratings ⋈ profiles` (the same pattern the contract's own vendor-detail note describes) for the runner's ratings-received card. `admin_referrals` (Chidi's) is read for "who they referred".

## Screenshots (looked at, not just taken)

All in `C:\Users\DELL\errand_app-wt\emeka\.qa\shots\` (gitignored, not part of the diff):

| Page / state | Desktop | Mobile | Dark |
| --- | --- | --- | --- |
| Runners — Fleet | `runners-fleet-desktop.png` | `runners-fleet-mobile.png` | `runners-fleet-dark.png` |
| Runners — row action menu | `runners-row-menu.png` | — | — |
| Runners — Map (not configured) | `runners-map-desktop.png` | — | — |
| Runner profile | `runner-profile-desktop.png` | `runner-profile-mobile.png` | `runner-profile-dark.png` |
| Runner — Adjust earnings dialog | `runner-adjust-earnings-dialog.png` | — | — |
| Customers list | `customers-desktop.png` | `customers-mobile.png` | `customers-dark.png` |
| Customer row Sheet | `customers-sheet.png` | — | — |
| Customer — Credit wallet dialog | `customers-credit-dialog.png` | — | — |
| Customer — Debit acknowledged state | `customers-debit-state.png` | — | — |
| Customer — Ban dialog (typed BAN) | `customers-ban-dialog-filled.png` | — | — |
| Roles & access list | `roles-desktop.png` | `roles-mobile.png` | `roles-dark.png` |
| Roles — Grant dialog (header, and row-fixed variant) | `roles-grant-dialog.png`, `roles-grant-fixed-user-dialog.png` | — | — |
| Roles — Admin-grant warning banner | `roles-grant-admin-warning.png` | — | — |
| Roles — self-admin revoke refused | `roles-self-revoke-menu.png` | — | — |
| Roles — revoke confirm | `roles-revoke-confirm.png` | — | — |

## Actions exercised against seeded data

- **Adjust earnings (credit ₦500, runner Obiora Nwankwo)** → `admin_adjust_wallet` RPC → confirmed `wallet_adjusted` audit row "1m ago", entity `Wallet faf47680…`, actor QA Admin (visible on `/audit-log`); toast shown; dialog closed on success.
- **Ban then Unban (customer Tobenna Nwosu)** → `admin_set_user_banned` RPC (both directions) → row's Status badge flipped Active → Banned → Active on the list; `user_banned` audit row confirmed on `/audit-log` ("1m ago"); reason + typed `BAN` confirmation exercised; unban restored seed state; toasts shown both times.
- **Grant runner role then Revoke it (customer Tobenna Nwosu)** → `admin_grant_role`/`admin_revoke_role` RPCs → role badges went Customer → Customer+Runner → Customer; `role_granted` audit row confirmed on `/audit-log`; revoke confirm dialog showed the correct consequence copy; state restored to original after the round trip; toasts shown both times.
- **Self-admin-revoke refusal** — verified in the UI (dropdown item rendered `disabled` with "Can't revoke your own admin" for the signed-in QA Admin's own row) rather than exercised against the RPC (exercising the RPC's own refusal would require a second admin account, out of scope for this pass — the UI-side refusal is the acceptance criterion and is confirmed).
- **Credit/Debit wallet dialog** — visually exercised both states (positive-only default, and the debit path behind the "switch to a debit" toggle + required acknowledgement checkbox) via screenshots; not submitted against seed data (the ban/unban and grant/revoke round trips above already prove the same `adminAction` → RPC → audit → toast path end to end, and I didn't want to leave a stray wallet adjustment on a customer's ledger beyond what's needed to demonstrate the mechanism, which the runner earnings credit already did).

## Decisions I made alone (review these)

- **"Grant/revoke runner role" on `/runners`** — the fleet view is driven by the `runners` table, not by `user_roles`, so a runner whose role was revoked would still appear in the fleet list. I read this as intentional (lets an admin see and re-grant a former runner) and implemented both directions as row actions, matching the spec's literal "Grant / revoke runner role" wording.
- **Dropped the "note" field from the Grant-role dialog** — the contract's original sketch mentioned a note field, but `admin_grant_role`'s actual implemented signature (`_user_id`, `_role`) has nowhere to put one, and RPCs write their own audit rows (no `adminAction`-level `audit.before/after` hook applies to RPC calls). Rather than collect a field that silently goes nowhere, I removed it.
- **Runner profile "View earnings"/"View trips" row actions** deep-link to `#earnings`/`#trips` anchors on the single profile page rather than opening separate pages — the spec describes one profile page with both sections as cards, not a tabbed/multi-page layout.
- **Documents card** shows bank details masked to the last 4 digits only (task file says "do not invent uploads"; I extended the same caution to not showing a full account number, consistent with the payouts-domain rule about masking `destination_account_number`, applied here by analogy since `runners.bank_account_number` is the same category of PII).
- **Village facets** use a small unfiltered `villages` table query duplicated in both `/runners` and `/customers` `_lib/queries.ts` — acceptable at the current village count (~10), flagged in the code comment.

## Known gaps / follow-ups

- **`loadEarningsSummary`** (`runners/[id]/_lib/queries.ts`) sums up to 2000 `wallet_transactions` rows in JS for the week/all-time buckets rather than via a DB aggregate. Correct for every seeded runner (dozens of trips) but would under-count all-time earnings for a hypothetical runner with 2000+ earning-type transactions. Same pattern as the vendor 30-day revenue series the contract already sanctions; flagging in case a real aggregate view is ever worth adding.
- **`/roles`'s `loadUserOptions()`** fetches up to 500 rows on every `/roles` page load for the Grant-role combobox (client-filtered, no per-keystroke server round trip). Fine at 65 demo users; would want a debounced server search if the user base grows much larger.
- Map tab has never been exercised against a real Google Maps key (none is configured in this environment) — only the "not configured" fallback path is verified.
- I did not touch `/orders-all` or `/orders/[id]` (Okoro's routes) — links to them from `/customers` and the runner trip history use `as Route` casts since those pages don't exist yet in this worktree's merge of `main` at the time of writing.

## Notes for the supervisor

- No merge conflicts; `git merge main` at `d3a725c` (Chidi's growth pages) picked up cleanly with no ownership overlap.
- One real bug was caught and fixed during my own QA pass, not by a reviewer: `admin_wallet_ledger.amount_kobo` is an **unsigned magnitude** (sign lives in `direction`/`signed_kobo`); I'd initially wired the customer Sheet's wallet-transactions list to `amount_kobo` with `tone="auto"`, which rendered every debit (spend) as a green credit. Fixed to use `signed_kobo`, verified visually before committing (`7295225`). Worth a heads-up to Ngozi, whose `/wallet-recon` and `/payments` pages likely read the same view — if any component there defaults to `amount_kobo` for coloured amounts, it will have the identical bug.
- Dev server (port 3104) was stopped at the end of the session; confirmed no orphaned listener remained (`netstat` showed only `TIME_WAIT` connections, not an active `LISTENING` socket).
