import Link from 'next/link';
import type { Route } from 'next';
import { orderTitle, stageMeta } from '@/lib/order-display';
import { formatEta, formatNaira } from '@/lib/format';
import type { OrderRow } from '@/lib/orders';
import { cn } from '@/lib/cn';
import { railClass, stageProgress, stageTextClass } from '../_lib/stage-visuals';

/**
 * An order still in flight, on the orders list.
 *
 * Deliberately the same object as `components/active-order-banner.tsx` — same
 * rail, same eyebrow, same three lines, same progress bar — because it is the
 * same order. A customer who taps the banner on home and lands on a list
 * should recognise the thing they tapped; the old list drew every order, live
 * or three weeks dead, as one identical white card and the live one was
 * findable only by reading eighteen of them.
 */
export function OrderRailCard({ order }: { order: OrderRow }) {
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
        className={cn('absolute inset-y-0 left-0 w-1', railClass(order.stage))}
      />
      {/* The Track pill rides the eyebrow rather than the whole block: beside
          the title at 360px it left 190px for a stall name and a reference,
          and the reference — the half a customer quotes to support — was the
          half the ellipsis ate. */}
      <div className="flex items-center justify-between gap-3">
        <p className={cn('eyebrow min-w-0 truncate', stageTextClass(order.stage))}>
          {unpaid ? 'Waiting on payment' : meta.label}
        </p>
        <span className="border-ink/5 bg-cream-100 text-body-sm text-ink group-hover:bg-cream-200 shrink-0 rounded-full border px-3 py-1.5 font-bold transition">
          {unpaid ? 'Pay' : 'Track'}
        </span>
      </div>
      <p className="font-display text-display-sm text-ink mt-0.5 truncate font-semibold">
        {orderTitle(order)} · #{order.ref}
      </p>
      {/* Two lines rather than an ellipsis: the stage blurbs are sentences and
          the longest of them — "The stall has your order and is putting it
          together." — wants 300px against the 286px this card has at 360. */}
      <p className="text-body-sm text-ink-muted mt-0.5 line-clamp-2 tabular-nums">
        {unpaid
          ? `${formatNaira(order.total_kobo)} · nobody has seen this yet`
          : order.eta_minutes
            ? `Arriving in ${formatEta(order.eta_minutes)}`
            : meta.blurb}
      </p>
      {progress > 0 && (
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
