'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import {
  Bell,
  Home,
  MapPin,
  ReceiptText,
  Search,
  Send,
  Sparkles,
  User,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Avatar } from '@/components/ui/avatar';
import { notificationsCount } from '@/data/user';
import type { Viewer } from '@/lib/viewer';

const primary = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/errand/new', label: 'Custom errand', icon: Send },
  { href: '/orders', label: 'Orders', icon: ReceiptText },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
] as const;

const secondary = [
  { href: '/profile', label: 'Profile', icon: User },
  { href: '/notifications', label: 'Notifications', icon: Bell },
] as const;

export function DesktopSidebar({ viewer }: { viewer: Viewer | null }) {
  const pathname = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-ink/5 bg-white md:flex">
      <div className="flex h-16 items-center gap-2 border-b border-ink/5 px-6">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-glow">
          <Sparkles className="h-4 w-4" />
        </span>
        <span className="font-display text-lg font-bold text-ink">Errand</span>
      </div>

      <div className="px-4 pt-5">
        <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
          Delivery to
        </div>
        <button className="flex w-full items-center justify-between rounded-xl bg-cream-100 px-3 py-3 text-left transition hover:bg-cream-200">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-orange-500" />
            <div>
              <p className="text-sm font-semibold text-ink">
                {viewer?.villageName ?? 'Umunnachi'}
              </p>
              <p className="text-[11px] text-ink-muted">Umunnachi, Anambra</p>
            </div>
          </div>
        </button>
      </div>

      <nav className="mt-6 flex-1 space-y-1 px-4">
        {primary.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href as Route}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                active
                  ? 'bg-orange-50 text-orange-700'
                  : 'text-ink-muted hover:bg-cream-100 hover:text-ink',
              )}
            >
              <Icon
                className={cn(
                  'h-[18px] w-[18px]',
                  active ? 'stroke-[2.5] text-orange-500' : '',
                )}
              />
              {label}
            </Link>
          );
        })}
        <div className="mx-3 my-3 h-px bg-ink/5" />
        {secondary.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href as Route}
              className={cn(
                'flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                active
                  ? 'bg-orange-50 text-orange-700'
                  : 'text-ink-muted hover:bg-cream-100 hover:text-ink',
              )}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-[18px] w-[18px]" />
                {label}
              </span>
              {label === 'Notifications' && notificationsCount > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white">
                  {notificationsCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-ink/5 p-4">
        <Link
          href="/profile"
          className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-cream-100"
        >
          <Avatar name={viewer?.name ?? 'You'} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{viewer?.name ?? 'Your account'}</p>
            <p className="truncate text-[11px] text-ink-muted">{viewer?.phone ?? ''}</p>
          </div>
        </Link>
      </div>
    </aside>
  );
}
