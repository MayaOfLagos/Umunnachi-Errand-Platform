# Report — Amara · Design system, toolchain, app shell, kit, login, QA login

Branch: `vendor/amara` · Worktree: `C:\Users\DELL\errand_app-wt\amara` · Port: 3201

## Status

review as of 2026-09-08 02:57. Typecheck: green · Lint: green · Last commit: `fb83baa` [Amara] kit demo: stacked-row labels (batch 1 = `bca68f4`, merged into main as `d0af972`; batch 2 = `e9e2d7b` + `fb83baa`).

## What was built

- **Toolchain** — `apps/vendor-pwa` on Tailwind v4 (`@tailwindcss/postcss`, CSS-first), shadcn radix-nova primitives in `src/components/ui` (42 files), `scripts/restyle-ui.mjs` (idempotent Ahịa restyle after any `shadcn add`). Removed `@errand/ui`, tailwind v3, autoprefixer from this app; added next-themes, react-hot-toast, @tanstack/react-table v9, react-hook-form, zod, @hookform/resolvers, date-fns, recharts, vaul, cmdk, radix-ui, lucide, @base-ui/react (combobox).
- **Tokens** — `src/app/globals.css`: the light and dark sets exactly per VENDOR-DESIGN.md; five accents as `[data-accent]` through one `--accent-h` hue; `--radius-card/control/pill`, `--shadow-card/pop`, `--glow-accent`; Plus Jakarta Sans; 15/14 body; 16px inputs on phones; 2px accent focus ring; reduced-motion kill switch; stacked-table CSS. Added `--good-ink / --warn-ink / --danger-ink` for AA badge text.
- **Shell** — `components/ahia`: `AppShell` (SidebarProvider, 264/72px, Ctrl+B, cookie persisted, tablets start collapsed), `VendorSidebar` (nav pills, count badge, check icon, lock icon, Onboarding item when KYC incomplete, phone drawer with user row), `TopBar`, `StallControl` (switch; open immediate, close via ConfirmDialog with optional note; tooltip from `last_attendance`), `NotificationsMenu` (`vendor_notifications`, mark all read), `UserMenu` (Profile/Security/Settings, theme segment persisted, Log out → ConfirmDialog → `auth.logout` audit → signOut), `Logo`/`ErrandMark`, `VendorProvider`.
- **Kit** — Surface/Card/Well/Rows, StatCard (+sparkline), MarketDayHero, DataTable family (stacked rows <480px), ResponsiveDialog, ConfirmDialog, toast, Gate/LockedState, fields (Money/Phone/Otp + RHF fields), charts, states, StatusBadge, Money/PageHeader/KeyValue, RelativeTime/CopyButton/UserChip. README with a snippet per piece: `src/components/ahia/README.md`.
- **lib** — `actions.ts` (`vendorAction`), `edge.ts` (user-JWT), `vendor.ts` (context on `vendor_store` + `vendor_dashboard_today`, entitlements, `featureLock`/`requireFeature`), `rpc.ts`, `raise-translation.ts`, `entitlements.ts`, `preferences.ts`, `market-day.ts`, `status.ts`, `format.ts`, `table-search-params.ts`, `shell-actions.ts`, `pwa.ts`.
- **Pages** — root layout (font, prefs → `data-accent`/`--accent-h`/theme, Toaster), `(vendor)/layout.tsx`, placeholder `(vendor)/page.tsx` (Tobi overwrites), `/login` rebuilt (phone OTP unchanged), `/unauthorized`, `/kit` (dev only, mock shell), middleware, manifest.
- **QA** — `scripts/qa/vendor-login.mjs` (password grant → ssr cookies → `.qa/vendor-state.json`, verifies).

## Endpoints introduced or requested

| Kind   | Name                                                                                      | Status                        | Notes                                                        |
| ------ | ----------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------ |
| rpc    | `vendor_set_open`, `vendor_log_event`, `vendor_update_preferences`, `vendor_mark_notifications_read` | implemented by Obi (batch 1)  | wired in `shell-actions.ts`                                  |
| view   | `vendor_store`, `vendor_dashboard_today`, `vendor_notifications`                          | implemented by Obi (batch 1)  | shell context + counts + panel                               |
| rpc    | `vendor_entitlements`                                                                     | Obi batch 2 (typed on main)   | `getEntitlementsFor` still goes through the `vendorRpc` shim; switch to `sb.rpc` when convenient |
| action | `setStallOpen`, `setThemePreference`, `markNotificationsRead`, `logout`                   | local (`src/lib/shell-actions.ts`) |                                                         |

