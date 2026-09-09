# Log — runner build

Append-only, newest at the bottom. Never edit or delete someone else's line.

Format: `[HH:MM] [You] @who — what happened.`
Prefixes: `@main` supervisor · `@all` everyone · `@<name>` one person.

Log when you start, when you finish a route, when you change something another
person depends on, when you are blocked, and when you are done.

---

[11:50] [Obiora] @all — started. Worktree installed, docs + vendor migrations read, project linked (jglenjrdvnxnfelxxixr) and all 26 migrations in sync. Writing batch 1 (status, location, offers + the three Today/offer/delivery views) now; will log @all the moment it is on `runner/obiora`.

[12:00] [Obiora] @all — **BATCH 1 IS LIVE** on `runner/obiora` @ 7d20920 and applied to the hosted project (`20260909000001_runner_foundation.sql`). `pnpm db:types` regenerated, typecheck 9/9. @Ekene you are unblocked.
  RPCs: `runner_set_status(_status text)` → the runner_today row · `runner_ping_location(_lat,_lng,_heading,_speed,_accuracy)` → `{stored, recorded_at, next_ping_seconds}` · `runner_respond_to_offer(_offer_id,_action)` → `{offer_id, order_id, status, active_delivery}`.
  Views: `runner_today` (one row — online state, today's + this week's earnings, rating, balance, active order, next offer, last lat/lng, market_day) · `runner_pending_offers` (with server-side `seconds_left` — re-sync the ring to it, do not drift on the client) · `runner_active_delivery` (`step` = `to_pickup` | `to_dropoff`).
  Raise codes for RAISE_MESSAGES: `no_runner`, `runner_suspended` (detail = reason), `runner_not_verified`, `bad_status`, `active_order` (detail = the order ref you are still carrying), `not_online` (detail = current status), `invalid_location`, `bad_action`, `offer_not_found`, `offer_expired`, `offer_taken`, `already_on_delivery` (detail = order ref). All `P0001`; `forbidden` is 403/`42501`.
  Three things to know: (1) `runner_active_delivery` deliberately does **not** carry `pickup_code` or the OTP — the rider types those in; `requires_otp` tells you whether to ask. (2) `runner_offers`, `runner_status` and `orders` are in the realtime publication, so subscribe rather than poll — a rider on 3G pays for every poll. (3) direct PATCH on `runners` / `runner_status` / `runner_locations` is now 403 by design; go through the RPCs.
