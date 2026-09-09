# Chinelo — Ọsọ design system, app shell, PWA

Branch `runner/chinelo` · three commits · quality gate green · dev server stopped.

| | |
| --- | --- |
| `c4ed228` | Tailwind 3.4 → v4.3.3, and the Ọsọ token system |
| `7999f38` | Shell, footer nav, and the first kit exports |
| `a0313e7` | ConfirmDrawer, `runnerAction`, `RAISE_MESSAGES`, PWA, `/kit` |

---

## What is built

### 1. Tailwind v4

`tailwind.config.ts` deleted, theme moved into `@theme` inside `globals.css`,
`postcss.config.js` swapped to `@tailwindcss/postcss`, `autoprefixer` dropped —
matching `apps/vendor-pwa` exactly. Verified building before anything was stacked
on it.

`globals.css` is now the only place a colour, radius, shadow or type size is
written down. Everything else reaches them through a token or a utility.

### 2. Tokens and type

All of §3–§5, in the three-block pattern the spec asks for: bare `:root` for
light, `@media (prefers-color-scheme: dark)` guarded as
`:root:not([data-theme="light"])`, and `:root[data-theme="dark"]`. No colour is
defined in only one block.

Two decisions worth flagging:

- **Theme switching is by attribute, not class.** next-themes writes
  `data-theme` on `<html>`, which is exactly the hook §4 specifies. It also means
  the page is already correct before next-themes' script runs, and *stays*
  correct if its JavaScript never arrives — which on 3G is a real state.
- **The light/dark card treatment lives in the token.** `--shadow-card` is a
  two-layer drop shadow in light and an `inset 0 0 0 1px var(--edge)` ring in
  dark, so §5's "shadows do nothing in dark, use a hairline" is handled once and
  no component ever asks which theme it is in.

Barlow and Barlow Condensed via `next/font/google`, latin subset, only the four
and two weights the scale names. Verified loading in the browser, not assumed.

### 3. Shell and footer nav

Root layout, `(runner)` layout (520px column, 16px gutters, `pb-nav`), theme
provider, toaster mounted clear of the nav, service-worker registration.

The footer nav is built to §7 to the pixel, and `scripts/qa/oso-check.mjs`
asserts every number rather than trusting a screenshot: 64px tall, 22px top
corners, **no top border**, shadow separation, four tabs at 90px each, 11px/600
labels always visible, a 28×3 amber indicator on the top edge of the active tab
and no other.

It hides itself on `/offer` and `/delivery` via a prefix list it owns, so
**@Ekene's takeover routes get that behaviour for free** — no prop to pass, no
layout to opt out of.

### 4. The kit

Every export in `03-CONTRACT.md` §6 is on the branch and was announced in
`06-LOG.md` as it landed. `Card`/`PageHeader`/`StatCard`/`PrimaryAction` shipped
first, in the priority order I was given, so nobody was blocked waiting for the
whole thing.

`StatCard`'s full-width rule is **enforced in the component**, not documented on
it: the guard classes are applied after `className` and carry `!`, so a card
dropped into someone's `grid-cols-2` still takes a whole row below `sm`. The
`/kit` page demonstrates exactly that misuse case, and the QA script asserts it.

### 5. PWA

`sw.js` copies the vendor worker's strategy exactly, including the comment
explaining why it caches nothing authenticated. Manifest, and icons at 192/512
in both `any` and `maskable` — generated from the tokens by a small zlib PNG
writer, so there is no binary dependency and no way for the icon to drift from
the palette. The script is in this report's appendix.

### 6. `/kit`

Every export with real props, `notFound()` in production. It is how the whole
design system can be reviewed in one pass and how the other four learn the kit
without reading source.

---

## Verified, not assumed

Everything below was measured on a running app, not reasoned about.

**Routes** `/kit`, `/`, `/trips`, `/offline`, `/login`, `/unauthorized` at
**360, 390 and 1440**, in **light and dark** — 36 combinations. No horizontal
scroll anywhere, no console errors, no page errors, no 5xx.

