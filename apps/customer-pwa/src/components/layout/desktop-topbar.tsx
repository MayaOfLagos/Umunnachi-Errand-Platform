'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Search } from 'lucide-react';

/**
 * Slim top bar visible only on desktop (mobile uses TopBar).
 * Sits above the content column, next to the sidebar.
 */
export function DesktopTopBar() {
  // `/search` draws its own field; a second box 120px above it, with the same
  // eight words, was two search boxes.
  const onSearch = usePathname().startsWith('/search');
  return (
    <header className="border-ink/5 bg-cream/80 sticky top-0 z-20 hidden h-16 items-center justify-between gap-4 border-b px-8 backdrop-blur md:flex">
      {onSearch ? (
        <span className="flex-1" />
      ) : (
        <Link
          href="/search"
          className="border-ink/5 text-ink-muted shadow-soft flex h-11 max-w-xl flex-1 items-center gap-3 rounded-xl border bg-white px-4 hover:border-orange-300"
        >
          <Search className="h-5 w-5" />
          <span className="text-body-sm">What do you need today?</span>
        </Link>
      )}
      <Link
        href="/notifications"
        aria-label="Notifications"
        className="border-ink/5 text-ink shadow-soft relative grid h-11 w-11 place-items-center rounded-full border bg-white transition hover:border-orange-300"
      >
        <Bell className="h-5 w-5" />
      </Link>
    </header>
  );
}
