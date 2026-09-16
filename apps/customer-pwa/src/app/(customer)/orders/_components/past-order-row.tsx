import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight, Star } from 'lucide-react';
import { orderTitle, stageMeta } from '@/lib/order-display';
import { cancelledBy } from '@/lib/order-care';
import { formatDate, formatNaira } from '@/lib/format';
import type { OrderRow } from '@/lib/orders';
import { cn } from '@/lib/cn';
import { orderIcon, orderTint } from '../_lib/stage-visuals';

/**
 * An order that is over: quiet, and one row rather than one card.
 *
 * Thirteen delivered orders drawn as thirteen floating white cards is 2,674px
 * of list to reach the one that is moving. These are a single hairlined panel
 * with divided rows — the same object, read as one — and the tile's tint is
 * the stall's own category, so a row and the grid card it came from agree
 * about what colour a pharmacy is.
 *
 * Nothing here is orange. "Rate your rider" used to be, in every row that
 * offered it; the rating CTA is the loud thing on the order's own page, and
 * fifteen orange prompts on a list is not one loud thing. It stays, as a hint.
 */
export function PastOrderRow({ order }: { order: OrderRow }) {
  const meta = stageMeta(order.stage, order.type);
  const Icon = orderIcon(order);
  const tint = orderTint(order);
  // Three statuses share the stage "cancelled" and a customer reads them very
  // differently: one they did, one the stall did, one we did. The pill says
  // which, and a vendor cancel says the refund was whole rather than making
  // them compare two figures.
  const ended = cancelledBy(order.status);

  return (
    <Link
      href={`/orders/${order.id}` as Route}
      className="hover:bg-cream-50 active:bg-cream-100 group flex items-center gap-3 px-3.5 py-3 transition"
    >
      <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl', tint.tile)}>
        <Icon className={cn('h-5 w-5', tint.mark)} strokeWidth={1.75} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          {/* Two lines, not an ellipsis. At 360px the name column is 144px
              once the tile, the chevron and the total have theirs, so
              "Ikenna Gas & Household" became "Ikenna Gas & Hou…" — and beside
              a five-figure total there is less again. The name is how a
              customer recognises the order; the vendor card wraps to two
              lines for the same reason. */}
          <p className="font-display text-display-sm text-ink line-clamp-2 min-w-0 font-semibold">
            {orderTitle(order)}
          </p>
          <span className="text-body-sm text-ink shrink-0 font-semibold tabular-nums">
            {formatNaira(order.total_kobo)}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="bg-cream-200 text-caption text-ink-muted rounded-full px-2 py-0.5 font-semibold">
            {ended?.label ?? meta.label}
          </span>
          <span className="text-caption text-ink-faint tabular-nums">
            {formatDate(order.placed_at)}
            {order.units_count > 0 &&
              ` · ${order.units_count} ${order.units_count === 1 ? 'item' : 'items'}`}
          </span>
          {order.refunded_kobo > 0 && (
            <span className="text-caption font-semibold tabular-nums text-emerald-700">
              {ended?.refundIsFull ||
              // No rider: the refund is everything paid, read from the rows.
              (order.stage === 'no_rider' && order.refunded_kobo >= order.total_kobo)
                ? 'Refunded in full'
                : `${formatNaira(order.refunded_kobo)} refunded`}
            </span>
          )}
          {order.can_rate && (
            <span className="text-caption text-ink-soft inline-flex items-center gap-1 font-semibold">
              <Star className="h-3 w-3" strokeWidth={2.5} />
              Rate your rider
            </span>
          )}
        </div>
      </div>

      <ChevronRight
        className="text-ink-faint h-4 w-4 shrink-0 transition group-hover:translate-x-0.5"
        strokeWidth={2.5}
      />
    </Link>
  );
}
