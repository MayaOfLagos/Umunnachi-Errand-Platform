# Vendor PWA design system — the "Ahịa" preset

_Ahịa_ is Igbo for market. This is the complete visual and interaction system for `apps/vendor-pwa`. It supersedes the earlier brief; the product owner's rules from that brief are kept verbatim where they pin the direction down, and everything else is decided here so builders never have to interpret.

## 1. The idea

**One continuous canvas; content floats.** The shell — sidebar, top bar, page background — is a single flat colour with no borders, dividers or shadows anywhere. Only content carries a surface: cards, panels, tables, inputs, menus, drawers. Those float on the canvas with a soft shadow. Nothing is boxed twice.

**Grounded in the market.** Umunnachi trades on the four-day Igbo week — Eke, Orie, Afọ, Nkwọ. The vendor's day starts by opening the stall. So:

- The dashboard hero says what day it is in the market week and whether the stall is open, in one bold line. That is the single place the design is loud.
- The top bar's centre is the **stall control**: a tactile pill that reads "Stall open" or "Stall closed", switches with a confirm on close, and writes an audited attendance record (who, when, from where).
- Copy uses the vendor's own vocabulary: stall, kitchen, market day, customers, runners. Plain English; no Igbo copy yet except the day names.

**Owned by the vendor.** A vendor can change the accent hue, choose light or dark, upload a logo and set their shop name. That personalisation is CSS variables set at runtime from their saved preferences; the code never forks.

## 2. Tokens (the preset)

Define once in `apps/vendor-pwa/src/app/globals.css` as CSS variables and expose them to Tailwind v4 with `@theme inline`. Names are the contract; every component uses these and nothing else.

### Colour — light

| Token                                           | Value                              | Role                                                  |
| ----------------------------------------------- | ---------------------------------- | ----------------------------------------------------- |
| `--canvas`                                      | `oklch(0.968 0.006 80)`            | the one background (warm, not cream)                  |
| `--surface`                                     | `oklch(1 0 0)`                     | cards, panels, inputs, menus                          |
| `--surface-2`                                   | `oklch(0.955 0.006 80)`            | table headers, wells inside a surface                 |
| `--hairline`                                    | `oklch(0.91 0.008 80)`             | row dividers inside surfaces only                     |
| `--text`                                        | `oklch(0.20 0.01 60)`              | primary text                                          |
| `--text-muted`                                  | `oklch(0.48 0.012 60)`             | secondary text                                        |
| `--text-faint`                                  | `oklch(0.64 0.01 60)`              | group headings, placeholders, meta                    |
| `--accent`                                      | `oklch(0.42 0.13 280)`             | Akwete indigo — nav pill, primary actions, focus ring |
| `--accent-soft`                                 | `oklch(0.93 0.03 280)`             | hover tint, selected rows, soft badges                |
| `--on-accent`                                   | `oklch(0.99 0 0)`                  | text and icons on accent                              |
| `--good`                                        | `oklch(0.52 0.13 155)`             | open, delivered, verified (market green)              |
| `--warn`                                        | `oklch(0.66 0.15 65)`              | waiting, low stock, past due (palm-oil amber)         |
| `--danger`                                      | `oklch(0.52 0.19 28)`              | destructive, failed, suspended (clay red)             |
| `--good-soft` / `--warn-soft` / `--danger-soft` | 10–12% tints of the above on white | badge backgrounds                                     |

### Colour — dark

| Token                            | Value                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `--canvas`                       | `oklch(0.19 0.008 70)` — warm charcoal, never tinted near-black                                        |
| `--surface`                      | `oklch(0.24 0.008 70)`                                                                                 |
| `--surface-2`                    | `oklch(0.28 0.008 70)`                                                                                 |
| `--hairline`                     | `oklch(0.33 0.008 70)`                                                                                 |
| `--text`                         | `oklch(0.95 0.006 80)` · `--text-muted` `oklch(0.72 0.01 80)` · `--text-faint` `oklch(0.56 0.01 80)`   |
| `--accent`                       | `oklch(0.74 0.11 280)` · `--accent-soft` `oklch(0.30 0.05 280)` · `--on-accent` `oklch(0.16 0.02 280)` |
| `--good` / `--warn` / `--danger` | lift lightness to ~0.72 / 0.78 / 0.70 at the same hue and chroma; softs at ~0.30                       |

Dark mode is the same rules on different tokens. No component may carry a `dark:` override for anything a token already covers.

### Vendor accent hues (preferences)

The vendor picks one; it rewrites `--accent`, `--accent-soft`, `--on-accent` on `<html>` at runtime (`style` attribute set by the layout from saved preferences, so there is no flash). Hue only changes; lightness and chroma stay as above so contrast holds.

| Name             | Hue | Note                  |
| ---------------- | --- | --------------------- |
| Indigo (default) | 280 | Akwete cloth          |
| Palm             | 40  | palm oil              |
| Ugu              | 150 | the vegetable         |
| Ọcha             | 200 | "clean" — a cool teal |
| Uhie             | 20  | camwood red           |

### Radius, shadow, spacing

