# Ọsọ — the runner design system

`Ọsọ` (ọ-SAW) is Igbo for _speed, a race_. It is the design language for `apps/runner-pwa`, and it is deliberately not Ahịa, the vendor language. Read this before writing a single component.

---

## 1. Who is on the other side of the screen

A dispatch rider in Umunnachi. On an okada, or standing beside it. **One hand** — the other is holding a helmet, a bag, or the bike. Direct Anambra sun on the screen for most of the working day, and unlit roads in the evening. A cheap Android phone with a cracked screen protector, on 3G that drops in patches. Gloves, sometimes. Rain, sometimes.

They need four answers, in this order:

1. **Am I online?**
2. **Is there a job?**
3. **What do I do next, right now?**
4. **How much have I made today?**

Everything else on the screen is in the way. This is the whole design brief; every rule below follows from it.

**The consequence you must internalise:** this is not a dashboard. The vendor app is a shop-keeper's back office, taken at a desk, with charts and tables. The runner app is an **instrument cluster** — glanceable, one-thumbed, and loud about exactly one thing at a time. If a screen you build could be screenshotted and mistaken for the vendor app, it is wrong.

---

## 2. The one-loud-thing rule

The single most important discipline in Ọsọ:

> **One element on any screen is loud. Everything else is quiet.**

On Today, the loud thing is the **online control**. During a job, the loud thing is the **next action button**. On an offer, the loud thing is the **countdown**. Never two. A screen where the stat cards, the button and the nav all shout is a screen a rider cannot parse at 40km/h in sunlight.

Quiet does not mean grey mush — it means correct contrast, no fill, no accent colour.

---

## 3. Type

**Barlow** and **Barlow Condensed**, `next/font/google`, `subsets: ['latin', 'latin-ext']`, `display: 'swap'`.

`latin-ext` is not optional. The Naira sign (U+20A6) lives in Google's `latin-ext` range and not in `latin`, which stops at U+00FF — load `latin` alone and the browser substitutes ₦ from a fallback face on every money figure in an app that is nothing but money figures.

One family in two widths. This is a deliberate performance choice: a rider on 3G pays for every font file, and two widths of one family give the whole range we need.

Barlow is a low-contrast grotesk drawn with a transport-signage feel — it reads at a glance and at an angle, which is the entire job here. It is also nothing like the vendor's Plus Jakarta Sans, which keeps the two apps visibly separate.

| Role                           | Face                 | Size / weight                          | Notes                                                 |
| ------------------------------ | -------------------- | -------------------------------------- | ----------------------------------------------------- |
| Status line ("You are online") | Barlow Condensed 700 | 30–34px, `tracking-tight`              | The only display-scale type in the app                |
| Money & big numerals           | Barlow Condensed 700 | 28–40px, `tabular-nums`                | Always tabular; digits must not jitter as they update |
| Card value                     | Barlow Condensed 600 | 22–26px, `tabular-nums`                |                                                       |
| Section label                  | Barlow 600           | 11px, `uppercase`, `tracking-[0.09em]` | Quiet, never accent-coloured                          |
| Body                           | Barlow 400/500       | 15–16px, `leading-relaxed`             | 16px minimum on any input — iOS zooms below that      |
| Meta / timestamps              | Barlow 400           | 13px                                   | `--ink-3`                                             |
| Button label                   | Barlow 600           | 17px                                   | Big; this is a gloved thumb                           |

Never use a font size below 13px for anything a rider reads as text. Sunlight and motion make smaller type useless. The one exception is the footer nav label at 12px (§7), which is never read on its own — it sits under an icon that already carries the meaning.

---

## 4. Colour

Two complete themes. Both must be high contrast — daylight legibility needs it as much as night riding does. Light is the default because direct sun favours a bright screen.

Define every token on bare `:root`, redefine under `@media (prefers-color-scheme: dark)` guarded as `:root:not([data-theme="light"])`, and again under `:root[data-theme="dark"]`. Never define a colour only inside a media query.

### Light (default)

