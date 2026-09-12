'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, ChevronDown, MapPin, Search } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { notificationsCount } from '@/data/user';
import type { Viewer } from '@/lib/viewer';

// Pages with their own hero + back button don't need the sticky top bar.
// `/search` renders its own field and its own filter chips; the bar's search
// link on top of them was two search boxes stacked.
const HIDE_ON_PREFIXES = [
  '/vendor/',
  '/category/',
  '/orders/',
  '/cart',
  '/checkout',
  '/errand',
  '/search',
];

/**
 * Sticky top bar for mobile. On desktop this bar is hidden (sidebar takes over).
 * Also hidden on deep-flow pages that render their own hero.
 */
export function TopBar({ viewer }: { viewer: Viewer | null }) {
  const pathname = usePathname();
  const hidden = HIDE_ON_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
  if (hidden) return null;

  return (
    <header className="sticky top-0 z-30 border-b border-ink/5 bg-cream/85 backdrop-blur-lg md:hidden">
      <div className="safe-top">
        <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-3">
          <Link href="/profile" aria-label="Profile" className="shrink-0">
            <Avatar name={viewer?.name ?? 'You'} size="md" />
          </Link>

          <button
            type="button"
            className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left"
          >
            <span className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Delivery to
            </span>
            <span className="flex items-center gap-1 text-sm font-bold text-ink">
              <MapPin className="h-3.5 w-3.5 text-orange-500" />
              <span className="truncate">{viewer?.villageName ?? 'Umunnachi'}</span>
              <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
            </span>
          </button>

          <Link
            href="/notifications"
            aria-label="Notifications"
            className="relative grid h-11 w-11 place-items-center rounded-full bg-white text-ink shadow-soft transition active:scale-95"
          >
            <Bell className="h-5 w-5" />
            {notificationsCount > 0 && (
              <span className="absolute right-2 top-2 grid h-4 min-w-4 place-items-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white ring-2 ring-cream">
                {notificationsCount}
              </span>
            )}
          </Link>
        </div>

        <Link
          href="/search"
          className="mx-5 mb-3 flex h-12 items-center gap-3 rounded-2xl border border-ink/5 bg-white px-4 text-ink-muted shadow-soft"
        >
          <Search className="h-5 w-5" />
          <span className="text-sm">Search vendors, food, groceries…</span>
        </Link>
      </div>
    </header>
  );
}
