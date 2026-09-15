# What the tour is worth, and what it is not

**An improvement plan for all four sides, drawn from the Glovo Lagos tour of 2026-09-15, judged against our own files.**

---

## What Glovo's structure teaches

Eight things in that tour are structural rather than cosmetic, and every one of them is a rule we could adopt tomorrow without adopting a single line of their copy.

**Every charge has a name and a reason.** The FAQ names the product fee as a management commission on the product cost, explains the delivery fee as distance-based, discloses the night surcharge at checkout and puts the per-bag fee on the store page _before_ the basket is built. We compute all of this and throw it away: `quote_order_pricing` returns a full `breakdown` (`supabase/migrations/20260911000002_pricing_engine.sql:476-510`), `customer_price_cart` passes it straight through (`20260912000001_order_creation.sql:1221`), and `CartPrice` in `apps/customer-pwa/src/lib/cart-pricing.ts` has no field for it. On a market day the same basket costs more than it did yesterday and the app gives no reason.

**A state is a time, not a flag.** "Closed until 10:30" instead of "Closed". Our `is_open` is `status = 'open'` and nothing else (`20260908000001_vendor_foundation.sql:345`), and `presentation.ts:455` says outright that nothing enforces declared hours anywhere.

**Falling short of a rule is priced, not refused.** A minimum order exists and missing it costs a fee; the order still arrives. Ours raises `below_minimum_basket` and the customer is shown a wall they can do nothing about.

**Every dead end has two doors.** A closed store raises a modal with browse-elsewhere and schedule-for-later. Ours renders a static Info box that invites the customer to browse a catalogue they cannot buy from.

**Delay is a first-class, visible state.** A banner when no courier is assigned, and a free cancel until one is. Ours falls through three empty dispatch attempts in milliseconds to `failed_no_runner` with a TODO where the refund should be (`supabase/functions/dispatch-order/index.ts`).

**What is charged for is the work already done.** Cancellation tiers are explained by who has already cooked, ridden or arrived. Ours withholds by stage and then pays that money to nobody: `customer_cancel_order` releases the rider, notifies them, and writes no vendor earning, no runner earning and no ledger row for the retained half (`20260915000002_customer_and_vendor_can_say_no.sql:218-268`).

**The product recruits its own supply.** Become a rider and register your business sit on the customer's home page. We have no door at all: `apps/vendor-pwa/src/app/unauthorized/page.tsx` offers a `mailto:` to a trader who has WhatsApp and no email.

**Help starts from an order and leaves a record.** A recent-order tile, then a ticket with a number. Ours is a WhatsApp deeplink and five FAQs.

## What it does not teach

The tour is a Lagos product and most of its surface area is scale machinery. Promotions carousels, top-seller rails, cross-sell dialogs, audience segmentation, promo-code expiry arbitration, a subscription tier, a B2B tier — these are answers to a catalogue of thousands and a customer base of strangers. We have nine open stalls, about seventy items, and a customer base where the buyer, the trader and the rider know each other by name. A campaign builder here is a screen for a decision that is made on the phone.

Four differences are load-bearing and quietly invalidate several of their mechanisms:

**No photographs.** Not one stall has one. Their card is a photo with badges on it; ours is text, so every trust signal we ship has to survive being read aloud in a sentence. That is why "9 of 11 would order again" beats a 4.6, and why a date somebody stood behind beats a crown.

**A different calendar.** Their week is Monday to Sunday. Ours is Eke, Orie, Afọ, Nkwọ — demand spikes on it, stalls physically leave on it, and prices move on it. `public.market_day()` and `MARKET_DAYS` already model it and almost nothing spends it. No competitor template will copy this because no competitor knows the place.

**No card rails underneath.** Their "buy anyway and reconcile later" works because a card authorisation is held and re-captured. We charge in full at placement, refunds go to the wallet by decision, and card refunds are a later build. So every mechanism of that shape has to be **pre-authorised at checkout or explicitly asked for** — never silently captured afterwards.

**Cash, and a trader rather than a business.** Cash is an optional method there and the default here, which makes rider debt the central operational risk rather than a footnote. And a market trader has no registry entry to check: "verified" can only ever mean somebody stood in the stall.

## What the sweep found that is not a feature at all

The most useful thing the tour bought us is not a feature idea. It is the discovery that we have a habit: we build the mechanism, ship it, and never build the last mile. The evidence is consistent enough to be a pattern worth naming.

| Built and paid for                      | Never wired                               |
| --------------------------------------- | ----------------------------------------- |
| `quote_order_pricing.breakdown`         | Discarded by the client on every order    |
| `pricing.market_day_multipliers`        | Ships at 1.0 on all four days             |
| `ledger_source.runner_incentive`        | Only writer is a settlement spread        |
| `public.announcements` + admin CRUD     | No app renders one                        |
| `packages/i18n` bundles                 | No file imports `@errand/i18n`            |
| `menu_items.name_ig`                    | Unreachable from any editor a vendor uses |
| `featured_listing` (sold at ₦15,000/mo) | Consulted by nothing                      |
| `referral.max_earnings_per_user_kobo`   | Read by nothing                           |
| `push_subscriptions`                    | No writer, no sender, no handler          |
| `notification_log` in-app rows          | Written for customers, read by nobody     |

Separately, the sweep turned up **nine live defects** that are not improvements but repairs. Each is placed in a tier below and named here so none of them gets lost in a feature list:

1. A cancel withholds money and pays it to nobody — not the stall that cooked, not the rider who rode. _(A-B1)_
2. `failed_no_runner` refunds nothing and is not cancellable, so the customer's money is stranded until an admin notices. _(A-B2)_
3. `runner_request_payout` has no debt check: a rider withdraws their whole wallet while owing Errand cash. _(R-B4)_
4. Vendor plan commission is never applied at settlement — we sell a rate we do not honour, and an admin exemption does nothing. _(Q17)_
5. `admin_create_vendor` defaults `status` to `'open'` while KYC is `not_started`, so customers can order from a stall that is structurally unable to accept. _(Q18)_
6. `settle__resolve_runner_fee` reads a deliberate zero as "not set" and pays the whole delivery fee — harmless today, a live mispayment on the first free-delivery promotion. _(A-B4)_
7. `admin_resolve_dispute` with outcome `delivered` can mint a delivered order that never settled, which `order_settlement_check` will refuse forever. _(A-B3)_
8. `quote_errand_pricing` still returns `budget_charged: false` after the budget started being charged. _(R-B1)_
9. `features.rain_multiplier_active` is dead in three places, and three settings describe the night window while two of them disagree. _(Q19)_

---

# Tier 1 — Quick wins

A day or less each, no new tables, no money moving. They can go out as one sweep branch.

## Customer

**Q1 · A closed stall says when it opens.**
Glovo shows the open state as a time; we show a bare range, or "Closed today". Add `opensLabel(opensAt, closesAt, now)` beside `formatHours` (`apps/customer-pwa/src/lib/catalogue/presentation.ts:459`) with exactly three branches: before today's `opensAt` → "Opens 7am"; after `closesAt` → "Opens tomorrow 7am"; inside the declared window but shut → **never a time**, "Closed now · usually 8am–6pm". Use it on the vendor card, the vendor page pill and the ClosedStalls fold.
_Where:_ apps/customer-pwa. _Effort:_ S. _Depends on:_ nothing; becomes automatically truthful when V-B1 lands.
_Guard rails:_ `vendors.status` stays the only definition of open. Compute `now` server-side in `hours.timezone` and pass it in like `getMarketDay()` does — never the phone's clock. No caching: the string is time-dependent and a service worker will serve it an hour later. **No market-week claim** — "Next open on Nkwọ" is a second definition of open, which both `presentation.ts` and `20260912000002_catalogue_reads.sql:25-30` forbid in writing. The market week may be stated as a fact about the market ("Afor Igwe trades on Afọ"), never as the stall's opening time.

**Q2 · A closed stall offers the two ways out.**
Their closed-store modal gives browse-open and schedule. Our `vendor/[id]/page.tsx` renders an Info box with no action. Put two links _inside that box_ — "Stalls open now" and "Send a runner instead" — as a server component. No auto-opening drawer: the customer reached this page deliberately, usually through a `<details>` fold that already said "Closed".
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rails:_ Two bits of plumbing are missing and must ship with it — `applyFilter` in `search/page.tsx` treats `open` and each category as one mutually exclusive value, so open-AND-groceries is not expressible today (link plainly to `/search?filter=open` until it is), and `errand/new/page.tsx` reads no `searchParams`. **Seed the errand with the market, never the stall** — pointing a rider at a stall we have just called shut produces a ride, a closed door, a cancellation and an unpaid trip. Scheduling is not offered: `orders.allow_scheduled` ships off for reasons its own comment states.

**Q3 · Explain the bill.**
Absorbs _"Say why the delivery fee is what it is"_ and _"Name the service fee"_. Add `breakdown` to `CartPrice` and `Quote`, render one always-on caption under the delivery row saying the mechanism ("base fee + 1.2 km from Afor Igwe") plus a conditional line when a multiplier is not 1 or `clamped_to = 'min'`; and give every fee row a tap target opening one shared drawer that explains each line in a sentence, reused on cart, checkout, the order money breakdown and the errand form. Zero new SQL — the numbers already cross the wire.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rails:_ Render a **whitelist**: `base_kobo`, `distance_kobo`/`per_km_kobo` as a sentence, `market_day`, `village_name`, `clamped_to`. Never `runner_fee_pct`, `min_order_source`, `fee_before_clamp_kobo`, `service_fee_pct`, `max_fee_kobo`. Never assert the weather — `pricing__rain_multiplier` is an operator switch with no weather source, so it is a "bad-weather rate", not "Raining". Name the service fee in ADR-004's own words, never in Glovo's phrasing. **No number is typed into the drawer**: every figure renders from `admin_settings_public`, and a sentence whose setting is missing hides itself. A basket under the minimum pays no fee today — say so plainly rather than inventing one.

**Q4 · A closed stall must never lead the list.**
Their closed cards are greyed and demoted. Ours says "Closed" and then outranks an open stall on distance: `getVendors()` orders only `distance_meters` then `rating_avg`, and search filters that list without re-sorting. Add `is_open` descending as the first key so every list inherits it, and in `search/page.tsx` render closed results after a small divider.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rail:_ Demotion is about order, never exposure — closed stalls stay visible, browsable and in search. And no paid or plan-based ordering is layered on top: ADR-004's rule applies on the vendor side too.

**Q5 · The cancel drawer says what has already happened.**
Their tiers are explained by the work done. Ours says "20% of ₦12,400, back in your Errand wallet". Write one sentence per tier branching on whether a rider is assigned: the stall has started; the food is made and waiting on the shelf; a rider has already set off.
_Where:_ apps/customer-pwa (`cancel-order.tsx` only — no migration, no view change). _Effort:_ S.
_Guard rail:_ **Attribute no amount to any party.** "₦810 of this covers Kingsley's trip" states a payment that does not happen — nothing reaches the rider on a cancel at any tier today. That sentence becomes true only after A-B1 makes the payment real.

