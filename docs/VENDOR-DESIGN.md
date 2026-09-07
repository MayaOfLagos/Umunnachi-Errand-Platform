# Vendor PWA — design brief: "unified canvas + floating surfaces"

The look for the vendor app (`apps/vendor-pwa`). It reads as modern and shadcn-polished, but it is **not** shadcn: the vendor PWA is a user-facing app and, per the standing rule, user-facing apps are plain Tailwind (v3) with our own components and drawer dialogs on mobile. shadcn stays admin-only. This brief is the product owner's intent, tightened into rules a builder can apply without interpretation.

## The idea in one sentence

One flat, continuous canvas behind everything; the only things that carry a surface colour and a shadow are pieces of content — cards, panels, tables, inputs — which appear to float on that canvas. Navigation and the top bar are part of the canvas, not boxes on it.

## Tokens (define once, in the vendor app's Tailwind theme)

| Token | Role |
|---|---|
| `canvas` | the single flat background of the whole shell |
| `surface` | cards, panels, table containers, inputs, pills |
| `surface-2` | table header rows, secondary wells inside a surface |
| `hairline` | 1px separators inside surfaces (row dividers) |
| `text`, `text-muted`, `text-faint` | primary / secondary / labels-and-headings-in-caps |
| `accent`, `accent-soft`, `on-accent` | active nav pill and primary actions; its hover tint; text/icon on accent |
| `shadow-card` | `0 1px 2px rgba(0,0,0,.04), 0 8px 24px -12px rgba(0,0,0,.10)` — tune the alphas until it sits right on the canvas colour |

Pick the actual colours when we start; the rules below do not depend on them. Light mode first; dark mode is optional and, if added, is done only by redefining these tokens under the dark selector — no rule below may need a dark-specific override.

## Rules

### 1. One continuous background
- The app shell sits on `canvas`. Nothing else in the shell has a background of its own.
- Sidebar and top bar: `background: transparent`, `border: 0`, no shadow. There is **no** border, divider, shadow or colour change between the sidebar and the main content area. If a base layout adds one, remove it.

### 2. Colour lives only on content
- Only cards, panels and table containers take `surface`.
- Cards: `border-radius: 16px`, **no border**, `shadow-card`. A surface uses a shadow **or** a hairline border, never both.
- Do not nest a surface inside a surface unless the inner one is a `surface-2` well (no shadow).

### 3. Sidebar navigation — the floating active pill
- The nav container has `12px` horizontal padding so every item is inset from the sidebar edge. The active pill floats inside the sidebar; it never touches the edges and never spans full width.
- Item: `padding: 10px 14px`, `border-radius: 10px`, colour `text-muted`, `font-weight: 500`, icon `18px`, `12px` gap between icon and label, transition on background and colour.
- Hover: background `accent-soft`, colour `text`.
- Active: background `accent`, text and icon `on-accent`, `font-weight: 600`, a soft coloured glow beneath (`0 6px 16px -6px` of `accent` at roughly 55% alpha), and a small check icon pinned to the pill's right edge (`margin-left: auto`).
- Group headings above nav sections: `11px`, uppercase, `0.08em` letter-spacing, `text-faint`, `font-weight: 600`.

### 4. Top bar
- Transparent, no border, no shadow.
- Page title `22px` / `font-weight: 700` / `-0.02em` letter-spacing, with a muted subtitle beneath it.
- The search input and any filter pills sit on `surface` with `shadow-card` and a `10px` radius. They are surfaces too, not bordered inputs.

### 5. Tables inside cards
- Header row on `surface-2`, labels `11px` uppercase `text-faint`, outer corners rounded to match the card.
- Body rows separated by a `1px` `hairline`; no border on the last row.

### 6. Mobile (this is a PWA first)
- The sidebar becomes a bottom tab bar or a drawer; the same pill treatment applies to the active tab.
- Every modal is a bottom drawer on phones (standing rule), and a drawer is a surface: `16px` top radius, `shadow-card`, no border.
- Surfaces keep their radius and shadow at every width; the canvas never gets a border.

## What "done" looks like
Open any vendor page: the eye sees one calm background with a handful of floating cards on it, a nav pill that clearly floats inside the sidebar, and a title that sits directly on the canvas. Nothing is boxed twice. Nothing is separated by a line where a shadow already does the job.

## Scope reminder for the vendor build (after the admin is signed off)
Pages from `docs/BUILD-PLAN.md` §2b: `/` (today, open toggle, low stock), `/menu` + `/menu/[id]`, `/inventory`, `/profile`, `/orders` (queue with the 5-minute accept timer), `/orders/[id]` (pickup code display), `/wallet`, `/ratings`. Vendor-side RPCs `vendor_respond_to_order` and `vendor_advance_order` plus the dispatch trigger are the backend work; the `vendor-media` bucket for photos. Same agent process as the admin build: contract first, one schema owner, a shared kit built to this brief, page agents per slice, supervisor merges.
