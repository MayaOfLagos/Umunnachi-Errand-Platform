# Phase 2 — browse

Worktree `C:\Users\DELL\errand_app-wt\customer-browse`, branch `customer/browse`, port 3031.

Three screens: the vendor page, the category page, search. The product grid
and the vendor grid are already on all three; the wrapping is not.

## Vendor page — `app/(customer)/vendor/[id]/`

The hero is a full-bleed category gradient with the icon in a white box, from
the first build. Replace it with the compact header in `01-DESIGN.md` §Other
screens: on cream, a back button, the logo tile (the same `IconTile` on the
category tint the vendor card uses, or the logo via `next/image` when
`logoUrl` exists), name in `text-display-xl`, then one line `rating · ETA ·
min order`, then the open state as a pill (open: emerald; closed: muted, with
`formatHours`). The three-column info strip (min order / hours / market)
becomes one quiet row of `text-body-sm` under the name — three boxes for
three facts was a lot of border.

Section tabs (Mains / Sides / Drinks …): a `scroll-x` row of chips that
sticks under the top of the viewport (the TopBar is hidden on this route, so
`sticky top-0` on the chip row itself, with `bg-cream/90 backdrop-blur-lg`).
Tapping a chip scrolls to its section; the active chip follows scroll if that
is cheap (an `IntersectionObserver` in one small client component), and is
simply the tapped one if it is not.

Items stay in the grid they are in. `loading.tsx` matches the new layout.

## Category page — `app/(customer)/category/[slug]/`

The gradient band with the icon goes; the page gets a soft header band on the
category's tint (`CATEGORY_META[slug].accent`) with the icon tile, the title
in `text-display-xl`, the tagline, and the stall count. On a market day the
stalls trading today are one group first ("On today at Eke Umunnachi"), the
rest under "Also open". The grid is already there. `loading.tsx` matches.

## Search — `app/(customer)/search/`

Already takes `?q=`, `?filter=` and `?market=` (a market day, filtering by
`marketDayOf`). Restyle the chips row onto the system (the active chip is ink
on white today and can stay `bg-ink text-white`; the inactive ones lose their
shadow and gain the hairline). Add the four market days as a second chip
group under the categories, each toggling `?market=`. Restyle
`_components/item-result.tsx` as the row variant of the product card (the
design says items in search stay a list) and `_components/search-field.tsx`
to the 52px field the header uses. The empty state keeps its "send a runner"
button. `loading.tsx` matches.

## Gates

- Harness at 360/390/768/1280 for `/vendor/e4aeac0d-0652-43cc-a297-0f0e2aad6f6d`,
  `/vendor/6bc370a3-d363-48c3-b6a7-2eaf6788a856` (a grocer: shelf items with
  units and stock), `/category/food`, `/category/groceries`, `/search`,
  `/search?q=egusi`, `/search?market=Nkwọ`.
- The cart bar still appears when an item is added (add one in a screenshot).
- Section chip scroll works at 360 (a screenshot mid-page with a chip active).