**Q6 · People also add.**
Their product dialog carries a cross-sell row. Under each stall's group of lines on the cart, show up to four items from _that_ stall that are `can_order` and not already in the basket, ordered `is_popular desc, display_order, name`, each with the card's `+`.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rails:_ Do **not** filter on `is_popular` — `customer_catalogue_items` hardcodes it false for every inventory row (`20260912000002_catalogue_reads.sql:220-222`), so a filtered row is empty for exactly the grocery stalls the idea is about. Adding from the row calls the same cart mutation and re-runs `customer_price_cart` before any total is redrawn; no price is computed in the browser. Omit the row entirely when the stall has nothing left to offer.

**Q7 · The empty search box suggests what Umunnachi buys.**
One search field is their main way in. Ours shows the full grid when `q` is empty. Add a chip row above it: the last three searches from guarded localStorage, then a seeded set.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rail:_ **Derive the chips from live data, never a hardcoded word list.** `customer_vendors.tags` already returns up to three orderable item names per stall and `getVendors()` already fetches it — dedupe that union and take eight, so every chip is guaranteed to return a result and nobody has to maintain a list. Reuse the errand form's existing Quick-suggestions markup; drop a recent term that no longer matches.

**Q8 · A way off a stall page that does not have what you came for.**
Their store page never dead-ends. Ours stops after the last section grid. Add a closing section: three _open_ `VendorCard`s from `getVendorsByCategory(vendor.category)` excluding this one — `cache()`-wrapped, so no extra round trip — then the Zipu m row. Same at the foot of the cart when the basket is below minimum, **under** the "add ₦1,200 more" line, not above it.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rails:_ Open stalls only, using the same `is_open` the card uses. If the category has no other open stall, render the Zipu m row alone rather than an empty heading. Update the route's `loading.tsx` so the block does not pop in after the shelf has painted.

**Q9 · Share and earn at the moment it lands.**
Theirs is a permanent profile row. Ours is too — and only that. Add the share action under the rating on a delivered order, with the WhatsApp text pre-written in Igbo and English, and a `?ref=` link that prefills the existing entry field.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rails:_ It renders **below** the rate-and-tip block and never before the tip has been offered and answered — the rider's money is asked for first. `?ref=` prefills; it never calls `customer_apply_referral_code` on load. No new settings: the cost is exactly the reward ops already chose. Drop the separate wallet line — `settle__referral` already writes "<name> you invited placed their first order" on the credit row.

