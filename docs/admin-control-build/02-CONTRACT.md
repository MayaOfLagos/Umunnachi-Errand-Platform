# Admin-control build — contract

Source of truth for every item: `01-AUDIT.md`. Each item names the audit rows
(G.1 M*, G.2 S*, B/A/DB ids, defect numbers) that carry the surfaces with
`path:line`. **Read the audit rows for your items before you start.** Every
default equals today's behaviour unless the item says otherwise; nothing changes
for a customer, stall or rider until the admin changes a setting.

Every new setting: a row in `admin_settings` with a plain `description`, the
right `is_public`, a `key-meta.ts` entry with a plain label and an editor that
matches its shape (never raw JSON for a list or a map), and every surface
reading it. A missing or empty contact setting hides its link; nothing falls back
to a literal. A value of 0 or `[]` set by the admin is honoured, never replaced
by a code fallback.

Migrations: **DB-1 `20260918000010`–`029`, DB-2 `20260918000030`–`049`.**
Admin-Apps and PWA-Apps write none.

---

## Wave A — DB-1: referrals, refunds, admin money powers

- **K1 = M1 (decision 1).** `settle__referral`'s over-cap branch pays the invitee
  `referral.reward_invitee_kobo` and withholds only the referrer's reward; the
  outcome is recorded distinctly (a new status or a withheld reason) and
  `admin_referrals` shows it as friend paid, referrer over cap, with
  `reward_kobo` meaning the same thing on every row (defect 9). Never raises.
- **K2 = M2 (decision 2), database half.** New public `referral.enabled`
  (default true) and `referral.qualifying_order_types` (default both).
  `customer_apply_referral_code` refuses `programme_off`; a referral applied
  while the programme is off earns nothing, one applied while it was on is
  honoured (F54).
- **K3 = S7.** `referral.min_order_basis` (default total),
  `referral.partial_reward_at_cap` (default false),
  `referral.pending_expiry_days` (default empty = never). Remove the
  `settle__referral` minimum fallback (S2, L42).
- **K4 = S3.** `cancellation.refund_pct` gains `runner_offered`,
  `runner_accepted`, `en_route` with today's mapping (20, 20, 0);
  `order__cancel_split` reads them directly and a missing stage refunds the food
  in full, not none (defect 18). Previews unchanged in shape.
- **K5 — admin cancels a bought errand.** `admin_cancel_order` may cancel a
  custom errand whose rider recorded a spend: in one transaction it repays the
  rider the recorded spend (an `earning` credit keyed
  `cancel-errand-spend:<order_id>`), then runs the split on what remains, then
  the settlement check. The customer's refusal is unchanged. The admin preview
  shows the repayment. (Owner principle: the admin has total control.)
- **K6 — dispute resolved as cancelled pays through the split.**
  `admin_resolve_dispute(…, 'cancelled', …)` on a never-settled order runs
  `order__cancel_split` at the stage it was disputed from; the admin's refund
  figure wins when it is larger (cancel-split finding).
- **K7 = S9.** `payments.fallback_email_domain` (default `errand.ng`, flagged
  for the owner) read by `payments-checkout` and `billing-checkout`. Deploy only
  those two functions, after the migration.
- **K8 = S10, setting row only.** `payments.topup_presets_kobo`
  (default ₦1k/2k/5k/10k).

## Wave A — DB-2: plans, dispatch, orders, riders, settings hygiene

- **P1 = M4 (decision 4), database half.** Effective featured = the admin star
  OR `vendor_has_feature(v, 'featured_listing')`, exposed by `customer_vendors`;
  runner `priority_dispatch` drives the dispatch boost in `dispatch__plan_boost` /
  `find_dispatch_candidates`; `billing__feature_keys` reads the settings with no
  literal fallback; the boost ceiling derives from `dispatch.grade_points`.
  Features with no reader (vendor `priority_dispatch`, runner `surge_access`) are
  untickable until something reads them (F55) — say which plans carry them now.
- **P2 = M5.** `admin_update_setting`'s secret guard matches credential words at
  a word boundary (`api_key`, `secret`, `token`, `password`, `smtp`), not the
  substring `key` (defect 1).
