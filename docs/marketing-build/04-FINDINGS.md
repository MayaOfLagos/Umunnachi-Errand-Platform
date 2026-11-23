# Marketing build — findings

Dated entries, one per phase heading. Anything noticed outside your task goes
here; fix it in passing only if it is a one-line change in a file you already
own.

## Scope extraction (2026-11-20, supervisor)

- Pitch-copy extractor (`errand app/Errand-app-UI-UX-resumed.html` + PRODUCT.md):
  only reusable numbers are the fee band ₦800–₦3,500 and 10% commission — both
  **unusable** as public copy (admin-settings rule). Lagos framing (Yaba/Lekki/
  Ikeja pilot, 21M+ Lagos, "busy Lagos") contradicts Umunnachi scope. Q1 2027
  pilot date is stale. Villages/markets lists in PRODUCT.md are current.
- Referral terms from the (16) mockup: code `NZUBE2024`, join link shape
  `https://errand.ng/join?ref=…` (domain placeholder — never reuse literally),
  ₦500 each side, max 20 referrals/month, Igbo share text (F46: do not reuse
  the Igbo; the WhatsApp-share _shape_ is what carries over).
- Diaspora split from the (3)/(4) mockups: YOU PAY / RECIPIENT RECEIVES banners,
  OTP recipient verification, "Runner will call recipient 3 times" failed-
  delivery copy, London→Mama Ngozi example. Bilingual interface lines
  ("Ị NA-AKWỤ", "Ha ji OTP kwado ya") stay in the mockups per F46.
- App-audit extractor was still running when the plan was written; the
  supervisor audited `page.tsx` directly instead (hard-coded errand.ng ×2,
  commission-intent copy, slate/emerald palette, no font loading). Its result,
  if it adds anything, lands here.

## Phase 0

- Order action uses `NEXT_PUBLIC_APP_URL` (env, `http://localhost:3000` in
  `.env.local`/`.env.example`) with `/` fallback: no customer-URL admin setting
  exists, and inventing one is a supervisor call, not a Phase-0 invention.
- `lucide-react@^1.41.0` added to `apps/marketing/package.json` (matches the
  other apps); the old Poppins stylesheet line in `globals.css` was dead and
  is gone.
- Static prerender + `loading.tsx` crashes hydration (Next 15.5.25):
  `/` is `force-dynamic` and clean. Any new route must be dynamic or omit
  the suspense boundary until this is root-caused. `rm -rf .next` before
  every production screenshot run — incremental rebuilds served stale chunk
  hashes and a phantom crash twice.
- `/stalls` + `/riders` prefetch 404s in the console until Phases 1–2 land;
  expected, not a defect.
- Glyph gate passed: `Afọ · Nkwọ · Ọsọ · ₦12,400` in Sora + Manrope
  (`reports/phase-0/glyph-specimen.png`), no tofu, latin-ext confirmed.

## Phase 1

- Settings proofs touched live rows and restored them: referral figures went
  50000/50000/100000 to 100000/100000/300000 and back, `features.diaspora_mode`
  and `referral.enabled` went false and back. Verified identical before/after
  snapshots through anon REST (`admin_settings_public`). Direct PostgREST PATCH
  returns 204 with a silent body unless `Prefer: return=representation` is sent,
  which reads as a failure the first time — it is not.
- The referrals gate is `referral.enabled === true`, strict, matching
  `customer_apply_referral_code`'s own rule — a missing or malformed row is off.
  The diaspora gate is `featureOn` (missing means on), matching the shop's rule.
  Both off-states render the stock 404 boundary, and screenshot harnesses must
  not fail HTTP 4xx on purpose-404 routes.
- There is no favicon anywhere in the marketing app (pre-existing, Phase 0
  shipped none), so every screenshot run logs one `/favicon.ico` 404 per page;
  the Phase-1 harness filters it. Desktop-width runs also prefetch `_rsc=` for
  `/stalls` + `/riders` (header links visible from `sm:` up) — both 404 until
  Phase 2, expected noise, filtered by substring.