**Q10 · Answers before a phone call.**
Their help is layered, human last. Our `/support` already has five `<details>` answers; add five more — how the delivery and service fees are worked out (linking to Q3's drawer so there is one explanation), what happens when a stall cannot fulfil after accepting, that a tip is post-delivery and 100% the rider's, how a referral code works, what to do when the OTP will not arrive.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rail:_ **No content table and no admin prose editor.** Every number renders from `admin_settings_public` — the cancellation tiers straight off `orders.cancellation_refund_pct`. Ops changes a setting and the wording follows, so copy can never promise a refund the database will not pay.

**Q11 · A new stall reads as new, not unrated.**
They badge NEW where a rating would sit. Every one of our stalls launches at `rating_avg 0.00 / ratings_count 0`, and `vendor-card.tsx:83` renders a blank corner for all of them. Derive the state from `created_at` (already on `customer_vendors`) against one public setting.
_Where:_ apps/customer-pwa + one `admin_settings` key. _Effort:_ S.
_Guard rails:_ Render it in the **bottom-right rating slot**, not the single top-left pill slot — at launch a New badge there would evict "Today", the most differentiating thing on a four-day-week card. Derived only: no boolean column, no admin toggle, nothing sellable. Note in the vendor runbook that re-creating a vendor row rather than reactivating it resets the badge.

**Q12 · Share an order as text.**
A diaspora payer proving to family that the order was paid. Compose a plain-text WhatsApp message on the existing order page — ref, stall, the lines `money-breakdown.tsx` already renders, total — through the `whatsapp://` deeplink the support and referral cards already use.
_Where:_ apps/customer-pwa. _Effort:_ S.
_Guard rail:_ **No public receipt URL.** Text survives 3G and leaks no landmark address in a village where everyone can find it.

**Q13 · Igbo item names.**
`menu_items.name_ig` and `inventory_items.name_ig` have been in the schema since day one, both vendor RPCs already accept and patch them, the admin editor already has the field — only the vendor drawers' zod schemas omit it and no customer surface reads it. Add the optional field to both drawers, the column to `customer_catalogue_items`, the second line on the product card, and `name_ig` to the search `.or()` clause.
_Where:_ apps/vendor-pwa, apps/customer-pwa, one additive view change. _Effort:_ S.
_Guard rails:_ Fold diacritics on both sides of the match so "okuko" finds "ọkụkọ" and the reverse, or the field is filled once and never found again. Strictly optional so it can never block a save; same trim and 1–80 cap as the English name; empty stored as null so the card line is absent rather than blank.

## Vendor and runner

**Q14 · Help that starts from an order, on the other two sides.**
The customer app already accepts `/support?order=E13996` and pre-writes the message. The vendor and runner pages build the same message with the sender's identity and no order. Accept `?order=` on both and add a "Get help with this order" row to the vendor order detail and the runner delivery screen.
_Where:_ apps/vendor-pwa, apps/runner-pwa. _Effort:_ S.
_Guard rails:_ Trim, length-bound and `encodeURIComponent` the ref before it reaches the `wa.me` href, exactly as the customer page does. Do not port the five-recent-orders tile: those pages are deliberately one-loud-thing.

**Q15 · Say the tipping etiquette out loud.**
Tipping is optional, couriers may decline, couriers must never ask. Our app says the pro-rider half in three places and the obligation nowhere. Add one topic to the runner support list and one line to onboarding.
_Where:_ apps/runner-pwa. _Effort:_ S.
_Guard rails:_ Copy only. **Do not build a refusal button routed through `admin__refund_to_wallet`** — that credits the customer out of Errand's margin while the rider keeps the money, and it is farmable. A real refusal is the exact inverse of `customer_tip_order` in one transaction, and it is not this ticket. There is no "Know Your Rider agreement" in the repo; the two surfaces that exist are support topics and onboarding.

## Admin and ops

**Q16 · _(folded into Q17)_**

**Q17 · Honour the vendor's plan commission.** _(Live defect 4)_
Settlement reads `coalesce(v_vendor.commission_pct, pricing.vendor_commission_pct)` (`20260911000001_money_foundation.sql:646-647`) and never calls `vendor_billing_resolve`. The runner side does this correctly. So a stall paying ₦15,000/month for Pro is charged the default anyway, and an admin exemption does nothing. Add `vendor_commission_resolve` mirroring `runner_commission_resolve`, change the one coalesce, and show the effective rate on the vendor's own billing page.
_Where:_ supabase/migrations, apps/vendor-pwa. _Effort:_ S.
_Guard rails:_ Clamp the resolved rate to [0,100] at the call site, the way `settle__runner_commission`'s result already is. A resolver exception must never block a delivery and must never fall back _upward_: fall back to `vendors.commission_pct` and say so in the ledger note and the `order_events` payload. Record the effective rate **and its source** on the settlement event — "a settled order keeps the rate it settled at" is only auditable if the rate was written down. No backfill.

**Q18 · A stall is not open because an admin created it.** _(Live defect 5)_
`admin_create_vendor` defaults `status` to `'open'` (`20260907000002_admin_rpcs.sql:458`) while KYC is `not_started`, so the stall is visible, cannot accept in the app, and `orders_auto_decline_stale` cancels and refunds the customer five minutes later. Create at `pending_review` and make opening the stall a deliberate step after approval. In the same change, retire `admin_verify_vendor` as an independent writer of `is_verified` — route it through `admin_review_kyc`, which already records reviewer, timestamp and note — and add an `ops_visit` KYC requirement (a row, not a migration) so the customer-facing tick means somebody stood in the stall.
_Where:_ supabase/migrations, apps/admin-web. _Effort:_ S.
_Guard rail:_ One path to the tick, and every tick carries a name and a date. Verification here is not a registry lookup and never can be.

**Q19 · One night window, not three.** _(Live defect 9)_
`pricing.night_multiplier` is gated on `hours.night_surge_start/end` while `hours.platform_close` is still seeded with "above this, night surge kicks in". Add `support`-style structured `hours` keys, keep the display string, and delete `features.rain_multiplier_active` in all three places it lives (`admin_settings` row, `feature_flags` mirror, `key-meta.ts` entry).
_Where:_ supabase/migrations, apps/admin-web. _Effort:_ S.
_Guard rails:_ Do **not** relabel `hours.platform_open/close` as "orders refused outside these hours" — nothing enforces them. Either label them "displayed, not enforced" or implement the refusal in `place_order` in the same change. Check the dual-approval list before removing the key, drop all three mirrors together so the settings page does not 404, and leave an `audit_log` row.

**Q20 · The referral cap gets a reader.** _(Live defect adjacent)_
`referral.max_earnings_per_user_kobo` was seeded, documented and never read — our own findings say so. Enforce it inside `settle__referral`.
_Where:_ supabase/migrations. _Effort:_ S.
_Guard rails:_ **Refusing must never raise.** `settle__referral` runs inside `runner_confirm_delivery` before `order_settlement_check`; an exception would roll back a completed delivery over a marketing cost. Return `{"applies": false, "why": "over_cap"}` in the shape the other non-applying branches use and mark the referral `ineligible` with a reason. Count the cap over credited `referral_credit` wallet rows joined by `related_referral_id` — the same sum `admin_referrals` shows — so ops and the control never disagree. **The velocity check only ships alongside an admin path that can credit a cleared referral**: today clearing a flag re-pends a referral whose qualifying order has passed, so the seam never runs again and an honest referrer is never paid.

**Q21 · Featured stops jumping the queue.**
`vendors.is_featured` is an admin toggle and `apps/customer-pwa/src/app/(customer)/(shop)/page.tsx:47` hoists it above nearer stalls — which is exactly what ADR-004 forbids on the rider side. Sort within distance band and make `is_featured` a tie-break inside it. Write one honest sentence in the vendor Billing page describing what the listing benefit actually does.
_Where:_ apps/customer-pwa, apps/vendor-pwa. _Effort:_ S. _Unblocks:_ V-B7.
_Guard rail:_ Be honest about the size of it. If a within-band tie-break among nine stalls is all `featured_listing` can deliver, the plan's recommendation is to drop it from the Pro plan's feature list and reprice the plan on levers that pay — not to invent a sort nudge to justify ₦15,000/month.

**Q22 · Announcements get a reader.**
The table, the windowed audience-scoped RLS policy, the three RPCs and the admin CRUD all exist; grepping the three PWAs for "announcement" returns nothing. Add one shared `<AnnouncementBanner>` to each app's layout, dismissible per announcement in localStorage, one at a time.
_Where:_ apps/customer-pwa, apps/vendor-pwa, apps/runner-pwa; one additive `severity` column. _Effort:_ S.
_Guard rails:_ Render the title plus one truncated line — `body_md` allows 5000 characters of markdown and a top bar at 360px is not the place for it. **A banner is information, never a price or a payment**: a promise made in a banner and not in `platform_ledger` is exactly the unrecorded money the money build ended. Require `ends_at` on anything high-severity. Decide the anonymous case explicitly — the read policy joins `user_roles` on `auth.uid()`, so a signed-out browser sees nothing; either accept that and say so in the admin form, or add a separate policy. Do not weaken `announcements_audience_read`.

**Q23 · Each side gets its own support line, and an honest out-of-hours state.**
`support.hours` is a display string every page prints and never compares against the clock, so at 23:00 a rider reads opening hours next to a live WhatsApp button. Add `support.open` / `support.close` in the same shape as `hours.platform_open/close`, plus exactly one optional override: `support.runner_phone`, null by default.
_Where:_ three PWAs, supabase/migrations. _Effort:_ S.
_Guard rails:_ Every override is nullable and falls back silently, so a forgotten key is invisible rather than a dead link. **Out of hours, WhatsApp stays enabled** and the page says when it will be read — only the `tel:` action hides. Add a QA-sweep check that fails if `support.phone` is still the documented placeholder in a production project.

---

# Tier 2 — Builds

Each of these is a contract-and-agents build: a brief, a contract, parallel agents, findings. They are ordered within each side by dependency, not by value.

## Admin and ops — the money seams

### A-B1 · The cancellation money build

_Absorbs: "Cancellation tiers should pay the stall that cooked and the rider who rode", "A cancellation after a rider accepts must pay the rider's trip", "Unbundle the cancellation tiers", and the no-runner tier from "'No rider yet'."_

**What.** Make the withheld portion of a cancelled order reach the parties that did the work, and make the tiers reflect who has actually worked.

**Why.** Their tiers charge for what has happened; ours charges by stage name and keeps everything. Three specific failures: a stall that has cooked receives nothing at any tier (`order__cancel_release` only expires offers and releases the rider); a rider who has ridden to Eke receives nothing and loses the offer window; and `runner_offered`/`runner_accepted` both map onto the `ready_for_pickup` key (`20260915000002:199`), so a customer waiting because _we_ could not find a rider loses 80% of their money.

**Where.** supabase/migrations (the settlement core), apps/customer-pwa (the cancel drawer), apps/admin-web (revenue). **Effort:** L. **Depends on:** nothing. **Unblocks:** Q5's honest copy, A-B2's give-up path, A-B3's refund presets.

**Guard rails.**

- **Record the retained portion first.** Today a cancelled order writes exactly one ledger row — the negative refund — and the retained 80% is unrecorded income. Before any payout, write `platform:retained:<order>` as a positive `platform_ledger` row so the pair nets and the books stop understating Errand's take.
- **Split over the order's own components, not a flat share of `total`.** Retained `subtotal_kobo` to the vendor (capped at goods cost), retained `runner_fee_kobo` to the rider, `service_fee_kobo` to the platform. A flat 30% of a ₦12,000 basket pays a rider many times the trip, and pays it on orders where `runner_id` is null.
- **Pay the rider only when one accepted**, never on `runner_offered`; cap the call-out at `least(retained, settle__resolve_runner_fee(order))` so it can never exceed money that exists; one call-out per order by idempotency key; none when the rider ended the job themselves via `runner_report_problem`.
- **Component-aware refunds at the no-rider stages.** `refund_pct` is a single percentage of `total_kobo` and cannot express "refund the delivery fee in full, charge for the cooked goods". At `runner_offered` and at `runner_accepted` with nobody riding, refund 100% of `delivery_fee_kobo` and `service_fee_kobo` plus the stage's goods percentage of `subtotal_kobo`; every other stage stays on `total × pct`.
- **Gate the 100% branch server-side** on `now() - ready_at > orders.ready_pickup_timeout_minutes` read from the row, never a client flag.
- **Make `order_settlement_check` run on the cancelled path** rather than returning `{"skipped": true}`, balancing `total = refunded + vendor + runner + platform`. Prove it against `admin_settlement_recon` on a seeded order before merge.
- **The mapping lives in five places** that must move together: `customer_cancel_order`, `admin_cancel_order`, `apps/customer-pwa/src/lib/order-care.ts` `refundPctKey` (whose docstring exists to keep the drawer and the server agreeing), `key-meta.ts:730`, and `components/orders/types.ts`. Extend the policy-audit do-block to assert the new keys — a missing key reads as "refund nothing", which is the failure this build is about.
- **Bound it.** An admin setting caps daily platform spend on no-runner make-goods; past the cap the cancel still succeeds at 100% and raises an audit row. Surface each stall's cancellation-withheld income as a share of its delivered income on the admin revenue page, so a stall that has learned to mark "preparing" early is visible in week one.
- **Rewrite `apps/runner-pwa/.../support/_lib/topics.ts:58`** — "Nothing is taken off you and nothing is added" becomes a lie the day this ships.

### A-B2 · Dispatch that keeps looking

_Absorbs: "Stop killing an order in under a minute", the banner half of "'No rider yet'."_

**What.** A holding state between dispatch attempts, a visible "still looking" state on three surfaces, and an automatic refund when the search genuinely expires.

**Why.** Their delay banner exists because failing to reach couriers is the expensive failure. Ours makes three attempts at 3/5/8 km — which in a village cluster is the same handful of riders three times — and falls through to `failed_no_runner` in milliseconds, with a TODO where the refund should be. `order-display.ts` then says "No rider was available", and `failed_no_runner` is excluded from `CANCELLABLE_STATUSES`, so the customer's money is stranded.

**Where.** supabase/functions/dispatch-order, supabase/migrations, three PWAs. **Effort:** L. **Depends on:** A-B1 (the free-cancel tier). **Unblocks:** the delay banner's honesty, and R-B2's value.

**Guard rails.** Re-dispatch takes `pg_advisory_xact_lock` on the order and skips any order with a `runner_offers` row still pending — `offerToRunner` has no guard against a live offer, and two accepts on one order is a settlement problem, not a UX one. The vendor's banner carries their existing `vendor_reject_order` out at 100%, so a stall holding cooked food for a rider who is not coming is never trapped by our retry window. `dispatch.search_minutes` is an admin setting with a hard ceiling, and the retry writes one capped `dispatch_events` row per attempt. On expiry, **refund 100% automatically** through `admin__refund_to_wallet` with an idempotency key — a platform failure to find a rider is not a stage the customer should be charged for. The customer banner is driven by the order's existing realtime subscription, not a new poll; the elapsed flag is computed server-side from `ready_at`, never by comparing a drifted handset clock.

### A-B3 · Care in admin

_Absorbs: "A care queue in admin", "Refund-abuse caps", "The stall hears the complaint"._

**What.** A `/care` route listing disputed orders by age against the 48-hour window, the customer's photo inline, the money tab one click away, resolution presets, per-customer care stats, and a vendor-side answer.

**Why.** The care build gave customers a way to complain and gave ops no place to see complaints arrive: 27 admin routes and not one of them is a queue — only a badge on the orders table and two dialogs. Ops here is one or two people with a phone; "remember to filter the orders table" is not a process.

**Where.** apps/admin-web, apps/vendor-pwa, one storage policy, one view. **Effort:** M. **Depends on:** A-B1 (so the presets know what the platform eats). **Unblocks:** R-B3.

**Guard rails.**

- **No tickets table and no new order status.** `/care` is a filtered view of `orders where status = 'disputed'` reusing the existing table components. Presets compute fractions client-side and call the existing `admin_resolve_dispute` — `admin__refund_to_wallet` is revoked from `authenticated` and cannot be called from a preset.
- **Do not expose the `delivered` outcome** until care-build loose end 11 is closed: that path stamps `status` and `delivered_at` without calling any of the five seams, minting a delivered order that never settled. It has not bitten us because resolving is currently awkward; a one-tap queue makes it daily. Fix it in this build or hide the outcome.
- **Show what the platform eats before confirming.** A refund is a negative ledger row, so the figure is computable; anything above `care.max_refund_kobo` takes a typed confirmation.
- **Care stats are annotation, never automatic denial.** `admin_customer_care_stats` gives orders, cancels after acceptance, disputes opened, disputes upheld and 30-day refund kobo, plus a flag array shaped like `referrals.fraud_signals`. A flagged customer can still complain exactly as before; the only thing that changes is that a large refund to them needs a second admin, reusing the `requires_dual_approval` shape already gating `runner.cash_enabled`. Do not build a `needs_review` state — nothing auto-refunds today, and a cap nobody reads is the `referral.max_earnings_per_user_kobo` mistake repeated.
- **The vendor's answer is evidence, not a gate.** A storage read policy scoped to `disputes/<order_id>/` for that order's vendor **while the order is disputed** — never bucket-wide; the drawer shows the customer's first name only, no phone, no address. Two buttons ("That is on us" / "That is not what we sent") plus an optional note, no deadline that blocks the customer's outcome. The stall's agree-rate is displayed to ops as information only: no chargeback, no commission change, no ranking effect. Charging a stall for a lost dispute is a money decision and belongs in an ADR.

### A-B4 · The delivery-fee lever

_Absorbs: "A delivery subsidy the settlement check can survive", "Free delivery as a promotion", "Tell the rider why this trip pays more"._

**What.** Lift the `runner_fee_pct_of_delivery` clamp now that the negative-margin row exists; add `pricing.free_delivery_over_kobo` and a named runner-side market-day uplift; persist the pricing breakdown so both the customer's caption and the rider's chip read the same stored numbers.

**Why.** ADR-005 split the two fee columns specifically so a free-delivery promotion would not need another migration on a live money table, and settlement already writes the spread in both directions — positive as `adjustment`, negative as `runner_incentive` (`20260911000001:700-716`). Nkiru's finding said the clamp would be lifted once settlement could record a subsidy. Settlement can. Nobody went back. Meanwhile Nkwọ is when rides are longest and riders scarcest, and the one lever that fills those trips is paying a rider more than the customer pays.

**Where.** supabase/migrations, apps/admin-web, apps/customer-pwa, apps/runner-pwa. **Effort:** M. **Depends on:** nothing. **Unblocks:** the customer loyalty idea, any free-delivery campaign, and the retirement of most of the promotions cluster.

**Guard rails.**

- **Lift both clamps** — `pricing__runner_fee_kobo:318` and the `v_runner_pct` assignment at `:459` — or the quote and the helper disagree.
- **Compute `runner_fee_kobo` from the PRE-promo fee** and only then zero the customer's line; assert in the RPC that the rider's pay is unchanged by a promotion. A naive free-delivery promo under today's code pays the rider ₦0 for a trip they still ride.
- **Fix `settle__resolve_runner_fee`** — `coalesce(runner_fee_kobo,0) > 0` reads a deliberate zero as "not set" and pays the whole delivery fee. Harmless today, a live mispayment on the first promotion. _(Live defect 6.)_
- **Commission on the un-subsidised fee** — `least(runner_fee_kobo, delivery_fee_kobo)` — so Errand never tops a rider up ₦200 for riding in the rain and immediately keeps ₦20 of it. Say so on the trip card.
- **Derive the free-delivery threshold, do not type it.** At today's settings, break-even is nearer ₦4,800 than ₦3,000: 10% commission plus a capped 2.5% service fee on a ₦3,000 basket is ₦375 against a ₦600 giveaway. The admin screen computes the floor live and refuses a lower threshold without an explicit override and a reason.
- **Per-order subsidy cap and a daily ceiling**, enforced in the quote, so a mis-set percentage costs one day rather than one month; `runner_incentive` broken out by day and market day on the admin revenue page.
- **Exclude custom errands** from any basket threshold — the "subtotal" there is the customer's own goods budget and the threshold is met by naming a bigger one.
- **The rider's chip renders only from `orders.pricing_breakdown` as stored at quote time**, never a live call at offer time, and is suppressed entirely at ×1.0. `place_order` currently discards the breakdown it is handed; persisting it also answers "why was this order's fee this much", which nothing can answer today.
- The threshold pill on the stall card carries **no number the server has not quoted** — the struck fee and the "₦400 more for free delivery" line live in cart and checkout, where the trip has actually been priced.

### A-B5 · The pricing sandbox

**What.** `admin_price_preview(_overrides jsonb)` showing old price versus new price per route, per market day, wired into the approval flow.

**Why.** The fee is a product of four multipliers and a clamp, each its own setting, and the admin page is a flat key registry showing no resulting price. A plausible-looking edit doubles a price on one market day only.

**Where.** supabase/migrations, apps/admin-web. **Effort:** M.

**Guard rails.** **Do not write settings to preview settings.** Refactor the arithmetic into a pure `pricing__fee_kobo(...)` that both the live quote and the preview call, the preview passing proposed numbers as arguments — no transaction games, no row lock on the hottest settings rows, and the preview cannot drift from the real price because it _is_ the price. Draw sample routes from real delivered orders (shortest, median, longest, plus the last errand), never invented coordinates. Admin-only, `stable`, writes nothing; never granted broadly, since it would otherwise let any signed-in user enumerate pricing internals. **Set `requires_dual_approval` on the five keys that actually move a live price** in the same migration — `night_multiplier`, `surge_zones`, `rain_multiplier`, `market_day_multipliers`, `runner_fee_pct_of_delivery` — because today none of them is flagged and there is no approver to show a preview to.

## Customer

### C-B1 · Wallet credit pays part of a bill

**What.** The wallet becomes a credit applied before the payment method, not a rival to it: `customer_price_cart` returns `wallet_applied_kobo` and `payable_kobo`, checkout shows "₦620 from your wallet" above the method picker with a switch to hold it back, and `place_order` debits the wallet and charges the remainder.

**Why.** This is the piece that makes the refund policy real. Every refund, referral credit, dispute settlement, vendor rejection and errand change lands in the wallet by decision — and today the only way to spend a ₦700 credit is to have a basket that happens to fall under ₦700. `pay__wallet_move` raises `insufficient_wallet_balance` on any shortfall and checkout sends the customer to top up. Money we owe people currently looks like a broken promise.

**Where.** supabase/migrations, apps/customer-pwa. **Effort:** M. **Depends on:** nothing, but its value compounds after A-B1 and A-B2 start issuing refunds.

**Guard rails.** Add `orders.wallet_applied_kobo`; `orders.payment_method` keeps naming the method that paid the remainder, so `settle__payment_mode` is untouched. **While `runner.cash_enabled` is false, allow a wallet part-payment only with card or transfer**, enforced by a trigger. Before cash is ever switched on, `settle__runner_debt` must reduce the rider's claim by `wallet_applied_kobo` — it derives the claim from vendor net plus platform take, so otherwise the rider is billed for money they never collected at the door. Cap every refund path at what was actually collected. Keep the wallet debit and the card capture on distinct idempotency keys under the order id so a webhook replay cannot double-debit.

### C-B2 · The basket floor becomes a price, not a wall

_Absorbs both the customer and vendor versions of the small-basket fee._

**What.** Below the floor, the quote returns a small-basket fee and the order proceeds: "₦300 short of the ₦2,000 minimum — add ₦300 more, or pay ₦150 to have it brought anyway."

**Why.** Their minimum is a fee, not a refusal. Ours raises `below_minimum_basket` and `cartPriceMessage` turns it into a dead end. A paint of garri and a bottle of palm oil against a ₦2,000 groceries floor is a refused cart that earns nothing for the stall, the rider or Errand.

**Where.** supabase/migrations, apps/customer-pwa, apps/vendor-pwa, apps/admin-web. **Effort:** M. **Depends on:** nothing.

**Guard rails.**

- **Carry the charge inside `orders.service_fee_kobo`**, named separately in the breakdown. A fifth money column fails `order_price_check` at placement and `order_settlement_check` at delivery; inside the service fee, the existing platform-ledger write, the refund path and the invariant all work unmodified.
- **Compute the shortfall against the PLATFORM category floor only.** The vendor sets `min_order_kobo` themselves; computing against it lets a stall raise its floor to ₦10,000 and harvest a capped fee on every order. The vendor's own floor keeps deciding whether to _refuse_, and may only be unlocked by a fee if that vendor opts in (`vendors.allow_small_basket`, default false, editable in their own settings) — a stall's protection for its prep time is not ours to sell.
- **Cap the fee at the gap** — never ₦150 to close a ₦40 shortfall. Null per category restores the hard block. `runner_fee_kobo` is untouched.
- **Be honest about what it unblocks.** The binding constraint on a ₦300 basket is not the floor, it is `pricing.min_delivery_fee_kobo` at ₦600. This build should be paired with an admin decision on that number, or we have unblocked a door the customer still cannot afford to walk through.

### C-B3 · The catalogue reads better

_Absorbs: the item drawer, the address-scoped ETA._

**What.** Tapping a product card opens a drawer with the description, a per-line note field and one primary button carrying the running total; and `customer_vendors` measures distance from the customer's default address instead of the village centre.

**Why.** Local units are the whole grocery vocabulary and a 154px cell cannot carry a description — `CatalogueItem.description` is fetched and rendered nowhere. There is no customer UI anywhere to write a per-line note, though `cart.ts` already carries one, `addItem` already accepts and trims it, and the vendor app already renders "Note: …" per line. Separately, the card promises an ETA measured from the village centre while checkout prices the real drop-off — the quiet lie the cart-pricing comments elsewhere were written to avoid.

**Where.** apps/customer-pwa, supabase/migrations. **Effort:** M.

**Guard rails.** Open the drawer only when it carries something the card does not — an item with a null description that is sold out opens nothing. **Do not re-print the unit or the low-stock line**: `ProductCard` already renders both, and duplicating them at two sizes is the Lot A finding again. Label the note for its real reader — on a vendor order it reaches the stall, not the rider — and bound it in the field's own words: it says _how_ an item is picked, never what is bought ("ripe ones, no pepper" / "This cannot add or change items — the price is fixed"), keeping the existing 200-char cap. For distance: scope by `customer_addresses.is_default` only, never a remembered checkout choice; resolve the point **inside the view's own `auth.uid()` lateral**, since `customer_vendors` is granted to `anon` and must never take a caller-supplied address id; one read on the home path; fall back to village centre then null. Ship the header label change in the same build — today the header shows the village name, so village-centre distance is at least honest about what it says.

### C-B4 · Recipient on an order

_Absorbs: "'Someone else is receiving this'", "Order for someone else"._

**What.** A toggle in checkout and the errand form — "Someone else is receiving this" → name, phone, a short note — surfaced to the assigned rider in place of the buyer's details.

**Why.** A son in Awka buying garri for his mother in Ozzuh is the ordinary case here. Addresses are landmarks, so the last hundred metres is a phone call, and the only number `runner_active_delivery` gives the rider today is the payer's. The structured fields exist only on `diaspora_orders` — which is an FX record with NOT NULL currency and rate columns and payer-only RLS, so it cannot hold this.

**Where.** supabase/migrations, apps/customer-pwa, apps/runner-pwa. **Effort:** M.

**Guard rails.** Put `recipient_name` / `recipient_phone` / `recipient_message` on `orders` (or a small `order_recipients` table), never in `diaspora_orders`; store the phone under the same at-rest treatment the diaspora column is marked for. Expose the pair **only through `runner_active_delivery` to the assigned rider while the order is live** — never a browsable order view, never after delivery. Default the toggle **off**; when off, the flow keeps its current tap count. **Prepaid only**: hide the toggle when `payment_method` is cash, so a rider never asks a grandmother for money her son already paid. Use the OTP machinery that already exists and is merely gated on diaspora — `delivery_otp_hash` is verified by `runner_confirm_delivery` and is written by nothing — issuing the code to the recipient's number, **with a fallback**: after a bounded wait the rider completes on proof photo plus an admin release and is paid normally. A code must never cost a rider a completed trip. One SMS per order, after payment succeeds, rate-limited, written as a `notification_log` row.

### C-B5 · The account page and the door out

_Absorbs: "Your account", "Customer identity re-verification and a phone-change path"._

**What.** One account page — the name a rider will read at the door (editable), the sign-in phone (read-only, pointing at the change path), and "Close my account" — plus an admin-assisted phone change for the customer who no longer holds the old SIM.

**Why.** Their Account is a plain list of what the platform holds. Ours has two rows, and a customer cannot fix the one field on the order a rider actually uses. SIMs get swapped and handsets are shared here; without a sanctioned path an admin will edit auth rows by hand with no record. And an in-app deletion route is a store-listing requirement we would rather design than bolt on.

**Where.** apps/customer-pwa, apps/admin-web, supabase/migrations. **Effort:** M.

**Guard rails.**

- Port the **existing** rider self-serve phone change (`updateUser` + `verifyOtp('phone_change')`, with the two already-allowlisted security events) rather than inventing one — and remember `runner_update_profile` refuses a phone key outright because only GoTrue may move `auth.users.phone`.
- The admin-assisted path is **a server action through the GoTrue admin API**, never a SQL RPC writing `auth.users` — that leaves `auth.identities` stale and can lock the customer out permanently. Mirror `profiles.phone` in the same action and revoke sessions.
- **Two admins**, reusing the `self_approval` shape; a mandatory evidence note; an `audit_log` row recording both numbers, both admin ids, the wallet balance at the moment of change and the note. That row is the platform's entire defence when it is disputed.
- `profiles.identity_review_at` blocks **spending** the wallet (inside the checkout RPC, not the UI) — not withdrawing, which customers cannot do anyway. A 48-hour cooling period, and an SMS to the _old_ number while it may still receive one.
- **Never a hard delete.** `wallets.user_id` cascades from profiles and `settle__components` reads the customer's refund leg out of `wallet_transactions` — a hard delete would make past settled orders stop balancing. The drawer files a request, refused while the wallet is non-zero, an order is live, or a delivered order is inside `disputes.window_hours`; approval **de-identifies** and leaves every money row intact. State a response window only if the admin surface to meet it ships in the same change.
- Surface phone-changes-per-admin-per-month on the audit page: the only workable control on a rare insider action is that somebody can see how often one person performs it.

### C-B6 · A stall page worth forwarding

**What.** A share action and a real openGraph card on the stall page, plus four generated facts under the catalogue.

**Why.** We have no ad budget and no app-store presence; every new customer arrives from a link somebody forwarded into a village or family WhatsApp group. The route's own `generateMetadata` comment already says "a vendor link gets shared on WhatsApp more than it gets tapped in the app" — and there is no openGraph anywhere in the repo.

**Where.** apps/customer-pwa. **Effort:** M.

**Guard rails.** The blocker first: `apps/customer-pwa/src/middleware.ts` passes no `publicPaths`, so the default `['/login','/auth']` applies and a signed-out visitor — and WhatsApp's preview crawler — is bounced to `/login`. Add **`/vendor` only**, never `/cart`, `/checkout` or `/orders`; RLS already permits the read. The card image is **generated** (name, market, open state on the brand ground), not a photo slot that will always be empty, cached and keyed on stall id plus open state so a 200-person group renders it once, and carrying no customer name or address. The four facts are four short lines, not accordion rows, and the delivery figure is the fee floor — a stranger has no village, and the page already handles that correctly.

## Vendor

### V-B1 · Stall availability on the four-day week

_Absorbs: the market-week schedule, the busy pause, the stall information sheet._

**What.** A stall schedule keyed to Eke/Orie/Afọ/Nkwọ, a timed "Busy — pause 30 min" state, and one drawer behind the stall header showing which market the stall trades on, its hours, its landmark and its notice.

**Why.** Today `is_open` is a switch somebody must tap, and `presentation.ts:452-457` says in a comment that declared hours are never used to decide anything. A trader who walks to Eke market on Eke day cannot tap a pill from the road, and with nine open stalls one phantom-open stall is 11% of supply lying — the customer orders, the accept deadline runs out, the order dies. Separately, the only relief a busy kitchen has is turning orders down, which our own vendor support copy warns costs them reach.

**Where.** supabase/migrations, apps/vendor-pwa, apps/customer-pwa, apps/admin-web. **Effort:** M. **Depends on:** nothing. **Unblocks:** Q1's label becoming truthful; any future scheduling.

**Guard rails.**

- **One schedule, not two.** No seven-day weekday grid — Umunnachi's week is the four-day one and a Monday/Tuesday editor is a screen nobody in that market thinks in. Default the market-day override from the stall's own market so the common case is zero data entry; the trader edits only the exception.
- **Compute the window at read time. No cron.** No scheduled job, no new `source` value on `vendor_attendance_events`, no thousands of synthetic audit rows — that log exists to answer "was the trader there", and filling it with machine rows makes it worse.
- **Opt-in**: a stall with no schedule row behaves exactly as today, so nobody is auto-closed by a migration. The manual pill wins for the rest of the current window in both directions and is recorded as the attendance event it already is.
- The derived state gates `place_order`'s `vendor_not_open` check and the customer grid **only** — it never touches an order already in the vendor queue, so a stall past closing still sees, cooks and hands over what it accepted.
- The pause is `vendors.paused_until` folded into the same read-time expression, so expiry needs no cron and no living phone; 15/30/60 minutes, capped at 60 in any rolling two hours, because past that the honest answer is "close the stall" — which is the action the attendance log exists to record. One attendance row when the pause is set, none when it expires.
- The information drawer publishes **no phone number.** A tap-to-call button on a stall page is a tap-to-disintermediate button, and `customer_vendors` excludes the stall phone by a written decision. The live switch always overrides the schedule visually, so a stale schedule can never contradict a stall being shut right now.
- Delete the comment at `presentation.ts:452-457` rather than leaving a lie in the file.

### V-B2 · The clock between accept and pickup

_Absorbs: "Ready-in estimate", "Waiting at the stall should be recorded"._

**What.** On Accept, one row of chips — 10/20/30/45 min — writes `orders.ready_eta_at`; the existing "I've arrived" tap becomes a real event; the vendor sees "Kingsley is outside — 6 min" on the order card; admin gets a lateness column.

**Why.** Their store page carries a time stat that is the store's, not the road's. Our customer ETA is `etaRange(distanceMeters, category)` off a hardcoded constant — a guess presented as a number — and it is the one fact only the trader knows and nobody has ever asked them for. The arrival tap already exists in the delivery step machine and throws the moment away "on purpose".

**Where.** supabase/migrations, apps/vendor-pwa, apps/runner-pwa, apps/customer-pwa, apps/admin-web. **Effort:** M. **Depends on:** nothing.

**Guard rails.**

- **Cut the rolling median prep stat.** With nine stalls a 30-day median may rest on three orders, and on a photoless card a fake-precise number is the loudest thing on it. Pre-select the stall's last chip so the common case is one tap; when `ready_eta_at` is null, fall back to today's `etaRange` so nothing regresses.
- **Do not hold dispatch back.** Dispatch only fires at `ready_for_pickup` today, so no rider ever waits outside a kitchen — the real cost is the mirror image: the food is cooked and _then_ the search starts, which is what produces `failed_no_runner`. Use `ready_eta_at` to dispatch **early**, behind `dispatch.pre_dispatch_lead_minutes` shipping at **0**, so behaviour is unchanged on day one and the change is a deliberate flip. Offer early dispatch only for a stall whose last N promises were kept. `runner_fee_kobo` is untouched — a rider is never paid less for arriving early.
- The arrival stamp counts as **verified** only when the rider's last location ping is inside the pickup geofence and fresher than `dispatch.location_freshness_seconds`; unverified stamps are recorded but excluded from any vendor-facing stat.
- The "stall is not ready" report is **non-destructive** — it notifies admin and leaves the order on the rider, sitting alongside the existing destructive `runner_report_problem`; one per order, rate-limited.
- **No waiting fee in this slice.** The moment a waiting fee exists it is new money on an order and `order_settlement_check` must account for it. Record the minutes for a month, then price them with the numbers in hand. The admin lateness column is read-only and wired to nothing.

### V-B3 · Amend an order instead of killing it

**What.** `vendor_amend_order(order_id, order_item_id, new_qty | remove, note)` — reduce or drop a line before pickup, reprice, refund the difference, and push a drawer to the customer with a short timer and a default of accept.

**Why.** Their courier-purchase rule adjusts and settles against a receipt rather than cancelling. `menu_items` carries no stock at all, so a kitchen discovers a shortfall by looking in the pot, and the one-item shortfall is the normal case — yet the stall's only exits are Decline and "Can't take this order", which kills the whole order. Our own reference doc states it: "Modify order / substitute / partial refund from the vendor: does not exist."

**Where.** supabase/migrations, apps/vendor-pwa, apps/customer-pwa. **Effort:** L. **Depends on:** nothing, though it shares the refund seam with A-B1.

**Guard rails.**

- **Reprice, do not just refund**: write new `subtotal_kobo`, recompute `service_fee_kobo` at the same rate, write the new `total_kobo`, and call `order__price_check` before returning.
- **Carve the amend refund out of the `v_refund` term in `settle__components` by idempotency-key prefix**, exactly as `errand-change:` already is — otherwise every amended delivered order fails `order_settlement_check`. Add an amended order to the migration's sanity block so an imbalance surfaces in the transaction, not in next month's recon.
- Use `admin__refund_to_wallet` with `amend:<order_item_id>` so two shortfalls are two refunds and a double-tap is one.
- `delivery_fee_kobo` and `runner_fee_kobo` are never touched — the road is the same length and the rider did not cause the shortfall.
- **Do not re-check `min_order_kobo`** on the amended basket: the customer has already paid and must not be blocked out of an order they are in.
- **Cap it** — an amend may not remove more than a configured share of the subtotal; below that the trader gets the reject sheet, so an amend cannot be a whole-order refusal in disguise. Every amend writes an `order_events` row and a `vendor_audit_log` row and counts toward the same reliability signal rejects do. Keep `vendor_report_issue` as the escape hatch.

### V-B4 · The vendor shopfront: a notice with an expiry

_Absorbs all three per-stall-notice proposals._

**What.** `vendors.notice_text` + `notice_expires_at`, edited beside the tagline in the existing store form with preset durations (today / until this market day ends / 3 days / 7 days max), rendered as one hairline row under the stall header and one line in the cart.

**Why.** "No gas today — cold drinks only", "no change for ₦5,000 notes", "closing early for the Nkwọ meeting" is how a market stall communicates, and today the trader's only channels are permanent marketing copy or a phone call after the order lands. It also gives a vendor a reason to open their app on a slow day, which is the honest problem with a vendor PWA at this scale.

**Where.** supabase/migrations, apps/vendor-pwa, apps/customer-pwa, apps/admin-web. **Effort:** S–M.

**Guard rails.** `vendors.tagline` already does the permanent half — do not build a second general-purpose field; the **expiring** half is what is missing. The view exposes `notice` as null once the expiry passes, so nothing needs a nightly job. Both columns need adding to the anon allowlist or the customer never sees them (`20260912000013` is the standing lesson that a privilege change can read correctly and do nothing). Write it through the existing `vendor_update_store` payload seam with the same validate-then-audit shape as `tagline` — owner PATCH on `vendors` was deliberately removed. **Reject a URL or a run of 7+ digits with `invalid_notice`**, so the disintermediation line ("call 080…, pay me direct") cannot be typed at all. **A notice may not announce a charge** — say so in the editor: the price is the server's quote. Admin sees every live notice with a one-tap takedown that also clears the expiry and blocks the field for 30 days. One live notice at a time; refuse a re-post of the same text within an hour of expiry so it cannot be renewed into permanence.

### V-B5 · Ratings that mean something

_Absorbs both recommend-percentage proposals and the vendor reply._

**What.** `recommend_pct` — the share of ratings at 4–5 — shown as "9 of 11 would order again · 11 ratings" on the stall page with the compact star kept on the card, "New stall" below the floor, and one private reply per rating from the stall owner.

**Why.** With twelve stalls a 4.5 built on three ratings is noise dressed as precision and every stall will sit between 4.3 and 4.8 — a scale with no discrimination. `vendor_ratings_summary` already computes the full histogram, so the vendor-facing half is a derived column.

**Where.** supabase/migrations, apps/customer-pwa, apps/vendor-pwa. **Effort:** M.

**Guard rails.**

- The customer card reads `vendors.*` through the anon allowlist and can never read `vendor_ratings_summary` (security-invoker, owner-or-admin). **Denormalise `recommend_pct` onto `vendors`** maintained by the same trigger that already keeps `rating_avg`, and add it to the allowlist.
- **Display-only.** The "Top rated" chip and the `recs.weights` ranking keep using `rating_avg`. Moving a sort onto the new number is its own decision, and if it ever happens it must exclude stalls under the floor and tie-break on `ratings_count` descending — otherwise one 5-star rating gives a brand-new stall 100% and the top of the list, which is trivially arranged in a village.
- **Never show the percentage without its denominator.** Suppress below 8 ratings; never let it drive a badge below 20.
- **The reply is private to the rater**, delivered on their own order detail — not a public reviews feed. There is no public review list in the customer app today, and in a cluster where the customer, the trader and the rider all know each other, publishing comments plus replies is a public argument between neighbours. `ratings.rater_id` is readable under a `using(true)` policy, which in a village is identifying.
- Reply capped at ~200 characters, plain text, same URL and digit-run rejection as the notice, one per rating, editable for an hour then frozen, every version audited, admin takedown on report. The rating itself stays unalterable, as the Ratings page already promises.
- **Fix the input at the same time or the output never changes**: `_vendor_stars` is an optional add-on to a rider-rating prompt gated on `runner_id is not null`. Make the stall its own question. Accept that "New stall" is the honest state for a while.

### V-B6 · What sold, and one screen to change every price

_Absorbs: "What sold — item-level sales", "A market-day price sheet"._

**What.** A `vendor_item_sales` view — units and naira, 7 and 30 days, broken out by market day — as a plain ranked table on the Today page; and one Prices screen listing the whole catalogue as name + a naira field, saved once.

**Why.** "How much do I cook for Nkwọ" is the single question a trader here actually has, and they are answering it from memory. And prices move on market day: editing items one drawer at a time on a 3G phone is the chore that ends with a stall quietly listing last month's prices, which becomes a customer complaint or a rider buying at a price that no longer exists.

**Where.** supabase/migrations, apps/vendor-pwa. **Effort:** M.

**Guard rails.**

- **Put the plain "what you sold" table under an ungated feature key.** `analytics` is in both `locked_features_when_lapsed` and `locked_features_on_platform_pct`, so gating it there hides the single most useful report from every stall on the default billing mode. Gate only the richer cut.
- Compute from **delivered** orders only, never cancelled, disputed or refunded ones; exclude orders whose customer is the vendor's own owner; require a floor of units **from distinct customers** before anything is labelled popular; recompute nightly.
- **Do not overwrite `is_popular`** — an admin already sets it by hand and the vendor RPC already patches it. Add a separate derived `is_top_seller` and have the customer sort read popular-or-top-seller, so a job never silently erases a human decision.
- Skip the separate Top-sellers carousel: `is_popular` already sorts the item to the top of its section, and a band of duplicated rows on an eight-item shelf costs a screenful of scroll.
- The Prices screen **saves through the existing per-item RPCs**, one call per changed item, so each change keeps its existing before/after `vendor__audit` row with the actor and one bad line fails alone. **Do not add a `price_change_events` table** — the audit row and `order_items`' price snapshot already record this twice. A confirm drawer names the count and lists every before → after; a move beyond a threshold in `admin_settings` needs a second explicit confirm; percent changes apply only to ticked rows with a preview. Drop the scheduled sheet: the trader edits on the morning of the market, which is when they already open the app.

### V-B7 · Standing, verification and what the card claims

_Absorbs: "Make the paid featured listing mean something", "Stall standing that is earned", "A price-checked stamp"._

**What.** `vendor_score` on the rider's rolling-30-day shape (delivered orders, rating, avoidable cancellations, waiting past the stall's own quoted prep time), the `featured_listing` entitlement wired as a within-band tie-break, and `vendors.prices_checked_at` / `prices_checked_by` set when ops walks the market.

