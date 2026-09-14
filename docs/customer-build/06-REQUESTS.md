# Customer rebuild — requests to the supervisor

One entry per request: date, phase, the file you need changed, what and why.
The supervisor answers inline under it. Do not edit frozen files yourself.

## 2026-09-14 — Phase 2 (browse) — `app/(customer)/layout.tsx`

**What:** on `<main>`, `overflow-x-hidden` → `overflow-x-clip`.

**Why:** `position: sticky` cannot work anywhere inside `main` today, and the
vendor page's section chips are specified to stick. A box whose overflow is not
`visible` on one axis computes `auto` on the other, so `overflow-x-hidden`
makes `main` a scroll container, and a sticky child sticks inside _that_ box —
which never scrolls, because `main`'s height is its content. Measured on
`/vendor/e4aeac0d…` at 360: `getComputedStyle(main).overflowY === 'auto'`, and a
sticky probe inserted into `main` reads `top: -900px` after a 900px scroll
instead of `0`.

`overflow-x: clip` clips exactly the same sideways overflow but creates no
scroll container, so sticky works again and the harness's
`scrollWidth <= innerWidth` assertion is unaffected. Tailwind 3.4 ships
`overflow-x-clip`; browser support is Chrome/Edge 90+, Firefox 81+, Safari 16+,
and the fallback in older Safari is `hidden`, i.e. exactly today's behaviour.

**Meanwhile:** `vendor/[id]/_components/section-tabs.tsx` pins itself with
`position: fixed` plus a spacer and an IntersectionObserver sentinel. When this
lands, that whole mechanism reduces to `sticky top-0` — the `pinned` state, the
sentinel and the spacer all come out.

**Supervisor:** approved and applied on `main` the same hour (`0aebca7`). `overflow-x: clip` clips identically, is not a scroll container, and is in Tailwind 3.4 as `overflow-x-clip`. Sticky elements inside pages work from that commit on. The fixed-plus-sentinel mechanism in `section-tabs.tsx` is collapsed to `sticky top-0` on `main` after this merge. Any later phase that needs a sticky element uses `sticky`, nothing more.

## 2026-09-14 — Phase 4 — `lib/order-display.ts`: the banner's progress table wants a home

`components/active-order-banner.tsx` holds a module-local `PROGRESS` map
(`placed` 0.2, `preparing` 0.45, `finding_rider` 0.65, `delivering` 0.88) and
does not export it. The orders list's rail card and the tracking page's header
draw the same bar for the same order, so all three have to agree, and two of
them now read a copy of that table in
`app/(customer)/orders/_lib/stage-visuals.ts`.

Asking for `stageProgress(stage: OrderStage): number` in `lib/order-display.ts`
— next to `stageMeta`, which is already the shared vocabulary the banner and
both order screens read — and for the banner to call it. It is pure, it has no
server import, and the numbers are a product decision, not a component's.

Not blocking: the copy is six lines and carries a comment pointing here. If the
answer is no, the comment should say so instead.

**Supervisor:** done on `main` after the merge. `stageProgress(stage)` lives in `lib/order-display.ts` next to `stageMeta`; `orders/_lib/stage-visuals.ts` re-exports it and its local table is gone; the home banner imports it. One table, three surfaces.

## 2026-09-14 — Finishing sweep, Lot B — `components/layout/top-bar.tsx`

**What:** add `'/payment'` to `HIDE_ON_PREFIXES`.

**Why:** `/payment/return` is the deepest flow screen in the app and the only
one a customer arrives at from outside it. It currently renders under the
mobile header: "Good afternoon, Chinwe", her village pill, a bell, and a
sticky "What do you need today?" search field — all stacked above the answer
to "did my money go through?". Every other screen with its own hero, its own
back route and its own call to action is on that list already
(`/cart`, `/checkout`, `/errand`, `/orders/`, `/vendor/`, `/category/`); this
one has a railed card, an eyebrow that names the state, a headline and a
single button, and nothing on the header belongs over it. Offering a search
field on the screen where a customer is waiting to hear about their own money
is the clearest case on the list.