## Screenshots (looked at, not just taken)

All under `C:\Users\DELL\errand_app-wt\amara\.qa\shots\`.

| Page / state                  | Desktop                                                          | Mobile                                            | Dark / accents                                     |
| ----------------------------- | ---------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------- |
| `/` Today (signed in)         | `today-1440-light.png`, `today-768-light.png` (mini rail)        | `today-390-light.png`, `today-360-light.png`      | `today-1440-dark.png`, `today-1440-light-ugu.png`, `today-390-dark-uhie.png` |
| `/` phone drawer              |                                                                  | `today-390-drawer.png`                            |                                                    |
| `/` notifications / user menu | `today-1440-notifications.png`, `today-1440-usermenu.png`        |                                                   |                                                    |
| `/` Ctrl+B collapsed          | `today-1440-collapsed.png`                                       |                                                   |                                                    |
| `/` close-stall dialog, toasts, logout | `today-1440-close-dialog.png`, `today-1440-closed-toast.png`, `today-1440-reopened-toast.png`, `today-1440-logout.png` |                     |                                                    |
| `/login`                      | `login-1440-light.png`                                           | `login-390-light.png`                             | `login-390-dark.png`                               |
| `/kit`                        | `kit-1440-light.png` (full), `kit-768-light.png`                 | `kit-390-light.png` (full), `kit-390-table.png`, `kit-390-fields.png` | `kit-1440-dark.png`, `kit-390-dark.png`, `kit-1440-palm-light.png` |

## Actions exercised against seeded data

- Close stall (ConfirmDialog, no note) → `vendors.status = closed`, `vendor_audit_log` `stall.closed` with `attendance_id`, toast "Stall closed".
- Open stall (pill) → `stall.opened` row, toast "Stall open".
- Log out (user menu → ConfirmDialog) → `auth.logout` row, redirected to `/login`; harness re-login restores the session.
- Notifications panel → 12 real rows from `vendor_notifications` ("Starter plan active"…); mark-all-read wired to `vendor_mark_notifications_read`.

## Decisions I made alone (review these)

- Accent = one `--accent-h` variable; `[data-accent]` sets it, the root layout also inlines it. Vendor hue changes need no CSS.
- Added `-ink` tokens for badge text (raw `--warn` on white is ~2.6:1).
- shadcn "accent" hover semantics rewritten to `accent-soft` by script rather than by hand; the script is the source of truth for primitive restyles.
- Theme segment in the user menu persists through `vendor_update_preferences` as well as next-themes.
- `/kit` is a real route on mock shell data, dev only (middleware + `notFound()` in production).
- Placeholder Today page reads `vendor_dashboard_today` + `orders` so `/` looks finished before Tobi's page lands.
- Platform mark = inline SVG in `currentColor` (light/dark automatic); the vendor's uploaded logo is the `<img>` with the size rules.
- Market-day epoch default `2026-01-01` (matches Obi's `market.eke_epoch_date`); the view's `market_day` always wins.

## Known gaps / follow-ups

- Phone-OTP login is unverified end to end until the phone provider is enabled on the project (Obi's finding); the page and code path are unchanged.
- `vendor_entitlements` is now typed on main; `getEntitlementsFor` still uses the shim — trivial swap.
- `Logo` for the *platform* has no separate light/dark image files (it is `currentColor`); if the owner ships raster logos, drop them in `public/brand` and swap `ErrandMark`.
- `DataTableViewOptions` (column toggle) is off by default in the toolbar; opt in per table.
- The dev "N" indicator overlaps the drawer footer avatar in screenshots — dev overlay only.
- Country flags in `PhoneInput` render as letters on Windows (no emoji flags there); fine on phones.

## Notes for the supervisor

- Batch 1 merged as `d0af972`. Batch 2 is polish on top: `Surface min-w-0` (390 overflow fix), OTP boxes shrinkable, stat hint wraps, README, findings. No new packages after batch 1 except `pagination` (shadcn primitive, needed by DataTable).
- Everyone: `node scripts/qa/vendor-login.mjs --base http://localhost:<port>` then `node scripts/qa/shot.mjs --state .qa/vendor-state.json …`.
- FINDINGS carries the v4 migration gotchas, the restyle-script rule, the grid `min-w-0` rule, the typedRoutes `as Route` rule and the shell-context pattern.