**Why.** ADR-004's sentence should read the same for a stall as for a rider: money buys rate and speed, performance buys reach. Today home placement is granted or sold, never earned, and the catalogue cannot consult an entitlement at all (`vendor_billing_resolve` is self-or-admin and revoked from anon). And with no photographs, a date somebody stood behind is a cheaper and more honest trust marker than a star average built on eleven ratings.

**Where.** supabase/migrations, apps/customer-pwa, apps/vendor-pwa, apps/admin-web. **Effort:** M–L. **Depends on:** Q21, V-B2 (prep-time promise), V-B5 (rating input).

**Guard rails.** Only vendor-caused events count — customer and admin cancels, and auto-declines while the stall is marked closed, are excluded. A **tail floor**: with nine stalls and six home tiles, rotate the bottom rather than freezing the same stalls off the page. Admin grade override with a reason and an expiry. **The score attaches to no money at all** — no commission change, no fee, no plan discount — so nothing about it can be sold or disputed as a charge. The entitlement reaches the catalogue through a trigger-maintained denormalised column on `vendors`, added to the anon allowlist. For the stamp: word it as observation, never warranty, and **never call it "price match"** — that word implies a refund we have not built; a trigger clears it whenever any `price_kobo` on that vendor changes, so the stamp cannot outlive the prices it certified; the admin list is ordered oldest-first so the screen shames itself.

