'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight, Package } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { orders, type Order, type OrderStatus } from '@/data/orders';
import { formatNaira, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/cn';

const tabs = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
] as const;

const isActive = (s: OrderStatus) => s !== 'delivered' && s !== 'cancelled';

const statusTone = (s: OrderStatus): 'orange' | 'emerald' | 'muted' | 'ink' => {
  if (isActive(s)) return 'orange';
  if (s === 'delivered') return 'emerald';
  return 'muted';
};

const statusLabel = (s: OrderStatus) => {
  const map: Record<OrderStatus, string> = {
    created: 'Confirmed',
    vendor_accepted: 'Preparing',
    runner_accepted: 'Runner en route',
    picked_up: 'Picked up',
    en_route: 'On the way',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  };
  return map[s];
};

export default function OrdersPage() {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('all');

  const filtered = useMemo(() => {
    if (tab === 'active') return orders.filter((o) => isActive(o.status));
    if (tab === 'completed') return orders.filter((o) => o.status === 'delivered');
    if (tab === 'cancelled') return orders.filter((o) => o.status === 'cancelled');
    return orders;
  }, [tab]);

  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold text-ink md:text-3xl">Your orders</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {orders.length} orders · {user_ordersCompleted()} completed all-time
        </p>
      </div>

      <div className="scroll-x -mx-5 mb-6 flex gap-2 px-5 md:mx-0 md:px-0">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition',
                active
                  ? 'bg-ink text-white'
                  : 'bg-white text-ink shadow-soft hover:bg-cream-100',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl2 bg-white p-10 text-center shadow-soft">
          <div className="mb-3 grid h-14 w-14 place-items-center mx-auto rounded-full bg-cream-200 text-ink-muted">
            <Package className="h-6 w-6" />
          </div>
          <p className="font-display text-lg font-bold text-ink">No orders yet</p>
          <p className="mt-1 text-sm text-ink-muted">
            When you place an order, it will show up here.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((o) => (
            <li key={o.id}>
              <OrderRow order={o} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OrderRow({ order }: { order: Order }) {
  const active = isActive(order.status);
  return (
    <Link
      href={`/orders/${order.id}` as Route}
      className="group flex items-center gap-4 rounded-xl2 bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-pop"
    >
      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-cream-100 text-3xl">
        {order.vendorEmoji ?? '📦'}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="min-w-0 truncate font-display text-sm font-bold text-ink">
            {order.vendorName ?? 'Custom errand'}
          </p>
          {order.type === 'diaspora' && (
            <Badge tone="diaspora">🌍 Diaspora</Badge>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs text-ink-muted">
          #{order.ref} · {order.items.length}{' '}
          {order.items.length === 1 ? 'item' : 'items'} · {formatRelativeTime(order.placedAt)}
        </p>
        <div className="mt-2 flex items-center gap-2">
          <Badge tone={statusTone(order.status)}>
            {active && (
              <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse-soft rounded-full bg-orange-500" />
            )}
            {statusLabel(order.status)}
          </Badge>
          <span className="text-xs font-bold text-ink">{formatNaira(order.totalKobo)}</span>
        </div>
      </div>
      <ChevronRight className="h-4 w-4 text-ink-faint transition group-hover:translate-x-0.5" />
    </Link>
  );
}

function user_ordersCompleted() {
  // stubbed — real number would come from user data
  return 24;
}
