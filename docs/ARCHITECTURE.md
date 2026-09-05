# Architecture

Production-grade architecture for the Umunnachi Errand Platform. Optimized for a solo/very small team hitting a 3–4 month MVP.

## Guiding principles

1. **Managed services over custom infra** — one dev-month of ops work is one dev-month not spent on product
2. **One codebase per role** — but share aggressively via a monorepo (UI kit, types, i18n)
3. **Postgres as the source of truth** — Supabase realtime broadcasts state changes; clients don't own state
4. **Row Level Security everywhere** — never trust the client, enforce at the database
5. **Payments are boring on purpose** — providers do KYC + PCI, we do idempotency + webhook verification

## Known risk: PWA on iOS for Runner

The Runner app needs continuous GPS while riding. Web PWA background geolocation is **weak on iOS** (Safari) and **acceptable but imperfect on Android**. Decision:

- **v1 (pilot)**: PWA for all four apps. Show iOS runners a "keep the app open" banner. Android-first for runner acquisition.
- **v1.5 (post-pilot)**: Wrap the Runner PWA in **Capacitor** — same codebase, adds native background location + reliable push. Estimated 1–2 weeks.

Recorded in [DECISIONS.md](DECISIONS.md#adr-1-pwa-first-with-capacitor-wrap-for-runner-at-v15).

## Repo shape

Monorepo with `pnpm workspaces` + **Turborepo**:

```
errand/
  apps/
    customer-pwa/      Next.js 15 (App Router)
    runner-pwa/        Next.js 15 (App Router)   → Capacitor wrap at v1.5
    vendor-pwa/        Next.js 15 (App Router)
    admin-web/         Next.js 15 (desktop-first)
    marketing/         Next.js 15 (static)
  packages/
    ui/                shared shadcn/ui + Tailwind components
    db-types/          Supabase-generated TypeScript types
    api-client/        typed wrappers around Supabase + edge functions
    i18n/              English + Igbo message bundles (next-intl)
    config/            eslint, tsconfig, tailwind preset
  supabase/
    migrations/        SQL migrations
    functions/         Edge Functions (Deno)
    seed/              dev seed data
```

## Frontend stack

| Layer | Choice | Rationale |
|---|---|---|
| Framework | **Next.js 15 (App Router)** | Best PWA story, RSC, edge-friendly, Vercel deploy |
| Styling | **Tailwind + shadcn/ui + Radix** | Mockups use Tailwind; shadcn is the production standard |
| Server state | **TanStack Query** + Supabase Realtime | Caching + live updates without hand-rolling |
| Client state | **Zustand** | Minimal, no boilerplate |
| Forms | **react-hook-form + zod** | Type-safe validation shared with server |
| Maps | **Google Maps JS API** | Mockups already use it; migrate to Mapbox GL if cost spikes |
| i18n | **next-intl** | English + Igbo, JSON message bundles |
| PWA tooling | **Serwist** (modern Workbox) + Web App Manifest | Offline shell, install prompt, precaching |
| Push | **Web Push API (VAPID)** | Free, works on Android + desktop + iOS 16.4+ installed PWAs |

## Backend — Supabase

| Component | Use |
|---|---|
| **Postgres 15 + PostGIS** | Data + geo queries (nearby runners, delivery zones) |
| **Supabase Auth** | Phone OTP via Termii (NG) / Twilio (diaspora), Google OAuth |
| **Realtime** | Order status broadcast, runner location streaming, admin live orders |
| **Storage** | Delivery proof photos, menu images, Zipu m voice notes |
| **Edge Functions (Deno)** | Payment webhooks, pricing, dispatch, notifications, geocoding |
| **Row Level Security** | Per-role data access enforced at the DB |

## Payments

| Provider | Role | Notes |
|---|---|---|
| **Paystack** | Primary NGN checkout (card, transfer, USSD) + payout rails via Transfers API | First integration |
| **Flutterwave** | NGN backup route + pan-African fallback | Second integration |
| **Stripe** | GBP / USD / EUR checkout for Diaspora Mode | Diaspora-only |
| **Paystack Transfers** | Payouts to Opay / Palmpay / GTB accounts for runner + vendor withdrawals | No separate Opay/Palmpay API — Paystack routes to them |

**Non-negotiables**: idempotency keys on all writes, webhook signature verification, `payment_intents` state machine (`pending → authorized → captured → settled → refunded`).

Details in [DATA-MODEL.md](DATA-MODEL.md#payment-state-machine).

## Real-time tracking

- Runner PWA posts `{lat, lng, heading, speed, accuracy}` every 5–10s to `runner_locations` while online
- Postgres trigger broadcasts to Supabase Realtime channel `order:{id}` for the active order only
- Customer PWA subscribes to that channel; marker updates smoothly
- **Throttling**: bandwidth capped by only broadcasting during active orders, max 1 update / 8s
- **iOS caveat**: web `watchPosition` degrades when tab isn't foreground — see PWA risk section above

## Dispatch / matching

MVP algorithm (Edge Function):

1. New order posted → resolve `pickup.location` and `dropoff.location`
2. Query online runners: `ST_DWithin(runner.location, pickup, 3km) AND status = 'online'`
3. Broadcast a 15–18s offer to their realtime channels (matches mockup countdown)
4. First `SELECT ... FOR UPDATE SKIP LOCKED` accept wins
5. Timeout → expand radius to 5km, retry once
6. Still no match → escalate to admin (in-app + Slack)

Post-MVP: proper bidding, driver preference weights, surge zones.

## Notifications

| Channel | Provider | Use |
|---|---|---|
| In-app | Supabase Realtime | Live status |
| Web push | Web Push (VAPID) | Order updates when app closed (Android + desktop + iOS 16.4+ PWA) |
| SMS (Nigeria) | **Termii** or **Africa's Talking** | Diaspora recipient updates in Igbo + English, OTP |
| WhatsApp | **Termii WhatsApp API** or Meta BSP | Receipts to diaspora payer, tracking link share |
| Email | **Resend** | Diaspora receipts, admin reports |

## Admin panel

Same Next.js stack, desktop-first. **Tremor** or shadcn charts for KPIs. **react-leaflet + PostGIS aggregation** for the village heatmap. Supabase Realtime for the live orders table.

## Observability

| Concern | Tool |
|---|---|
| Errors | **Sentry** (Next.js + Edge Functions) |
| Product analytics | **PostHog** (self-hostable, generous free tier) |
| Logs | Supabase Logs + **Axiom** or **Better Stack** |
| Uptime | **Better Stack** |
| Payments audit | Postgres audit table + **Metabase** for finance queries |

## Hosting

| Piece | Where |
|---|---|
| PWAs (all 4 apps + marketing) | **Vercel** — edge network, PR previews, zero-config Next.js |
| Backend | **Supabase Cloud Pro** (~$25/mo), region **eu-west** (closest to Nigeria until AF region ships) |
| DNS + WAF + CDN | **Cloudflare** free tier |
| CI/CD | **GitHub Actions** — lint, typecheck, test, deploy previews |

## Security & compliance

- **RLS** on every table (default deny, explicit allow)
- **Rate limiting** on Edge Functions via **Upstash Redis**
- **Signed URLs** for Storage (photos, voice notes)
- **OTP handoff** — pickup code for vendor→runner, delivery OTP for diaspora recipient
- **PII**: recipient phone numbers encrypted at rest with **pgsodium**; card data never touches our servers (hosted checkout)
- **NDPR** (Nigeria Data Protection Regulation) compliance: user data export + delete endpoints
- **Payment KYC** delegated to Paystack, Flutterwave, Stripe

## Testing

| Layer | Tool |
|---|---|
| Unit + integration | **Vitest** |
| E2E | **Playwright** |
| Local backend | Supabase CLI + Docker |
| Load | **k6** (dispatch flow before pilot) |

## Environments

- `local` — Supabase CLI, `.env.local`, all four apps running via `pnpm dev`
- `preview` — Vercel PR previews wired to a shared Supabase `preview` project
- `staging` — full Supabase staging project with seeded data
- `production` — the real thing, deployed on tag

## Data flow at a glance

```
Customer PWA ──┐                                     ┌── Vendor PWA
Runner PWA  ───┼── HTTPS / WebSocket ── Supabase ────┼── Admin Web
Marketing   ───┘        (Postgres + Auth +           └── Notifications
                         Realtime + Storage
                         + Edge Functions)
                              │
                              ├── Paystack / Flutterwave webhooks
                              ├── Stripe webhooks (diaspora)
                              ├── Termii SMS + WhatsApp
                              └── Resend email
```
