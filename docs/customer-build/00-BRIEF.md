# Customer rebuild — brief

The customer PWA's screens work. They do not look like a product anyone chose.
This build rebuilds them, mobile first, starting from the home screen, on one
visual system that every later screen inherits.

## What we are building

A modern, clean customer app for Umunnachi: a home screen you can act on
without scrolling, a browse layer that shows stalls and products in a grid,
and a header and footer nav that feel designed rather than assembled. Desktop
keeps its sidebar and inherits the same components.

## What we found, measured — not guessed

| Finding | Evidence |
|---|---|
| The app ships in the OS default font | `globals.css` and the Tailwind preset *name* Poppins; nothing loads it. No `next/font`, no `@font-face`, no Google Fonts link. The admin, runner and vendor apps all use `next/font`. The customer app alone does not. |
| A photo-led layout with no photos | `select count(logo_url), count(cover_url) from vendors` → 0 and 0. Every `VendorCard` spends 144px on a gradient block with a category icon. |
| Real data the card throws away | `CatalogueVendor` carries `logoUrl`, `coverUrl` and `tags` (three real item names). The card renders none of them. |
| Home is 8,016px tall at 360px | Twenty-two screens. Six vendor cards ≈ 4,200px of placeholder. |
| Two sections, same stalls | "Featured" is a subset of "Open near you"; Mama Chika's Store renders twice, 400px apart. |
| Category labels clip | `aspect-square` tiles at three columns cut "Groceries" and "Pharmacy" mid-word at 360px. |
| Emoji, against the standing rule | `diaspora-hero.tsx` renders four flag emoji. |
| The catalogue is small | 12 stalls, 9 open, ~70 items, 4 markets. The whole inventory fits on one screen. |

The shape was borrowed from apps with thousands of restaurants and professional
photography. Neither is true here, and the design has to be honest about that
rather than pretend.

## What already works — do not rebuild it

Data. `getVendors`, `getOpenVendors`, `getCategories`, `getMarketDay`,
`customer_vendors`, `customer_catalogue_items`, the cart store in
localStorage, `getActiveOrder`, `getViewer`, `getPaymentConfig`. Every screen
in this build reads what it reads today. No migration, no new RPC.

The drawer (`components/drawer.tsx`), the toast, the stepper, the address
picker, the payment picker. They are restyled, not replaced.

## What this build is not

Not a catalogue redesign, not a photography project, not a change to routes,
not a change to any server action. If a screen needs data it does not have,
that is a finding for `05-FINDINGS.md`, not a reason to add a query.

## Non-negotiables

- **Mobile first.** Every screen is designed at 360px and grows. Nothing
  scrolls sideways except a deliberate `scroll-x` row. Assert it.
- **Grid, not rows, for stalls and products.** Two columns at 360px, three
  from `sm`, four from `lg`.
- **One loud thing per screen.** Orange is the primary action and the live
  state. Nothing else is orange.
- **No emoji, no cheap icons.** Lucide at consistent stroke, sized to the type.
- **Every modal is a drawer** on mobile. `components/drawer.tsx` exists.
- **No browser dialogs.** The app's own toast and drawer only.
- **Plain Tailwind.** No shadcn in the customer app. Tokens live in
  `tailwind.config.ts`; a colour used twice becomes a token.
- **Bilingual copy stays** where it already is. This build does not remove
  Igbo; it does not add it either.
- **A `loading.tsx` per route** that is the real layout in skeleton, not a
  spinner.
- **Real modern SVG icons only.**

## The invariant

Every screen's height at 360px is what its content needs and no more. The
home screen lands under 2,000px with both primary actions above the fold.

## Who is building what

Phase 0 and Phase 1 (the system, header, nav and home) are built by the
supervisor: they define the language, and a language cannot be defined by
committee. Phases 2–5 fan out to agents once the system is frozen, on Opus
per the standing rule, one worktree each, `--no-ff` merges by the supervisor.

## Definition of done

- Typecheck and `next build` clean.
- Screenshots at 360, 390, 768 and 1280 for every rebuilt screen, with a
  horizontal-overflow assertion that passes.
- The font specimen renders `Afọ · Nkwọ · Ọsọ · ₦12,400` in both faces.
- Home under 2,000px at 360.
- No emoji in `apps/customer-pwa/src`. Grep proves it.