## Runner

### R-B1 · The errand build

_Absorbs: "The rider asks to spend over the errand budget", "The 30% rule for errands", "Errand overspend tolerance", "One errand, three stalls", "The errand receipt the customer paid for is never shown to them", "An errand offer must tell the rider how much of their own money they will front"._

**What.** Five things that make Zipu m survive contact with a real market: a pre-authorised headroom above the budget; an in-app ask-and-approve above it; spend recorded per shop rather than once; the proof photo shown to the customer and to admin; and the budget disclosed on the offer card before the rider accepts.

**Why.** Zipu m is the differentiated product and this is its most common real-world failure. `runner_record_errand_spend` refuses any spend above budget with the hint "Ask the customer to approve the extra before buying" — against a flow that does not exist, so the rider's only recourse is a phone call to ops, his own pocket, or abandoning. Prices move ₦200 on a bag of garri between Orie and Afọ, and nobody in these markets issues a receipt. One errand is routinely fish at one stall, pepper at a second and a recharge card at a kiosk; `runner_record_errand_spend` writes once and refuses a second call. The customer sees a wallet credit with no picture attached to the most trust-sensitive moment in the product. And `errands.max_budget_kobo` is ₦50,000 with its own comment saying the number is really "how much of their own money may a rider be asked to front" — a fact the offer card hides for the fifteen seconds in which the rider decides.

