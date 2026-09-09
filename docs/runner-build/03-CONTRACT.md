# Runner build — the contract

What each slice may rely on. Obiora owns everything in sections 2–5 and marks each row `IMPLEMENTED` in the log as it lands. Everyone else builds against these signatures.

Status: `PROPOSED` (agreed, not built) → `IMPLEMENTED (<migration>)`.

---

## 1. Decisions already made — do not relitigate

**Tailwind v4.** `apps/runner-pwa` is on 3.4.19 with a `tailwind.config.ts`. Chinelo migrates it to v4.3.3 (the current stable, and what admin and vendor already run): delete `tailwind.config.ts`, move theme into `@theme` in `globals.css`, swap `postcss.config.js` to `@tailwindcss/postcss`, drop `autoprefixer`. Follow `apps/vendor-pwa` exactly — it is a working reference.

**Next stays on 15.** Next 16 is out but a major upgrade across five apps in the middle of a feature build is how you lose a week. Out of scope; the supervisor will schedule it separately.

**shadcn primitives under Ọsọ tokens.** Same engine as the vendor app: shadcn components in `components/ui/**`, restyled by our own tokens, with the Ọsọ kit in `components/oso/**`. Do not restructure a shadcn primitive — extend it via `className`.

**KYC: extend, do not rewrite.** `kyc_requirements` is already generic (it has no `vendor_id`). Obiora adds a `subject text not null default 'vendor' check (subject in ('vendor','runner'))` column, then creates `runner_kyc` and `runner_kyc_answers` mirroring the vendor tables. **The shipped vendor KYC is not touched** — a polymorphic rewrite of working, audited money-adjacent code is not worth the risk. Admin gets one review queue via a view that unions both.

**Location is coarse and cheap.** Riders are on metered 3G. Ping `runner_ping_location` at most every 20 seconds while online and only while the tab is visible; stop entirely when offline. Never stream continuously.

**Money is integer kobo** everywhere, as in the rest of the platform. `signed_kobo` carries direction; `amount_kobo` is unsigned magnitude.

---

## 2. RPCs — runner-facing

All `security definer`, `set search_path = public, extensions`, all audited, all raise `P0001` with a machine code the UI translates.

| Signature | Rules | Status |
|---|---|---|
| `runner_set_status(_status text)` | caller is a runner; `online`/`offline`; refuses `offline` while an active order is assigned (`active_order`) | PROPOSED |
| `runner_ping_location(_lat float8, _lng float8, _heading real, _speed real, _accuracy real)` | caller is a runner and online; writes `runner_locations`, bumps `runner_status.last_seen_at` | PROPOSED |
| `runner_respond_to_offer(_offer_id uuid, _action text)` | caller owns the offer; offer `pending` and unexpired. `accept` → single-winner `UPDATE … WHERE status='pending'` then `advance_order_to_runner_accepted`; `decline` → `declined`. Codes: `offer_not_found`, `offer_expired`, `offer_taken`, `already_on_delivery` | PROPOSED |
| `runner_confirm_pickup(_order_id uuid, _code text)` | caller is `orders.runner_id`; status `runner_accepted`; code must match `pickup_code`. → `picked_up` then `en_route`. Codes: `wrong_pickup_code`, `not_your_order`, `bad_status` | PROPOSED |
| `runner_confirm_delivery(_order_id uuid, _otp text, _photo_path text)` | caller is the runner; status `en_route`; diaspora orders must match OTP. → `delivered`; credits runner wallet (fee + tip) and vendor wallet (total − commission); writes `order_events` and `notification_log`. Codes: `wrong_otp`, `photo_required`, `bad_status` | PROPOSED |
| `runner_request_payout(_amount_kobo bigint, _bank_account_id uuid)` | verified account, amount ≥ minimum, sufficient available balance, no open payout. Mirror `vendor_request_payout` exactly | PROPOSED |
| `runner_cancel_payout(_payout_id uuid)` | own payout, still cancellable | PROPOSED |
| `runner_add_bank_account(...)` / `runner_verify_bank_account(...)` / `runner_remove_bank_account(...)` | mirror the vendor equivalents; verification goes through the existing `bank-resolve` Edge Function | PROPOSED |
| `runner_save_kyc_answer(_key text, _value jsonb)` / `runner_submit_kyc()` | locked once approved (`kyc_approved_locked`); `kyc_incomplete` lists what is missing | PROPOSED |
| `runner_update_profile(_payload jsonb)` | display name, phone, vehicle type, plate | PROPOSED |
| `runner_update_preferences(_payload jsonb)` | theme, and whether to auto-accept nothing (we do not build auto-accept; the key reserves it) | PROPOSED |

## 3. RPCs — admin-facing

| Signature | Rules | Status |
|---|---|---|
| `admin_review_runner_kyc(_runner_id uuid, _decision text, _note text)` | admin only; mirrors `admin_review_kyc`; sets `runners.verified_at` on approve | PROPOSED |
| `admin_set_runner_status(_runner_id uuid, _status text, _note text)` | admin only; suspend/reinstate a runner | PROPOSED |