Screenshot: `reports/finish-b/payment-return-360.png` (and every other width —
the header is `md:hidden`, so 320/360/390/430 all carry it).

**Supervisor:** done on `main`. `/payment` is on the list; the return screen has the page to itself.

## 2026-09-14 — Finishing sweep, Lot B — `components/ui/quantity-stepper.tsx`

**What:** in the `sm` variant, `h-8 w-8` → `h-9 w-9` (and the icons `h-3 w-3` →
`h-3.5 w-3.5`), so a small stepper is 36px buttons in a 44px row.

**Why:** `01-DESIGN.md` says it in those words — "Tap targets 44px minimum. The
stepper's buttons are 36px inside a 44px row" — and neither variant is that
today: `sm` is 32px in a 40px row and `md` is 40px in a 48px row. The cart uses
`sm`, so the minus and plus on a cart row are the smallest targets on the money
path, at 32px, next to a quantity a customer changes more often than anything
else on the screen. The cart's own skeleton reserves `h-10 w-[104px]`, which is
exactly today's `sm`; at `h-9` it becomes `h-11 w-[112px]` and I will move the
skeleton with it in the same merge.

`md` is left alone: the product card's grid cell is measured for it.

Screenshot: `reports/finish-b/states/cart-many-lines-360.png`.

**Supervisor:** done on `main`. `sm` is 36px buttons with 14px glyphs in a 44px row, `md` untouched, and the cart skeleton moved with it (`h-11 w-[112px]`).

## 2026-09-14 - Finishing sweep, Lot A - `components/layout/desktop-topbar.tsx`: two search boxes, and a shortcut that does not exist

**What:** (a) do not render the top bar's search link on `/search`; (b) drop the
`⌘K` badge, or wire a key handler to it.

**Why (a):** at 1280 `/search` draws the page's own 52px search field under a
top-bar search link that now says the same eight words — "What do you need
today?" twice, 120px apart, one of them a text input and one of them a link to
the page you are already on. Phase 2 raised this when the two still disagreed
(05-FINDINGS, Phase 2, 6); making the wording match fixed the flinch on arrival
and left the duplication. `TopBar` already solves it for mobile with
`HIDE_ON_PREFIXES`, which includes `/search` for exactly this reason. The same
one-line guard here:

```tsx
const pathname = usePathname(); // the component is already 'use client'
...
{pathname === '/search' ? <span className="flex-1" /> : <Link href="/search" …>}
```

Screenshot: `reports/finish-a/requests/search-two-fields-1280.png`.

**Why (b):** `grep -rn "keydown\|metaKey\|ctrlKey" apps/customer-pwa/src` is
empty. Nothing anywhere in the app listens for a key. The badge is a promise
the app does not keep, on a screen whose whole job is to be searched from, and
`⌘` is the wrong key for every device this app is built for — Umunnachi is on
Android phones and Windows laptops. Screenshot:
`reports/finish-a/requests/desktop-topbar-cmdk.png`.

It also carries `font-mono text-[11px]`, one of the two remaining `text-[`
hits in `apps/customer-pwa/src` (the other is `components/ui/button.tsx:27`,
`md: 'h-12 px-5 text-[15px] rounded-xl'`, which wants `text-body`). Both are
frozen files, so both are here rather than fixed.

**Supervisor:**

## 2026-09-14 - Finishing sweep, Lot A - `lib/format.ts`: the naira sign lands on the first digit

**What:** `formatNaira` returns `₦${n}`. Asking for one thin space between them:

