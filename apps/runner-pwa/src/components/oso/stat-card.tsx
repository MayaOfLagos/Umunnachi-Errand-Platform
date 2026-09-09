import { Children, type ComponentProps, type ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import type { LucideIcon } from 'lucide-react';
import { ChevronRightIcon } from 'lucide-react';
import { Card } from '@/components/oso/surface';
import { cn } from '@/lib/utils';

export interface StatCardProps {
  /** The quiet 11px label. "Earnings today", not "TODAY'S TOTAL EARNINGS SO FAR". */
  title: ReactNode;
  /** The figure, already formatted — `<Money />`, `formatNumber`, `formatRating`. */
  value: ReactNode;
  /** One line of context under the value. A breakdown, a caveat, a comparison. */
  hint?: ReactNode;
  icon?: LucideIcon;
  /**
   * Semantic tone for the icon medallion. `go` and `stop` mean delivered/paid
   * and cancelled/failed and nothing else — they are never decoration (§4).
   * There is deliberately no `signal` tone: amber marks the online state, the
   * primary action and the active nav tab, and a stat card is none of those.
   */
  tone?: 'neutral' | 'go' | 'stop';
  href?: Route;
  className?: string;
}

const TONE: Record<NonNullable<StatCardProps['tone']>, string> = {
  neutral: 'bg-panel-2 text-ink-2',
  go: 'bg-go-wash text-go-ink',
  stop: 'bg-stop-wash text-stop-ink',
};

/**
 * One number a rider needs at a glance: earnings today, trips done, rating.
 *
 * **This card is full width below `sm`, always.** That is not a default a caller
 * can opt out of — the guard classes are applied after `className` and marked
 * important, so a `<StatCard>` dropped into someone's `grid-cols-2` still takes
 * a whole row on a phone. Two of these side by side on a 360px screen gives you
 * 150px-wide cards with truncated numbers (§6), and the number is the entire
 * reason the card exists.
 *
 * If a pair of figures genuinely belongs together on a phone, that is one card
 * with two rows inside it (`<Rows>`), not two cards.
 *
 * Use `<StatGrid>` around them and the layout is right without thinking.
 * Server-safe.
 */
export function StatCard({
  title,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
  href,
  className,
}: StatCardProps) {
  const body = (
    <>
      <div className="min-w-0 flex-1">
        <p className="text-label">{title}</p>
        <p className="text-value text-ink mt-1.5">{value}</p>
        {hint && <p className="text-meta mt-1.5 line-clamp-2">{hint}</p>}
      </div>

      {Icon && (
        <span
          aria-hidden
          className={cn('rounded-control grid size-11 shrink-0 place-items-center', TONE[tone])}
        >
          <Icon className="size-5" strokeWidth={2} />
        </span>
      )}

      {href && !Icon && (
        <ChevronRightIcon className="text-ink-3 size-5 shrink-0 self-center" aria-hidden />
      )}
    </>
  );

  // The guard goes last so `tailwind-merge` keeps it, and carries `!` so a
  // column span written on the parent grid cannot override it below `sm`.
  const guarded = cn('flex min-w-0 items-start gap-4', className, 'w-full max-sm:col-span-full!');

  if (href) {
    return (
      <Card
        as="div"
        data-slot="stat-card"
        className={cn(guarded, 'has-[a:active]:bg-panel-2 transition-colors')}
      >
        {/* The whole card is the target: the overlay covers it, so there is no
            48px question to answer. */}
        <Link href={href} className="absolute inset-0 rounded-[inherit]">
          <span className="sr-only">{typeof title === 'string' ? title : 'Open'}</span>
        </Link>
        {body}
      </Card>
    );
  }

  return (
    <Card data-slot="stat-card" className={guarded}>
      {body}
    </Card>
  );
}

/**
 * The container for stat cards. One per row on a phone, two from `sm` up — the
 * only grid these belong in (§6). Write `<StatGrid>` rather than the classes;
 * that way the rule lives in one place.
 *
 * An odd number of cards stretches the last one across both columns rather than
 * leaving it orphaned beside dead space. Three stats — earnings, trips, rating —
 * is the common case on Today, and 2+1 with a hole in it reads as a layout bug
 * even though every card is individually correct. Widening the last card is the
 * right call over a third column: this content sits in a 520px column, and
 * three across leaves ~160px each, which is the truncation §6 exists to prevent.
 */
export function StatGrid({ className, children, ...props }: ComponentProps<'div'>) {
  const odd = Children.count(children) % 2 === 1;
  return (
    <div
      data-slot="stat-grid"
      className={cn(
        'grid grid-cols-1 gap-3 sm:grid-cols-2',
        odd && '[&>*:last-child]:sm:col-span-2',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * A recessed tile for a figure that shares a card with another figure — the
 * reference layout's "Today Stats" panel. Two of these side by side inside one
 * card is the allowed exception to one-card-per-row (§6): they are wells in a
 * panel, not cards competing for the row, and their fill is what says so.
 */
export function StatTile({
  icon: Icon,
  tone = 'neutral',
  label,
  value,
  hint,
  className,
}: {
  icon?: LucideIcon;
  tone?: 'neutral' | 'go' | 'stop';
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="stat-tile"
      className={cn('bg-panel-2 rounded-control flex min-w-0 flex-col gap-2.5 p-3.5', className)}
    >
      <div className="text-ink-2 flex items-center gap-1.5 text-[12.5px] font-semibold">
        {Icon && (
          <span
            aria-hidden
            className={cn('grid size-7 shrink-0 place-items-center rounded-[8px]', TONE[tone])}
          >
            <Icon className="size-4" strokeWidth={2.25} />
          </span>
        )}
        <span className="truncate">{label}</span>
      </div>
      <div className="text-value text-ink truncate">{value}</div>
      {hint && <p className="text-ink-3 truncate text-[12.5px]">{hint}</p>}
    </div>
  );
}
