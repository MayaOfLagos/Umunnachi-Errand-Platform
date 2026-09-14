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

## 2026-09-14 - Finishing sweep, Lot D - `components/layout/desktop-sidebar.tsx`: support, one name, and a button that does nothing

**What:** three changes to one file.

(a) Add Support to the secondary group, and give the errand row the name the
rest of the app uses:

```diff
 import {
   Bell,
   Home,
+  LifeBuoy,
   MapPin,
   ReceiptText,
   Search,
   Send,
   Sparkles,
   User,
   Wallet,
 } from 'lucide-react';
@@
 const primary = [
   { href: '/', label: 'Home', icon: Home },
   { href: '/search', label: 'Search', icon: Search },
-  { href: '/errand/new', label: 'Custom errand', icon: Send },
+  { href: '/errand/new', label: 'Send a runner', icon: Send },
   { href: '/orders', label: 'Orders', icon: ReceiptText },
   { href: '/wallet', label: 'Wallet', icon: Wallet },
 ] as const;

 const secondary = [
   { href: '/profile', label: 'Profile', icon: User },
   { href: '/notifications', label: 'Notifications', icon: Bell },
+  { href: '/support', label: 'Support', icon: LifeBuoy },
 ] as const;
```

(b) The "Delivery to" block is a `<button>` with no `onClick` and no handler
anywhere - a dead control on every desktop screen in the app, sitting under an
eyebrow that promises it changes where an order goes. It is the desktop twin of
the mobile header's location pill, which links to `/profile/addresses`, so:

```diff
-        <button className="bg-cream-100 hover:bg-cream-200 flex w-full items-center justify-between rounded-xl px-3 py-3 text-left transition">
+        <Link
+          href={'/profile/addresses' as Route}
+          className="bg-cream-100 hover:bg-cream-200 flex w-full items-center justify-between rounded-xl px-3 py-3 text-left transition"
+        >
           <div className="flex items-center gap-2">
             <MapPin className="h-4 w-4 text-orange-500" />
             <div>
               <p className="text-ink text-sm font-semibold">{viewer?.villageName ?? 'Umunnachi'}</p>
               <p className="text-caption text-ink-muted">Umunnachi, Anambra</p>
             </div>
           </div>
-        </button>
+        </Link>
```

**Why:** all three are the seam this lot owns.

Support: nothing a customer on a phone can reach linked to `/support` - the
only link in the app was a card on the desktop home rail (Lot A, 05-FINDINGS
9), so the page written for the person whose order went wrong was reachable
only by the person on a laptop. The profile now carries a Help group with that
row, which covers mobile; the sidebar is the other half, and without it the
customer on `/support` at 1280 sees no item lit in the nav they are standing in.

The name: the errand flow had four names and two of them were on screen
together at 1280 - the sidebar's "Custom errand" over the home card's "Send a
runner" (Lot A, 05-FINDINGS 10). Six screens already say "Send a runner" - the
home card, the nav's own `aria-label`, both not-found screens, the empty
category and the empty stall - and this sweep has put it on the errand page's
eyebrow and its paused copy too. The sidebar is the last English one.

The dead button: `grep -n "onClick" components/layout/desktop-sidebar.tsx` is
empty. It has a hover state, so it invites the tap it cannot answer.
Screenshot: `reports/finish-d/profile-1280.png`.

**Supervisor:**

## 2026-09-14 - Finishing sweep, Lot D - `components/layout/bottom-nav.tsx`: the fifth name

**What:** the centre tab's visible label, `Errand` -> `Runner`. One word; the
`aria-label` is already "Send a runner" and does not change.

**Why:** with the sidebar renamed above, the flow is "Send a runner" in seven
places and "Errand" in exactly one - the bottom nav - where it is also the name
of the app it sits inside. A tab labelled Errand in an app called Errand is the
one label on that bar that does not say where it goes. "Runner" is the short
form of the phrase every other surface uses and fits the slot: at 360 a column
is 66px and the label is `text-nav` (10.5px), where "Orders" and "Wallet"
already sit comfortably.

