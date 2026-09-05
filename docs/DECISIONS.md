# Architecture Decision Records

Lightweight ADR log. Each entry: context, decision, consequences (including trade-offs).

---

## ADR-1: PWA first, with Capacitor wrap for Runner at v1.5

**Date**: 2026-09-05
**Status**: Accepted

### Context
Four apps to ship in 3–4 months with a solo/very small team. Native (React Native / Flutter / Swift+Kotlin) means multiple codebases or an unfamiliar toolchain. The Runner app, however, needs continuous background GPS while riding — the hardest requirement for a web PWA, especially on iOS Safari (which lacks reliable background geolocation and had weak push support until 16.4).

### Decision
- **v1**: All four apps ship as **Next.js 15 PWAs**. Add-to-home-screen, Web Push, service worker offline shell.
- **v1.5** (post-pilot): Wrap the Runner PWA in **Capacitor**. Same codebase, adds native background location and reliable push notifications on both platforms. Estimated 1–2 weeks of work.
- At pilot, actively recruit **Android runners first**; iOS runners see a "keep app open" banner.

### Consequences
- **+** Fastest path to shipping four apps
- **+** Single codebase per role — no divergence between iOS/Android
- **+** Web Push works on Android + iOS 16.4+ installed PWAs
- **−** iOS runner UX is degraded at pilot (mitigated by Android-first recruitment)
- **−** Adds a v1.5 deliverable that must happen before iOS runner acquisition scales
- **Risk**: if pilot reveals GPS gaps hurt trust, we accelerate Capacitor wrap

---

## ADR-2: Supabase as the backend

**Date**: 2026-09-05
**Status**: Accepted

### Context
Need Postgres, auth, realtime, file storage, and serverless functions. Options: build on raw AWS/GCP, use Firebase, use Supabase, or hybrid. Team is small and prioritizing speed.

### Decision
**Supabase** (managed Postgres + Auth + Realtime + Storage + Edge Functions). Everything runs in one control plane. RLS enforces per-role access at the DB, removing a whole class of API auth bugs.

### Consequences
- **+** ~2 months of infra work skipped (auth, realtime, storage all included)
- **+** Postgres (not a proprietary DB) means we're not locked in — worst case, self-host later
- **+** Realtime is native to Postgres via CDC — perfect for order status broadcasts
- **+** Great DX — CLI, local dev, migrations, type generation
- **−** Edge Functions are Deno, which is less familiar than Node
- **−** Realtime has row-limit ceilings — we'll need to shard runner_locations broadcasts by active-order-only
- **−** eu-west region has ~150–200ms latency to Nigeria until AF region ships
- **Escape hatch**: Postgres is portable; we can migrate to a self-hosted setup or RDS if we outgrow Supabase Cloud

---

## ADR-3: Next.js 15 (App Router) for all four apps

**Date**: 2026-09-05
**Status**: Accepted

### Context
Need a frontend framework that supports PWA install, SSR (for SEO on marketing + admin), edge deploys, and has strong shared-code potential with a monorepo.

### Decision
**Next.js 15 with App Router** for Customer, Runner, Vendor, Admin, and Marketing. Deployed to **Vercel**.

### Consequences
- **+** Zero-config Vercel deploy, edge network, previews per PR
- **+** RSC + server actions reduce client bundle for read-heavy screens (admin, vendor)
- **+** Huge ecosystem — shadcn/ui, next-intl, Serwist all first-class
- **−** RSC learning curve for anyone new
- **−** Vercel lock-in risk (mitigation: Next.js also runs on Cloudflare Pages, Node self-host)

---

## ADR-4: Multi-provider payments (Paystack + Flutterwave + Stripe + Paystack Transfers)

**Date**: 2026-09-05
**Status**: Accepted

### Context
Local Nigerian checkout is best served by Paystack or Flutterwave. Diaspora payment in GBP/USD/EUR needs Stripe. Runner/vendor payouts to Opay/Palmpay/GTB need a transfer rail. No single provider covers all four use cases well.

