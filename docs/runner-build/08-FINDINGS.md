# Findings — runner build

The most valuable document in this build. Write here whenever you learn
something the next person would otherwise rediscover the hard way: a gotcha, a
real bug you found and fixed, a pattern worth copying, a dead end worth avoiding.

Format:

```
## <date time> · <You> · bug | gotcha | pattern | decision
**One-line claim in bold.** Then the detail: what you saw, why it happens, and
what to do about it.
```

Be generous. A finding that saves someone an hour has paid for itself.

---

## 2026-09-09 11:10 · Obiora · gotcha
**An audit row written immediately before a `RAISE` never lands.** PostgREST runs an
RPC in a single transaction, so `perform runner__audit(...); raise exception 'wrong_pickup_code'`
rolls the insert back along with everything else — the row does not exist, and any
counter built on it never moves. My first cut of the pickup-code throttle counted
rows that could not be there, and it looked completely fine: the RPC returned the
right error, the tests passed, and `runner_audit_log` was simply empty. There is no
autonomous-transaction escape in plain plpgsql (no `dblink`, and a `PROCEDURE` with
`COMMIT` is not reachable through `rpc/`). If you need to record a *rejection*, the
recording has to happen in a different transaction — which means the client does it,
after the raise: `runner_log_event(_action, _meta)` exists for exactly that, mirroring
`vendor_log_event`. Anyone tempted to "audit the failure too" anywhere in this build
will hit this.

## 2026-09-09 11:10 · Obiora · security
**Three runner-side RLS holes closed in `20260909000001`, all the twins of ones the
vendor build already fixed.** `runners_self_update` let a rider `PATCH /runners` on
their own row — `rating_avg`, `ratings_count`, `trips_count`, `verified_at`,
`bank_account_number`, all of it. `runner_status_self_all` (`for all using user_id =
auth.uid()`) let them set themselves `online` with no verification check, or straight
out of `suspended`, which is the entire gate `runner_set_status` exists to enforce.
And `runner_locations_self_insert` let them post location points anywhere they liked,
including while offline — `find_dispatch_candidates` picks candidates by exactly those
points, so a rider could pull offers toward a market they were nowhere near. All three
are gone; every mutation is an RPC. Verified: a signed-in rider now gets 403
`permission denied for table …` on all three writes. **If a page needs a runner field
no RPC sets, ask for the RPC — do not ask for the policy back.**

## 2026-09-09 11:10 · Obiora · gotcha
**A rider could not read their own location history.** `runner_locations` shipped with
only `runner_locations_self_insert` and `runner_locations_admin_read`, so any
`security_invoker` view joining it came back with a null last position for the rider
and a correct one for an admin — the same shape of bug that emptied
`vendor_orders_queue` last build, and just as quiet. `runner_locations_self_read` added.
Whenever an invoker view looks right for you (admin) and empty for the real user,
suspect a missing self-`select` policy before you suspect the view.

## 2026-09-09 11:10 · Obiora · pattern
**`order__caller_is_party()` is not enough for a runner with a pending offer.** It
resolves parties from `orders.runner_id`, and a rider being *offered* a job is not on
the order yet — so the vendor build's gated helpers return nothing for the one screen
that matters most, the offer takeover. `runner__can_see_order(_order_id)` adds "or you
hold a `pending`/`accepted` offer on it", and `runner_order_brief(_order_id)` is the
gated `security definer` join (stall, customer, both ends of the ride, money, load)
that `runner_pending_offers` and `runner_active_delivery` both `left join lateral`.
Coordinates come back as plain `lat`/`lng` floats — nothing in this app should ever
parse hex EWKB.

## 2026-09-09 11:10 · Obiora · decision
**`runner_active_delivery` deliberately does not expose `pickup_code`, and no view
exposes `delivery_otp_hash`.** The rider types both in from the vendor's screen and
the customer's phone; handing them to the rider's own app would make the confirmation
theatre. `requires_otp` (boolean) tells the UI whether to render the OTP field at all —
it is true only for orders that actually carry a hash, which today means diaspora
orders. Do not "helpfully" add either field to a view.

## 2026-09-09 11:10 · Obiora · gotcha
**Prettier is red on `main` for two unrelated pre-existing reasons.** `core.autocrlf=true`
on this machine gives every file CRLF while the repo's Prettier defaults to
`endOfLine: lf`, so `pnpm exec prettier --check` fails on line endings alone — pass
`--end-of-line auto` to see the real issues. What is left is `scripts/seed-demo.mjs`
and `scripts/create-admin.mjs`, genuinely unformatted since they were written;
`--write` on the seed is a 3,040-line diff that destroys the dense one-line data
tables. Do not "fix" it, and do not let a red gate on those files make you think you
broke something. R-2 in 07-REQUESTS.md.