**Where.** supabase/migrations, apps/runner-pwa, apps/customer-pwa, apps/admin-web. **Effort:** L. **Depends on:** nothing.

**Guard rails.**

- **Fund the headroom up front, never after.** Charge `budget × (1 + tol)` capped at an admin ceiling at checkout, show it in naira on the errand form ("We hold up to ₦2,200. You get back whatever is not spent."), and `runner_record_errand_spend` needs no new arithmetic — it already accepts anything up to `budget_kobo` and `settle__errand_goods` already returns the change through `errand-change:<order_id>`. `order_settlement_check` balances by construction and no new component exists. **A silent wallet debit at settlement is forbidden**: the wallet may be empty, `apply_wallet_transaction` raises `insufficient_funds`, and that exception would abort `runner_confirm_delivery` at the door — reviving exactly the bug the reimbursement build killed.
- **Tolerance as `least(budget × pct, max_kobo)` with a floor**, both admin settings, both public so the form can show the ceiling in naira. A flat 10% is ₦10 at our ₦100 minimum and ₦5,000 at our ₦50,000 maximum.
- **Above the ceiling, the rider asks before paying.** `runner_request_budget_increase(order, requested_kobo, proof_path, note)` writes an `order_events` row; the customer's order page shows Approve / Decline / Buy what fits; auto-decline is a timestamp the rider's own card evaluates, not a job. Approve is **one transaction that does all four things or none**: debit the wallet, raise `custom_errand_details.budget_kobo`, raise `orders.subtotal_kobo` and `total_kobo`, write the event. If the wallet is short, the only options are "Buy what fits" or Decline — **no mid-delivery card top-up**, because a half-completed Paystack redirect while a rider stands at a stall is an ops call, not a feature. One increase per order, capped by `errands.max_budget_kobo`. Decline and timeout cost nobody: the rider has not paid yet, and neither counts against completion rate.
- **Spend lines without touching the money functions.** `errand_spend_lines` (order, seq, amount, proof path, `proof_kind` of receipt or goods_photo, where bought, note), with `custom_errand_details.reimbursement_kobo` maintained by a trigger as the sum — so `settle__errand_goods` and `settle__components` are not edited at all. Append-only, frozen at delivered, max 5, one photo per line, budget checked on the running total.
- **Ship the admin errand surface in the same build.** Admin has RLS read on `custom_errand_details` and not one page that shows a budget, a spend or a receipt — a flag with no reader is not a control. Errand tab on the admin order detail with lines, amounts, proof kind and signed URLs, goods_photo lines visible; plus spend-as-percentage-of-budget per rider over 30 days, because the real abuse is a rider who always spends to the ceiling with a friendly stall.
- **Mint the customer's receipt URL through a definer RPC** taking only the order id, checking the caller is that order's customer or an admin, returning a 300-second signed URL for delivered or disputed orders only. Never widen `runner_owns_folder` — that would open every rider's whole folder to customers, the mistake `20260915000003` explicitly refused. Tap-to-open thumbnail, never auto-loaded, labelled for what it actually is here ("the rider's photo of what they bought"), and the change row relabelled "Change returned" when the key is `errand-change:`.
- **The offer card carries the float.** Append `errand_budget_kobo` and `errand_description` to `runner_order_brief` (they flow to both offer and active-delivery views), render an errand variant of the takeover, and say the outlay is repaid **at delivery, not at payout**, because that is what `settle__errand_goods` does.
- **Derive the float ceiling from the grade the rider already earns** — one `errands.float_ceiling_by_grade` setting read by `runner__can_take_order`, the single gate dispatch and accept both already consult for cash debt. An admin-set per-rider column is ops work nobody in a nine-stall village will keep current, and grade-derived keeps ADR-004 intact. Keep a nullable override as an escape hatch.
- **Fix the stale `budget_charged: false`** the quote still returns, and the errand form line saying Errand does not hold this money — both are now false, and a UI built on them would lie. _(Live defect 8.)_
- Flag for the build: an errand cancelled after the rider has bought still has no repayment path. The ceiling limits the blast radius; it does not fix it.

### R-B2 · An offer that reaches a phone in a pocket

**What.** Web Push from the offer insert, a split between "is this rider available" and "is this GPS fix fresh enough to rank on", and an order-triggered SMS fallback.

**Why.** Almost every "no rider was available" in a nine-rider village is really "the app went to sleep". `location-pinger.tsx` pings only while the tab is visible and `find_dispatch_candidates` drops anyone older than 90 seconds, so a rider who is online with the screen off disappears from dispatch. Everything else in dispatch — grade, queue age, bands — ranks a candidate list this quietly empties. `push_subscriptions` has existed with RLS since day one and has no writer, no sender and no handler in the runner service worker.

**Where.** supabase/functions, supabase/migrations, apps/runner-pwa. **Effort:** L. **Depends on:** A-B2 (so a retried order has something to reach). **Unblocks:** X-B1's value, and the market-day reminder.

**Guard rails.** **Do not manufacture location freshness.** A service worker cannot read geolocation, and writing the last known point forward defeats the rule the freshness setting exists to enforce and then feeds a wrong distance into the customer's ETA. Instead split the concepts inside `find_dispatch_candidates`: a rider who is online with a stale fix stays a candidate, ranked below fresh-fix riders inside the same band and never used to quote an ETA. **SMS is triggered by the order, not the rider** — only after a full re-dispatch round has failed, to the verified riders nearest the pickup, one message per rider per order, with a per-order spend cap in `admin_settings`. Auto-return a rider to offline after N unanswered offers rather than leaving them holding candidacy. Every attempt writes a `notification_log` row with its provider result. VAPID and Termii keys in `.env`; the feature degrades to a visible "not configured" state rather than faking a send.

### R-B3 · Nobody is at the door

**What.** A typed no-show action on the dropoff leg: a ten-minute wait timer, startable only inside the dropoff geofence after a logged unanswered call, with the landmark note and the call button on the same screen, resolving through admin into a paid outcome.

**Why.** Today the honest rider who waited fifteen minutes and the rider whose bike broke down take the identical unpaid exit — `runner_report_problem` frees the rider, pays nothing, and hands ops a dispute. A paid outcome for a genuine no-show is what stops riders leaving goods with a neighbour to avoid the loss. Landmark addresses mean "behind the church, blue gate" routinely puts a rider two compounds away, which is why the timer must be slow and evidence-gated.

**Where.** supabase/migrations, apps/runner-pwa, apps/admin-web. **Effort:** L. **Depends on:** A-B3 (specifically, `admin_resolve_dispute` running the five seams).

**Guard rails.** **The rider's action moves no money** — it attaches evidence and moves the order to disputed, exactly as today. Release is an admin outcome that runs through `settle__resolve_runner_fee`, `settle__runner_commission`, `settle__payment_mode`, `platform_ledger` and `runner_debt_ledger`. **`order_settlement_check` must be extended to hold the new terminal status to the same balance as delivered rather than skipping it — if that extension is not in scope, this build is not in scope.** The fee releases only after the goods are confirmed back at the stall, so a rider cannot hold both the goods and the pay. Evidence is mandatory before the timer starts: proof photo, a GPS fix inside the geofence, a logged unanswered call. The customer's share comes from the existing `cancellation.refund_pct` `picked_up` key — which is already written and currently unreachable. The only return destination is the stall; there is no depot here.

