import Link from 'next/link';
import type { Route } from 'next';
import { Bike, ChevronRight, Wallet } from 'lucide-react';
import { getActiveOrder } from '@/lib/orders';
import { orderTitle, stageMeta } from '@/lib/order-display';
import { formatEta, formatNaira } from '@/lib/format';

/**
 * The order in flight, on the home screen.
 *
 * Renders nothing when there is no live order, and nothing at all when the
 * customer is signed out — `getActiveOrder` reads through RLS, so a signed-out
 * visitor simply has none.
 *
 * An order at `created` gets a different banner, not a hidden one. It is
 * awaiting payment, invisible to the vendor, and the single most useful thing
 * the home screen can tell that customer is that nobody is cooking.
 */
export async function ActiveOrderBanner() {
  const order = await getActiveOrder().catch(() => null);
  if (!order) return null;

  const unpaid = order.stage === 'awaiting_payment';
  const meta = stageMeta(order.stage);

  return (
    <Link
      href={`/orders/${order.id}` as Route}
      className="rounded-xl2 from-ink to-ink-soft shadow-float group block overflow-hidden bg-gradient-to-br p-4 text-white md:p-5"
    >
      <div className="flex items-center gap-4">
        <div className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10 backdrop-blur">
          {unpaid ? (
            <Wallet className="h-6 w-6 text-orange-300" />
          ) : (
            <>
              <Bike className="h-6 w-6 text-orange-400" />
              <span className="animate-pulse-soft ring-ink absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2" />
            </>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-300">
            {unpaid ? 'Waiting on payment' : meta.label}
          </p>
          <p className="mt-0.5 truncate text-sm font-bold">
            {orderTitle(order)} · #{order.ref}
          </p>
          <p className="mt-1 truncate text-xs text-white/70">
            {unpaid
              ? `${formatNaira(order.total_kobo)} · the vendor has not seen this yet`
              : order.eta_minutes
                ? `Arriving in ${formatEta(order.eta_minutes)}`
                : meta.blurb}
          </p>
        </div>

        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition group-hover:bg-white/20">
          <ChevronRight className="h-4 w-4" />
        </span>
      </div>
    </Link>
  );
}
