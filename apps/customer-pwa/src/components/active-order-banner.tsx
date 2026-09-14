import Link from 'next/link';
import type { Route } from 'next';
import { getActiveOrder, type OrderStage } from '@/lib/orders';
import { orderTitle, stageMeta } from '@/lib/order-display';
import { formatEta, formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

/**
 * The order in flight, on the home screen.
 *
 * Renders nothing when there is no live order, and nothing at all when the
 * customer is signed out — `getActiveOrder` reads through RLS, so a signed-out
 * visitor simply has none.
 *
 * White with an orange rail, not the ink gradient it used to be: the header is
 * light now and a dark block directly under it fought it for attention. The
 * rail and the progress bar are the "live" language, and the order detail's
 * timeline speaks the same one so they read as the same thing.
 *
 * An order at `awaiting_payment` gets a different bar, not a hidden one. It is
 * invisible to the vendor, and the most useful thing the home screen can tell
 * that customer is that nobody is cooking.
 */
const PROGRESS: Partial<Record<OrderStage, number>> = {
  placed: 0.2,
  preparing: 0.45,
  finding_rider: 0.65,
  delivering: 0.88,
};

export async function ActiveOrderBanner() {
  const order = await getActiveOrder().catch(() => null);
  if (!order) return null;

  const unpaid = order.stage === 'awaiting_payment';
  const meta = stageMeta(order.stage);
  const progress = PROGRESS[order.stage] ?? 0;

  return (
    <Link
      href={`/orders/${order.id}` as Route}
      className="group relative block overflow-hidden rounded-2xl border border-ink/5 bg-white py-3.5 pl-[18px] pr-4 transition active:scale-[0.99]"
    >
      <span
        aria-hidden="true"
        className={cn('absolute inset-y-0 left-0 w-1', unpaid ? 'bg-ink' : 'bg-orange-500')}
      />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className={cn('eyebrow', unpaid ? 'text-ink-muted' : 'text-orange-600')}>
            {unpaid ? 'Waiting on payment' : meta.label}
          </p>
          <p className="mt-0.5 truncate font-display text-display-sm font-semibold text-ink">
            {orderTitle(order)} · #{order.ref}
          </p>
          <p className="mt-0.5 truncate text-body-sm tabular-nums text-ink-muted">
            {unpaid
              ? `${formatNaira(order.total_kobo)} · the vendor has not seen this yet`
              : order.eta_minutes
                ? `Arriving in ${formatEta(order.eta_minutes)}`
                : meta.blurb}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-ink/5 bg-cream-100 px-3 py-1.5 text-body-sm font-bold text-ink transition group-hover:bg-cream-200">
          {unpaid ? 'Pay' : 'Track'}
        </span>
      </div>
      {!unpaid && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-cream-200">
          <div
            className="h-full rounded-full bg-orange-500"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}
    </Link>
  );
}
