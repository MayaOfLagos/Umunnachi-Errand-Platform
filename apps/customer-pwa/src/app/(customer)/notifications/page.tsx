import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight } from 'lucide-react';
import { notifications } from '@/data/notifications';
import { formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/cn';

const toneClass: Record<string, string> = {
  orange: 'bg-orange-50 text-orange-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  diaspora: 'bg-gradient-to-br from-diaspora-from/10 to-diaspora-to/10 text-diaspora-from',
  ink: 'bg-cream-200 text-ink-soft',
};

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 pt-4 md:px-8 md:pt-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold text-ink md:text-3xl">Notifications</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {notifications.filter((n) => n.unread).length} unread ·{' '}
          <button className="font-semibold text-orange-500 hover:text-orange-600">
            Mark all as read
          </button>
        </p>
      </div>

      <ul className="space-y-2">
        {notifications.map((n) => {
          const Icon = n.icon;
          return (
            <li key={n.id}>
              <Link
                href={(n.href ?? '/') as Route}
                className={cn(
                  'flex items-start gap-3 rounded-xl2 p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-pop',
                  n.unread ? 'bg-white' : 'bg-cream-100',
                )}
              >
                <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl', toneClass[n.tone])}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-display text-sm font-bold text-ink">{n.title}</p>
                    {n.unread && <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">{n.body}</p>
                  <p className="mt-1.5 text-[11px] font-semibold text-ink-faint">
                    {formatRelativeTime(n.at)}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 text-ink-faint" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