- `loading.tsx` shells can only be captured with JS disabled: the Supabase
  fetch happens server-side, so browser request-stalling and bandwidth
  throttling never hold the skeleton open.

## Phase 2 (2026-11-20, stalls agent)

- `pricing.publish_commission` was flipped `applicants` → `public` → back to
  `applicants` (service-role REST, audit-logged) to screenshot both commission
  states. The shipped value is untouched.
- Live settings observed while building: activation is ₦0, standard rate 10%,
  minimum withdrawal ₦1,000 (`payouts.min_amount_kobo`, public), pharmacy
  category on — so `/stalls` lists Food · Groceries · Pharmacy.
- Single `%` grep hit on riders (the 100%-of-tips invariant, money contract
  §4.4) plus the `{pct}%` formatter on stalls; both render settings/contract,
  not hard-coded figures. `support.phone`/`support.whatsapp` are still the F28
  placeholders, so both pages draw live tel:/wa.me links from the same numbers.
- `shot-phase2.cjs` lives untracked in `apps/marketing/` (the harness; the
  reports live in `reports/phase-2`). Delete or keep at the supervisor's call.
- Phase-0 note still holds: `rm -rf .next` before every prod screenshot run.
  A stale `.next` served old chunk hashes once during this build too.

## Supervisor verification (2026-11-20, merged main `bf565e6`)

- Merged main verified end to end: clean `rm -rf .next && next build` (all
  five routes `ƒ` dynamic), `tsc --no-new` exit 0, content gates clean (no
  emoji; `errand.ng` only in a page.tsx comment; no hard-coded `₦[0-9]`; the
  only `%` hits are a riders comment and the stalls `{pct}%` formatter; all
  routes `force-dynamic`).
- Full pass on a fresh prod server (`next start`, port 3053): all five routes
  × 360/390/768/1280, zero overflow, zero page errors — 20/20 `ok`
  (`reports/verify/`, `scripts/qa/mkt-verify-shots.mjs`). Screenshots read,
  not just passed: live figures match the shipped settings (activation ₦0,
  delivered-only commission sentence, referral ₦500/₦500/₦1,000 floor,
  pharmacy listed), design contract holds at every width.
- Mystery solved from the first verify attempt: the initial merged-build
  "Application error" on all 20 shots was a stale `.next`, not a merge
  regression — the rebuild changed the shared JS from 137 kB to 102 kB with
  new chunk hashes. Phase-0 rule stands and is now triple-confirmed: never
  trust a carried-over `.next` for screenshot runs.
- Verify-harness note: my first version failed 13/20 on aborted `_rsc=`
  prefetch requests (Playwright tears the page down before link prefetches
  complete). Both phase harnesses already filter this noise; the merged
  `mkt-verify-shots.mjs` does now too, with the reasoning in its header.
  Genuinely missing routes would still surface as 404 page bodies.

## Modern redesign pass (2026-11-23, on main uncommitted)

- The owner read the merged marketing site as too basic, too plain to feel made with care, and asked for a modern redesign with the best errand-marketplace pattern. Rebuilt all five routes around a Glovo-style rhythm: glass sticky header with location pill and Order action, ink jumbotron hero with live search and floating order cards, bento category tiles, village-market marquee, numbered three-step cards, gradient diaspora band, earn band for stalls and riders, about with live stat grid, FAQ accordion, and a closing call to order.
- Scroll motion is pure CSS plus one small observer component, with reduced-motion respected and skeletons redrawn to match the new layouts. Header, footer, tokens, and the reveal/search/FAQ pieces are shared, so the five routes read as one site.
- The verify harness needed one real fix: smooth scrolling made the stepped scroll-walk lag on tall pages, leaving lower sections at opacity zero in captures. The harness now forces instant motion for the walk, which is capture-only and changes nothing the visitor feels.
- Fresh prod build from a clean .next, twenty of twenty shots clear with no overflow and no page errors, and the captures were read, not just passed. Every figure on screen still comes from settings at render time, English only, no owned-domain links in copy, Lucide icons throughout.
