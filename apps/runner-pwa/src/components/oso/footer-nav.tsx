'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import { CircleUserIcon, RouteIcon, WalletIcon, ZapIcon, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Tab {
  href: Route;
  label: string;
  icon: LucideIcon;
}

/**
 * Four tabs. No more (§7).
 *
 * A fifth would push each target under the 56px minimum on a 360px phone, and
 * there is no fifth thing a rider does often enough to earn a permanent seat.
 * Anything else lives inside Account.
 */
const TABS: Tab[] = [
  { href: '/', label: 'Today', icon: ZapIcon },
  { href: '/trips', label: 'Trips', icon: RouteIcon },
  { href: '/wallet', label: 'Wallet', icon: WalletIcon },
  { href: '/account', label: 'Account', icon: CircleUserIcon },
];

/**
 * Routes that take over the whole screen. The nav is not a chrome a rider can
 * escape through during these: an offer is money that must be answered
 * deliberately, and a delivery step needs the full screen and the rider's whole
 * attention. It never hides on Today, Trips, Wallet or Account (§7).
 *
 * Owning the list here means the pages themselves do nothing — Ekene's offer and
 * delivery routes get the takeover behaviour for free.
 */
const TAKEOVER_PREFIXES = ['/offer', '/delivery'];

export function isTakeoverRoute(pathname: string): boolean {
  return TAKEOVER_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function isActive(pathname: string, href: string): boolean {
  // Today is the only exact match; everything else owns its subtree.
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The four-tab footer nav.
 *
 * Why this app has one at all, since a footer nav is not automatic: a rider
 * operates one-handed with the phone held low, and the top of a 6.5" screen is
 * out of thumb reach without regripping — which you cannot do while holding a
 * helmet. There are exactly four destinations, the core loop is fast switching
 * between the current job and earnings, and every rider already uses Bolt or
 * inDrive, which put navigation exactly here. It costs nothing to learn.
 *
 * Geometry is §7 to the pixel: 64px plus the safe area, `--panel` ground,
 * rounded top corners at 22px, **no top border** — the separation is the shadow
 * — a 28px amber indicator pinned to the top edge of the active tab, and labels
 * that stay visible, because an icon-only nav is a guessing game.
 */
export function FooterNav({ className }: { className?: string }) {
  const pathname = usePathname();
  if (isTakeoverRoute(pathname)) return null;

  return (
    <nav
      data-slot="footer-nav"
      aria-label="Main"
      className={cn(
        'fixed inset-x-0 bottom-0 z-40',
        'bg-panel shadow-nav rounded-t-[var(--radius-nav)]',
        'pb-[env(safe-area-inset-bottom,0px)]',
        className,
      )}
    >
      <ul className="mx-auto flex h-[var(--nav-height)] max-w-[var(--column)] items-stretch">
        {TABS.map((tab) => {
          const active = isActive(pathname, tab.href);
          const Icon = tab.icon;
          return (
            <li key={tab.href} className="min-w-14 flex-1">
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-full w-full flex-col items-center justify-center gap-1.5',
                  'rounded-t-[var(--radius-nav)] transition-colors',
                  active ? 'text-signal' : 'text-ink-3 active:text-ink-2',
                )}
              >
                {/* The active tab gets a tinted pill behind its icon — the same
                    device the vendor nav uses. It is read as a shape, not a
                    colour, which is what survives sunlight; the label going
                    amber is the confirmation, not the signal. */}
                <span
                  className={cn(
                    'grid h-8 w-[52px] place-items-center rounded-full transition-colors',
                    active ? 'bg-signal-wash' : 'bg-transparent',
                  )}
                >
                  <Icon
                    className={cn('size-[24px]', active && 'fill-signal/25')}
                    strokeWidth={active ? 2.4 : 2}
                    aria-hidden
                  />
                </span>
                <span className="text-[12px] font-semibold leading-none">{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