### Decision
- **Paystack** — primary NGN checkout (card, bank transfer, USSD)
- **Flutterwave** — NGN backup; pan-African as we expand
- **Stripe** — Diaspora Mode checkout (GBP/USD/EUR)
- **Paystack Transfers API** — payouts to Opay/Palmpay/GTB accounts (Opay/Palmpay don't have separate payout APIs we need — Paystack routes to them via bank codes)

All wrapped by a provider-agnostic `payment_intents` table + Edge Function handlers.

### Consequences
- **+** Best-in-class provider for each job
- **+** Backup route (Flutterwave) if Paystack has an outage
- **+** Diaspora FX handled by Stripe, not custom
- **−** Three integrations to build, monitor, and reconcile
- **−** Webhook proliferation — need consistent signature verification + idempotency pattern
- **−** Finance reporting is harder across providers (mitigation: unified `payment_intents` + audit trail)

---

## ADR-5: Monorepo with pnpm + Turborepo

**Date**: 2026-09-05
**Status**: Accepted

### Context
Four apps share a UI kit, Supabase types, i18n bundles, and API client. Multi-repo would mean version-drift hell. Nx and Turborepo are the main options; pnpm workspaces are the lightweight base.

### Decision
**pnpm workspaces + Turborepo**. Shared packages under `packages/`, apps under `apps/`.

### Consequences
- **+** Change a shared component once, all apps get it
- **+** Turborepo caches builds — CI stays fast even with 5 apps
- **+** pnpm is faster and disk-cheaper than npm/yarn for monorepos
- **−** Slightly more complex CI setup than a single-repo
- **−** Contributors need to learn workspace commands

---

## ADR-6: PostGIS for geo, not application-level geo libs

**Date**: 2026-09-05
**Status**: Accepted

### Context
Dispatch needs "runners within 3km of pickup". Heatmap needs "orders per village polygon". Options: app-level (haversine in JS), spatial DB (PostGIS), or third-party (Google Places Nearby, Mapbox tilequery).

### Decision
**PostGIS** for all geo queries. Runners' locations, pickup/dropoff points, and village boundaries live as `geography(point)` / `geography(polygon)` columns with GiST indexes.

### Consequences
- **+** Fast, exact, indexed spatial queries
- **+** Village heatmap is a single `ST_Contains` aggregation
- **+** No round-trip to Google/Mapbox APIs for dispatch
- **−** Requires PostGIS extension (Supabase supports it out of the box)
- **−** Team must learn PostGIS basics (`ST_DWithin`, `ST_Contains`)

---

## ADR-7: Google Maps first, Mapbox migration path

**Date**: 2026-09-05
**Status**: Accepted

### Context
Mockups already use Google Maps JS API for the tracking screen. Google offers a $200/mo free credit — plenty for MVP. At scale, Google Maps becomes expensive fast (Mapbox is ~10× cheaper for equivalent load).

### Decision
Ship with **Google Maps JS API** for v1. Set a cost trigger: when Maps spend crosses **$500/mo**, migrate to **Mapbox GL JS + Mapbox Directions API**. Abstract the map behind a `<Map />` package in `packages/ui` from day one so the swap is contained.

### Consequences
- **+** Zero rework to match mockups
- **+** Google Places autocomplete is best-in-class for address entry
- **−** Cost cliff at scale — must monitor spend in Admin dashboard
- **Mitigation**: aggressive geocoding cache in Postgres; server-side rendering of static maps where possible

---

## ADR-8: Supabase eu-west region

**Date**: 2026-09-05
**Status**: Accepted (with reassess trigger)

### Context
Nigeria has no local Supabase region. Options: eu-west (Ireland, ~150ms), us-east (~180ms), af-south (not offered by Supabase). Latency matters most for the realtime tracking channel.

### Decision
**eu-west-1 (Ireland)** for all Supabase projects. Reassess when Supabase ships an African region OR when P95 realtime latency exceeds 400ms.

### Consequences
- **+** Best available option today
- **−** ~150–200ms baseline latency to Lagos — noticeable but not blocking
- **Mitigation**: Vercel edge network keeps static + RSC responses fast; realtime deltas are small enough that 200ms is acceptable

---

## ADR-9: Bilingual English + Igbo from day one (not "phase 2")

**Date**: 2026-09-05
**Status**: Accepted

### Context
Mockups show Igbo labels next to every English label. Vendors in local markets may not speak fluent English. Retrofitting i18n after launch is painful.

### Decision
Every string ships through **next-intl** from the first commit. English and Igbo bundles are required. Copy is reviewed by a native Igbo speaker before pilot.

### Consequences
- **+** No retrofit debt
- **+** SMS + WhatsApp templates automatically bilingual
- **−** Every feature ships slower (translation step in every PR)
- **Mitigation**: reserve slots for translation in each sprint; use a shared Google Sheet or Lokalise if translators need non-dev tooling

---

## Template for future ADRs

```
## ADR-N: Title
Date:
Status: Proposed | Accepted | Superseded by ADR-X

### Context
### Decision
### Consequences
```
