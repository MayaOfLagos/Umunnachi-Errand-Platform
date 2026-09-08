'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import {
  BadgeCheckIcon,
  BellIcon,
  CheckCheckIcon,
  CircleXIcon,
  CreditCardIcon,
  InboxIcon,
  LandmarkIcon,
  PackageCheckIcon,
  PackagePlusIcon,
  type LucideIcon,
} from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ahia/toast';
import { useVendorShell } from '@/components/ahia/vendor-provider';
import { formatRelativeTime } from '@/lib/format';
import { isMissingRelation, type VendorNotificationRow } from '@/lib/rpc';
import { markNotificationsRead } from '@/lib/shell-actions';
import { cn } from '@/lib/utils';

const LIMIT = 12;
const REFRESH_MS = 60_000;

type Look = { icon: LucideIcon; tone: string };
const LOOKS: Array<[RegExp, Look]> = [
  [/placed|new_order|pending/, { icon: PackagePlusIcon, tone: 'bg-accent-soft text-accent' }],
  [/cancel|declin/, { icon: CircleXIcon, tone: 'bg-danger-soft text-danger' }],
  [/ready|accepted|delivered/, { icon: PackageCheckIcon, tone: 'bg-good-soft text-good' }],
  [/payout|wallet/, { icon: LandmarkIcon, tone: 'bg-good-soft text-good' }],
  [/kyc|verif|onboard/, { icon: BadgeCheckIcon, tone: 'bg-accent-soft text-accent' }],
  [/subscri|billing|plan|invoice/, { icon: CreditCardIcon, tone: 'bg-warn-soft text-warn' }],
];
const FALLBACK_LOOK: Look = { icon: BellIcon, tone: 'bg-surface-2 text-text-muted' };

function lookFor(kind: string | null): Look {
  const k = kind ?? '';
  return LOOKS.find(([re]) => re.test(k))?.[1] ?? FALLBACK_LOOK;
}

const MOCK_ITEMS: VendorNotificationRow[] = [
  {
    id: 'n1',
    title: 'New order #A1B2C3',
    body: '2 × jollof rice, 1 × chicken — ₦6,400',
    kind: 'order_placed',
    order_id: null,
    order_ref: 'A1B2C3',
    read_at: null,
    is_unread: true,
    created_at: new Date(Date.now() - 4 * 60_000).toISOString(),
    payload: null,
    template_key: 'order_placed',
    user_id: null,
  },
  {
    id: 'n2',
    title: 'Payout paid',
    body: '₦48,500 sent to GTBank ···1234',
    kind: 'payout_paid',
    order_id: null,
    order_ref: null,
    read_at: null,
    is_unread: true,
    created_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    payload: null,
    template_key: 'payout_paid',
    user_id: null,
  },
  {
    id: 'n3',
    title: 'Order cancelled',
    body: 'Customer cancelled #D4E5F6 before pickup',
    kind: 'order_cancelled',
    order_id: null,
    order_ref: 'D4E5F6',
    read_at: new Date().toISOString(),
    is_unread: false,
    created_at: new Date(Date.now() - 26 * 3_600_000).toISOString(),
    payload: null,
    template_key: 'order_cancelled',
    user_id: null,
  },
];