| Token          | Value     | Role                                 |
| -------------- | --------- | ------------------------------------ |
| `--road`       | `#F2F3F5` | Page ground — cool concrete          |
| `--panel`      | `#FFFFFF` | Card surface                         |
| `--panel-2`    | `#E9EBEF` | Recessed fill, skeletons, track      |
| `--ink`        | `#10141B` | Primary text                         |
| `--ink-2`      | `#4A525F` | Secondary text                       |
| `--ink-3`      | `#7C8695` | Meta, disabled                       |
| `--edge`       | `#DDE1E7` | Hairline                             |
| `--signal`     | `#F0A500` | **Online / go / the one loud thing** |
| `--signal-ink` | `#3A2800` | Text on `--signal`                   |
| `--go`         | `#12805C` | Delivered, paid, success             |
| `--stop`       | `#C1352B` | Decline, cancel, danger              |

### Dark

| Token          | Value     |
| -------------- | --------- |
| `--road`       | `#0D1117` |
| `--panel`      | `#161B22` |
| `--panel-2`    | `#1F262F` |
| `--ink`        | `#E8ECF1` |
| `--ink-2`      | `#A8B2C0` |
| `--ink-3`      | `#6E7A8A` |
| `--edge`       | `#262E38` |
| `--signal`     | `#FFB627` |
| `--signal-ink` | `#241900` |
| `--go`         | `#2FBF8F` |
| `--stop`       | `#F2685C` |

**`--signal` is rationed.** It marks the online state, the primary action, and the active nav tab. It is never a decorative accent, never a card border, never a heading colour. If you find yourself reaching for amber a fourth time on one screen, something else is wrong.

`--go` and `--stop` are semantic only. They never stand in for the accent.

Body must set `background: var(--road)` explicitly — a transparent body borrows the host's ground.

---

## 5. Shape and depth

| Token         | Value                                |
| ------------- | ------------------------------------ |
| `--r-card`    | `18px`                               |
| `--r-control` | `12px`                               |
| `--r-pill`    | `999px`                              |
| `--r-nav`     | `22px` (footer nav top corners only) |

**A card is a hairline first and a shadow second.** `--ring-card` (`inset 0 0 0 1px var(--edge)`) is what makes it a sharp object; `--shadow-card` only lifts it a millimetre:
`--shadow-card: 0 1px 2px rgb(15 21 29 / 0.04), 0 1px 3px rgb(15 21 29 / 0.06)`

Both live in tokens, so no component asks which theme it is in. Radius is **16px**, padding **16px**.

**This took three passes to get right, and the middle one is the instructive failure.** v1 was flat and barely-shadowed — it read as unfinished, and the owner called it cheap. v2 answered with weight: no border, a big diffuse `0 12px 32px -14px` shadow, 20px radius, a deep navy hero, a tinted medallion on every list row. The owner called _that_ heavy, and was right — it was a different failure, not a fix.

The resolution is what the owner's own reference (`errand app/Errand-app-UI-UX-design (6).html`) had been doing the whole time: an off-white `#f7f9fb` ground, white cards with a crisp `1px` border **and** a tight shadow, 16px radius, 20px padding. Crisp and light. A big soft shadow with no border reads as a smudge; a hairline with a tight shadow reads as a sharp object. Neither "flat" nor "heavy" was the axis — **definition** was.

**The hero card is amber, not navy.** v2 floated amber arcs over a deep navy surface; the two mixed to a muddy brown and it became the single heaviest thing in the app. It is now the signal amber itself with dark ink on top — _brighter_ than the page rather than darker, which is what "one premium object" should have meant, and legible in direct sun. No decorative arcs. One per screen.

**Lists are stacks of cards.** A trip, a transaction, a payout is its own card: an optional 40px tinted **medallion** (a lucide icon on a wash — never an emoji, which is a different glyph on every phone and cannot be tinted to its meaning), the title, one sub-line, the figure on the right in its semantic colour, and a status pill under it.

**The medallion is optional, and that matters.** Use it where the icon actually _varies_ — a wallet ledger, where earning, tip, payout and refund each get their own tile and colour. Drop it where every row would carry the same glyph: a list of delivered trips with an identical green banknote on all twelve rows is weight carrying no information, which is precisely what made the trips page feel heavy. Same rule for a stat list: two rows labelled "This week" and "This month" do not need two identical calendar tiles. The first cut used hairline-separated rows inside one card, on the principle that "not everything is a card". That principle is true in general and wrong for this product: a rider scanning for Tuesday's ₦2,800 reads a stack of tiles far faster than a table, and it is what every money app they already use does. Gap between cards is 10px.

