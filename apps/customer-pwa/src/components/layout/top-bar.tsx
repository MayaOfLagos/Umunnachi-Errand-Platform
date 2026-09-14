'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import { Bell, ChevronDown, MapPin, Search } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import type { Viewer } from '@/lib/viewer';

// Pages with their own hero + back button don't need the top bar. `/search`
// renders its own field; the bar's search link on top of it was two search
// boxes stacked.
const HIDE_ON_PREFIXES = [
  '/vendor/',
  '/category/',
  '/orders/',
  '/cart',
  '/checkout',
  '/errand',
  '/search',
  '/notifications',
  // The answer to "did my money go through?" gets no search field over it.
  '/payment',
  '/support',
];

/**
 * The mobile header. Two rows, and only the second one sticks.
 *
 * The greeting row scrolls away like content; the search field stays. That is
 * done with `position: sticky` on the field's own wrapper, which is why this
 * renders a fragment rather than one `<header>`: a sticky element is pinned
 * only while its parent is on screen, so the field has to be a direct child of
 * the page, not of a 100px header that leaves the viewport with it.
 *
 * There is no notification count. The one this used to show was
 * `notificationsCount = 3` from a fixture file — every customer saw "3",
 * always — and a number that looks real and is not is worse than none.
 */
export function TopBar({ viewer, greeting }: { viewer: Viewer | null; greeting: string }) {
  const pathname = usePathname();
  const hidden = HIDE_ON_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
  if (hidden) return null;

  return (
    <>
      <div className="safe-top md:hidden">
        <div className="flex items-center gap-3 px-5 pb-1 pt-3">
          <Link
            href="/profile"
            aria-label="Profile"
            className="-m-1 grid h-11 w-11 shrink-0 place-items-center"
          >
            <Avatar name={viewer?.name ?? 'You'} size="sm" />
          </Link>

          <div className="min-w-0 flex-1">
            <p className="text-body-sm text-ink-muted leading-tight">
              {greeting}, {viewer?.firstName ?? 'there'}
            </p>
            <Link
              href={'/profile/addresses' as Route}
              className="font-display text-body text-ink relative mt-0.5 inline-flex max-w-full items-center gap-1 font-semibold before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-orange-500" strokeWidth={2.5} />
              <span className="truncate">{viewer?.villageName ?? 'Umunnachi'}</span>
              <ChevronDown className="text-ink-faint h-3.5 w-3.5 shrink-0" />
            </Link>
          </div>

          <Link
            href={'/notifications' as Route}
            aria-label="Notifications"
            className="border-ink/5 text-ink grid h-11 w-11 shrink-0 place-items-center rounded-full border bg-white transition active:scale-95"
          >
            <Bell className="h-[18px] w-[18px]" />
          </Link>
        </div>
      </div>

      <div className="bg-cream/90 sticky top-0 z-30 px-5 py-2 backdrop-blur-lg md:hidden">
        <Link
          href={'/search' as Route}
          className="border-ink/5 text-ink-muted shadow-soft flex h-[52px] items-center gap-3 rounded-2xl border bg-white px-4"
        >
          <Search className="h-5 w-5" strokeWidth={2.2} />
          <span className="text-body">What do you need today?</span>
        </Link>
      </div>
    </>
  );
}
