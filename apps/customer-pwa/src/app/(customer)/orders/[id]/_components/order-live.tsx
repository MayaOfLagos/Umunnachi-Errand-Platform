'use client';

/**
 * Keeps one order's tracking page current, pushed rather than polled.
 *
 * Two subscriptions, because the page shows two different things: the order row
 * carries the status and the ETA, and `order_events` is what the timeline is
 * built from. Both tables are in the `supabase_realtime` publication
 * (20260907000001 §13) and both are scoped by the customer's own RLS
 * (`orders_customer_read`, `order_events_visible`), so a filtered subscription
 * is cheap and cannot carry a row that is not theirs.
 *
 * It subscribes only while the order is still in flight. A delivered order from
 * three weeks ago will never change again, and holding a websocket open to
 * discover that is a cost paid by a customer on a metered bundle.
 *
 * Renders nothing.
 */
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient, realtimeReady } from '@errand/api-client/browser';

export function OrderLive({ orderId, isActive }: { orderId: string; isActive: boolean }) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    if (!orderId || !isActive) return;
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
        .channel(`customer-order-${orderId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` },
          refresh,
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'order_events',
            filter: `order_id=eq.${orderId}`,
          },
          refresh,
        )
        .subscribe();
    })();

    return () => {
      dropped = true;
      if (channel) void sb.removeChannel(channel);
    };
  }, [orderId, isActive]);

  return null;
}
