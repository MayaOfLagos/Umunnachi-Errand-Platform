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
