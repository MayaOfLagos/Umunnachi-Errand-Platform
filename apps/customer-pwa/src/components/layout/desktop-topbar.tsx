'use client';

import Link from 'next/link';
import { Bell, Search } from 'lucide-react';
import { notificationsCount } from '@/data/user';

/**
 * Slim top bar visible only on desktop (mobile uses TopBar).
 * Sits above the content column, next to the sidebar.
 */
export function DesktopTopBar() {
  return (
    <header className="sticky top-0 z-20 hidden h-16 items-center justify-between gap-4 border-b border-ink/5 bg-cream/80 px-8 backdrop-blur md:flex">
      <Link
        href="/search"
        className="flex h-11 flex-1 max-w-xl items-center gap-3 rounded-xl border border-ink/5 bg-white px-4 text-ink-muted shadow-soft hover:border-orange-300"
      >
        <Search className="h-5 w-5" />
        <span className="text-sm">Search vendors, food, groceries…</span>
        <span className="ml-auto hidden items-center gap-1 rounded-md border border-ink/10 px-2 py-0.5 text-[11px] font-mono text-ink-faint sm:flex">
          ⌘K
        </span>
      </Link>
      <Link
        href="/notifications"
        aria-label="Notifications"
        className="relative grid h-11 w-11 place-items-center rounded-full border border-ink/5 bg-white text-ink shadow-soft transition hover:border-orange-300"
      >
        <Bell className="h-5 w-5" />
        {notificationsCount > 0 && (
          <span className="absolute right-2 top-2 grid h-4 min-w-4 place-items-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {notificationsCount}
          </span>
        )}
      </Link>
    </header>
  );
}