**Geometry** (`node scripts/qa/oso-check.mjs`, both themes — 44 assertions, all
passing):

- nav 64px, 22px corners, no top border, shadow separation, four full-height
  tabs ≥ 56px wide, 11px/600 labels, 28×3 indicator on the active tab's top edge
- page bottom padding ≥ 84px, so the last row clears the nav
- every `StatCard` full width at 360, **including forced into `grid-cols-2`**
- every `PrimaryAction` ≥ 64px
- **every tap target ≥ 48px tall**, across the whole kit
- the only type under 13px is the 11px section/nav label the spec itself
  specifies; nothing else is below 13px
- every input ≥ 16px and ≥ 52px tall
- card radius 18px; light has no border and a real drop shadow, dark has the
  inset hairline; `body` background is `--road` in both

**Service worker** (production build, `next start`, network cut with Playwright):
`/sw.js` serves as `application/javascript`, `/offline` serves our screen,
the worker registers and activates, it precaches `/offline`, and **a navigation
with the network cut renders the offline screen**. Screenshot taken.

---

## What the supervisor must check

**1 — R-1 is still open, and the service-worker verification above is partial
because of it.** The two middleware edits (`sw.js` out of the `matcher`,
`/offline` in `publicPaths`) have not been applied. My worktree has no
`.env.local`, so `updateSession` skips auth entirely and every route serves
directly. That means my end-to-end test proved *the worker, the precache and the
offline fallback are correct* — but it did **not** exercise the middleware,
which is the exact thing R-1 is about. On a checkout with Supabase env present
and R-1 unapplied, `/sw.js` will 307 to `/login` and registration will fail
silently. **Please apply R-1 and re-run `node .qa/sw-check.mjs` (or the steps in
it) against a configured build before signing this off.**

**2 — Prettier flags two files I did not touch.**
`apps/runner-pwa/src/middleware.ts` and `apps/runner-pwa/src/app/logout/route.ts`
fail `--check` on `main` as well as here; I left them alone per §6 of the house
rules. `middleware.ts` is being edited for R-1 anyway, so formatting it then
costs nothing.

**3 — Files I created that belong to other people.**
`(runner)/page.tsx`, `trips/page.tsx`, `wallet/page.tsx` and `account/page.tsx`
are placeholders that exist only because `typedRoutes` cannot type a nav link to
a route with no file. Each says PLACEHOLDER and names its owner. On a merge
conflict, take theirs without reading mine.

**4 — I edited two files outside my listed ownership.** Both are shell-level and
neither is frozen, but flagging them so they are not a surprise:
`apps/runner-pwa/next.config.js` (the `optimizePackageImports` fix below, plus
`devIndicators: false` because the dev badge sits exactly on top of the Today
tab and made every footer-nav screenshot unreviewable), and
`src/app/login/**` + `src/app/unauthorized/page.tsx`, which had to be restyled —
they were built on `@errand/ui` and v3 preset classes (`brand-orange`,
`text-gray-900`, `font-display`) that stopped resolving the moment the preset
was deleted. Leaving them would have shipped two unstyled pages.

**5 — A 53 kB per-route win worth taking to the other apps.**
`import { Slot } from 'radix-ui'` and `import { X } from 'lucide-react'` are
barrel imports; without `optimizePackageImports` each pulls the whole index into
that route. `/unauthorized` was **54.3 kB** and is now **802 B**. `vendor-pwa`
and `admin-web` import the same way and have no such config — probably the same
weight on every route, for one line. Written up in `08-FINDINGS.md`.

---

## Decisions I made, and why

**`runnerAction` writes no audit row.** Every mutation on this app goes through a
`runner_*` RPC and those audit themselves (§4 of the house rules). A wrapper
writing a second row would double-count every action. If a future action needs
auditing and is not an RPC, what it actually needs is an RPC.

