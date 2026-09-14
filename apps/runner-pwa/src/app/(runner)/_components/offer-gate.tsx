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
 * **That self-read policy is also why `setAuth` has to come first.**
 * `createBrowserClient` builds the realtime socket on the anon key and only
 * hands it the rider's JWT when an auth-state change fires; Today never asks for
 * the session, so that never happened and the socket stayed anonymous. Every
 * row was then filtered out by the very policy this relies on — while the
 * channel still reported `SUBSCRIBED`, so it looked connected and delivered
 * nothing. Measured on `orders` in the care build; same cause, same fix. See
 * `docs/care-build/04-FINDINGS.md`.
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
    let channel: ReturnType<typeof sb.channel> | null = null;
    let dropped = false;

    void (async () => {
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (token) await sb.realtime.setAuth(token);
      if (dropped) return;

      channel = sb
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
    })();

    return () => {
      dropped = true;
      if (channel) void sb.removeChannel(channel);
    };
  }, [runnerId]);

  return null;
}
