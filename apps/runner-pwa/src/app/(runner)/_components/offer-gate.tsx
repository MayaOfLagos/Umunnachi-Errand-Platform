'use client';

/**
 * Watches for a new offer while the rider is looking at Today and takes them
 * straight to it. A pending offer that already exists on page load is handled
 * server-side (`page.tsx` redirects before this ever mounts) — this only
 * covers the offer that arrives *while they are sitting here*, which is the
 * common case for an online rider waiting.
 *
 * `runner_offers` is in the realtime publication and has a self-read policy
 * (`runner_offers_self_read`), so a filtered subscription is cheap and needs no
 * polling — a rider on 3G should not pay for one (`03-CONTRACT.md` §1).
 *
 * Renders nothing.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@errand/api-client/browser';

export function OfferGate({ runnerId }: { runnerId: string }) {
  const router = useRouter();
  const routerRef = React.useRef(router);
  routerRef.current = router;

  React.useEffect(() => {
    if (!runnerId) return;
    const sb = createBrowserClient();
    const channel = sb
      .channel(`runner-offers-${runnerId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'runner_offers',
          filter: `runner_id=eq.${runnerId}`,
        },
        () => routerRef.current.push('/offer'),
      )
      .subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  }, [runnerId]);

  return null;
}
