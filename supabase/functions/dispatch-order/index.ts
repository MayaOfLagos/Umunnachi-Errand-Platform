/**
 * dispatch-order — Order dispatch algorithm.
 *
 * Called when an order transitions to `ready_for_pickup`. Finds nearby online
 * runners via PostGIS, offers them the order one at a time (or in parallel
 * post-MVP), and expands the search radius up to N times before failing.
 *
 * See docs/FLOWS.md § Dispatch algorithm for the design.
 *
 * INVOCATION
 *   POST /functions/v1/dispatch-order
 *   Body: { order_id: string }
 *   Auth: service-role JWT (admin server actions, cron), an admin's JWT, the
 *         JWT of the owner of the order's vendor — so the vendor app can fire
 *         dispatch right after `ready_for_pickup` without holding any secret —
 *         or, for a custom errand (no stall), the JWT of the errand's own
 *         customer, whose app fires it once the errand is paid (fix-second R4).
 *
 * FLOW
 *   wait dispatch__order_head_start_seconds (owner-answers G2: 0 unless an
 *     admin has set dispatch.priority_head_start_seconds AND a stall with
 *     priority dispatch is itself waiting for a rider)
 *   for each radius in dispatch.radius_expansion_km:
 *     candidates = nearby online runners with fresh location and no active order
 *     for each candidate in candidates (top N):
 *       INSERT runner_offers (broadcasts on runner-offers:{id} via Postgres CDC)
 *       poll runner_offers.status every 500ms up to offer_ttl_seconds
 *       if accepted → return success
 *       if declined/expired → try next candidate
 *   → order__fail_no_runner: fail the order and refund everything paid (R1)
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { resolveCaller } from '../_shared/auth.ts';
import { CORS_HEADERS } from '../_shared/http.ts';

interface DispatchRequest {
  order_id: string;
}

interface Settings {
  radius_expansion_km: number[];
  max_attempts: number;
  candidates_per_attempt: number;
  offer_ttl_seconds: number;
  location_freshness_seconds: number;
}

interface Candidate {
  user_id: string;
  distance_meters: number;
  rating_avg: number;
  trips_count: number;
}

/**
 * Used only when a settings row cannot be read at all — every value here is the
 * value of its seeded row, and `loadSettings` below reads the live ones on every
 * call. The offer window used to say 15 against a live 20 (admin-control P9,
 * audit defect 17): a fallback that disagrees with the setting is a second,
 * invisible configuration, and this one would have shortened every rider's
 * accept window by five seconds the moment the row went missing.
 */
const DEFAULT_SETTINGS: Settings = {
  radius_expansion_km: [3, 5, 8],
  max_attempts: 3,
  candidates_per_attempt: 5,
  offer_ttl_seconds: 20,
  location_freshness_seconds: 90,
};

const POLL_INTERVAL_MS = 500;

// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  const started = Date.now();
  try {
    // Who is asking? The gateway only checks that the token is a Supabase JWT
    // (the anon key passes), so the function decides: service role, an admin,
    // or the owner of the order's vendor.
    const caller = await resolveCaller(req);
    if (!caller) return json({ error: 'unauthenticated' }, 401);

    const body = (await req.json()) as DispatchRequest;
    if (!body?.order_id) return json({ error: 'missing_order_id' }, 400);

    const sb = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false } },
    );

    // Load order + validate state
    const { data: order, error: orderErr } = await sb
      .from('orders')
      .select('id, status, pickup_location, ref, vendor_id, customer_id, type')
      .eq('id', body.order_id)
      .single();
    if (orderErr || !order) return json({ error: 'order_not_found' }, 404);

    if (caller.kind === 'user' && !caller.isAdmin) {
      const ownsStall =
        !!order.vendor_id && !!caller.vendorId && order.vendor_id === caller.vendorId;
      // Fix-second R4. A custom errand has no stall to send it out, so the
      // customer who paid for it may start the search, and nobody else.
      const ownsErrand =
        order.type === 'custom_errand' && !order.vendor_id && order.customer_id === caller.userId;
      if (!ownsStall && !ownsErrand) {
        return json({ error: 'forbidden' }, 403);
      }
    }

    if (order.status !== 'ready_for_pickup') {
      return json({ error: 'wrong_state', state: order.status }, 409);
    }

    // A search already running for this order holds a live offer. Starting a
    // second loop beside it would offer the same order to two riders at once;
    // now that a customer's app can fire this too, that is one tap away.
    const { data: live } = await sb
      .from('runner_offers')
      .select('id')
      .eq('order_id', body.order_id)
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .limit(1);
    if (live && live.length > 0) {
      return json({ error: 'already_dispatching' }, 409);
    }

    // Load runtime settings
    const settings = await loadSettings(sb);

    // Owner-answers G2 (owner answer F55). Priority dispatch, the thing Vendor
    // Pro has been sold since the billing build. A stall that has it reaches
    // riders first; every other stall's order waits this many seconds before
    // its first offer, and only while a stall that has it is actually waiting
    // for a rider. The whole rule lives in the database
    // (`dispatch__order_head_start_seconds`, clamped to the offer window and
    // reduced by the time the order has already waited) so there is one place
    // to read it and one place to change it. It returns 0 at the shipped
    // setting, so today this awaits nothing.
    //
    // ADR-004: this buys speed and nothing else. It does not change which
    // riders are asked, the order they are ranked in, any fee, or where the
    // stall appears in a customer's list.
    // No dispatch_events row is written for the wait. An attempt row means
    // riders were looked for, and none were; inventing one with attempt 0 would
    // put a phantom failed attempt in front of ops on the dispatch monitor.
    const headStart = await headStartSeconds(sb, body.order_id);
    if (headStart > 0) await sleep(headStart * 1000);

    // Track runners we've already tried
    const triedRunners = new Set<string>();

    for (let attempt = 0; attempt < settings.max_attempts; attempt++) {
      const radiusKm = settings.radius_expansion_km[attempt] ?? 8;
      const candidates = await findCandidates(
        sb,
        body.order_id,
        radiusKm,
        settings,
        Array.from(triedRunners),
      );

      // One dispatch_events row per attempt: inserted as 'searching' (or
      // 'no_candidates'), then UPDATED to accepted / all_declined / all_expired.
      // Every offer made during the attempt carries dispatch_event_id, so the
      // admin views attribute offers correctly across re-dispatch runs.
      const attemptStarted = Date.now();
      const { data: attemptRow } = await sb
        .from('dispatch_events')
        .insert({
          order_id: body.order_id,
          attempt_number: attempt + 1,
          radius_km: radiusKm,
          candidates_count: candidates.length,
          outcome: candidates.length === 0 ? 'no_candidates' : 'searching',
          duration_ms: 0,
        })
        .select('id')
        .single();
      const attemptId: string | null = (attemptRow as { id: string } | null)?.id ?? null;
      let declined = 0;

      for (const candidate of candidates.slice(0, settings.candidates_per_attempt)) {
        triedRunners.add(candidate.user_id);
        const result = await offerToRunner(
          sb,
          body.order_id,
          candidate,
          attempt + 1,
          radiusKm,
          settings.offer_ttl_seconds,
          attemptId,
        );
        if (result === 'declined') declined++;

        if (result === 'accepted') {
          // Winner. Advance order state, broadcast, exit.
          await sb
            .rpc('advance_order_to_runner_accepted', {
              _order_id: body.order_id,
              _runner_id: candidate.user_id,
            })
            .then(() => {})
            .catch(() => {
              // Fallback if the RPC doesn't exist yet: direct UPDATE
              return sb
                .from('orders')
                .update({
                  status: 'runner_accepted',
                  runner_id: candidate.user_id,
                  accepted_at: new Date().toISOString(),
                })
                .eq('id', body.order_id);
            });

          if (attemptId) {
            await sb
              .from('dispatch_events')
              .update({
                winner_runner_id: candidate.user_id,
                outcome: 'accepted',
                duration_ms: Date.now() - attemptStarted,
              })
              .eq('id', attemptId);
          }

          return json({
            ok: true,
            runner_id: candidate.user_id,
            attempt: attempt + 1,
            radius_km: radiusKm,
            elapsed_ms: Date.now() - started,
          });
        }
        // else declined/expired — loop to next candidate
      }

      if (attemptId && candidates.length > 0) {
        await sb
          .from('dispatch_events')
          .update({
            outcome: declined > 0 ? 'all_declined' : 'all_expired',
            duration_ms: Date.now() - attemptStarted,
          })
          .eq('id', attemptId);
      }
    }

    // All attempts exhausted. Write the terminal dispatch row first so the
    // admin dispatch monitor can tell "gave up" from "still searching"
    // (R-Okoro-2), then fail the order.
    await sb.from('dispatch_events').insert({
      order_id: body.order_id,
      attempt_number: settings.max_attempts,
      radius_km: settings.radius_expansion_km[settings.max_attempts - 1] ?? 8,
      candidates_count: 0,
      outcome: 'exhausted',
      duration_ms: Date.now() - started,
    });

    // Fix-second R1. One transaction in the database: the order fails, its
    // offers expire, everything the customer paid through Errand goes back to
    // their wallet (refund key `no_runner`), the customer and the stall are
    // told, and the settlement check runs. It used to be two unguarded writes
    // here and no refund at all. It leaves an order that moved on while we were
    // searching (a rider accepted, the customer cancelled) untouched.
    const { data: failed, error: failErr } = await sb.rpc('order__fail_no_runner', {
      _order_id: body.order_id,
      _detail: { attempts: settings.max_attempts, elapsed_ms: Date.now() - started },
    });
    if (failErr) {
      console.error('[dispatch-order] order__fail_no_runner failed:', failErr);
      return json(
        {
          error: 'fail_no_runner_failed',
          message: failErr.message,
          attempts: settings.max_attempts,
        },
        500,
      );
    }
    const result = (failed ?? {}) as {
      applied?: boolean;
      reason?: string;
      status?: string;
      refund_kobo?: number;
    };

    return json(
      {
        ok: false,
        reason: result.reason === 'order_moved_on' ? 'order_moved_on' : 'no_runner_matched',
        attempts: settings.max_attempts,
        elapsed_ms: Date.now() - started,
        order_status: result.status ?? null,
        refund_kobo: result.refund_kobo ?? 0,
      },
      200,
    );
  } catch (err) {
    console.error('[dispatch-order] fatal:', err);
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: 'internal', message }, 500);
  }
});

