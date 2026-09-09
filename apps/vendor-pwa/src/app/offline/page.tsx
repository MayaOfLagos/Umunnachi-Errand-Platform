import type { Metadata } from 'next';
import { WifiOffIcon } from 'lucide-react';
import { RetryButton } from './retry-button';

export const metadata: Metadata = { title: 'No connection' };

/**
 * Served by the service worker when a navigation fails. It is precached at
 * install time, so it must not read the session or the database — by the time
 * anyone sees it there is no network to read them over.
 */
export default function OfflinePage() {
  return (
    <main className="bg-canvas grid min-h-svh place-items-center px-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-5 text-center">
        <span
          aria-hidden
          className="bg-surface-2 text-text-muted grid size-14 place-items-center rounded-2xl"
        >
          <WifiOffIcon className="size-6" />
        </span>

        <div className="flex flex-col gap-2">
          <h1 className="text-text text-xl font-semibold tracking-tight">You are offline</h1>
          <p className="text-text-muted text-pretty text-sm leading-relaxed">
            Your stall is still open and your orders are safe — this phone just cannot reach Errand
            right now. Everything loads again the moment the signal comes back.
          </p>
        </div>

        <RetryButton />
      </div>
    </main>
  );
}
