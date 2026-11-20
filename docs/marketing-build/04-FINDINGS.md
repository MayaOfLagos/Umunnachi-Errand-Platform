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