// ---------------------------------------------------------------------------

async function loadSettings(sb: ReturnType<typeof createClient>): Promise<Settings> {
  const { data } = await sb
    .from('admin_settings')
    .select('key, value')
    .in('key', [
      'dispatch.radius_expansion_km',
      'dispatch.max_attempts',
      'dispatch.candidates_per_attempt',
      'dispatch.offer_ttl_seconds',
      'dispatch.location_freshness_seconds',
    ]);

  const map = new Map<string, unknown>((data ?? []).map((r: any) => [r.key, r.value]));
  return {
    radius_expansion_km:
      (map.get('dispatch.radius_expansion_km') as number[]) ?? DEFAULT_SETTINGS.radius_expansion_km,
    max_attempts: (map.get('dispatch.max_attempts') as number) ?? DEFAULT_SETTINGS.max_attempts,
    candidates_per_attempt:
      (map.get('dispatch.candidates_per_attempt') as number) ??
      DEFAULT_SETTINGS.candidates_per_attempt,
    offer_ttl_seconds:
      (map.get('dispatch.offer_ttl_seconds') as number) ?? DEFAULT_SETTINGS.offer_ttl_seconds,
    location_freshness_seconds:
      (map.get('dispatch.location_freshness_seconds') as number) ??
      DEFAULT_SETTINGS.location_freshness_seconds,
  };
}

/**
 * Owner-answers G2. How many seconds this order must still wait before its
 * first offer, straight from the database. A failure here is never a reason to
 * hold an order back: if the RPC cannot be read, the answer is zero and
 * dispatch runs exactly as it did before priority dispatch existed.
 */
async function headStartSeconds(
  sb: ReturnType<typeof createClient>,
  orderId: string,
): Promise<number> {
  const { data, error } = await sb.rpc('dispatch__order_head_start_seconds', {
    _order_id: orderId,
  });
  if (error) {
    console.error('[dispatch-order] head start lookup failed:', error);
    return 0;
  }
  const seconds = Number(data ?? 0);
  return Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
}

async function findCandidates(
  sb: ReturnType<typeof createClient>,
  orderId: string,
  radiusKm: number,
  settings: Settings,
  exclude: string[],
): Promise<Candidate[]> {
  // We can't easily do ST_DWithin from the JS client — call a SQL function.
  // The function `find_dispatch_candidates` is defined in the recommendation
  // migration alongside `vendors_ranked_for_user`. See below for its body.
  const { data, error } = await sb.rpc('find_dispatch_candidates', {
    _order_id: orderId,
    _radius_meters: radiusKm * 1000,
    _location_freshness_seconds: settings.location_freshness_seconds,
    _exclude_runners: exclude,
    _limit: settings.candidates_per_attempt,
  });
  if (error) {
    console.error('[dispatch-order] candidate query failed:', error);
    return [];
  }
  return (data ?? []) as Candidate[];
}

async function offerToRunner(
  sb: ReturnType<typeof createClient>,
  orderId: string,
  candidate: Candidate,
  attemptNumber: number,
  radiusKm: number,
  ttlSeconds: number,
  attemptId: string | null,
): Promise<'accepted' | 'declined' | 'expired'> {
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  const { data: offer, error: insertErr } = await sb
    .from('runner_offers')
    .insert({
      order_id: orderId,
      runner_id: candidate.user_id,
      expires_at: expiresAt,
      attempt_number: attemptNumber,
      radius_km: radiusKm,
      distance_meters: candidate.distance_meters,
      dispatch_event_id: attemptId,
    })
    .select('id')
    .single();
  if (insertErr || !offer) {
    console.error('[dispatch-order] insert offer failed:', insertErr);
    return 'declined';
  }

  // Poll until the offer is accepted / declined, or TTL elapses
  const deadline = Date.now() + ttlSeconds * 1000;
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    const { data: current } = await sb
      .from('runner_offers')
      .select('status')
      .eq('id', offer.id)
      .single();
    if (current?.status === 'accepted') return 'accepted';
    if (current?.status === 'declined') return 'declined';
  }

  // TTL elapsed — mark expired (idempotent: only if still pending)
  await sb
    .from('runner_offers')
    .update({ status: 'expired', responded_at: new Date().toISOString() })
    .eq('id', offer.id)
    .eq('status', 'pending');
  return 'expired';
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}