## 4. Views

| View | For | Status |
|---|---|---|
| `runner_today` | Today: earnings today, trips today, current rating, online since | PROPOSED |
| `runner_active_delivery` | The one live order with vendor, customer, addresses, step | PROPOSED |
| `runner_pending_offers` | Unexpired pending offers for the caller, with distance and fee | PROPOSED |
| `runner_trips` | Trip history: order, when, distance, fee earned, tip, rating | PROPOSED |
| `runner_wallet_summary` | Balance, available, pending payout, lifetime earnings | PROPOSED |
| `runner_wallet_ledger` | Paginated transactions | PROPOSED |
| `admin_runner_directory` | Admin `/runners` list with status, KYC state, trips, rating | PROPOSED |
| `admin_runner_kyc_queue` | Admin review queue, waiting first — unions vendor and runner | PROPOSED |

All `security_invoker` where the caller's RLS is sufficient. **Watch the trap from the last build:** a `security_invoker` view over `profiles` comes back empty because of `profiles` RLS — use a gated `security definer` helper for the join instead.

## 5. Seed data — Obiora

The demo must illustrate every state a reviewer might click into. No stubs.

- **10 runners** across: online idle, online mid-delivery, offline, suspended, KYC approved / submitted / changes-requested / not-started, one with no bank account, one with an unverified bank account.
- **Live offers**: at least 2 pending and unexpired at seed time, pointing at a real `ready_for_pickup` order, so the offer takeover can actually be demonstrated. Re-time these as the **last write of the seed** — the previous build lost its demo orders to the auto-decline cron because they were written first and aged out during the run.
- **Trip history**: 40+ delivered orders spread across runners and the last 30 days, with real fees, some tips, some ratings.
- **Wallets**: real ledgers that reconcile, plus one runner deliberately in drift so `/wallet-recon` in admin has something to show.
- **Payouts**: one paid, one processing, one requested, one cancelled.
- **Locations**: recent points for online runners so the admin runner map/list is not empty.
- Credentials written to `.qa/runner-credentials.json`, same shape as `.qa/vendor-credentials.json`.

**Everything must be visible from the admin console too.** A runner delivering in the runner app appears in admin `/runners`, `/orders` and `/dispatch`. That round trip is the acceptance test.

---

## 6. Shared front-end contract — Chinelo

Chinelo ships these first, and logs `@all` the moment each is on `runner/chinelo`. Everyone else builds against them.

| Export | From | Purpose |
|---|---|---|
| `<FooterNav />` | `components/oso/footer-nav.tsx` | The four-tab nav, per `01-DESIGN.md` §7 |
| `<PageHeader title description info actions />` | `components/oso/page-header.tsx` | Title block. `info` renders the InfoHint icon — short description, explanation behind the icon, same rule as admin and vendor |
| `<InfoHint>` | `components/oso/info-hint.tsx` | Hover on desktop, tap on mobile |
| `<Card padded />`, `<CardHeader/Title/Meta/Footer>` | `components/oso/surface.tsx` | Panels |
| `<StatCard title value hint icon />` | `components/oso/stat-card.tsx` | Full width below `sm`, always |
| `<PrimaryAction />` | `components/oso/primary-action.tsx` | The 64px full-width button; one per screen |
| `<StatusPill kind value />` | `components/oso/status-pill.tsx` | Order and payout states |
| `<Money kobo />`, `<RelativeTime value />` | `components/oso/display.tsx` | Formatting. `RelativeTime` renders both directions ("5m ago", "in 9d") |
| `<ConfirmDrawer />` | `components/oso/confirm-drawer.tsx` | Destructive confirmation. Replaces `window.confirm` entirely |
| `<EmptyState />`, `<ErrorState />` | `components/oso/states.tsx` | Designed non-happy paths |
| `HeroSkeleton`, `CardSkeleton`, `ListSkeleton`, `StatCardSkeleton` | `components/oso/states.tsx` | Skeleton parts |
| `runnerAction()` | `lib/actions.ts` | Server-action wrapper: auth gate, zod parse, RPC call, raise-code translation, toast |
| `RAISE_MESSAGES` | `lib/raise-translation.ts` | Machine code → human sentence. Add your codes here; it is Chinelo's file, so file a request or ask in the log |

## 7. PWA — Chinelo

- `public/manifest.json`: name, short name, `display: standalone`, `theme_color` per theme, maskable icons at 192/512.
- `public/sw.js`: **copy the vendor worker's strategy exactly** — cache-first for `/_next/static/`, stale-while-revalidate for icons and manifest, network-first for navigations with an `/offline` fallback, and **never cache authenticated HTML or any API response**. A rider's live delivery state must never come from a cache.
- Registration in a client component, production only, entirely best-effort.
- **The two traps from the vendor build:** `sw.js` must be excluded from the middleware `matcher` (a worker served as a redirect to `/login` fails registration outright), and `/offline` must be in `publicPaths`.
- The vendor app's worker is at `apps/vendor-pwa/public/sw.js` and is verified working — read it before writing yours.