**Two figures that belong together share one card as inset tiles**, not two cards side by side — recessed `--panel-2` wells with a small medallion, the label, and the value. That is the one sanctioned way to put two figures on one row on a phone (§6), and it is how the "Today" and "Earnings" panels are built.

---

## 6. Layout

- **This is a phone app and only a phone app.** There is no desktop layout to design; the `448px` cap on the column exists solely so it does not sprawl if someone opens it on a laptop. Design and review at **320 / 360 / 390 / 430** — 320 is the floor, and it is a real phone a rider carries.
- The gutter is published as `--gutter` (14px below 360, 16px above) and any full-bleed row — a scrolling chip strip, a sticky day header — must cancel exactly that with the `bleed-x` utility. Hardcoding `-mx-4` against a 14px gutter is a 2px horizontal scrollbar on the smallest phones, which is how this was found.
- Vertical rhythm between sections: `20px`. Inside a card: `16px`.
- Bottom padding on every scrollable page: `calc(84px + env(safe-area-inset-bottom))` so the footer nav never covers the last row.

### The small-screen rule — not negotiable

> **Below `sm` (640px) every card is full width, one per row.**

Write `grid grid-cols-1 gap-3 sm:grid-cols-2` and nothing else. Two stat cards side by side on a 360px phone produces 150px-wide cards with truncated numbers, which is exactly what we are avoiding. If a pair of cards genuinely belongs together on a phone, make it **one** card with two rows inside it.

Test at **320px** first, not 390. 320 is the floor and it is where a layout breaks; if it holds there it holds everywhere.

---

## 7. Footer navigation

**Yes, this app has a footer nav, and here is why.** A rider operates one-handed with the phone low; the top of a 6.5" screen is out of thumb reach without regripping, which you cannot do holding a helmet. There are exactly four top-level destinations — the sweet spot for a tab bar. The core loop is fast switching between the current job and earnings. And every rider already uses Bolt or inDrive, which put navigation exactly here, so it costs nothing to learn.

**Four tabs. No more.**

| Tab     | Route      | Icon (lucide-react) |
| ------- | ---------- | ------------------- |
| Today   | `/`        | `Zap`               |
| Trips   | `/trips`   | `Route`             |
| Wallet  | `/wallet`  | `Wallet`            |
| Account | `/account` | `CircleUser`        |

Specification:

