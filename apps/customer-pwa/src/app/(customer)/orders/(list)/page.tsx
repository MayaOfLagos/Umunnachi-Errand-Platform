import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight, Package, Pill, ShoppingBasket, Store, Utensils, Wallet } from 'lucide-react';
import { requireUser } from '@errand/api-client/server';
import { Badge } from '@/components/ui/badge';
import { getOrders, type OrderRow } from '@/lib/orders';
import { categoryGlyph, orderTitle, stageMeta } from '@/lib/order-display';
import { formatNaira, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { OrdersLive } from './_components/orders-live';

export const metadata = { title: 'Your orders · Errand' };

/**
 * The list lives in a `(list)` route group rather than directly under
 * `orders/`, and that is not cosmetic. A `loading.tsx` at `orders/` wraps the
 * whole segment INCLUDING `[id]`, so a hard load of a tracking page — a
 * refresh, or a push notification opening it cold — streamed the orders-list
 * skeleton first: five order cards where a map and a rider card were about to
 * be. The group makes the two routes siblings, so each gets only its own shape.
 *
 * Never prerendered and never cached either. An order in flight changes every
 * couple of minutes, and a stale status is the one thing this screen must not
 * show.
 */
export const dynamic = 'force-dynamic';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
] as const;

type TabId = (typeof TABS)[number]['id'];

/**
 * A disputed order counts as Active, and is deliberately NOT filed under
 * Cancelled.
 *
 * `customer_orders.is_active` excludes `disputed` because the platform has
 * stopped moving that order — which is the right answer for dispatch and the
 * wrong one for the customer, who is still waiting to hear. Filing it under
 * "Cancelled" would tell them it is over when somebody is still working on it,
 * and the four tabs come from the approved design, so the fix belongs in the
 * filter rather than in a fifth tab.
 */
function inTab(o: OrderRow, tab: TabId): boolean {
  if (tab === 'active') return o.is_active || o.stage === 'disputed';
  if (tab === 'completed') return o.stage === 'delivered';
  if (tab === 'cancelled') return !o.is_active && o.stage !== 'delivered' && o.stage !== 'disputed';
  return true;
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireUser('/login?next=/orders');
  const { tab: rawTab } = await searchParams;
  const tab: TabId = (TABS.find((t) => t.id === rawTab)?.id ?? 'all') as TabId;

  const orders = await getOrders();
  const filtered = orders.filter((o) => inTab(o, tab));
  const completed = orders.filter((o) => o.stage === 'delivered').length;

  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      <OrdersLive customerId={user.id} />

      <div className="mb-6">
        <h1 className="font-display text-ink text-2xl font-bold md:text-3xl">Your orders</h1>
        <p className="text-ink-muted mt-1 text-sm">
          {orders.length === 0
            ? 'Nothing here yet'
            : `${orders.length} ${orders.length === 1 ? 'order' : 'orders'} · ${completed} delivered`}
        </p>
      </div>

      <div className="scroll-x -mx-5 mb-6 flex gap-2 px-5 md:mx-0 md:px-0">
        {TABS.map((t) => {
          const active = tab === t.id;
          const count = orders.filter((o) => inTab(o, t.id)).length;
          return (
            <Link
              key={t.id}
              href={(t.id === 'all' ? '/orders' : `/orders?tab=${t.id}`) as Route}
              scroll={false}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition',
                active ? 'bg-ink text-white' : 'text-ink shadow-soft hover:bg-cream-100 bg-white',
              )}
            >
              {t.label}
              {count > 0 && (
                <span className={cn('ml-1.5 text-xs', active ? 'text-white/60' : 'text-ink-faint')}>
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl2 shadow-soft bg-white p-10 text-center">
          <div className="bg-cream-200 text-ink-muted mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full">
            <Package className="h-6 w-6" />
          </div>
          <p className="font-display text-ink text-lg font-bold">
            {tab === 'all'
              ? 'No orders yet'
              : `Nothing ${TABS.find((t) => t.id === tab)!.label.toLowerCase()}`}
          </p>
          <p className="text-ink-muted mt-1 text-sm">
            {tab === 'all'
              ? 'When you place an order, it will show up here.'
              : 'Your other orders are under the tabs above.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((o) => (
            <li key={o.id}>
              <OrderRowCard order={o} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const GLYPHS = {
  package: Package,
  utensils: Utensils,
  'shopping-basket': ShoppingBasket,
  pill: Pill,
  store: Store,
} as const;

function OrderRowCard({ order }: { order: OrderRow }) {
  const meta = stageMeta(order.stage);
  const Glyph = GLYPHS[categoryGlyph(order) as keyof typeof GLYPHS] ?? Store;
  const unpaid = order.stage === 'awaiting_payment';

  return (
    <Link
      href={`/orders/${order.id}` as Route}
      className="rounded-xl2 shadow-soft hover:shadow-pop group flex items-center gap-4 bg-white p-4 transition hover:-translate-y-0.5"
    >
      <div
        className={cn(
          'grid h-14 w-14 shrink-0 place-items-center rounded-2xl',
          unpaid ? 'bg-cream-200 text-ink-faint' : 'bg-cream-100 text-ink-soft',
        )}
      >
        {unpaid ? <Wallet className="h-6 w-6" /> : <Glyph className="h-6 w-6" />}
      </div>

      <div className="min-w-0 flex-1">
        <p className="font-display text-ink min-w-0 truncate text-sm font-bold">
          {orderTitle(order)}
        </p>
        <p className="text-ink-muted mt-0.5 truncate text-xs">
          #{order.ref}
          {order.items_count > 0 && (
            <>
              {' '}
              · {order.units_count} {order.units_count === 1 ? 'item' : 'items'}
            </>
          )}{' '}
          · {formatRelativeTime(order.placed_at)}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge tone={meta.tone}>
            {meta.live && (
              <span className="animate-pulse-soft mr-1 inline-block h-1.5 w-1.5 rounded-full bg-orange-500" />
            )}
            {meta.label}
          </Badge>
          <span className="text-ink text-xs font-bold">{formatNaira(order.total_kobo)}</span>
          {order.can_rate && (
            <span className="text-xs font-semibold text-orange-600">Rate your rider</span>
          )}
          {order.refunded_kobo > 0 && (
            <span className="text-xs font-semibold text-emerald-600">
              {formatNaira(order.refunded_kobo)} refunded
            </span>
          )}
        </div>
      </div>

      <ChevronRight className="text-ink-faint h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
    </Link>
  );
}
