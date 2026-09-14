'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import {
  Bell,
  Home,
  LifeBuoy,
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
import type { Viewer } from '@/lib/viewer';

const primary = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/errand/new', label: 'Send a runner', icon: Send },
  { href: '/orders', label: 'Orders', icon: ReceiptText },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
] as const;

const secondary = [
  { href: '/profile', label: 'Profile', icon: User },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/support', label: 'Support', icon: LifeBuoy },
] as const;

export function DesktopSidebar({ viewer }: { viewer: Viewer | null }) {
  const pathname = usePathname();
  return (
    <aside className="border-ink/5 fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r bg-white md:flex">
      <div className="border-ink/5 flex h-16 items-center gap-2 border-b px-6">
        <span className="shadow-glow grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white">
          <Sparkles className="h-4 w-4" />
        </span>
        <span className="font-display text-ink text-lg font-bold">Errand</span>
      </div>

      <div className="px-4 pt-5">
        <div className="eyebrow text-ink-faint mb-2 px-3">Delivery to</div>
        {/* The desktop twin of the mobile header's location pill: it was a
            button with no handler on every desktop screen. */}
        <Link
          href={'/profile/addresses' as Route}
          className="bg-cream-100 hover:bg-cream-200 flex w-full items-center justify-between rounded-xl px-3 py-3 text-left transition"
        >
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-orange-500" />
            <div>
              <p className="text-ink text-sm font-semibold">{viewer?.villageName ?? 'Umunnachi'}</p>
              <p className="text-caption text-ink-muted">Umunnachi, Anambra</p>
            </div>
          </div>
        </Link>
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
                className={cn('h-[18px] w-[18px]', active ? 'stroke-[2.5] text-orange-500' : '')}
              />
              {label}
            </Link>
          );
        })}
        <div className="bg-ink/5 mx-3 my-3 h-px" />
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
            </Link>
          );
        })}
      </nav>

      <div className="border-ink/5 border-t p-4">
        <Link
          href="/profile"
          className="hover:bg-cream-100 flex items-center gap-3 rounded-xl p-2 transition"
        >
          <Avatar name={viewer?.name ?? 'You'} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-ink truncate text-sm font-semibold">
              {viewer?.name ?? 'Your account'}
            </p>
            <p className="text-caption text-ink-muted truncate">{viewer?.phone ?? ''}</p>
          </div>
        </Link>
      </div>
    </aside>
  );
}