- Fixed to the bottom. `height: 68px` plus `padding-bottom: env(safe-area-inset-bottom)`.
- Background `--panel`. **Rounded top-left and top-right corners at `--r-nav` (22px)** — the corners are rounded, there is no top border. Separation from content comes from `box-shadow: 0 -2px 16px -8px rgb(16 20 27 / 0.18)`.
- Icons from **lucide-react** at 24px, `strokeWidth={2}` (2.4 when active). Real SVG components — never an emoji, never an icon font, never a PNG.
- Active tab: a `--signal-wash` pill (52×32, fully rounded) sits behind the icon, the icon takes a heavier stroke and a light `--signal` fill, and the label goes `--signal`. The pill is read as a _shape_, which is what survives sunlight; the colour is the confirmation. Icons are 24px. (The first cut used a 3px bar on the tab's top edge — too quiet to register at a glance.)
- Inactive: `--ink-3`, and the label stays visible (icon-only nav is a guessing game).
- Label: Barlow 600, 12px (it shipped at 12 and reads better in sun than the 11 first written here).
- Each tab is a full-height tap target, minimum 56px wide. Never rely on the icon alone as the hit area.
- The nav hides entirely on the offer takeover and during an active delivery step that needs the full screen. It never hides on Today, Trips, Wallet or Account.

---

## 7b. The header

There is a header, and the first cut's decision to omit one ("every pixel of chrome is a pixel not spent on the instrument") was wrong. A page that opens straight into a title reads as a form, not a product. 56px, sticky, blurred `--road`: an amber brand tile (the one place the signal colour is allowed to be decorative — it is the mark) with the _Errand / RUNNER_ wordmark in Barlow Condensed, and the rider's initials in a 44px circle on the right, which is the shortcut to Account. Both links keep 48px hit areas regardless of their visual size.

## 8. Touch targets and the primary action

- Minimum tap target **48×48px**, including icon buttons and filter chips. The only thing exempt is a link inside a sentence, which cannot be 48px tall without breaking the paragraph — so avoid putting an important action in running text at all.
- The **primary action button** is full width, **56px tall**, `--r-control`, Barlow 600 at 17px. It sits at the bottom of the content, above the nav, and there is never more than one on screen.
- Destructive actions are never adjacent to the primary action. Put Decline on its own row above Accept, or as a ghost button with clear separation — a mis-tap here costs a rider a job or a delivery.

---

## 9. The three screens that matter

Everything else is supporting cast.

### Today (`/`)

A time-of-day greeting with the rider's first name and the market day, then the **status card** — the loud element, and a composed card rather than a lone button: a quiet _Status_ label; the state at display scale in `--go-ink` (_Online_, with the slow pulsing dot) or `--ink` (_Offline_, hollow dot); a power medallion; the control (`--signal` "Go online" when off, outline "Go offline" when on); and a footer row with the rider's village and how long they have been on — _Ozzuh · Online 2h 14m_. That footer is what turns a toggle into an instrument.

Under it, one **Today** card: earned and trips as two inset tiles, and the rating as a hairline row with an amber star medallion. Two cards on the screen, not four. If a job is live, the active delivery card takes over below the status card.

### Offer takeover

A full-screen sheet that interrupts. It cannot be dismissed by tapping outside — a job is money and must be answered deliberately.

- A **countdown ring** drains over the offer's real TTL (`dispatch.offer_ttl_seconds`, currently 20). This is the loud element.
- Pickup stall → dropoff village, distance, and the fee the rider earns, in Barlow Condensed at display size.
- **Decline** (ghost, `--stop` text) on its own row; **Accept** (solid `--signal`, 56px, full width) below it.
- When the timer reaches zero the sheet closes itself and says so — never leave a rider tapping a dead button.

### Active delivery

A step machine. One card, one action, one step at a time. The button label _is_ the instruction:

`Ride to the stall` → `I've arrived` → `Confirm pickup` (code entry) → `Ride to the customer` → `I've arrived` → `Confirm delivery` (OTP + photo)

Never show step 4 while the rider is on step 2. Show where they are going, the customer's name and phone (tap to call), and nothing else.

---

## 10. Motion

Restrained, and every piece of it earns its place:

- The countdown ring draining — it carries real information.
- The online pulse — confirms a live connection.
- A staggered 40ms fade-up on Today's cards at first paint.
- Step transitions in the delivery machine: a 150ms slide, so the rider sees that something advanced.

That is the whole budget. No parallax, no scroll-triggered reveals, no decorative motion. Everything sits behind `@media (prefers-reduced-motion: reduce)`.

---

## 11. Components and behaviour

- **Modals are drawers.** Every modal, sheet and confirmation on this app uses the drawer pattern, sliding from the bottom, thumb-reachable. No centred dialogs anywhere.
- **Destructive confirmations** use our own drawer with an explicit named action ("Yes, cancel this delivery"), never `window.confirm`.
- **Toasts**: `react-hot-toast`, bottom position, above the nav.
- **Skeletons** on every route, matching that page's real layout — the same block sizes and gaps, so nothing shifts when data lands. Never a spinner.
- **Empty states** are designed, not an afterthought: an icon, one line of what it means, one line of what to do.
- **Inputs**: 16px font minimum, 52px tall, `--r-control`. The viewport stays user-scalable — never set `maximum-scale` or `user-scalable=no`.

---

## 12. Performance, because 3G is the target

- One font family, two widths, latin subset only.
- `lucide-react` icons imported individually — never `import * as Icons`.
- No chart library on Today. If a sparkline is needed, hand-draw the SVG.
- Every image through `next/image` with explicit dimensions.
- Server components by default; `'use client'` only where there is genuine interactivity.
- The service worker (see `03-CONTRACT.md`) caches build assets and an offline screen, never authenticated data.

---

## 13. What "modern and clean" must not become

We are not shipping the default AI look. Specifically banned:

- Purple or blue-to-violet gradients of any kind.
- Inter, Roboto, or a bare system font stack.
- Emoji as iconography, anywhere, including empty states.
- A card with a coloured left rail.
- Uniform `rounded-lg` plus one drop shadow stamped on every element, which flattens all hierarchy.
- Glassmorphism / heavy backdrop blur — it costs GPU on cheap phones and hurts sunlight contrast.
- Centre-aligned body text.

Ọsọ is: cool concrete ground, white instrument panels, one high-vis amber that means _go_, condensed numerals, and generous thumb-sized targets. Confident and plain, like good road signage.
