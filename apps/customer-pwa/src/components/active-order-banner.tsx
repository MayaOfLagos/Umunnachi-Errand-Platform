import Link from 'next/link';
import type { Route } from 'next';
import { getActiveOrder } from '@/lib/orders';
import { orderTitle, stageMeta, stageProgress } from '@/lib/order-display';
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
export async function ActiveOrderBanner() {
  const order = await getActiveOrder().catch(() => null);
  if (!order) return null;

  const unpaid = order.stage === 'awaiting_payment';
  const meta = stageMeta(order.stage, order.type);
  const progress = stageProgress(order.stage);

  return (
    <Link
      href={`/orders/${order.id}` as Route}
      className="border-ink/5 group relative block overflow-hidden rounded-2xl border bg-white py-3.5 pl-[18px] pr-4 transition active:scale-[0.99]"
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
          {/* The reference is the half a customer reads out to support, and
              `truncate` on the whole line ate it first ("Oyeagu Provisions ·
              #E140…" at 360). The stall name gives way instead. */}
          <p className="font-display text-display-sm text-ink mt-0.5 flex font-semibold">
            <span className="truncate">{orderTitle(order)}</span>
            <span className="shrink-0 tabular-nums">&nbsp;· #{order.ref}</span>
          </p>
          {/* Two lines, not an ellipsis: this line is a sentence when there is
              no ETA to show, and "Your order is ready. We are matchi…" is not
              one. */}
          <p className="text-body-sm text-ink-muted mt-0.5 line-clamp-2 tabular-nums">
            {unpaid
              ? `${formatNaira(order.total_kobo)} · the vendor has not seen this yet`
              : order.eta_minutes
                ? `Arriving in ${formatEta(order.eta_minutes)}`
                : meta.blurb}
          </p>
        </div>
        <span className="border-ink/5 bg-cream-100 text-body-sm text-ink group-hover:bg-cream-200 shrink-0 rounded-full border px-3 py-1.5 font-bold transition">
          {unpaid ? 'Pay' : 'Track'}
        </span>
      </div>
      {!unpaid && (
        <div className="bg-cream-200 mt-3 h-1 overflow-hidden rounded-full">
          <div
            className="h-full rounded-full bg-orange-500"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}
    </Link>
  );
}
