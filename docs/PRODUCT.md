# Product Overview

## The platform in one line

A hyper-local, bilingual (English + Igbo) errand & delivery marketplace connecting customers, vendors (market stalls & kitchens), and motorcycle runners in Umunnachi, Anambra State, Nigeria — with a Diaspora Mode that lets Nigerians abroad pay for errands delivered to family at home.

## Roles

| Role | What they do | Primary surface |
|---|---|---|
| **Customer** | Browse vendors, post custom errands (Zipu m), track deliveries, fund wallet, rate runners | Customer PWA |
| **Runner** | Motorcycle courier — go online, accept dispatch offers, pick up from vendor, deliver, upload proof photo | Runner PWA |
| **Vendor** | Market stall / kitchen owner — manage menu & inventory, accept orders, mark ready for pickup | Vendor PWA |
| **Admin** | Ops team — live orders table, runner leaderboard, village heatmap, market performance, payouts | Admin Web |

A single person can hold multiple roles (e.g., a runner can also be a customer). The data model supports `user_roles` as a many-to-many.

## Category catalog

The Customer home offers four top-level categories:

| Category | Igbo label | Notes |
|---|---|---|
| Food | Nri | Prepared meals from kitchens |
| Groceries | Ahịa | Market goods with local units |
| Pharmacy | Ọgwụ | OTC medicine; requires care for prescriptions |
| **Zipu m** (Custom Errand) | Zipu m | Freeform text + photo + voice note + budget. The differentiator — anything not covered by a vendor category |

## Diaspora Mode — the signature feature

The mockups show a payer/recipient split flow where:

- **Payer** (e.g., in London 🇬🇧) picks the recipient (e.g., Mama Ngozi in Umuodu), pays in GBP/USD/EUR via Stripe
- **Recipient** in Umunnachi receives:
  - SMS in Igbo + English (order confirmed, runner en route, delivery OTP)
  - Delivery from the runner, verified with OTP
- **Payer** gets a WhatsApp receipt + tracking link they can share

The UI is intentionally clear about the split — every screen shows both "YOU PAY 🇬🇧" and "RECIPIENT RECEIVES 🇳🇬" banners, and delivery notes are collected separately for the runner vs. the recipient.

Currency toggle NGN/GBP is present throughout. Failed-delivery fallback contacts the payer, not the recipient.

## Geographic scope

**Villages** (Customer home has a location switcher):
- Ozzuh
- Mgbuke
- Umueze
- Nkwelle
- Nagbana

**Markets** (Vendor "market" dropdown):
- Eke Umunnachi
- Afor Igwe
- Oyeagu
- Nkwo

**Real coordinates** are used in the tracking mockup (e.g., Ozzuh 6.1889/6.9012, Nkwo 6.1654/6.9298) — the app is designed for actual Umunnachi geography, not a generic template.

## Local commerce vocabulary

Vendor inventory uses traditional market units. This must be preserved in the data model:

| Item type | Unit examples |
|---|---|
| Garri | paints |
| Egusi | custards |
| Palm oil | bottles |
| Yam | tubers |
| Tomatoes, peppers | baskets |
| Rice, beans | bags |

## Design system

Locked from the mockups:

- **Colors**: Orange `#FF7A00` (primary CTAs), Green `#0A5C36` (secondary/success)
- **Typography**: Poppins (headers), Inter (body)
- **Grid**: 8px base
- **Tap targets**: 48px minimum
- **Card radius**: 16px
- **Bilingual labels**: every screen shows English + Igbo (e.g., "Continue • Gaa n'ihu")

Dark mode variants exist in some mockups; treat as required.

## Key user flows

1. **Order from vendor** — Customer browses → adds items → checkout (Paystack) → vendor accepts → runner dispatched → picked up → delivered → rated
2. **Zipu m custom errand** — Customer describes need + attaches photo/voice → estimates budget → posts → runner accepts → runner buys with own funds (reimbursed) or customer wallet → delivered
3. **Diaspora order** — Payer abroad picks recipient → pays in GBP (Stripe) → recipient gets SMS → runner delivers with OTP verification
4. **Runner shift** — Toggle online → receive 18s offer countdown → accept → navigate to pickup → confirm pickup with vendor code → deliver → upload proof photo → earnings credited
5. **Vendor day** — Open store toggle → orders queue in with 5min accept timer → mark preparing → mark ready → runner arrives with pickup code → hand off
6. **Wallet** — Fund from bank (Paystack) → spend on orders → tips → withdraw to Opay/Palmpay/GTB (Paystack Transfers)
7. **Referral** — Share code (e.g., NZUBE2024) via WhatsApp → invitee signs up + completes first errand ≥₦500 → both earn ₦500

## Business model (from pitch mockup)

- **Delivery fees**: ₦800–₦3,500 depending on distance
- **Vendor commission**: 10%
- **Surge pricing** during rush hours (post-MVP)
- **Diaspora Mode**: FX spread + slightly higher delivery fee
- **Market size** (per pitch): ₦2.1T logistics market, 21M+ Lagos population reference, 65% smartphone penetration
- **Pilot target**: Q1 2027

## Mockup traceability

All source mockups live in `errand app/`. Map from feature area to file:

| Feature / screen | File(s) |
|---|---|
| Customer home + Zipu m + tracking (base) | `Errand-app-UI-UX-design.html` |
| Light + dark mode variants | `Errand-app-UI-UX-design (2).html` |
| Diaspora Mode flow (initial) | `Errand-app-UI-UX-design (3).html` |
| Diaspora Mode UX fixes (payer/recipient split, SMS preview) | `Errand-app-UI-UX-design (4).html` |
| 30s explainer video | `Errand-app-UI-UX-design (5).html` |
| Runner app (dashboard, offer, active delivery, earnings, rating) | `Errand-app-UI-UX-design (6).html` (Runner App) |
| Vendor panel (Mama K Kitchen — orders, menu, earnings) | `Errand-app-UI-UX-design (7).html` |
| Vendor panel (Eke Umunnachi — orders, menu, market switcher) | `Errand-app-UI-UX-resumed (3).html` |
| Vendor order queue (mobile, bilingual toggle) | `Errand-app-UI-UX-vendor (14).html` |
| Vendor inventory (stock units, low-stock alerts) | `Errand-app-UI-UX-resumed (17).html` |
| Live tracking (animated route) | `Errand-app-UI-UX-resumed (6).html`, `Errand-app-UI-UX-resumed (11).html` |
| Live tracking (Google Maps integration + real coords) | `Errand-app-UI-UX-resumed (7).html` |
| Post-delivery rating + tips | `Errand-app-UI-UX-resumed (8) copy.html` |
| Business pitch deck | `Errand-app-UI-UX-resumed.html` |
| Referral program | `Errand-app-UI-UX-resumed (16).html` |
| Customer dashboard variant | `Errand-app-UI-UX-dashboard (13).html` |
| Wallet | `Errand-app-UI-UX-wallet (13).html` |
| Admin panel | `Errand-app-UI-UX-admin (15).html` |
| Chat/brainstorm files | `Figuring-out-project-chat*.html` (may be duplicates — verify before building from them) |
| Unknown | `Facebook.html` (oversized, unclear purpose — confirm relevance) |