| Token              | Value                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--radius-card`    | `16px` (cards, panels, drawers' top corners)                                                                                                            |
| `--radius-control` | `10px` (buttons, inputs, pills, menu items)                                                                                                             |
| `--radius-pill`    | `999px` (the stall control, status badges)                                                                                                              |
| `--shadow-card`    | `0 1px 2px rgb(0 0 0 / .04), 0 8px 24px -12px rgb(0 0 0 / .10)` (dark: `.25` / `.45`)                                                                   |
| `--shadow-pop`     | `0 2px 4px rgb(0 0 0 / .06), 0 16px 40px -16px rgb(0 0 0 / .18)` (menus, popovers, toasts)                                                              |
| `--glow-accent`    | `0 6px 16px -6px color-mix(in oklch, var(--accent) 55%, transparent)` (active nav pill only)                                                            |
| Spacing            | Tailwind's scale; page gutter `16px` on phones, `24px` on tablets, `32px` on desktop; card padding `20px` (`24px` on desktop); gap between cards `16px` |

A surface uses a shadow **or** a hairline, never both. Only `surface-2` wells inside a surface have no shadow.

### Type

One family: **Plus Jakarta Sans** (variable, via `next/font/google`), `font-feature-settings: "tnum"` on anything numeric.

| Role                          | Size / weight / tracking                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| Hero (market day line)        | 32–40px, 700, −0.02em, one line                                                                 |
| Page title                    | 22px, 700, −0.02em; subtitle 14px muted beneath                                                 |
| Card title                    | 15px, 600                                                                                       |
| Body                          | 15px on phones, 14px on desktop, 400, line-height 1.5                                           |
| Meta / labels                 | 12–13px, 500, `text-faint`                                                                      |
| Group headings in the sidebar | 11px, uppercase, 0.08em, `text-faint`, 600 (the brief's rule; the only place uppercase is used) |
| Numbers / money               | same family, tabular; large figures 24–28px 700                                                 |

No monospace anywhere except a copyable reference.

## 3. Layout

### Desktop (≥ 1024px)

```
canvas ───────────────────────────────────────────────────────────────
│ [logo]                 ( ● Stall open   ▾ )            🔔   (avatar ▾) │  top bar 64px, transparent
│                                                                        │
│  nav (264px)   ┌─ hero line: "Nkwọ · your stall is open" ─────────┐   │
│   ▸ Today      │  (one bold line; small status under it)           │   │
│   ▸ Orders  3  └───────────────────────────────────────────────────┘   │
│   ▸ Menu       ┌ card ┐ ┌ card ┐ ┌ card ┐ ┌ card ┐                    │
│   ▸ Inventory  └──────┘ └──────┘ └──────┘ └──────┘                    │
│   ▸ Wallet     ┌ chart ──────────────────┐ ┌ list ─────────┐           │
│   ▸ Payouts    └─────────────────────────┘ └───────────────┘           │
│   ▸ Billing    ┌ table ─────────────────────────────────────┐          │
│   ▸ Ratings    └────────────────────────────────────────────┘          │
│   SETTINGS                                                             │
│   ▸ Store  ▸ Preferences  ▸ Security                                   │
└────────────────────────────────────────────────────────────────────────
```

- **Sidebar**: transparent, 264px, nav inset 12px. Items: `10px 14px`, radius 10, `text-muted`, 500, icon 18, gap 12; hover `accent-soft` + `text`; active `accent` + `on-accent`, 600, `--glow-accent`, check icon pinned right (`margin-left: auto`). Optional count badge (orders waiting) sits before the check. Group headings as above.
- **Mini sidebar** (72px): icons only, centred, each with a tooltip on hover/focus showing the label; active pill still floats (icon-only pill). Toggle: the sidebar-edge button in the top bar **and** `Ctrl/⌘ + B`, matching shadcn's default. The choice persists per browser. Collapsing is a width transition of 200ms; labels fade, they do not wrap.
- **Top bar**: transparent, 64px. Left: the logo (light and dark variants; `max-height: 32px; width: auto; max-width: 160px; object-fit: contain`, so any logo the vendor uploads fits without breaking the bar) plus the sidebar toggle. Centre: the stall control. Right: notifications bell with an unread count and a dropdown panel; the user menu (avatar) with Profile, Security, Settings, a theme segment (light / dark / system), and Log out, which opens a destructive dialog.
- **Content**: max width 1280px, centred, gutters as above. Page title + subtitle sit directly on the canvas above the first card.

### Tablet (768–1023px)

Sidebar starts collapsed (mini). Everything else as desktop with 24px gutters.

### Phone (< 768px)

```
┌──────────────────────────────────┐
│ ☰            [logo]           🔔 │  56px, transparent
│                                  │
│  Nkwọ · stall open      (pill)   │  hero line + stall control stacked
│  ┌ card ┐ ┌ card ┐               │  2-up stats
│  ┌ full-width card ────────────┐ │
└──────────────────────────────────┘
```

- Header: menu toggle left, logo centred, notifications right. The user menu lives inside the navigation drawer's footer.
- Navigation is a **drawer from the left** (a surface: 16px right-side radius, `--shadow-pop`), same pill treatment.
- The stall control drops below the hero line as a full-width pill.
- Every dialog is a **bottom drawer**; every table scrolls inside its own card horizontally, the page never scrolls sideways; long tables switch to stacked rows below 480px where the column set allows.
- **Inputs are 16px on phones** so iOS does not auto-zoom on focus. The viewport stays user-scalable (`maximum-scale` is not set); the old `userScalable: false` is removed.
- Safe areas respected (`env(safe-area-inset-*)`) for the header and drawers; `viewport-fit: cover` kept.

## 4. Components (the kit Amara builds, in `src/components/ahia/`)

| Piece                                    | Spec                                                                                                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AppShell`                               | canvas, sidebar (full / mini / drawer), top bar, content container; `SidebarProvider` with Ctrl+B and persisted state                                                                                                                                                                       |
| `StallControl`                           | the pill: state from `vendors.is_open`; opening is immediate; closing asks "Close the stall? Customers will stop seeing you" in a destructive dialog with an optional note; both write attendance via RPC and toast the result; shows "Opened 08:12 by Ngozi" as a tooltip                  |
| `MarketDayHero`                          | today's market day (Eke / Orie / Afọ / Nkwọ computed from a fixed epoch), stall state, and one sentence of what needs attention ("3 orders waiting")                                                                                                                                        |
| `Surface` / `Card`                       | radius 16, shadow-card, padding tokens; `CardTitle`, `CardMeta`, `CardActions`; `Well` = surface-2 inside                                                                                                                                                                                   |
| `StatCard`                               | title, value (tabular), delta/hint, optional sparkline; the AdminLTE-style anatomy the owner chose for the admin, restyled to the preset                                                                                                                                                    |
| `DataTable`                              | on `@tanstack/react-table`, URL state, toolbar (search on a surface, faceted filters as pills), header on `surface-2` with 11px uppercase faint labels and rounded outer corners, hairline rows, no border on the last row, row actions, empty/loading/error states, stacked rows on phones |
| `Dialog` / `Drawer`                      | `ResponsiveDialog` = Dialog on ≥768, bottom Drawer below; `ConfirmDialog` = destructive confirm with consequence copy, optional reason, danger button; **no `window.confirm` anywhere**                                                                                                     |
| `Toast`                                  | `react-hot-toast` with a custom renderer on a `surface` with `--shadow-pop`, radius 10, an icon by kind (good / warn / danger / info), 4s, bottom-centre on phones, top-right on desktop; one `toast` helper with `success / error / info / promise`                                        |
| `Notifications`                          | bell + unread badge; dropdown panel listing in-app notifications (order placed, order cancelled, payout paid, KYC decision, subscription reminders) with mark-all-read                                                                                                                      |
| `UserMenu`                               | avatar + name; Profile, Security, Settings; theme segment; Log out → destructive dialog → server action logs `vendor.logout` then signs out                                                                                                                                                 |
| `Gate`                                   | wraps a feature: if the entitlement is missing it renders the locked state (why, and the action: "Complete onboarding" / "Renew subscription" / "Ask support") instead of the children; server-side `requireFeature()` refuses the action too                                               |
| `Field` set                              | label, input (16px on phones), help, error; selects, switches, textareas, money input (₦, kobo under the hood), phone input, OTP input (reused for login)                                                                                                                                   |
| `Chart`                                  | shadcn `chart` (Recharts) restyled: 2px lines, 4px rounded bar ends, accent series, recessive grid                                                                                                                                                                                          |
| `EmptyState` / `ErrorState` / `Skeleton` | designed, with an action                                                                                                                                                                                                                                                                    |

