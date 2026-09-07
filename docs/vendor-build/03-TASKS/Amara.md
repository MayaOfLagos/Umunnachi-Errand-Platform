# Amara — Design system, toolchain, app shell, kit (vendor build)

Port 3201 · Branch `vendor/amara` · Worktree `C:\Users\DELL\errand_app-wt\amara`

You build the Ahịa design system and everything the page agents stand on. [docs/VENDOR-DESIGN.md](../../VENDOR-DESIGN.md) is the spec; follow it exactly where it is specific and make it beautiful where it is not. Load the `frontend-design` skill (plugin), the Vercel `shadcn` skill, `react-expert`, `typescript-pro`. You are allowed to run `pnpm add` and `npx shadcn add` inside `apps/vendor-pwa` during this wave.

## Batch 1 — toolchain + tokens + shell (announce within ~90 min)

1. **Migrate `apps/vendor-pwa` to Tailwind v4 + shadcn**, exactly the way the admin was done (read `apps/admin-web/{postcss.config.*,src/app/globals.css,components.json,package.json}` and `docs/DECISIONS.md` ADR-12 first): remove the v3 preset dependency from this app, `@tailwindcss/postcss`, `@import 'tailwindcss'`, `npx shadcn@latest init -d --base radix` then set the preset tokens in `globals.css` with the `@theme inline` bridge (colours, radii, shadows, fonts). Add `next-themes`, `react-hot-toast`, `@tanstack/react-table`, `react-hook-form`, `zod`, `@hookform/resolvers`, `date-fns`, and the shadcn primitives: `sidebar sheet drawer dialog alert-dialog dropdown-menu tooltip tabs switch select input textarea checkbox radio-group popover command calendar badge card table skeleton avatar separator scroll-area toggle toggle-group progress empty field item kbd spinner input-group button-group chart`. Copy the combobox pointer-events fix from admin. Font: Plus Jakarta Sans via `next/font/google` on `<html>`. Viewport: remove `maximumScale`/`userScalable:false`; inputs 16px on phones.
2. **Tokens**: the Ahịa light and dark sets, accent hue variants as `[data-accent="…"]` selectors, `--radius-*`, `--shadow-*`, `--glow-accent`; `html.dark { color-scheme: dark }`; `prefers-reduced-motion` kill switch.
3. **App shell** in `src/components/ahia/` + `src/app/(vendor)/layout.tsx`: `AppShell` on shadcn `Sidebar` (transparent, inset nav pills, mini rail with `TooltipContent` labels, `Ctrl/⌘+B`, persisted), transparent top bar with the logo slot (light/dark `<img>` variants with the size rules), `StallControl` (state + RPC wiring stubbed with a local action until Obi's batch 1 lands, then real), `NotificationsMenu` (dropdown panel on `vendor_notifications`, mark all read), `UserMenu` (Profile, Security, Settings, theme segment, Log out → `ConfirmDialog` → server action `vendor_log_event('auth.logout')` then `signOut`), phone header (menu left, logo centre, bell right) with the nav as a left drawer and the user menu in its footer. Vendor preferences applied server-side on `<html>` (`data-accent`, inline vars, `next-themes` default from prefs).
4. **Kit**: `Surface/Card`, `StatCard`, `MarketDayHero`, `DataTable` family (port the admin's, restyle: `surface-2` header, hairline rows, stacked rows < 480px), `ResponsiveDialog`, `ConfirmDialog`, `toast` (react-hot-toast custom renderer per the spec), `Gate` (client) + `requireFeature` (server) on `vendor_entitlements` (typed stub until batch 2), `Field` set incl. `MoneyInput`, `PhoneInput`, `OtpInput`, `EmptyState`/`ErrorState`/skeletons, `Chart` wrapper, `Money`, `RelativeTime`, `CopyButton`, `UserChip`.
5. **`lib/`**: `actions.ts` (`vendorAction` per the guidelines), `edge.ts` (user-JWT `invokeEdgeFunction`), `entitlements.ts`, `market-day.ts`, `format.ts`, `status.ts` (order/payout/subscription/kyc vocabularies keyed to generated enums).
6. **Login** rebuilt on the kit (same phone OTP flow as today; read the current page and `packages/api-client/src/auth.ts`), plus `/kit` demo page and `scripts/qa/vendor-login.mjs` (uses the sign-in path Obi documents in FINDINGS).
   Commit, typecheck, log `@all MERGE-READY: Amara v-batch 1`, message `main`.

## Batch 2

Polish from screenshots at 360 / 390 / 768 / 1440, light and dark: no horizontal scroll, safe areas, focus rings, reduced motion, the hero's single entrance. `README.md` in `components/ahia/` with a snippet per piece. Work requests. Add the FINDINGS entries for every gotcha you hit in the v4 migration.

## Acceptance

The shell alone should already look like the finished product: open `/` on a phone and on a desktop with the seeded vendor, light and dark, three accents — screenshots reviewed by you. Ctrl+B and the mini rail verified. Toasts, ConfirmDialog, ResponsiveDialog demonstrated on `/kit`. No `window.confirm`, no `alert`, no `sonner`. Typecheck + lint green.