Asked for separately from the sidebar because it is the one of the two that is
a judgement rather than a repair. If the answer is no, "Errand" stands and this
sweep's answer to "four names reduced to one" is honestly two: the flow is
"Send a runner" everywhere it has room, and the tab keeps the app's word.

**Supervisor:** no, and thank you for filing it as a judgement. "Errand" stays on the tab: it is the app's verb and the product owner's own word for this flow, and the sidebar now carries the long form beside it. "Runner" under a customer's thumb reads as the riders' app, and a tab that names a person is worse than one that names the app. The honest count is two names, as you put it, and that is the count.

## 2026-09-14 - Finishing sweep, Lot D - `components/layout/top-bar.tsx`: a search field over the support screen

**What:** add `'/support'` to `HIDE_ON_PREFIXES`.

**Why:** exactly Lot B's argument for `/payment`, one screen along. `/support`
is where a customer goes when an order has gone wrong, and at every width below
`md` it renders under "Good afternoon, Amaka", her village pill, a bell and a
sticky "What do you need today?" search field - a shopping field over the
answer to "who do I tell about this". The page has its own hero ("We're here"),
its own eyebrow (the opening hours), its own loud action (WhatsApp) and, as of
this sweep, its own back button, which goes to the order the customer came from
when they came from one. Every other screen shaped like that is already on the
list: `/cart`, `/checkout`, `/errand`, `/orders/`, `/vendor/`, `/category/`,
`/notifications`, `/payment`.

Screenshot: `reports/finish-d/support-360.png` (the header is `md:hidden`, so
320/360/390/430 all carry it).

Not urgent and not blocking: the screen reads correctly either way, because the
back button and the bottom nav are both there. `/profile` and
`/profile/addresses` are deliberately NOT asked for - `/profile` is a nav tab
like `/wallet`, and `/profile/addresses` is where the header's own location
pill goes, which is a smaller oddity and is recorded in `05-FINDINGS.md`
instead.

**Supervisor:** done on `main`. `/support` is on the list.

**Supervisor, on the sidebar request above:** done on `main`, all three - Support in the secondary group, "Send a runner" as the errand row, and the delivery block is a link to `/profile/addresses` like the mobile pill it mirrors.

## 2026-09-14 - Finishing sweep, Lot C - `packages/ui/src/cn.ts`: `cn` throws away half the type scale, and every md Button's text colour

**What:** teach tailwind-merge the app's font-size tokens.

```ts
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display-xl',
            'display-xl-lg',
            'display-lg',
            'display-lg-lg',
            'display-md',
            'display-sm',
            'body',
            'body-sm',
            'caption',
            'nav',
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

(The other three apps' own tokens belong in the same list - the Ọsọ scale in
`apps/runner-pwa`, whatever admin and vendor add - since one `cn` serves all
four.)

**Why:** tailwind-merge decides what a `text-*` class means by looking the
value up. `xs`, `sm`, `base`, `lg`, `2xl` are font sizes it knows; anything
else it has never heard of falls through to the `text-color` group, which
accepts any value. So `text-body`, `text-body-sm`, `text-display-md`,
`text-caption` - the entire scale `01-DESIGN.md` and `04-GUIDELINES.md` require
us to use - are read as **colours**, put in the same group as `text-white` and
`text-ink`, and whichever appears last wins. The other one is deleted from the
class string before it reaches the DOM.

Measured, in `packages/ui` with the installed version:

```
twMerge('bg-ink text-white h-12 px-5 text-[15px] rounded-xl')
  -> bg-ink text-white h-12 px-5 text-[15px] rounded-xl      (both kept)
twMerge('bg-ink text-white h-12 px-5 text-body  rounded-xl')
  -> bg-ink        h-12 px-5 text-body rounded-xl            (text-white GONE)
twMerge('text-body-sm inline-flex h-10 ... bg-ink text-white')
  ->             inline-flex h-10 ... bg-ink text-white      (text-body-sm GONE)