### R-B4 · The cash desk, and the rider's cash screen

_Absorbs: "A cash order must say 'collect ₦X at the door'", "A cash desk: daily exposure, debt aging, and a payout that respects debt"._

**What.** `payment_method` and `total_kobo` on `runner_order_brief`; a "Cash — collect ₦4,250" line on the offer card and a "Collect ₦4,250 and confirm delivery" step; a debt-aware payout; one `/cash` screen; and `admin_record_cash_handin`.

**Why.** Cash is the market's default and the switch most likely to be flipped under pressure. The ledger is complete — `runner_debt_ledger`, the ceiling, the online and dispatch guards, the rider's `/debt` screen — and `grep` finds **zero** references to `payment_method` anywhere in the runner app. Flipping cash today would put riders at doors with no on-screen figure and no warning about what they now owe. And `runner_request_payout` checks speed, minimum, bank, open payouts and balance — and not debt: a rider withdraws their whole wallet while owing Errand cash. _(Live defect 3.)_

**Where.** supabase/migrations, apps/runner-pwa, apps/admin-web. **Effort:** M.

**Guard rails.**

- **Net, do not block.** Cap a payout at `balance − debt_kobo` under `runner.payout_nets_debt`, written as a paired wallet debit and a `repayment` row inside one transaction — never a silent deduction, or `runners.debt_kobo` and the wallet ledger drift and the recon lights up. **No platform ledger row**: the take was recorded at settlement and counting it again is double income. The rider sees the reason on the payout screen in their own words. A blanket block breaks "never gate the basics".
- `admin_record_cash_handin` writes the `repayment` row **plus an `admin__audit` row** naming the admin, amount and reference; above a threshold it takes a second admin, the same dual-approval shape already gating `runner.cash_enabled`. Write-off stays the separate deliberate act it already is.
- The attestation tap gates only the happy path: beside it sit "They paid less" / "They did not pay" routing into `runner_report_problem`, so a rider is never stuck at a door with a disabled button.
- The debt sentence is **rendered from what settlement will actually claim**, not recomputed in TypeScript, so the number at the door matches the number in `/debt`.
- **This build is a prerequisite, not permission.** `runner.cash_enabled` stays false, and the two open cash findings — a refund on a cash order paying the customer twice, and payout-while-in-debt — must both close before it is flipped. Say so in the migration comment so nobody reads a finished rider screen as a green light.
- One screen, not a dashboard: cash collected today, total outstanding, and one list of riders who owe, sorted by amount, readable at 360px. Skip aging buckets until a bucket holds more than one rider.

## Cross-cutting

### X-B1 · Notifications people read

**What.** `customer_notifications` and `runner_notifications` views mirroring the existing `vendor_notifications`, one mark-read RPC per app, and an honest badge.

**Why.** On a 3G phone, retention is whether the app tells you something before you open it. `runner__notify` already writes `channel='in_app'` rows with `{kind,title,body}` for customers at delivery, cancel, dispute and tip — and `apps/customer-pwa/.../notifications/page.tsx` renders an honest empty state saying there is no table. There is: `notification_log` has `read_at`, a partial unread index, self-read RLS and a rendered vendor view.

**Where.** supabase/migrations, apps/customer-pwa, apps/runner-pwa. **Effort:** M. **Unblocks:** the market-day reminder, the delay banner's reach, any SMS.

**Guard rails.** **No new table** — a separate `notifications` table would orphan the ~40 `runner__notify` call sites across the money, plan, debt, score and tracking migrations. **No SMS in this build**; when it comes, gate it on an ops-controlled allowlist of template keys (rider outside, cancelled, refunded), a per-user daily cap, and its own `channel='sms'` rows so the existing admin Notifications page shows cost and failures. Never put an OTP or an order total in an SMS to an unverified number. No new nav slot in the runner app — surface the rows in the existing account area and leave anything urgent where it already is.

### X-B2 · Support requests with a reference number

**What.** One `support_requests` table (requester, audience, related order, topic, body, open/closed, resolution note) with self-read RLS, an admin queue beside `/care`, and a "My requests" list under each app's existing support page.

**Why.** A rider whose payout did not land, or a stall owner charged commission on an order they declined, has no structured route today — the only "something is wrong" paths are the customer dispute and `runner_report_problem`, neither of which covers money, verification or account questions. And nobody can answer "how many people asked us something last week".

**Where.** supabase/migrations, three PWAs, apps/admin-web. **Effort:** M. **Depends on:** Q14 (which already gives the order context the row wants).

**Guard rails.** **WhatsApp stays the loud path.** The button writes the row _and then_ opens WhatsApp with the reference already in the prefilled message; "My requests" is a short list of reference, topic, date and state with the ops resolution note — not a second inbox and not a thread. **No SLA copy anywhere** — their partner side promises 24 hours and we cannot staff it. Rate-limit per user per day and cap the body in a check constraint. Auto-close past `support.auto_close_days` with a visible "closed without a reply" state so the count stays honest. A delivered-order complaint redirects into the existing dispute drawer — there is one dispute flow and it lives on the order. The row carries no money field and no refund action.

### X-B3 · Bilingual

**What.** Wire `@errand/i18n` behind a locale cookie in the customer and runner apps, restore the Language row as a drawer, and grow the bundles from ~40 scaffold keys to the spine: bottom nav, home section titles, cart, checkout, order stages, cancel and dispute reasons, support, the rider's offer card.

**Why.** `docs/PRODUCT.md` calls the platform bilingual and specifies "Continue • Gaa n'ihu"; `docs/ROADMAP.md` Month 1 still carries the unchecked toggle. next-intl is already a dependency of three apps and `packages/i18n` already ships `en.json` and `ig.json` — and no file in any `src/` imports it. Every month it stays unwired, more English-only copy is written that will have to be found again.

**Where.** packages/i18n, apps/customer-pwa, apps/runner-pwa. **Effort:** L. **Depends on:** nothing.

**Guard rails.** **Gate every Igbo string on a named native proof-reader**, with English live until they sign off — the existing bundle already carries `nav.orders = "Iwu"`, which reads as _law_, and the care build's standing rule is to add no unreviewed Igbo. Missing keys fall back to English, never to a blank or the key name. **Freeze and name the translated surface** and fail CI on a hardcoded string inside it, plus a key-parity check between the two files. **No Igbo on money or policy copy** — refund-by-stage wording, cancel and dispute reasons, commission and tip lines — until those are signed specifically; a mistranslated refund rule becomes a dispute ops pays for in cash. A screen is fully one language or fully the other, never half. **SMS stays out of the locale layer**: Igbo written properly carries ọ, ị, ụ, ṅ, which forces UCS-2 and triples the billed segments on the one message every user receives at every sign-in; price it at Termii's live rate before any Igbo SMS ships. Admin and vendor stay English until a vendor asks. Settle the dual-label question with the owner first — PRODUCT.md promises inline "English • Igbo" labels and ROADMAP promises a toggle, and shipping one silently retires the other. The glyph gate is already closed: `layout.tsx:12-15` records both faces checked against "Afọ · Nkwọ · Ọsọ · ₦12,400".

### X-B4 · Supply acquisition

_Absorbs: "The home page recruits riders and stalls", "Self-serve register your stall", "The home page should recruit riders", "The product recruits the other two sides", "Let customers tell us which stall is missing"._

**What.** A stall application and a rider application that write a row an admin works through, admin queues beside `/kyc`, the two-up recruit row on customer home and profile, and a "not finding the stall you buy from?" line at the point of search failure.

**Why.** Supply is the binding constraint — nine of twelve stalls open, a thin rider pool — and the people who know Umunnachi's traders are Umunnachi's customers. Today a trader who hears about us has no door: `unauthorized/page.tsx` offers a `mailto:`, the marketing app's two buttons link nowhere, and the only way a `vendors` or `runners` row is born is an admin action. And with ~70 items, "what I wanted is not here" is the normal outcome and it leaves no trace anywhere — we log no search terms at all.

**Where.** apps/marketing or apps/customer-pwa, apps/admin-web, supabase/migrations. **Effort:** M. **Depends on:** nothing; the WhatsApp-only version is a quick win that can ship first.

**Guard rails.**

- **Until the form exists, point at a person.** The loud action on each page is call or WhatsApp from the existing `support.*` settings with a prefilled message naming the side. A row with a chevron that does nothing is the promise the customer build tore out.
- **No anonymous writes.** Phone-OTP first, so every application carries a verified number and `anon` gains no insert anywhere. One open application per phone/profile enforced by a unique partial index; rate-limited per phone and per IP; a hard daily cap.
- The applicant row is **inert data**: no commission override, no plan, no entitlements, and nothing in the applicant path may write `status = 'open'` or touch `user_roles`. Approval stays two manual steps (KYC, then `admin_grant_role`). An RLS policy must let an owner read their own pending row, or they are applying into silence. Rejection carries a reason the applicant can read, or every rejection becomes the support message the `mailto:` was.
- **Merge-into-an-existing-stall never silently reassigns `owner_id`** — it is `on delete restrict` and anchors that stall's whole money trail; make it an explicit admin action with its own audit row.
- **No response-time promise in the copy**, and no earnings claim: state the fee for a typical trip and the commission rate, never a daily or weekly figure, in a market doing a handful of orders a day.
- **Name an owner for the queue before the form ships.** If nobody will own it, ship the phone number alone — a number that rings beats a queue nobody opens. Keep `?from=customer_home` so ops can see which side the customer app feeds; if riders outnumber what onboarding can absorb, the rider half comes down.
- The missing-stall line attaches only to zero-results and the empty category state, prefilled with the term just typed, storing `customer_id` (the phone is already on the profile), unique per customer per normalised name, a few per day. The "we opened it" message is an **in-app notification** an admin ticks, never an automatic SMS blast. Pull the free-text errand descriptions into the same admin screen as a second read-only column of unmet demand.
- Verify the new policies and grants **as the real `anon` and `authenticated` roles** afterwards: `20260912000013` is the standing lesson that a privilege change can read correctly and do nothing.

### X-B5 · Send something — a parcel errand

**What.** A `parcel` mode on the existing errand: two landmarks, a description, delivery paid, no budget, no receipt, no money fronted.

**Why.** Package Delivery is one of their five home tiles. Ours cannot be expressed: `place_order` raises `errand_budget_required` unless a positive budget is supplied. Documents, a forgotten bag, a pot for a burial and money-in-an-envelope already move by whoever is going that way — it is the one job with no cash risk for the rider and no stall dependency, which makes it the easiest thing to run on a slow day and the easiest thing to sell to someone who has never ordered food online. `features.parcels_category` is already sitting in `admin_settings` as a coming-soon flag.

**Where.** supabase/migrations, apps/customer-pwa, apps/runner-pwa. **Effort:** M. **Depends on:** nothing.

