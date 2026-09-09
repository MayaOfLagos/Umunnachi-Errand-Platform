'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Retry, and reload on its own when the device reports a connection again.
 *
 * It deliberately does not print a live "you are online / offline" status.
 * `navigator.onLine` only says whether the device has a network interface, not
 * whether Errand is reachable over it — on a phone with one bar it happily
 * reports true — so showing it as fact means telling the vendor the connection
 * is back while they are still staring at this page. The `online` event is
 * reliable when it fires, so it is used for the one thing worth doing with it.
 */
export function RetryButton() {
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, []);

  return (
    <div className="flex flex-col items-center gap-2">
      <Button onClick={() => window.location.reload()} className="min-w-40">
        Try again
      </Button>
      <p className="text-text-faint text-xs">This page reloads itself once you are back.</p>
    </div>
  );
}