**Unknown raise codes are humanised, not leaked.** `RAISE_MESSAGES` is my file,
so in principle everyone has to file a request to add copy. The fallback means
they do not have to *wait*: a code with no line yet renders as "Offer expired."
rather than a Postgres string or a blank. @Obiora can ship an RPC ahead of my
copy and nothing breaks.

**Empty, error and offline copy is left-aligned.** §13 bans centre-aligned body
text. I had built these centred out of habit, caught it on review, and changed
them. Three ragged lines on a 360px screen really are harder to scan than three
with a straight left edge, and left-aligned reads more like the road signage the
spec is asking for.

**There is no `Dialog` in this app.** Not "we prefer drawers" — the primitive is
simply absent, so nobody can reach for one. Same reasoning behind there being no
button size under 48px.

**No `sm` variant on `Button`.** §8 says 48px minimum with no exceptions
including icon buttons, so what varies between sizes is padding and label, never
the hit area. A "small" button would be a loaded gun in a shared kit.

## What I deliberately did not do

- **No `Dialog`, no `Tooltip`, no `Select`, no `Table`.** The kit ships the
  primitives the contract names and nothing speculative. Anyone who needs one
  should ask rather than have me guess the API.
- **No countdown ring component.** §10 gives it a keyframe (`animate-drain`,
  driven by `--ttl` and `--ring-length`) and §9 says it is the loud element of
  the offer takeover, which is @Ekene's screen. The motion is in `globals.css`
  ready for him; the component is his to shape around the real TTL.
- **No location-ping hook.** Contract §1 specifies the cadence; it belongs with
  the Today screen that owns the online state.
- **No `loading.tsx` files.** The skeleton *parts* are shipped and
  `PageSkeleton` composes a default, but §11 wants each route's skeleton to match
  that route's real layout block for block — which only the route's owner knows.

## For anyone building on this

```tsx
import { Card, Rows, Row, Well, SectionLabel } from '@/components/oso/surface';
import { PageHeader } from '@/components/oso/page-header';
import { StatCard, StatGrid } from '@/components/oso/stat-card';
import { PrimaryAction } from '@/components/oso/primary-action';
import { StatusPill } from '@/components/oso/status-pill';
import { Money, RelativeTime, PhoneLink, Figure } from '@/components/oso/display';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { EmptyState, ErrorState, ListSkeleton /* … */ } from '@/components/oso/states';
import { toast } from '@/components/oso/toast';
```

Four things that will save you an hour:

1. Signed-in pages go under `src/app/(runner)/`. A page outside it gets no
   column, no nav and no bottom padding.
2. Stat cards go in `<StatGrid>`; the one-per-row rule is then handled.
3. Every modal is `@/components/ui/drawer`. The toaster is already mounted in
   the root layout — do not mount a second one.
4. Run `node scripts/qa/oso-check.mjs --base http://localhost:<your port>`
   against your dev server before you call a screen done. It measures what a
   screenshot cannot.

## Appendix — regenerating the icons

```
node apps/runner-pwa/scripts/make-icons.mjs
```

The icons are generated from the tokens rather than drawn, so changing `--signal`
means changing one value and re-running — the icon cannot drift away from the
palette. `make-icons.mjs` is dependency-free (Node's own `zlib`): a CRC32 +
`deflateSync` PNG writer, a signed-distance rounded rectangle for the
antialiased plate, and a point-in-polygon test for the bolt, supersampled 3×.
Re-running it on the committed tokens reproduces the committed PNGs byte for
byte, which is the check that it still works.

It writes `icon-192`, `icon-512`, `maskable-192`, `maskable-512` and
`apple-touch-icon`: a rounded amber plate with a 6% inset for `any`, and a
full-bleed plate with the glyph at 42% for `maskable`, so it survives Android
cropping it to a circle.

The mark is a bolt — the same glyph as the Today tab, because the icon a rider
taps on their home screen should be the one they already read as "am I online".