export function NotificationsMenu({ className }: { className?: string }) {
  const { counts, mock } = useVendorShell();
  const [sb] = React.useState(() => (mock ? null : createBrowserClient()));
  const [items, setItems] = React.useState<VendorNotificationRow[]>(mock ? MOCK_ITEMS : []);
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'error' | 'unavailable'>(
    mock ? 'ready' : 'loading',
  );
  // Before the first load, trust the count the layout got from vendor_dashboard_today.
  const [seedUnread, setSeedUnread] = React.useState(counts.unreadNotifications ?? 0);

  const load = React.useCallback(async () => {
    if (!sb) return;
    const { data, error } = await sb
      .from('vendor_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (error) {
      setStatus(isMissingRelation(error) ? 'unavailable' : 'error');
      return;
    }
    setItems(data ?? []);
    setSeedUnread(0);
    setStatus('ready');
  }, [sb]);

  React.useEffect(() => {
    if (mock) return;
    void load();
    const tick = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const id = window.setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load, mock]);

  const isUnread = (row: VendorNotificationRow) => row.is_unread ?? row.read_at === null;
  const unread = status === 'loading' ? seedUnread : items.filter(isUnread).length;

  const markAllRead = async () => {
    const ids = items
      .filter(isUnread)
      .map((r) => r.id)
      .filter((id): id is string => Boolean(id));
    if (!ids.length) return;
    const before = items;
    const now = new Date().toISOString();
    setItems((rows) =>
      rows.map((r) => (isUnread(r) ? { ...r, read_at: now, is_unread: false } : r)),
    );
    if (mock) return;
    const r = await markNotificationsRead({ ids });
    if (!r.ok) {
      setItems(before);
      toast.error('Could not mark them read', { description: r.error });
    }
  };

  return (
    <DropdownMenu onOpenChange={(open) => open && !mock && void load()}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            'rounded-pill text-text-muted hover:bg-accent-soft hover:text-text relative size-10',
            className,
          )}
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <BellIcon className="size-5" />
          {unread > 0 && (
            <span
              aria-hidden
              className="rounded-pill bg-accent text-on-accent absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center px-1 text-[11px] font-bold tabular-nums leading-none"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-[min(92vw,360px)] p-0">
        <div className="flex items-center justify-between gap-2 py-2 pl-4 pr-2">
          <p className="text-[14px] font-semibold">
            Notifications
            {unread > 0 && (
              <span className="text-text-faint ml-1.5 text-[12px] font-medium">{unread} new</span>
            )}
          </p>
          <DropdownMenuItem
            disabled={unread === 0}
            onSelect={(e) => {
              e.preventDefault(); // keep the menu open
              void markAllRead();
            }}
            className="text-text-muted h-8 gap-1.5 px-2 text-[12.5px] font-medium"
          >
            <CheckCheckIcon className="size-3.5" />
            Mark all read
          </DropdownMenuItem>
        </div>

        <div className="max-h-[70vh] overflow-y-auto px-1 pb-1 md:max-h-96">
          {status === 'loading' && <ListSkeleton />}
          {status === 'error' && (
            <p className="text-text-muted px-3 py-8 text-center text-sm">
              Couldn&apos;t load notifications. Try again in a moment.
            </p>
          )}
          {status === 'unavailable' && (
            <p className="text-text-muted px-3 py-8 text-center text-sm">
              Notifications aren&apos;t switched on yet.
            </p>
          )}
          {status === 'ready' && items.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
              <span className="rounded-pill bg-surface-2 text-text-muted grid size-10 place-items-center">
                <InboxIcon className="size-4" />
              </span>
              <p className="text-text-muted text-sm">
                Nothing new. We&apos;ll tell you when an order comes in.
              </p>
            </div>
          )}
          {status === 'ready' &&
            items.map((row) => {
              const { icon: Icon, tone } = lookFor(row.kind);
              const fresh = isUnread(row);
              const href = row.order_id ? (`/orders/${row.order_id}` as Route) : null;
              const body = (
                <>
                  <span
                    className={cn(
                      'rounded-pill mt-0.5 grid size-8 shrink-0 place-items-center',
                      tone,
                    )}
                  >
                    <Icon className="size-4 text-current" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'truncate text-[14px]',
                          fresh ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {row.title ?? row.template_key ?? 'Notification'}
                      </span>
                      {fresh && (
                        <span aria-hidden className="bg-accent size-1.5 shrink-0 rounded-full" />
                      )}
                    </span>
                    {row.body && (
                      <span className="text-text-muted line-clamp-2 text-[13px]">{row.body}</span>
                    )}
                  </span>
                  <span className="text-text-faint shrink-0 pt-0.5 text-[11.5px] tabular-nums">
                    {formatRelativeTime(row.created_at)}
                  </span>
                </>
              );
              return (
                <DropdownMenuItem
                  key={row.id ?? row.created_at ?? Math.random()}
                  asChild={Boolean(href)}
                  className={cn(
                    'rounded-control items-start gap-3 px-3 py-2.5',
                    fresh && 'bg-accent-soft/50',
                  )}
                >
                  {href ? <Link href={href}>{body}</Link> : <div>{body}</div>}
                </DropdownMenuItem>
              );
            })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-1">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-start gap-3 px-3 py-2.5">
          <Skeleton className="rounded-pill size-8" />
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