**Guard rails.** A **mode on `custom_errand_details`**, not a fourth `order_type` — relax `errand_budget_required` to allow zero only in parcel mode, and flip `features.parcels_category` as the master switch the way `features.custom_errands` already gates the errand flow. **The pickup is an id, not a point**: a saved address, a village or a market, with `quote_errand_pricing` reading the stored geography itself — it deliberately refuses a client-supplied point today precisely so a customer cannot halve their own fee. **Written into the mode's terms and shown on the form in one line: no cash, no phones, no gold, nothing whose value we cannot see**; a lost parcel refunds the delivery and service fee and nothing more. Cancellation reuses the existing stage policy unchanged. One segmented control at the top of `/errand/new`, not a fifth home tile.

---

# Tier 3 — Later or never

Kept in the record, deliberately not scheduled.

**The promotions machine** — a `promotions` table with scope × kind × funder × budget × per-customer limit × market-day array, promo codes as a customer-held object, vendor self-serve campaigns, market-day campaigns. _Later._ Three reasons. The single lever with real pull here is free delivery, and A-B4 delivers it using a seam ADR-005 already built and a ledger row settlement already writes — at M, not L. A discount that reduces `subtotal_kobo` silently cuts the vendor commission and the customer service fee by the same percentage, so the platform co-funds every "vendor-funded" discount unless the commission base is pinned to the pre-discount subtotal — a decision nobody has taken. And a campaign builder is several screens for a decision a nine-stall market makes on the phone. When it comes: commission on the pre-discount subtotal; a `promotion` ledger source counted by `settle__components`; budget reserved atomically under the order's advisory lock and released on every cancel path; no discount stacking with a referral credit; a mandatory end date so a forgotten campaign expires itself; and a struck "old price" only where that price was live for seven days, since we keep no price history and "up then off" is otherwise free.

**Scheduling an order for a closed stall.** _Later, and the setting's own comment is the specification._ `orders.allow_scheduled` ships off because "nothing downstream — not dispatch, not the vendor queue, not the rider app — understands an order that should not be worked yet". Two hard prerequisites: V-B1's schedule (there is nothing for a slot picker to read today), and an answer to the money question — we capture at placement with no authorisation hold, so an overnight order for a stall that does not open converts a paid meal into wallet credit, which is the most expensive kind of unhappy customer in a village. The vendor's "Coming later" tab is the genuinely valuable half; it is also the half that needs the least.

**"Remind me on Nkwọ".** _After X-B1._ A reminder with no delivery channel is worse than no button — `/notifications` is an honest empty state, `supabase/functions` holds only the OTP sender, and paid SMS to chase a ₦600-fee order spends more than the order earns. In-app only, one `notification_log` row like everything else, and only once that page reads them.

**Rider and vendor referral codes.** _Later._ The rider half is real — riders recruit riders — but it requires amending care-build contract §5a on the record, since `20260915000005` ships a sanity block that **raises** if a code belongs to someone who is not a customer, and it needs `settle__referral` gated on `kind = 'customer'` so a rider who also shops cannot trigger a customer-rate payout on their first grocery order. The vendor half is not worth a screen: twelve stall owners in one cluster already know each other, and onboarding a stall is a KYC conversation, not a pasted code.

**Customer loyalty — every Nth delivery free.** _After A-B4._ The right answer to Prime for a market where ₦1,999 up front is a non-starter and customer plans are ruled out. It needs A-B4's plumbing anyway: the rider paid in full, the shortfall a negative ledger row that **does** carry `related_order_id` (unlike a referral, a free delivery _is_ part of what the customer was charged), a new source column added to `admin_platform_earnings_daily` in the same migration or the revenue sanity block raises, and a kobo ceiling so the benefit cannot be banked for a far-village delivery.

**Runner incentive campaigns.** _Later._ "Do four trips on Nkwọ, earn ₦1,000" is the right shape, but A-B4's market-day runner uplift buys most of the same supply for a fraction of the machinery. When it comes: both rows carry `related_order_id = null` or `order_settlement_check` raises on every qualifying order; an idempotency key per campaign/rider/period; the budget cap enforced inside the RPC, not stored beside it; qualifying trips restricted to delivered orders across at least two distinct customers, excluding the rider's own household; a per-rider ceiling. And note that **every admin credit to a rider should already write a matching negative ledger row** — `admin_adjust_wallet` writes a wallet row and nothing to `platform_ledger`, so money leaves the platform today without appearing on the revenue chart at all. That half is worth doing sooner than the campaigns.

**Capacity and load class.** _Later._ A crate of minerals offered to a bicycle rider is a decline at best, and `vehicle_type` already ships with `bicycle` and `foot`. But per-item load classes are data nobody will maintain across seventy items, and rider-declared capacity is a cherry-picking vector: an offer filtered out is never _received_, so a motorcycle rider declaring "pocket" keeps a perfect acceptance rate and climbs a grade ladder ADR-004 says must be earned. If built: derive the class server-side from `inventory_unit` + `units_count`, derive capacity from `vehicle_type`, put the clause inside `runner__can_take_order`, and make any narrowing an admin override with a reason and an expiry, visible beside the rider's acceptance figure.

**The packaging fee.** _When a soup stall asks._ Takeaway packs are a real separately-charged cost and a stall either eats it or inflates every item price. The only shape that works: an ordinary `order_items` row generated server-side from `vendors.pack_fee_kobo`, so it flows into `subtotal_kobo` and neither `order__price_check` nor `settle__components` is edited. Always commissionable at the vendor's own rate — a non-commissionable vendor-set fee is a commission-avoidance lever and the rational move for every stall is to cut item prices and push the difference into it. Hard naira cap, zero default, food only, excluded from the minimum-basket test, refunded with everything else.

**A monthly stall statement.** _When the first stall disputes its payout._ The data is complete and the vendor already has a CSV ledger export. Build it by reading what was written — `platform_ledger` rows by `related_vendor_id` joined to wallet rows — never by recomputing through `vendor_billing_resolve`, which answers with today's rate and would restate last month at this month's percentage. Security-definer, caller-owns-vendor, and it must refuse to render if the derived lines disagree with the wallet sum rather than showing a plausible wrong total.

**A customer subscription.** _Never._ `subscription_plans.audience` is `('vendor','runner')` by decision, and the loyalty entry above is the version of Prime that fits a cash village.

---

# Considered and set aside

**Promo codes as a thing a customer can hold, beyond the referral code.** A campaign machine for a market with no campaigns, and the granting path exists twice already — `referral__mint_code` plus `settle__referral` for the automatic case, `admin_adjust_wallet` for a one-off grant. The one part with genuine pull, a waived delivery fee, is A-B4 done properly and needs none of the machinery; the rest is unredeemed liability nobody is tracking and a per-campaign ops conversation nobody has time for, on a platform whose entire identity check is a phone OTP.

**Surge and market-day multipliers as an editable grid.** The grid cannot be stored: `surge_zones` is one multiplier per village and `market_day_multipliers` one per day, and the engine multiplies them — a villages × four-days grid has N×4 free cells that cannot round-trip into N+4 values, so "write back the same two settings" is arithmetically impossible. The premise is also wrong: neither setting is edited as raw JSON. `surge_zones` renders as a dropdown of real village names with duplicate blocking, and the market-day map takes its day names from the stored value precisely so the admin file cannot disagree with `public.market_day()`.

**An account that buys for an institution and settles monthly.** Four sides of new screens for a buyer who appears a handful of times a year, and the mechanism it needs is the one the money build examined and rejected: a shared balance cannot be a wallet, because `wallets.user_id` references `profiles(id)` which references `auth.users(id)` — ADR-001 chose a dedicated ledger rather than manufacture a loginable account that must never be used. It also breaks reconciliation: `settle__components` reads the customer's refund leg as the wallet whose id **is** the order's customer, so a third-party-funded order either loses that leg or credits the wrong wallet, and `order_settlement_check` is the last statement in `runner_confirm_delivery`. Fixing it properly means a fourth ledger.

---

# Suggested order of execution

**0 · The quick-win sweep (one branch, one review).** All 23. They are independent, mostly copy, one-line sorts and three one-function migrations. Four of them are live defects (Q17, Q18, Q19, Q20) and one — Q21 — removes a live ADR-004 violation on the vendor side. _Unblocks:_ V-B7 (Q21), and it clears the "built and never wired" backlog that would otherwise keep showing up as noise inside every build below.

**1 · A-B1 The cancellation money build, then A-B2 Dispatch that keeps looking.** These two share the refund seam and the no-rider story, and they are where the platform is currently least defensible: money withheld from a customer reaching nobody, and money stranded on an order we killed in milliseconds. _Unblocks:_ Q5's honest copy becomes true; A-B3's refund presets get a cost figure; the free-cancel tier exists for the banner to offer; and `order_settlement_check` learns the cancelled path, which every later build benefits from.

**2 · C-B1 Wallet part-payment, then A-B3 Care in admin.** Wave 1 starts issuing refunds — C-B1 is what makes them spendable rather than a number that looks like a broken promise, and A-B3 gives ops somewhere to see the complaints those refunds come from. _Unblocks:_ R-B3 (via `admin_resolve_dispute` running the seams); the refund-abuse annotation; the vendor's answer to a dispute.

**3 · V-B1 Stall availability, V-B2 The clock, V-B3 Amend.** The vendor side's whole contribution to failed orders in one wave: a stall that is open because nobody tapped, an ETA nobody asked the trader for, and a one-item shortfall that kills the basket. _Unblocks:_ Q1 becomes truthful; V-B7's score has honest inputs (waiting time, promises kept); the admin stall-health view becomes computable.

**4 · R-B1 The errand build, then R-B4 The cash desk.** Zipu m is the differentiated product and its most common outcome currently has no resolution inside it. R-B4 follows because the two open cash findings are the last thing standing between us and a payment method this market defaults to. _Unblocks:_ cash as a switch ops could responsibly flip — after the refund-pays-twice hole closes.

**5 · R-B2 Push, then X-B1 Notifications.** Everything in dispatch ranks a candidate list a sleeping phone empties, and everything the platform wants to tell somebody currently goes into a table nobody reads. _Unblocks:_ the market-day reminder; the delay banner reaching a backgrounded app; recipient SMS; X-B2's replies.

**6 · A-B4 The delivery-fee lever, then C-B2 The basket floor.** The two growth levers that need the money seams stable first. A-B4 also closes live defect 6 and gives the rider their pay chip. _Unblocks:_ free delivery, market-day runner uplift, customer loyalty, and the retirement of most of the promotions cluster.

**7 · X-B4 Supply acquisition, C-B6 The shareable stall page, X-B3 Bilingual.** Demand is not the constraint; supply and distribution are, and every new customer will arrive from a forwarded link. Bilingual sits here because it is the product's stated identity and because every month it waits, more English copy is written that has to be found again — start the proof-reader conversation in wave 5 so the review is not the blocker.

**8 · The remainder, in value order:** V-B5 Ratings, C-B4 Recipient, V-B6 What sold and the price sheet, X-B2 Support requests, C-B3 Catalogue, V-B7 Standing, R-B3 Nobody at the door, X-B5 Parcel, C-B5 Account, A-B5 Pricing sandbox, V-B4 Notice.

Two sequencing notes worth holding: **R-B3 must not start before A-B3** closes the `admin_resolve_dispute` seam, or it builds a paid outcome on a resolution path that pays nobody; and **nothing in Tier 3's promotions cluster should be reopened until A-B4 has shipped and been measured** — if the free-delivery lever moves baskets, most of that machinery is never needed, and if it does not, we will know why before building the larger version of the same bet.
