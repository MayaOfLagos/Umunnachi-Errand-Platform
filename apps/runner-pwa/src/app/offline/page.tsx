import type { Metadata } from 'next';
import { WifiOffIcon } from 'lucide-react';
import { RetryButton } from './retry-button';

export const metadata: Metadata = { title: 'No connection' };

/**
 * Served by the service worker when a navigation fails.
 *
 * It is precached at install time, which means it must not read the session or
 * the database: by the time anyone sees it there is no network to read them
 * over, and whatever it rendered at install time would be baked in for good.
 * That is also why it sits outside the `(runner)` group — no footer nav, because
 * there is nothing behind those tabs right now either.
 *
 * The copy does one job: tell a rider their work is safe. A rider who loses
 * signal mid-delivery needs to know the delivery still exists.
 */
export default function OfflinePage() {
  return (
    <main className="grid min-h-svh place-items-center px-6 py-10">
      <div className="flex w-full max-w-[24rem] flex-col items-start gap-5">
        <span
          aria-hidden
          className="bg-panel-2 text-ink-3 rounded-card grid size-16 place-items-center"
        >
          <WifiOffIcon className="size-7" strokeWidth={2} />
        </span>

        <div className="flex flex-col gap-2">
          <h1 className="text-status text-ink">No connection</h1>
          <p className="text-ink-2 text-pretty text-[15px] leading-relaxed">
            This phone cannot reach Errand right now. Your delivery and your earnings are safe —
            nothing is lost. Everything loads again the moment the signal comes back.
          </p>
        </div>

        <RetryButton />
      </div>
    </main>
  );
}
