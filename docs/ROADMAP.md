# Roadmap

Target: **pilot launch Q1 2027** (per pitch mockup). Working backward, MVP feature-complete by end of Month 4.

## Phase 0 — Foundation ✅

- [x] Monorepo scaffold (pnpm + Turborepo)
- [x] Four Next.js 15 apps + `marketing`
- [x] Shared packages: `ui`, `db-types`, `api-client`, `i18n`, `config`
- [x] Supabase project (dev + staging + prod)
- [x] Initial migrations (identity, roles, villages, markets seed)
- [x] `.env.example` + secret management pattern
- [x] Phone OTP auth wired across all 4 apps
- [x] Customer PWA frontend surface (13 pages, mobile + desktop, dummy data)
- [ ] Vercel projects + Cloudflare DNS + subdomains
- [ ] Sentry + PostHog wired up

## Backend Phase (in progress — this session)

**Goal**: Wire the actual engine. Complete schema, admin panel foundation, dispatch algorithm.

- [x] Docs: BACKEND-SPEC, FLOWS, CONFIG, ADMIN-SPEC (this session)
- [ ] Complete DB migrations: vendors, menu_items, inventory, orders, payments, ratings, wallet, admin_settings
- [ ] Recommendation SQL views (rating × distance × past-orders × open-now)
- [ ] Admin shell: shadcn sidebar-08 in Neutral theme
- [ ] Admin read pages: dashboard, vendors, orders, runners
- [ ] `dispatch-order` Edge Function with PostGIS
- [ ] Regenerate DB types

## Month 1 — Auth, shells, vendor menu

**Goal**: All four apps launch, users can sign up and log in, vendors can list what they sell.

- [x] Phone OTP auth via Termii (Supabase Auth custom SMS provider)
- [x] Role selection at signup + profile creation (auto via trigger; admin grants roles)
- [ ] English + Igbo language toggle wired everywhere (bundles ready, wiring pending)
- [x] Customer PWA: home + vendor browse + vendor detail (with dummy data — hook to real backend next)
- [ ] Vendor PWA: menu CRUD, inventory CRUD (with local units), store status toggle
- [ ] Admin: read-only users + vendors table
- [ ] PWA install prompts + app manifests + icons

**Cuts**: no Zipu m, no diaspora, no realtime, no maps yet

## Month 2 — Order lifecycle end-to-end (happy path only)

**Goal**: A customer can place an order, a vendor accepts, a runner delivers, and money moves.

- [ ] Cart + checkout (Customer PWA)
- [ ] Paystack integration (card + bank transfer) via Edge Function
- [ ] `payment_intents` state machine + webhook handler
- [ ] Wallet: fund from Paystack, spend on orders
- [ ] Order state machine + `order_events` audit trail
- [ ] Vendor order queue with accept/decline/mark-ready (5min timer)
- [ ] Runner offer broadcast (static dispatch — all online runners get every order)
- [ ] Runner accept → pickup code display → delivered
- [ ] Proof-of-delivery photo upload (Supabase Storage)
- [ ] Basic in-app notifications (Realtime)

**Cuts**: no maps, no dispatch algorithm (all runners see all orders), no diaspora, no ratings

## Month 3 — Realtime tracking, wallet, ratings, admin v1

**Goal**: The app feels alive. Runners are tracked live. Money flows out. Admin can see what's happening.

- [ ] Google Maps integration on Runner + Customer PWAs
- [ ] `runner_locations` streaming (5–10s cadence, active-order-only)
- [ ] Live tracking on Customer PWA (marker on map + timeline)
- [ ] Real dispatch algorithm (PostGIS `ST_DWithin`, 15–18s offer countdown)
- [ ] Wallet withdrawals via Paystack Transfers to Opay/Palmpay/GTB
- [ ] Vendor + Runner payouts (weekly settlement job)
- [ ] Ratings + tags + tips (post-delivery flow)
- [ ] Admin dashboard v1: live orders table, runner leaderboard, KPI cards
- [ ] Web Push notifications (VAPID + subscription management)

**Cuts**: no village heatmap yet, no surge pricing, no WhatsApp

## Month 4 — Diaspora Mode, Zipu m, referrals, pilot polish

**Goal**: The signature features ship. The app is ready for a real user test.

- [ ] Stripe integration (GBP/USD/EUR checkout)
- [ ] Diaspora Mode flow: recipient onboarding, payer/recipient split UI, currency toggle
- [ ] Termii SMS in Igbo + English for recipient (confirmed / en route / OTP)
- [ ] Delivery OTP verification at handoff
- [ ] WhatsApp receipt + tracking link share (Termii WhatsApp API)
- [ ] Zipu m custom errand: freeform text + photo + voice note + budget
- [ ] Referral program (code generation, WhatsApp share, reward crediting)
- [ ] Village heatmap on Admin dashboard
- [ ] Load test dispatch flow with k6 (target: 500 concurrent orders)
- [ ] Pilot playbook: onboarding scripts, support Slack channel, incident runbook

## v1.5 — Post-pilot (Weeks 17–20)

**Trigger**: After 2–4 weeks of pilot data.

- [ ] **Capacitor wrap for Runner PWA** — native background location + reliable push on iOS + Android
- [ ] Surge pricing engine
- [ ] Advanced dispatch: runner preference weights, batch offers, decline penalties
- [ ] Referral withdrawals to bank (not just wallet credit)
- [ ] Meta WhatsApp Business API (upgrade from Termii wrapper for higher volume)
- [ ] Feature flag rollout system (LaunchDarkly-lite via `feature_flags` table)

## v2 — Scale (Q2 2027+)

- [ ] Expansion to 2nd town (multi-tenant markets + villages)
- [ ] Native mobile apps (React Native rewrite of Customer + Runner, or continue Capacitor wrap)
- [ ] Fraud detection (device fingerprinting, velocity checks)
- [ ] Vendor promotions + coupons
- [ ] Subscription tier (Diaspora Plus: monthly care packages)
- [ ] Additional languages beyond Igbo (Yoruba, Hausa if expanding)
- [ ] Mapbox migration if Google Maps cost exceeds $500/mo

## Cost projection

| Stage | Monthly cost |
|---|---|
| Dev (Months 1–4) | ~$50 (Supabase $25, Vercel free, everything else free tier) |
| Pilot (100 orders/day) | ~$150 (add Google Maps + Termii SMS + PostHog cloud) |
| v1.5 (500 orders/day) | ~$400 (Vercel Pro, Supabase compute upgrade) |
| v2 (5,000 orders/day) | ~$2,000 (dedicated Postgres, Mapbox, Sentry paid tier) |

## Risk register

| Risk | Impact | Mitigation |
|---|---|---|
| iOS runner GPS unreliable | Deliveries mistracked, angry customers | Ship Capacitor wrap v1.5 (planned); Android-first runner acquisition at pilot |
| Google Maps cost blows budget | Unit economics broken | Migrate to Mapbox at scale trigger ($500/mo); cache geocoding aggressively |
| Termii deliverability in rural areas | Diaspora recipients don't get SMS | Fallback: voice call via Africa's Talking; store-and-forward retries |
| Paystack downtime | No new orders | Flutterwave as hot backup; queue payment retries |
| Supabase Postgres saturation | Everything slows | Read replicas (Pro plan), move hot tables to partitioning, pgBouncer |
| Runners quit if earnings unclear | Supply-side collapse | Weekly payout SLA in writing, real-time earnings on Runner PWA |
