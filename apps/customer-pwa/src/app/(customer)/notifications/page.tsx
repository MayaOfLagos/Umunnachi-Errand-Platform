import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { BellOff, ChevronLeft } from 'lucide-react';
import { IconTile } from '@/components/ui/icon-tile';

export const metadata: Metadata = { title: 'Notifications · Errand' };

/**
 * Notifications, honestly.
 *
 * This page used to render `src/data/notifications.ts` — five invented
 * messages, three of them "unread", the same for every customer, above a "Mark
 * all as read" button that marked nothing. There is no notifications table
 * yet. Until there is, the page says so, and says what will appear here when
 * there is: that is more useful to a customer than fiction, and to whoever
 * builds the real thing than a layout they would have to unpick.
 */
export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href={'/' as Route}
          aria-label="Back"
          className="border-ink/5 text-ink grid h-10 w-10 shrink-0 place-items-center rounded-full border bg-white transition active:scale-95 md:hidden"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
        </Link>
        <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg font-bold">
          Notifications
        </h1>
      </div>

      <div className="border-ink/5 rounded-2xl border bg-white px-6 py-12 text-center">
        <IconTile
          icon={BellOff}
          size="lg"
          tint="bg-cream-100"
          iconClass="text-ink-muted"
          className="mx-auto"
        />
        <p className="font-display text-display-md text-ink mt-4 font-bold">Nothing yet</p>
        <p className="text-body-sm text-ink-muted mx-auto mt-1 max-w-xs">
          We will tell you here when a rider is on the way, when an order changes, and when money
          moves in your wallet.
        </p>
      </div>
    </div>
  );
}
