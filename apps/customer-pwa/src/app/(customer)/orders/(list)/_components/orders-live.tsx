'use client';

/**
 * Keeps the orders list current while the customer is sitting on it.
 *
 * `orders` is in the `supabase_realtime` publication (20260907000001 §13) and
 * `orders_customer_read` is `customer_id = auth.uid()`, so a subscription
 * filtered to this customer is both cheap and already scoped — realtime honours
 * RLS, so this cannot deliver somebody else's row even if the filter were
 * wrong. The server re-renders on the push; nothing polls.
 *
 * That matters on this market's phones: a customer on a metered 3G bundle
 * should not pay for a fetch every five seconds to find out that nothing has
 * changed. The rider app made the same call for the same reason
 * (`runner-build/03-CONTRACT.md` §1).
 *
 * Renders nothing.
 */
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient, realtimeReady } from '@errand/api-client/browser';

export function OrdersLive({ customerId }: { customerId: string }) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    if (!customerId) return;
    const sb = createBrowserClient();
    const refresh = () => routerRef.current.refresh();

    // The socket must carry the session before the channel joins, or RLS sees
    // nobody and the channel reports SUBSCRIBED while delivering nothing.
    let channel: ReturnType<typeof sb.channel> | null = null;
    let dropped = false;
    void (async () => {
      await realtimeReady(sb);
      if (dropped) return;
      channel = sb
        .channel(`customer-orders-${customerId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders', filter: `customer_id=eq.${customerId}` },
          refresh,
        )
        .subscribe();
    })();

    return () => {
      dropped = true;
      if (channel) void sb.removeChannel(channel);
    };
  }, [customerId]);

  return null;
}
