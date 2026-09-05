'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import { Home, ReceiptText, Wallet, User } from 'lucide-react';
import { cn } from '@/lib/cn';

const items = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/orders', label: 'Orders', icon: ReceiptText },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
  { href: '/profile', label: 'Profile', icon: User },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/5 bg-white/95 backdrop-blur-lg md:hidden">
      <ul className="safe-bottom mx-auto grid max-w-lg grid-cols-4 gap-1 px-2 pt-2">
        {items.map(({ href, label, icon: Icon }) => {
          const active =
            href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href as Route}
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-2xl py-1.5 transition',
                  active ? 'text-orange-500' : 'text-ink-muted hover:text-ink',
                )}
              >
                <span
                  className={cn(
                    'grid h-9 w-14 place-items-center rounded-full transition',
                    active && 'bg-orange-50',
                  )}
                >
                  <Icon
                    className={cn('h-5 w-5', active && 'stroke-[2.5]')}
                  />
                </span>
                <span
                  className={cn(
                    'text-[10.5px] font-semibold',
                    active ? 'text-orange-500' : 'text-ink-muted',
                  )}
                >
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
