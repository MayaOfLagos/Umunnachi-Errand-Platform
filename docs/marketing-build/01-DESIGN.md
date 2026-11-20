# Marketing build — design

One system, inherited from the customer rebuild (`docs/customer-build/01-DESIGN.md`),
not reinvented. Anything not decided here is decided by the first screen that
needs it and then written back here. Read the customer DESIGN doc first — what
follows is only what marketing adds or changes.

## Direction

The customer app is a tool you use at noon in the sun. The marketing site is
the same sun, ten minutes earlier: cream ground, ink type, one orange action
per screen, generous space. A visitor who taps "Order" should feel they never
left the product. The Diaspora route is the one place allowed a second voice —
the deep purple the customer app already reserves for Diaspora (`diaspora.from
#6D28D9 → via #4F46E5 → to #0891B2`), used for the payer/recipient split and
nowhere else.

Not everything is a card. A section is a heading and its content. A card is
something you can tap.

## Type

Same two faces, same loading, same gate as the customer app.

| Role    | Face        | Weights       | Where                                                |
| ------- | ----------- | ------------- | ---------------------------------------------------- |
| Display | **Sora**    | 600, 700      | Wordmark, page titles, section titles, prices, stats |
| Body    | **Manrope** | 400, 500, 600 | Everything else                                      |

`next/font/google` in the root layout, `subsets: ['latin', 'latin-ext']`,
`--font-display` / `--font-body`, wired into `tailwind.config.ts` as
`font-display` / `font-body`. The current marketing `globals.css` names Poppins
and loads nothing — that line goes, the way it went in the customer app.

**Gate before anything else ships:** render `Afọ · Nkwọ · Ọsọ · ₦12,400` in
both faces and look at it. Fallbacks Outfit (display) / Figtree (body), verified
the same way before use, never assumed.

Scale (mobile / desktop) — identical to customer:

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

Customer tokens, used with the same discipline. One addition.

| Token         | Value                                 | Role                                          |
| ------------- | ------------------------------------- | --------------------------------------------- |
| `cream`       | `#FDFCF7`                             | Page ground                                   |
| `cream-100`   | `#FBF9F1`                             | Recessed panels, input wells                  |
| `white`       |                                       | Cards, header                                 |
| `ink`         | `#1A1D26`                             | Primary text                                  |
| `ink-muted`   | `#6B7280`                             | Secondary text                                |
| `ink-faint`   | `#9CA3AF`                             | Meta, placeholders                            |
| `ink/5`       |                                       | Hairlines                                     |
| `orange-500`  | `#FF7A00`                             | The primary action. Live state. Nothing else. |
| `orange-50`   | `#FFF6EC`                             | Active tint                                   |
| `emerald-500` | `#0E7A48`                             | Success, "open", WhatsApp actions             |
| `diaspora`    | `from #6D28D9 via #4F46E5 to #0891B2` | Diaspora split + route accents only           |

WhatsApp apply/call actions are emerald, following the support pages (customer
`/support`: "ONE LOUD THING: WhatsApp … emerald there for the same reason it is
emerald here"). The order action is orange. A screen never has both competing —
home's loud thing is Order; stalls/riders routes' loud thing is WhatsApp apply.

## Space and shape

Same as customer: 20px gutter mobile (`px-5`), 32px from `md`; section gap
28px; `rounded-2xl` cards, `rounded-xl2` (20px) primary blocks, `rounded-full`
pills; hairline `border border-ink/5`; `shadow-soft` on inputs/stuck header,
`shadow-float` only on things that float. Tap targets 44px minimum.

## Routes

Five public routes, no login, all `force-dynamic` (every number is a setting;
a cached page is a stale price):

| Route        | Loud thing                  | Source of truth                                                                                                                                                   |
| ------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/` home     | Order action (orange)       | hero + 3-step how-it-works + villages/markets + hours + support                                                                                                   |
| `/diaspora`  | Start an order (orange)     | payer/recipient split, OTP handoff, WhatsApp receipt; gated on `features.diaspora_mode` — off draws the section absent, not an apology page                       |
| `/stalls`    | Apply on WhatsApp (emerald) | ₦0 activation from `pricing.vendor_activation_fee_kobo`; commission only as `vendor_terms()` answers; same-day payouts; gated line items on `features.*_category` |
| `/riders`    | Apply on WhatsApp (emerald) | 100% tips, signup requirements, call ops                                                                                                                          |
| `/referrals` | Share on WhatsApp (emerald) | rewards + qualifying order from `referral.*`; gated on `referral.enabled` where the setting exists                                                                |

Header: wordmark + Umunnachi pill + nav (Stalls, Riders, Diaspora) + order
action. Footer: wordmark, support hours, call + WhatsApp (each hides when its
setting is missing), support email when set. No `errand.ng` anywhere until
`set-domain.mjs` has run — the order action points at the customer app origin,
never a hard-coded domain.

## Data rules (the contract in one paragraph)

`admin_settings_public` for brand, pricing bands, referral rewards, hours,
support contacts, feature flags; `vendor_terms()` for activation fee +
commission visibility. A missing setting hides its action rather than rendering
a dead link. Commission copy has exactly two states: the RPC's standard rate
when `commission_visible`, else the "delivered orders only / nothing on
cancelled or unsold" sentence — no third state, no hard-coded percent. Delivery
fees are never stated as a band; the pricing settings exist for the product, not
for the brochure.

## Loading states

Every route has a `loading.tsx` that is the page in skeleton (hero block,
three cards, footer line) — same rule as customer and admin/vendor.