## 5. Motion and states

- Transitions 150–200ms ease-out on colour, background, shadow, width. One orchestrated moment: the market-day hero settles in on first paint (opacity + 8px rise, 300ms). Nothing else animates on load. `prefers-reduced-motion` disables all of it.
- Focus is always visible: 2px `accent` ring offset 2px on the canvas.
- Loading = skeletons in the shape of the content. Empty = a sentence and a button. Error = what happened and what to do.

## 6. Personalisation (Preferences page)

Stored on `vendors.preferences` (jsonb): `{ accent: 'indigo'|'palm'|'ugu'|'ocha'|'uhie', theme: 'light'|'dark'|'system', logo_path, shop_display_name, compact_tables: bool }`. Applied by the root layout on the server (no flash) as `data-accent` and inline CSS variables on `<html>`, and by `next-themes` for the theme. Gated by entitlement `branding` (see billing) — locked vendors see the page with a lock and the reason.

## 7. Accessibility floor

WCAG AA contrast on every token pair above (checked when the tokens are set); icon-only buttons have `aria-label`; dialogs trap focus and restore it; tables have real headers; the stall control is a `switch` with `aria-checked`; keyboard: Ctrl/⌘+B sidebar, Esc closes any layer.

## 8. What "done" looks like

Open the vendor app on a phone at a market at 7am: one calm canvas, the day's name and the stall state in one bold line, a big pill to open the stall, three cards that matter, and a queue of orders. Nothing boxed twice; nothing separated by a line where a shadow already does the job; every action confirmed in our own dialog and answered with our own toast.
