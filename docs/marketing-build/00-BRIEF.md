# Marketing build — brief

The marketing app (`apps/marketing`, port 3004) is a single placeholder page on
the wrong visual system. It renders slate + emerald on Poppins-that-never-loads,
hard-codes `https://errand.ng` links (a domain nobody owns — owner answer F49),
and states a commission figure the owner has since ruled must never be public
(F25). This build replaces it with the real public site: one visual system
inherited from the customer rebuild, four audience sections, and every number
on it read from the settings the admin already controls.

## What we are building

A public, no-login marketing site for Umunnachi Errand on the customer design
system (Sora display + Manrope body, cream/ink/orange — `docs/customer-build/01-DESIGN.md`):

1. **Home** — hero (order food + groceries, send home from anywhere), how it
   works in three steps, the four villages + four markets, platform-hours line,
   support contact. The only orange on the page is the order action.
2. **Diaspora** — the signature feature, given its own route: payer/recipient
   split (YOU PAY / RECIPIENT RECEIVES), OTP-verified handoff, WhatsApp receipt
   - tracking link. Copy follows the (3)/(4) mockups minus their bilingual
     interface text (F46).
3. **Stalls** — apply-to-list pitch: ₦0 activation fee stated in writing (F24,
   read from `pricing.vendor_activation_fee_kobo`), same-day wallet payouts,
   WhatsApp apply link + call support. Commission is shown **only** as the
   `vendor_terms()` RPC answers it — never a hard-coded figure (F25).
4. **Riders** — ride-and-earn pitch: keep 100% of tips, what you need to sign
   up, WhatsApp apply link + call ops.
5. **Referrals** — the programme in public words: reward amounts and the
   qualifying order, read from `referral.*` settings, with the WhatsApp-share
   shape the (16) mockup already proved.

## What we found, measured — not guessed

| Finding                                             | Evidence                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The app ships in the OS default font                | `globals.css` names Poppins; nothing loads it. No `next/font`, no link. Same defect the customer rebuild fixed.                                                                                                                                                                                                                           |
| Two hard-coded links to a domain nobody owns        | `page.tsx:72,98` → `https://errand.ng`. F49: errand.ng is **not available**; `scripts/ops/set-domain.mjs` moves the four domain settings once bought.                                                                                                                                                                                     |
| A commission figure stated on a public page         | `page.tsx:140-148` renders `standardCommissionPct` from `vendor_terms()`. F25 ships `publish_commission: applicants` — anon sees `commission_visible: false` and the "Fair rate" fallback, but the page's _intent_ is to publish a number. The rebuild keeps the RPC and honours its answer, and never prints a figure the RPC withholds. |
| Lagos framing in the only pitch source              | `Errand-app-UI-UX-resumed.html`: "for busy Lagos", "pilot in Yaba, Lekki, and Ikeja", "21M+ Lagos Population". Current scope is Umunnachi, Anambra (`docs/PRODUCT.md`). None of the Lagos copy is reused.                                                                                                                                 |
| Stale pilot + market stats                          | "Q1 2027", "₦2.1T / 21M+ / 65%" — pitch-deck numbers, not platform facts. Not reused without an owner-confirmed replacement.                                                                                                                                                                                                              |
| Bilingual interface copy the owner has since banned | `docs/PRODUCT.md` still documents "Zipu m", "Ahịa", "Ọgwụ", "Continue • Gaa n'ihu". F46 (2026-09-19): English only — market days (Eke, Orie, Afọ, Nkwọ), place names, and the "Ndeewo!" greeting stay; everything else goes. The marketing site writes no new Igbo.                                                                       |
| Support contacts are still placeholders             | `support.phone` / `support.whatsapp` = `+2348012345678` (F28, owner getting it). The site renders them through the same missing-hides-action rule as the support pages: no number, no dead `tel:` link.                                                                                                                                   |

## What already works — do not rebuild it

Data. `admin_settings_public` (brand, pricing bands, referral rewards, hours,
support contacts, feature flags) and the `vendor_terms()` RPC (activation fee,
commission visibility). The current page already reads both correctly, including
the `commission_visible` gate — the rebuild keeps that wiring and changes the
surface around it. No migration, no new RPC, no new query.

## What this build is not

Not a rebrand (the customer system is inherited, not reinvented). Not a change
to routes in the other four apps, to any server action, or to money arithmetic.
Not a CMS — copy lives in the page, numbers live in settings. Not a second
place that states fees: delivery-fee bands and surge stay admin settings, never
public fixed copy (admin-controls-business-decisions rule).

## Non-negotiables

- **Mobile first.** Every route designed at 360px, asserted with the same
  harness shape as the customer build (no horizontal overflow, no console
  errors).
- **The customer system, not a new one.** Sora + Manrope via `next/font` with
  `latin-ext` (the ₦/ọ/ị/ụ glyph gate — render `Afọ · Nkwọ · Ọsọ · ₦12,400`
  before anything else ships), cream `#FDFCF7`, ink `#1A1D26`, orange `#FF7A00`
  for the primary action and live state only, type tokens `display-xl` …
  `caption`, hairline `border-ink/5`, `shadow-soft`/`shadow-float` discipline.
- **One loud thing per screen.** Orange is the order/apply action. Nothing else.
- **No emoji, no flag icons.** Lucide at consistent stroke. (The mockups'
  🇬🇧/🇳🇬 banners become text pills — "YOU PAY" / "RECIPIENT RECEIVES".)
- **No hard-coded business numbers.** Fees, rewards, hours, contacts, feature
  availability — settings or nothing. A missing setting hides its action.
- **English only** (F46). Market days, village/market names, and "Ndeewo!"
  stay; no other Igbo is written.
- **A `loading.tsx` per route** that is the real layout in skeleton.
- **Plain Tailwind.** No shadcn in this app. Tokens live in
  `tailwind.config.ts`; a colour used twice becomes a token.
- **`tailwind-merge` trap.** Any new named `text-*` utility must be registered
  in `packages/ui`'s `extendTailwindMerge` list or `cn()` silently eats it
  (feedback/tailwind-merge-named-sizes).

## The invariant

Every public claim on the site is either timeless ("food, groceries and
packages delivered around Umunnachi") or read from a setting the admin can
change. The day the owner buys the domain, sets the real support number, or
moves a fee, the site updates itself — nobody edits copy.

## Who is building what

Phase 0 (system + shell + home) is the supervisor's: it defines the language,
and a language cannot be defined by committee. Phases 1–2 fan out to agents
once the system is frozen, on Opus per the standing rule, one worktree each,
`--no-ff` merges by the supervisor.

## Definition of done

- Typecheck and `next build` clean.
- Screenshots at 360, 390, 768 and 1280 for every route, with a horizontal-
  overflow assertion that passes. Looked at, not just passing.
- The font specimen renders `Afọ · Nkwọ · Ọsọ · ₦12,400` in both faces.
- No emoji in `apps/marketing/src`. Grep proves it.
- No `errand.ng` string in `apps/marketing/src`. Grep proves it.
- No hard-coded fee, commission, reward, hour or phone number in
  `apps/marketing/src`. Grep proves it.
