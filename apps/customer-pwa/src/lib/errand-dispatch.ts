/**
 * Start the rider search for a paid custom errand (fix-second R4).
 *
 * A stall order is sent to dispatch by its stall: the vendor app fires
 * `dispatch-order` when the stall marks it ready. A custom errand has no stall.
 * Since `20260916000015` a paid errand goes straight to `ready_for_pickup`, and
 * `dispatch-order` accepts the errand's own customer, so the customer app fires
 * it at the two moments it learns an errand has been paid for: right after a
 * wallet errand is placed, and when a card payment is confirmed on the return
 * from Paystack.
 *
 * The search runs for up to a minute or two (offers, a TTL each, three radii),
 * so it is scheduled with `after()` and nobody waits on it. The session token
 * is read BEFORE scheduling: `after()` may be called from a server component
 * render (`/payment/return`), where request APIs are not allowed inside the
 * callback. Refusals are harmless by design — `dispatch-order` answers 409 for
 * an order that is not `ready_for_pickup` or already has a live offer — so a
 * second fire for the same errand does nothing.
 */
import 'server-only';

import { after } from 'next/server';
import { createServerClient } from '@errand/api-client/server';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Schedule `dispatch-order` for this errand after the response; never throws. */
export async function scheduleErrandDispatch(orderId: string): Promise<boolean> {
  if (!UUID_RE.test(orderId)) return false;

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!baseUrl || !anonKey) return false;

  const sb = await createServerClient();
  const {
    data: { session },
  } = await sb.auth.getSession();
  const token = session?.access_token;
  if (!token) return false;

  const url = `${baseUrl.replace(/\/+$/, '')}/functions/v1/dispatch-order`;
  after(async () => {
    try {
      const response = await fetch(url, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ order_id: orderId }),
      });
      if (!response.ok && response.status !== 409) {
        console.warn(
          `[errand.dispatch] dispatch-order answered ${response.status} for ${orderId}:`,
          (await response.text()).slice(0, 200),
        );
      }
    } catch (e) {
      console.warn('[errand.dispatch] dispatch-order did not complete:', e);
    }
  });
  return true;
}

/**
 * The same, but only when the order really is a paid errand waiting for a rider.
 * Read with the customer's own client, so RLS answers: a customer can only fire
 * dispatch for an errand they can see, and the edge function checks again.
 */
export async function dispatchIfReadyErrand(orderId: string): Promise<boolean> {
  if (!UUID_RE.test(orderId)) return false;
  const sb = await createServerClient();
  const { data } = await sb.from('orders').select('type, status').eq('id', orderId).maybeSingle();
  if (!data || data.type !== 'custom_errand' || data.status !== 'ready_for_pickup') return false;
  return scheduleErrandDispatch(orderId);
}
