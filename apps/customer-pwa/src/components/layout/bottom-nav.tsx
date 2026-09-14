'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import { Home, ReceiptText, Send, Wallet, User, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Five slots, the errand action raised in the centre.
 *
 * "Send a runner" is the thing this app does that nothing else in Umunnachi
 * does, and until now it was the fifth category tile, clipped. It is the
 * app's verb, so it gets the one loud position on every screen — and on a
 * screen with no other primary action, it is the one orange thing.
 *
 * `ordersBadge` is a slot rather than a read: this is a client component (it
 * needs the pathname) and the live-order read is a server component in a
 * Suspense boundary, passed in by the layout so the nav never blocks on it.
 */
const LEFT = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/orders', label: 'Orders', icon: ReceiptText },
] as const;

const RIGHT = [
  { href: '/wallet', label: 'Wallet', icon: Wallet },
  { href: '/profile', label: 'Profile', icon: User },
] as const;

export function BottomNav({ ordersBadge }: { ordersBadge?: ReactNode }) {
  const pathname = usePathname();
  const errandActive = pathname.startsWith('/errand');

  return (
    <nav
      aria-label="Primary"
      className="border-ink/5 fixed inset-x-0 bottom-0 z-30 border-t bg-white md:hidden"
    >
      <ul className="safe-bottom mx-auto grid max-w-lg grid-cols-5 items-end px-2 pb-1 pt-1.5">
        {LEFT.map((t) => (
          <Tab
            key={t.href}
            {...t}
            pathname={pathname}
            badge={t.href === '/orders' ? ordersBadge : null}
          />
        ))}

        <li className="flex flex-col items-center gap-0.5">
          <Link
            href={'/errand/new' as Route}
            aria-label="Send a runner"
            className={cn(
              'shadow-glow ring-cream -mt-7 grid h-14 w-14 place-items-center rounded-full bg-orange-500 text-white ring-4',
              'transition active:scale-95',
            )}
          >
            <Send className="h-6 w-6" strokeWidth={2.2} />
          </Link>
          <span
            className={cn(
              'text-nav font-bold',
              errandActive ? 'text-orange-500' : 'text-ink-muted',
            )}
          >
            Errand
          </span>
        </li>

        {RIGHT.map((t) => (
          <Tab key={t.href} {...t} pathname={pathname} />
        ))}
      </ul>
    </nav>
  );
}

function Tab({
  href,
  label,
  icon: Icon,
  pathname,
  badge,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  pathname: string;
  badge?: ReactNode;
}) {
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
  return (
    <li>
      <Link
        href={href as Route}
        aria-current={active ? 'page' : undefined}
        className="flex flex-col items-center gap-0.5 py-1"
      >
        <span
          className={cn(
            'relative grid h-8 w-[52px] place-items-center rounded-full transition',
            active && 'bg-orange-50',
          )}
        >
          <Icon
            className={cn('h-5 w-5', active ? 'text-orange-500' : 'text-ink-muted')}
            strokeWidth={active ? 2.25 : 2}
          />
          {badge}
        </span>
        <span className={cn('text-nav font-bold', active ? 'text-orange-500' : 'text-ink-muted')}>
          {label}
        </span>
      </Link>
    </li>
  );
}
