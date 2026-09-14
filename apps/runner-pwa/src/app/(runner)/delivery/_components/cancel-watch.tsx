'use client';

/**
 * Notices the job ending underneath the rider, while they are looking at it.
 *
 * The step machine is the one screen in the app a rider stares at without
 * touching — they are riding. Nothing on it polls, so without this a customer
 * cancelling at 14:02 is a rider who finds out at the stall, from the stall.
 *
 * `orders` is in the `supabase_realtime` publication and `orders_runner_read`
 * lets a rider read the orders they hold, so a subscription filtered to this one
 * order costs a rider on 3G almost nothing and needs no polling — the same trade
 * `<OfferGate>` makes on Today.
 *
 * **`setAuth` before `subscribe` is the whole trick.** `createBrowserClient`
 * builds the realtime socket with the anon key and only hands it the rider's JWT
 * when an auth-state change fires. On a page that never asks for the session —
 * this one; the server component already did the reading — that never happens,
 * so the socket stays anonymous, `auth.uid()` is null inside Realtime's RLS
 * check, and every row on `orders` is filtered out. The channel still reports
 * `SUBSCRIBED`, which is what makes this worth spelling out: it looks connected
 * and silently delivers nothing. Reading the session and pushing the token in
 * first is what turns it on. See `docs/care-build/04-FINDINGS.md`.
 *
 * A cancel does **not** clear `orders.runner_id`, which is the other half of why
 * this works: the row stays readable to the rider it was taken from, so the
 * UPDATE passes RLS and `/delivery/cancelled/<id>` can still read the trip back.
 *
 * `replace`, not `push`: the delivery they were on no longer exists, and leaving
 * it in the history for a back-swipe to return to is a screen that will only
 * bounce them out again.
 *
 * Renders nothing.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@errand/api-client/browser';

export function CancelWatch({ orderId }: { orderId: string }) {
  const router = useRouter();
  const routerRef = React.useRef(router);
  routerRef.current = router;

  React.useEffect(() => {
    if (!orderId) return;
    const sb = createBrowserClient();
    let channel: ReturnType<typeof sb.channel> | null = null;
    let dropped = false;

    void (async () => {
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (token) await sb.realtime.setAuth(token);
      if (dropped) return;

      channel = sb
        .channel(`delivery-cancel-${orderId}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'orders',
            filter: `id=eq.${orderId}`,
          },
          (payload) => {
            const status = (payload.new as { status?: unknown } | null)?.status;
            if (typeof status === 'string' && status.startsWith('cancelled')) {
              routerRef.current.replace(`/delivery/cancelled/${orderId}`);
            }
          },
        )
        .subscribe();
    })();

    return () => {
      dropped = true;
      if (channel) void sb.removeChannel(channel);
    };
  }, [orderId]);

  return null;
}