- **P3 = M6, database half.** `orders.max_active_per_customer` enforced in order
  placement (default empty = no limit; today's row holds 3 — set it to empty in
  the migration, with a comment, so behaviour does not change);
  `orders.ready_pickup_timeout_minutes` drives the stuck-dispatch flag in
  `admin_orders` and `vendor_orders_queue` (default 10, today's literal);
  `runner_active_delivery` exposes `runner.delivery_photo_required`. Keys with no
  reader and no planned reader (`recs.*`, `dispatch.parallel_offers`,
  `hours.platform_*`, fuel and parcels flags) are relabelled "not in use yet" —
  do not delete a row an admin screen lists.
- **P4 = S4.** `orders.stale_hours` (2), `orders.accept_warning_minutes` (2) in
  the same views.
- **P5 = S5.** `score.grade_thresholds` ({50, 70, 85}), seed
  `score.platinum_min_trips` (50), `score.fast_decline_seconds` (5) in
  `runner_score_recompute` / `runner_score_state` (defect 15).
- **P6 = S6.** `service.radius_km` (10) in `address__service_radius_m` and
  `quote_order_pricing`.
- **P7 = S8, database and edge half.** `auth.otp_sms_template` (today's text)
  read by `send-sms`; `support.response_time_text` and
  `kyc.review_turnaround_text` rows (today's text; response line empty hides it).
  Deploy only `send-sms`.
- **P8 = M3 rows.** `admin.support_email`, `admin.feedback_email` (private) and
  `support.email` (public), all **empty**.
- **P9 = S2 and S11, database half.** `dispatch-order`'s offer-window fallback
  and `market_day`'s epoch read the live settings; functions and views that
  hard-code `Africa/Lagos` read `hours.timezone`. Deploy `dispatch-order` after.

## Wave B — Admin-Apps (starts when both DB branches are merged)

- **U1 = S1 + every new key.** Curated labels and editors in `key-meta.ts` for
  the 20 raw-JSON keys and every key Wave A adds; `billing`, `disputes`, `market`
  groups; lists and maps get list and map editors.
- **U2 = M5 UI.** The settings page's secret guard at a word boundary; the red
  "delete these credentials" alert goes away for the three feature lists, which
  stay read-only.
- **U3 = M2 admin.** A programme card at the top of `/referrals` editing the same
  keys as Settings → Referrals; the over-cap status label (K1).
- **U4 = M3 admin.** The sidebar's ops and feedback links read the two settings,
  passed in from the layout; empty hides them.
- **U5 = M4 admin.** The plan editor and the per-stall and per-rider feature
  switches read `billing__feature_keys`; the admin star becomes a per-stall
  featured grant beside the plan; a "Plans & billing" settings tab for the
  vendor and runner billing defaults and lock lists with checklist editors.
- **U6 — the admin cancel dialog and dispute dialog** show K5 and K6.
- **U7 — "Needs the owner".** A panel at the top of Settings listing settings
  that still hold a placeholder or are empty and should not be: the support phone
  and WhatsApp while they equal the demo number, the two admin emails, the
  Paystack fallback domain while it is `errand.ng`, and the Eke date with who set
  it. Each row links to its editor. No new table: computed from the settings.
- **U8** — admin fallback drift: `vendors/_lib/queries.ts:121,155`, the fleet
  table's 90 s literal, the orders types copy (S4).

## Wave B — PWA-Apps (starts when both DB branches are merged)

- **W1 = M2 customer.** The profile hides the share card and code entry when the
  programme is off; referral copy follows the amounts (defect 10); invited-by
  shows the amount actually paid.
- **W2 = M3 PWAs.** `support.email` on the three support pages (hidden when
  empty); the response-time line from `support.response_time_text` (hidden when
  empty).
- **W3 = M6 PWAs.** Diaspora surfaces gate on `features.diaspora_mode`; the rider
  app asks for a delivery photo only when `runner_active_delivery` says so
  (defect 14); the vendor Orders page states the accept rule from the settings,
  including whether auto-decline is on (defect 16).
- **W4 = M4 vendor.** `entitlements.ts` feature keys, the lapse banner and the
  billing copy read the settings and lock lists.
- **W5 = S2 PWAs.** Remove every fallback that replaces an admin's 0 or empty
  value (`order-care.ts:144`, `orders.ts:228`, `money.ts:220,415,441,442,475`,
  payouts pages, `market-day.ts:14`, and the rest listed in B).
- **W6 = S8 PWAs.** The KYC turnaround sentences read
  `kyc.review_turnaround_text`.
- **W7 = S10.** Top-up quick amounts from `payments.topup_presets_kobo`, filtered
  by the minimum.
- **W8 = S11 PWAs.** `hours.timezone` wherever a PWA writes `'Africa/Lagos'`.

---

- **W9.** The customer support FAQ "Can I cancel an order?" says an errand whose
  rider has already bought the goods cannot be cancelled, and to contact
  support (cancel-split finding).
- **W10.** After a cancel, the customer's order page says where the money went —
  the refund, what the stall received for food prepared, what the rider received
  for the trip, what Errand kept — read from the order's own rows
  (`customer_cancel_preview`'s fields or the money rows), never recomputed.
- **Harness note for both wave-B agents.** A width check that compares
  `scrollWidth` with the browser's own width can never fail under mobile
  emulation (the window grows to fit). Compare with the viewport width you set;
  the `fix2-apps-*.mjs` harnesses carry the old check and should be corrected
  when you touch them.

## Next build (not this one)

The audit's G.3 "could" items C1–C9, and the open owner questions that become
switches (C5). Listed in `01-AUDIT.md` G.3.