```ts
return `₦\u2009${naira.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
```

**Why:** the ₦ glyph's two crossbars extend past the N's right stem, and at the
sizes this app draws prices they run into the digit that follows. "₦419" in the
wallet card at `display-lg` reads as a struck-through 419; "₦2,200" on a product
card at `display-md` reads as a struck-through 2,200. It is not the font: the
same collision happens in Sora, in Manrope and in the system sans, because the
character is built that way and nothing is putting any space after it. A thin
space clears it and is invisible as a space.
Screenshot, all three sizes with and without:
`reports/finish-a/requests/naira-collides-with-the-digit.png`.

Not fixed here because `formatNaira` is on every screen of all four lots and
every order, wallet and checkout total in flight this afternoon; one change on
`main` is cheaper than four agents deciding separately. It is also the kind of
change that wants one pair of eyes on a price list, not four.

If the answer is no, it should be no on the record - `₦419` reading as
cancelled money is the sort of thing a customer screenshots and sends to
support.

**Supervisor:**

## 2026-09-14 - Finishing sweep, Lot A - `layout/top-bar.tsx` and `ui/section-header.tsx`: tap targets under 44px

**What:** four controls on the home screen, measured at 360 with the boxes they
actually occupy:

| Control                               | File                    | Now     | Asking for                      |
| ------------------------------------- | ----------------------- | ------- | ------------------------------- |
| Avatar to `/profile`                  | `layout/top-bar.tsx`    | 36 x 36 | 44 x 44 (36px avatar inside it) |
| Location pill to `/profile/addresses` | `layout/top-bar.tsx`    | 99 x 22 | `min-h-11` on the link          |
| Bell to `/notifications`              | `layout/top-bar.tsx`    | 40 x 40 | 44 x 44                         |
| "See all 9"                           | `ui/section-header.tsx` | 69 x 18 | `min-h-11` on the action link   |

**Why:** `01-DESIGN.md` says 44px minimum and names its own exception - "the
stepper's buttons are 36px inside a 44px row". None of these four is inside a
44px row. The location pill at 22px tall is the one a customer reaches for
most often and the hardest to hit: it is the only way to change where an order
goes from the home screen. Screenshot with the three header boxes outlined:
`reports/finish-a/requests/header-tap-targets-360.png`.

Everything here is a padding change; none of them moves a pixel of the visible
shape except the avatar's wrapper, which is already `shrink-0`.

The stepper answer above - 36px buttons in a 44px row, applied on `main` for
Lot B - is the same rule these four fail in the other direction: they are the
size of the row, not the size of a control inside one.

**Related, and deliberately not asked for:** the chip family - the market
strip, search's two chip rows, the vendor page's section chips, the category
page's back pill - is 36px tall everywhere, by 01-DESIGN's own drawing of a
pill. That is four screens and three components; changing it is a
re-proportioning, not a sweep, so it is recorded in `05-FINDINGS.md` under Lot A
with the measurements and left for one decision rather than four.

**Supervisor:**

## 2026-09-14 - Supervisor - answers to Lot A

- **desktop-topbar:** done on `main`. The bar draws no search link on `/search`, the shortcut badge is gone (nothing listened for it, and no phone here has that key), and with it the `text-[11px]`; `ui/button.tsx`'s `text-[15px]` is `text-body`.
- **format.ts:** done. `formatNaira` puts a thin space (U+2009) after the sign. Every price in the app reflows by one thin space; Lots C and D merge `main` and re-shoot.
- **tap targets:** done. Avatar link 44 by 44 around the 36px avatar; the location pill keeps its 22px look and gains a 44px hit area (a `before:` inset); the bell is 44; "See all" is 44 tall with negative margins so the section header does not grow.
- **the chip family (from 05-FINDINGS):** decided. Chips are 40px, written into `01-DESIGN.md` as the contract's second exception beside the stepper. Applied on `main` to the market strip, search, category, the vendor page's chips and section tabs, the address form and the referral card; Lot C applies it to the orders list and the wallet filters; Lot D to anything it finds.
- **the harness passing a 404:** fixed. `customer-shots.mjs` records the navigation's HTTP status and fails the row at 400 or above.
