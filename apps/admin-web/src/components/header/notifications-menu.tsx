'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import {
  ArrowRightIcon,
  BellIcon,
  CheckCheckIcon,
  CircleXIcon,
  InboxIcon,
  PackageCheckIcon,
  PackagePlusIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import type { Database } from '@errand/db-types';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNaira, formatRelativeTime } from '@/lib/format';
import { ATTENTION_EVENTS, eventLabel } from '@/lib/order-events';
import { cn } from '@/lib/utils';

type ActivityRow = Database['public']['Views']['admin_recent_activity']['Row'];

const SEEN_KEY = 'errand.admin.notifications.seenAt';
const LIMIT = 12;
const REFRESH_MS = 60_000;

// Per-browser "seen" watermark. Deliberately not persisted to the DB: it's a
// UI nicety rather than ops state, and admin_settings stays for real config.
function readSeenAt(): number {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

function writeSeenAt(ts: number) {
  try {
    window.localStorage.setItem(SEEN_KEY, String(ts));
  } catch {
    // private mode / storage disabled — the badge just won't persist
  }
}

type Look = { icon: LucideIcon; tone: string };
const LOOKS: Partial<Record<string, Look>> = {
  created: { icon: PackagePlusIcon, tone: 'text-foreground' },
  delivered: { icon: PackageCheckIcon, tone: 'text-emerald-600 dark:text-emerald-400' },
  refunded: { icon: RotateCcwIcon, tone: 'text-muted-foreground' },
  failed_no_runner: { icon: TriangleAlertIcon, tone: 'text-destructive' },
  disputed: { icon: TriangleAlertIcon, tone: 'text-destructive' },
};
// declines + cancellations
const FALLBACK_LOOK: Look = { icon: CircleXIcon, tone: 'text-destructive' };

export function NotificationsMenu() {
  const [sb] = useState(() => createBrowserClient());
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [seenAt, setSeenAt] = useState(0);

  const load = useCallback(async () => {
    const { data, error } = await sb
      .from('admin_recent_activity')
      .select('*')
      .in('type', ATTENTION_EVENTS)
      .limit(LIMIT);
    if (error) {
      setStatus('error');
      return;
    }
    setItems(data ?? []);
    setStatus('ready');
  }, [sb]);

  useEffect(() => {
    setSeenAt(readSeenAt());
    void load();
    // Light polling while the tab is visible. Realtime comes with the
    // live-orders work; for a header badge a 60s tick is plenty.
    const tick = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const id = window.setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load]);

  const isUnread = (row: ActivityRow) =>
    Boolean(row.created_at) && new Date(row.created_at as string).getTime() > seenAt;
  const unread = items.filter(isUnread).length;

  const markAllRead = () => {
    const now = Date.now();
    writeSeenAt(now);
    setSeenAt(now);
  };

  const onOpenChange = (open: boolean) => {
    if (open) void load();
    // Mark on close, not open, so the "new" highlight is visible while reading.
    else if (unread > 0) markAllRead();
  };

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <BellIcon className="size-4" />
          {unread > 0 && (
            <span
              aria-hidden
              className="bg-destructive absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums leading-none text-white"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-80 p-0">
        <div className="flex items-center justify-between gap-2 border-b py-1.5 pl-3 pr-1.5">
          <p className="text-sm font-semibold">
            Notifications
            {unread > 0 && (
              <span className="text-muted-foreground ml-1.5 text-xs font-normal">{unread} new</span>
            )}
          </p>
          <DropdownMenuItem
            disabled={unread === 0}
            onSelect={(e) => {
              e.preventDefault(); // keep the menu open
              markAllRead();
            }}
            className="h-7 gap-1.5 px-2 text-xs"
          >
            <CheckCheckIcon className="size-3.5" />
            Mark all read
          </DropdownMenuItem>
        </div>

        <div className="max-h-96 overflow-y-auto p-1">
          {status === 'loading' && <ListSkeleton />}
          {status === 'error' && (
            <p className="text-muted-foreground px-3 py-8 text-center text-sm">
              Couldn&apos;t load notifications.
            </p>
          )}
          {status === 'ready' && items.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
              <span className="bg-muted text-muted-foreground grid size-9 place-items-center rounded-full">
                <InboxIcon className="size-4" />
              </span>
              <p className="text-muted-foreground text-sm">You&apos;re all caught up</p>
            </div>
          )}
          {status === 'ready' &&
            items.map((row) => {
              const type = row.type ?? '';
              const { icon: Icon, tone } = LOOKS[type] ?? FALLBACK_LOOK;
              const fresh = isUnread(row);
              return (
                <DropdownMenuItem
                  key={row.id}
                  asChild
                  className={cn('items-start gap-3 py-2', fresh && 'bg-muted/60')}
                >
                  <Link href={`/orders/${row.order_id}` as Route}>
                    <span
                      className={cn(
                        'bg-muted mt-0.5 grid size-7 shrink-0 place-items-center rounded-full',
                        tone,
                      )}
                    >
                      <Icon className="size-3.5 text-current" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center gap-1.5 text-sm">
                        <span className="truncate font-medium">{eventLabel[type] ?? type}</span>
                        {fresh && (
                          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-sky-500" />
                        )}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        #{row.order_ref} · {row.actor_name ?? 'System'} ·{' '}
                        {formatNaira(row.order_total_kobo)}
                      </span>
                    </span>
                    <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                      {formatRelativeTime(row.created_at)}
                    </span>
                  </Link>
                </DropdownMenuItem>
              );
            })}
        </div>

        <DropdownMenuSeparator className="my-0" />
        <DropdownMenuItem
          asChild
          className="text-muted-foreground m-1 justify-center text-xs font-medium"
        >
          <Link href={'/orders' as Route}>
            View live orders
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-1">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-start gap-3 px-2 py-2">
          <Skeleton className="size-7 rounded-full" />
          <div className="flex-1 space-y-1.5 pt-0.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-3 w-8" />
        </div>
      ))}
    </div>
  );
}