```

Two things follow, and the first is this afternoon's regression:

**1. Every `<Button>` at the default size renders without its variant's text
colour.** `sizeClass.md` was `text-[15px]` until Lot A's request was applied on
`main` today; `text-[15px]` is an arbitrary value, which tailwind-merge parses
as a length and files as a font size, so `text-white` survived. As `text-body`
it does not. `variant="dark"` is now ink on ink - **a black slab where the word
"Call" should be, on the button that phones the rider carrying your food**
(`reports/finish-c/requests/call-button-invisible-768.png`; it is the same at
every width, and the probe reads `color: rgb(26,29,38)` against
`background-color: rgb(26,29,38)`). `variant="primary"` is ink on orange -
"Add an address" on `/profile/addresses`, Lot D's screen
(`requests/add-an-address-ink-on-orange-390.png`). `secondary` the same.
`outline` and `ghost` lose a colour that happens to match what they inherit,
which is why nobody saw those.

**2. Every chip in the app is rendering at 16px instead of 13px.** The chip
strings put `text-body-sm` first and a colour second, so the size is what gets
dropped. Measured in the browser at 390: the orders tabs and the wallet filters
compute `font-size: 16px`, and their live `className` has no `text-body-sm` in
it. The same shape is in `search/page.tsx`, `market-strip.tsx`,
`vendor/[id]/_components/section-tabs.tsx`, `address-form.tsx`,
`cart-view.tsx`, `product-card.tsx`, `item-result.tsx`, `payment-picker.tsx`,
`bottom-nav.tsx` (`text-nav`), `ui/input.tsx` and both order drawers - roughly
thirty `cn()` calls that pair a size token with a colour token. A plain
`className="text-body-sm …"` string is untouched, because it never goes through
`cn`; that is why the app looks mostly right and only the merged ones drift.

**Expect the fix to change how things look, in the right direction:** every
chip shrinks 16px -> 13px, the buttons get their white text back. That is four
lots' screens moving at once, which is why it is here and not in my branch.

**Meanwhile:** the Call button on `orders/[id]/page.tsx` carries
`className="w-full text-white"` - a class on my own element, per
`04-GUIDELINES.md` - which wins as the last `text-*` and survives the fix
unchanged. It is commented with a pointer here. Nothing else in my lot is
mis-coloured; my chips are the wrong size like everyone else's and I have left
them alone rather than paper over a shared bug on two screens.

**Supervisor:**

## 2026-09-14 - Finishing sweep, Lot C - `lib/format.ts`: the thin space is breakable

**What:** in `formatNaira`, `\u2009` (THIN SPACE) -> `\u202F` (NARROW NO-BREAK
SPACE).

**Why:** the space that now clears the naira sign off the first digit is a
breaking one, so in any narrow column the line can break between the sign and
the money. Measured at 320 on `/wallet`, in the 82px "Spent this month"
column: the sign sits alone on one line with "22,933" under it, and the row
of three figures reads as a typo.
Screenshot: `reports/finish-c/requests/thin-space-breaks-320.png`.

U+202F is the same width, is what a no-break thin space is for, and Sora,
Manrope and the system fallbacks all render it as blank (it is a space
character; a font without the glyph shows nothing, not a box - and the frame
above is the same string with U+2009, which proves the app renders it
invisibly already).

Not fixed here for the reason Lot A gave for the thin space itself: every price
on every screen goes through this function.

**Meanwhile:** the three wallet figures carry `whitespace-nowrap`, a class on
my own element, which holds them together whatever the character is.

**Supervisor:** done on `main` before this was read — `formatNaira` uses U+202F,
and Lot D hit the same break in the profile's referral pitch. The class stays as
belt and braces on the narrowest column in the app.

**Supervisor, on the `cn` request above:** done on `main`, exactly as written, in `packages/ui/src/cn.ts`. It is a regression of mine from the day the type scale was named, and it explains a class of faults every lot saw and could not place; the chips and the Call button are right without any local `text-white` now, though yours is harmless and stays. `drawer.tsx`'s own title and description are on the scale in the same commit.
