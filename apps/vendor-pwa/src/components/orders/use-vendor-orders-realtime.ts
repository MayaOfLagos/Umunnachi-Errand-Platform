'use client';

/**
 * Realtime on `orders` for this vendor (the table is in the `supabase_realtime`
 * publication — docs/vendor-build/08-FINDINGS.md, Obi 19:45). We do not try to patch
 * individual columns from the raw `orders` payload: the queue/detail views join
 * customer, runner and computed fields (`accept_deadline_at`, `stage`…) that the raw
 * row does not carry, so any change just asks the caller to refetch its view.
 *
 * **`setAuth` before `subscribe`, or this delivers nothing at all.**
 * `createBrowserClient` builds the realtime socket on the anon key and only hands
 * it the owner's JWT when an auth-state change fires; a page that never asks for
 * the session never triggers one, so `auth.uid()` is null inside Realtime's own RLS
 * check, `orders_vendor_read` matches no row, and every change is filtered out —
 * while the channel still reports `SUBSCRIBED` and the board still shows "Live".
 * That is what made this survive: it looked connected. Measured in the care build
 * on a real cancel; see `docs/care-build/04-FINDINGS.md`.
 */
import * as React from 'react';
import { createBrowserClient } from '@errand/api-client/browser';

export type OrdersRealtimeStatus = 'connecting' | 'connected' | 'disconnected';

/**
 * The bits of a `postgres_changes` payload we actually use. Deliberately not the SDK's
 * own type (`@supabase/supabase-js` is a transitive dep here, not a direct one) — this
 * is a structural subset, so the real payload satisfies it without a cast.
 */
export interface OrderChangePayload {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Record<string, unknown>;
  old: Record<string, unknown>;
}

export interface UseVendorOrdersRealtimeOptions {
  vendorId: string;
  /** Called with the raw change event — refetch your view inside this. */
  onChange: (payload: OrderChangePayload) => void;
}

export function useVendorOrdersRealtime({
  vendorId,
  onChange,
}: UseVendorOrdersRealtimeOptions): OrdersRealtimeStatus {
  const [status, setStatus] = React.useState<OrdersRealtimeStatus>('connecting');
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  React.useEffect(() => {
    if (!vendorId) return;
    setStatus('connecting');
    const sb = createBrowserClient();
    let channel: ReturnType<typeof sb.channel> | null = null;
    let dropped = false;

    void (async () => {
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (token) await sb.realtime.setAuth(token);
      if (dropped) return;

      channel = sb
        .channel(`vendor-orders-${vendorId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders', filter: `vendor_id=eq.${vendorId}` },
          (payload) => onChangeRef.current(payload),
        )
        .subscribe((subscribeStatus) => {
          setStatus(subscribeStatus === 'SUBSCRIBED' ? 'connected' : 'connecting');
        });
    })();

    return () => {
      dropped = true;
      setStatus('disconnected');
      if (channel) void sb.removeChannel(channel);
    };
  }, [vendorId]);

  return status;
}
