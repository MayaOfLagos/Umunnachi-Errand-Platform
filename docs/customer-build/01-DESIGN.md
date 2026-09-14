# Customer rebuild — design

One system, written once, inherited by every screen. Anything not decided here
is decided by the first screen that needs it and then written back here.

## Direction

Clean, warm, sunlit. Cream ground, ink type, a single orange used for the
primary action and for anything live. Generous space. Category-tinted pastel
"stages" stand in for photography and look chosen, not missing. Surfaces are
mostly flat on the cream with a hairline; shadow is spent only on the things
that float (the nav's centre action, the cart bar, an open drawer).

Not everything is a card. A section is a heading and its content. A card is
something you can tap.

## Type

The app currently renders in whatever the phone has. That ends in Phase 0.

| Role    | Face        | Weights       | Where                                                       |
| ------- | ----------- | ------------- | ----------------------------------------------------------- |
| Display | **Sora**    | 600, 700      | Wordmark, page titles, section titles, prices, the greeting |
| Body    | **Manrope** | 400, 500, 600 | Everything else                                             |

Loaded with `next/font/google` in the root layout, `subsets: ['latin', 'latin-ext']`,
exposed as `--font-display` and `--font-body`, wired into `tailwind.config.ts`
as `font-display` and `font-body`. Self-hosted at build, zero layout shift, no
runtime request.

**Gate before anything else ships:** render `Afọ · Nkwọ · Ọsọ · ₦12,400` in
both faces and look at it. The ọ/ị/ụ dot-below and the ₦ glyph have bitten this
project before (runner build, "Naira glyph subset"). If either face lacks a
glyph, the fallback candidates are Outfit (display) and Figtree (body) — both
verified the same way before use, never assumed.

Scale (mobile / desktop):

| Token        | Size / line              | Use                                  |
| ------------ | ------------------------ | ------------------------------------ |
| `display-xl` | 28/34 · 34/40            | Page title                           |
| `display-lg` | 22/28 · 26/32            | Section title                        |
| `display-md` | 17/22                    | Card title, price                    |
| `display-sm` | 14.5/18                  | Grid card name                       |
| `body`       | 15/22                    | Running text                         |
| `body-sm`    | 13/18                    | Secondary                            |
| `caption`    | 11.5/16, tracking 0.02em | Meta, eyebrows (uppercase, semibold) |

`tabular-nums` on every price, ETA and count.

## Colour

Existing tokens, used with more discipline. No new hues.

| Token          | Value                                                   | Role                                           |
| -------------- | ------------------------------------------------------- | ---------------------------------------------- |
| `cream`        | `#FDFCF7`                                               | Page ground                                    |
| `cream-100`    | `#FBF9F1`                                               | Recessed panels, input wells                   |
| `white`        |                                                         | Cards, header, nav                             |
| `ink`          | `#1A1D26`                                               | Primary text                                   |
| `ink-muted`    | `#6B7280`                                               | Secondary text                                 |
| `ink-faint`    | `#9CA3AF`                                               | Meta, placeholders                             |
| `ink/5`        |                                                         | Hairlines                                      |
| `orange-500`   | `#FF7A00`                                               | The primary action. Live state. Nothing else.  |
| `orange-50`    | `#FFF6EC`                                               | Active nav pill, orange tint                   |
| `emerald-500`  | `#0E7A48`                                               | Success, "open"                                |
| Category tints | `orange-50` `emerald-50` `red-50` `blue-50` `purple-50` | Stage backgrounds, from `CATEGORY_META.accent` |

Purple stays only for Diaspora and Errand, where it already is.

## Space and shape

- Page gutter 20px (`px-5`) on mobile, 32px from `md`.
- Section gap 28px. Inside a section, 12px between grid cells.
- Radius: cards and tiles `rounded-2xl` (16px); the primary card and drawers
  `rounded-xl2` (20px); pills `rounded-full`.
- Hairline `border border-ink/5` on white cards. `shadow-soft` only on the
  search field and the header when stuck. `shadow-float` only on the nav's
  centre action, the cart bar, drawers.
- Tap targets 44px minimum. Two exceptions, both deliberate: the stepper's
  buttons are 36px inside a 44px row, and chips (market days, filters, section
  tabs, quick suggestions) are 40px tall — a 44px chip row reads as a row of
  buttons, and a chip is never the only way to do something.

## The grid

The rule the user set: stalls and products are a grid.

```
grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4
```

At 360px with a 20px gutter, a cell is 154px wide. Everything below is sized
for that cell first.

### Vendor card (`components/vendor-card.tsx`, rewritten)

```
+----------------------+
| stage 4:3            |  tinted with CATEGORY_META.accent; logo via next/image
|  [Today]             |  when logoUrl exists, else category icon in a 44px white
|       +----+  [4.5*] |  tile bottom-left, overlapping the stage edge by 12px;
+-------| ic |---------+  rating bottom-right, so it never collides with the
|       +----+         |  top-left pill in a narrow cell
| Mama Chika's         |  display-sm, two-line clamp: at 154px most
| Store                |  stall names do not fit one line, and the name is the identity
| Garri . Egusi . Oil  |  tags.join(' · '), body-sm muted, one line
| 13-18 min . 150 m    |  caption faint, tabular
+----------------------+
```

- `isFeatured` -> a small "Featured" pill on the stage, top-left, replacing
  "Today" when both apply (today wins on a market day).
- `!isOpen` -> stage desaturated (`saturate-0 opacity-70`) and a "Closed" pill.
- `coverUrl` when present replaces the tint. The tint is a fallback, and the
  branch stays so photos can arrive without a redesign.
- Height at 154px wide: about 226px. Six cards, three rows, about 700px.

### Product card (`components/product-card.tsx`, new; replaces `MenuItemRow` on the vendor page)

```
+----------------------+
| stage 1:1            |  item tint from the item's category -> its 50 tint;
|  [Popular]           |  imageUrl via next/image when present
|          ic          |  item icon centred, 28px, ink/40
|               [ + ]  |  add button 36px, white, bottom-right ON the stage
+----------------------+
| N1,200               |  price display-md tabular
| Egusi soup, 1 pt     |  name body 500, two-line clamp; unit appended muted
+----------------------+
```

- The add button lives on the stage, not in the text block. At 154px a price
  and a stepper cannot share a row: the mock overflowed the cell. On the stage
  a 92px stepper has room, and the text block stays price + name.
- `qty > 0` -> the add button becomes the stepper, orange, same corner.
- `!canOrder` -> stage desaturated, the button becomes a "Sold out" pill.
- `isSpicy`, `isNew` -> tiny pills on the stage after Popular, max two.
- The row variant survives as `MenuItemRow` for search results, where a list
  is the right shape. It is restyled, not deleted.

## Header (mobile)

Light. Two rows. The second row is what sticks.

```
+-----------------------------------------+
| (av)  Good morning, Nzube        (bell) |  row 1 -- scrolls away
|       v Mgbuke                          |  location pill opens the address drawer
+-----------------------------------------+
| [ search  What do you need today?     ] |  row 2 -- sticky top-0, blur, hairline
+-----------------------------------------+
```

- Row 1: avatar 36px -> `/profile`; greeting `body-sm muted` over the location
  as a tappable pill (the "Deliver to" eyebrow is dropped: the pin icon says
  it); bell 40px with the count badge.
- Row 2: search field 52px, white, hairline, `shadow-soft`, `rounded-2xl`.
  It is a link to `/search`. The field is the sticky element, not the whole
  header, so no scroll listener is needed.
- Hidden on the same deep-flow prefixes as today.
- Desktop keeps `DesktopTopBar` and the sidebar; the sidebar lockup swaps to
  the display face.

## Bottom nav (mobile)

Five slots, centre raised.

```
   Home     Orders    ( > )    Wallet   Profile
```

- Centre: 56px orange circle, `Send` icon, `shadow-glow`, raised 16px above
  the bar. Goes to `/errand/new`. It is the app's verb and the one loud thing
  on every screen that has no other.
- Active tab: icon at `stroke-[2.25]`, label orange, an `orange-50` pill behind
  the icon. Inactive: `ink-muted`.
- Orders shows a live dot when there is an order in flight. The dot is a
  server component in a Suspense boundary so the nav never waits on it.
- Bar: white, `border-t ink/5`, `safe-bottom`. Height 64px + safe area. The
  layout's `pb-28` and the cart bar's `bottom-16` move to clear it.

## Home, in order

1. Header.
2. **Active order** -- white card, 4px orange rail on the left, stage label as
   eyebrow, title, ETA, a thin progress bar, "Track". Only when there is one.
   Unpaid orders keep their own wording. The ink gradient goes; it fought the
   header for attention.
3. **Send a runner · Zipu m** -- the primary card. Orange gradient, 20px radius,
   two-line pitch ("Any shop, any street. A runner gets it."), arrow. The only
   orange block on the screen.
4. **Categories** -- four tiles in one row, fixed height 84px, tint background,
   icon 22px, label `body-sm 600`. No aspect-square. Nothing clips.
5. **Markets** -- eyebrow "Today is Nkwọ", then four chips Eke · Orie · Afọ ·
   Nkwọ, today's filled orange-50 with an orange dot. Each links to
   `/search?market=`. Real content nobody else has.
6. **Open now** -- section title, "See all" -> `/search`. The vendor grid,
   featured pinned first. Then one line: "3 stalls closed today" that expands
   in place.
7. **Diaspora** -- one slim row, globe icon, "Send an errand home from abroad",
   arrow. Flags become a text pill `GBP · USD · EUR`.
8. Desktop right rail keeps the wallet card, the "stalls open" card and
   support, restyled.

Estimated height at 360px: 1,800-1,950px.

## Other screens

Each inherits the system. Only the deltas are listed.

- **Vendor** -- hero collapses to a compact header (logo tile, name, rating ·
  ETA · min order, open state); section tabs stick under the search row; items
  in the product grid; the cart bar as today.
- **Category** -- page title with the tint as a soft header band; vendor grid;
  the "on today" group first on a market day.
- **Search** -- the field, the chips (category + market), results as the vendor
  grid; items as the restyled row.
- **Cart / Checkout** -- restyle to the system: sections, hairlines, the
  stepper; the pay button is the loud thing.
- **Orders list / detail** -- restyle. The detail's timeline gets the orange
  live rail language from the home card so they read as the same thing.
- **Wallet / Profile / Notifications** -- restyle; the balance in the display
  face; transaction drawer unchanged.

## Motion

One page-load reveal on home (sections fade-up 200ms, staggered 40ms). Tap
feedback `active:scale-[0.98]` on cards. Nothing else animates.
`prefers-reduced-motion` turns all of it off.

## Skeletons

Every `loading.tsx` is the page's own layout in `Skeleton` blocks: the grid's
cells, the header's two rows, the primary card's shape. A skeleton that does
not match the page it precedes is a layout shift with extra steps.
