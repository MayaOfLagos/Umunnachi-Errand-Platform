import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { Package } from 'lucide-react';
import { requireUser } from '@errand/api-client/server';
import { SectionHeader } from '@/components/ui/section-header';
import { getOrders, type OrderRow } from '@/lib/orders';
import { cn } from '@/lib/cn';
import { OrderRailCard } from '../_components/order-rail-card';
import { PastOrderRow } from '../_components/past-order-row';
import { OrdersLive } from './_components/orders-live';

export const metadata: Metadata = { title: 'Your orders · Errand' };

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
 *
 * TWO GROUPS, NOT ONE LIST. What a customer opens this page for is the order
 * that is happening; everything else is a receipt. So the live ones are rail
 * cards — the home banner's anatomy exactly — and the rest is one quiet panel
 * of rows underneath.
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

/** The same rule the Active tab uses: still ours to chase. */
const inFlight = (o: OrderRow) => o.is_active || o.stage === 'disputed';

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

  const live = filtered.filter(inFlight);
  const past = filtered.filter((o) => !inFlight(o));
  // With one group the page title is already its heading; a second one over a
  // list of the only thing on the page reads as filler.
  const headings = live.length > 0 && past.length > 0;

  return (
    <div className="mx-auto max-w-3xl px-5 pt-3 md:px-8 md:pt-8">
      <OrdersLive customerId={user.id} />

      <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg font-bold">
        Your orders
      </h1>
      <p className="text-body-sm text-ink-muted mt-1 tabular-nums">
        {orders.length === 0
          ? 'Nothing here yet'
          : `${orders.length} ${orders.length === 1 ? 'order' : 'orders'} · ${completed} delivered`}
      </p>

      {/* No orders at all means four chips that filter nothing and a fifth
          sentence — "Your other orders are under the tabs above" — that is
          simply untrue. The strip appears with the first order. */}
      {orders.length > 0 && (
        <div className="scroll-x -mx-5 mt-4 flex gap-2 px-5 md:mx-0 md:px-0">
          {TABS.map((t) => {
            const on = tab === t.id;
            const count = orders.filter((o) => inTab(o, t.id)).length;
            return (
              <Link
                key={t.id}
                href={(t.id === 'all' ? '/orders' : `/orders?tab=${t.id}`) as Route}
                scroll={false}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'text-body-sm inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 font-semibold transition active:scale-95',
                  on ? 'border-ink bg-ink text-white' : 'border-ink/10 text-ink-soft bg-white',
                )}
              >
                {t.label}
                {count > 0 && (
                  <span className={cn('tabular-nums', on ? 'text-white/60' : 'text-ink-faint')}>
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl2 border-ink/5 mt-6 border bg-white p-10 text-center">
          <span className="bg-cream-100 text-ink-muted mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full">
            <Package className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <p className="font-display text-display-md text-ink font-bold">
            {tab === 'all'
              ? 'No orders yet'
              : `Nothing ${TABS.find((t) => t.id === tab)!.label.toLowerCase()}`}
          </p>
          <p className="text-body-sm text-ink-muted mx-auto mt-1 max-w-xs">
            {tab === 'all'
              ? 'When you place an order, it will show up here.'
              : 'Your other orders are under the tabs above.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-7 pb-4">
          {live.length > 0 && (
            <section aria-label="Orders in flight">
              {headings && <SectionHeader title="Happening now" />}
              <ul className="space-y-3">
                {live.map((o) => (
                  <li key={o.id}>
                    <OrderRailCard order={o} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {past.length > 0 && (
            <section aria-label="Past orders">
              {headings && <SectionHeader title="Earlier" />}
              <ul className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white">
                {past.map((o) => (
                  <li key={o.id}>
                    <PastOrderRow order={o} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
