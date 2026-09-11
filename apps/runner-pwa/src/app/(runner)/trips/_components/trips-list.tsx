import type { Route } from 'next';
import Link from 'next/link';
import type { Database } from '@errand/db-types';
import { ChevronLeftIcon, ChevronRightIcon, RouteIcon, StarIcon, XIcon } from 'lucide-react';
import { Money, RelativeTime } from '@/components/oso/display';
import { EmptyState } from '@/components/oso/states';
import { StatusPill } from '@/components/oso/status-pill';
import { ListCard, ListStack } from '@/components/oso/list-card';
import { formatDistance, formatNaira, formatRating } from '@/lib/format';
import type { TripMoneyColumns } from '@/lib/money';
import { cn } from '@/lib/utils';
import { dayKey, dayLabel } from '../_lib/day-label';

/** The generated row plus the money columns `20260911000008` appends. */
export type TripRow = Database['public']['Views']['runner_trips']['Row'] &
  Partial<TripMoneyColumns>;

export const OUTCOME_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'active', label: 'Active' },
  { key: 'disputed', label: 'Disputed' },
  { key: 'cancelled', label: 'Cancelled' },
] as const;

export type OutcomeFilterKey = (typeof OUTCOME_FILTERS)[number]['key'];

function OutcomeTabs({ active, buildHref }: { active: string; buildHref: (key: string) => Route }) {
  return (
    <div
      className="bleed-x flex gap-2 overflow-x-auto pb-1"
      role="tablist"
      aria-label="Filter trips"
    >
      {OUTCOME_FILTERS.map((f) => (
        <Link
          key={f.key}
          href={buildHref(f.key)}
          role="tab"
          aria-selected={active === f.key}
          className={cn(
            'rounded-pill inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-3.5 text-[13px] font-semibold transition-colors',
            active === f.key ? 'bg-ink text-panel' : 'bg-panel-2 text-ink-2',
          )}
        >
          {f.label}
        </Link>
      ))}
    </div>
  );
}

function TripRowView({ row }: { row: TripRow }) {
  const destination = row.dropoff_label || row.village_name || 'Customer';
  const delivered = row.outcome === 'delivered';
  const failed = row.outcome === 'cancelled' || row.outcome === 'failed';
  return (
    <ListCard
      // No tile on a delivered trip: every row would carry the same green
      // banknote, which is weight with no information. The exceptions get one,
      // so the eye lands on them.
      icon={delivered ? undefined : failed ? XIcon : RouteIcon}
      tone={failed ? 'stop' : 'neutral'}
      title={
        <>
          {row.pickup_name ?? 'Pickup'} <span className="text-ink-3 font-normal">→</span>{' '}
          {destination}
        </>
      }
      // Distance, rating and when, on one line: three short facts stacked over
      // two lines made every card a line taller for no gain.
      subtitle={
        <>
          {formatDistance(row.distance_meters)}
          {row.rating != null && (
            <>
              {' · '}
              <StarIcon
                className="inline size-3 fill-current align-[-1px]"
                strokeWidth={0}
                aria-hidden
              />
              {formatRating(row.rating)}
            </>
          )}
          {' · '}
          <RelativeTime value={row.happened_at} />
        </>
      }
      // What was actually paid, not the gross fee plus tip. On a trip settled
      // before commission existed the two are the same figure, which is the
      // honest answer for that trip rather than a rate applied backwards.
      amount={<Money kobo={row.payout_kobo ?? row.earnings_kobo} size="inline" />}
      // Only on a trip where something was actually deducted. Every other row
      // stays two lines.
      meta={
        row.show_commission ? (
          <>
            {formatNaira(row.runner_fee_kobo)} fee, {formatNaira(row.commission_kobo)} to Errand
          </>
        ) : undefined
      }
      status={!delivered ? <StatusPill kind="order" value={row.status} /> : null}
    />
  );
}

export function TripsList({
  rows,
  total,
  page,
  size,
  activeFilter,
  buildFilterHref,
  buildPageHref,
}: {
  rows: TripRow[];
  total: number;
  page: number;
  size: number;
  activeFilter: string;
  buildFilterHref: (key: string) => Route;
  buildPageHref: (page: number) => Route;
}) {
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const hasPrev = page > 1;
  const hasNext = to < total;

  const groups: { key: string; label: string; rows: TripRow[] }[] = [];
  for (const row of rows) {
    const key = dayKey(row.happened_at);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.rows.push(row);
    else groups.push({ key, label: dayLabel(row.happened_at), rows: [row] });
  }

  return (
    <div className="flex flex-col gap-4">
      <OutcomeTabs active={activeFilter} buildHref={buildFilterHref} />

      {rows.length === 0 ? (
        <EmptyState
          icon={RouteIcon}
          title={activeFilter === 'all' ? 'No trips yet' : `No ${activeFilter} trips`}
          description={
            activeFilter === 'all'
              ? 'Deliver your first order and it will show up here, with what you earned on it.'
              : 'Nothing matches this filter yet. Try a different one.'
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {groups.map((group) => (
              <div key={group.key}>
                <div className="bg-road/90 text-label bleed-x sticky top-14 z-10 mb-2 py-2 backdrop-blur-sm">
                  {group.label}
                </div>
                <ListStack>
                  {group.rows.map((row) => (
                    <TripRowView key={row.order_id} row={row} />
                  ))}
                </ListStack>
              </div>
            ))}
          </div>

          <div className="text-meta flex items-center justify-between gap-3 px-1">
            <span>
              {from}–{to} of {total}
            </span>
            <div className="flex items-center gap-1">
              <Link
                href={buildPageHref(page - 1)}
                aria-label="Previous page"
                aria-disabled={!hasPrev}
                className={cn(
                  'rounded-control grid size-12 place-items-center',
                  hasPrev
                    ? 'text-ink hover:bg-panel-2'
                    : 'text-ink-3 pointer-events-none opacity-40',
                )}
              >
                <ChevronLeftIcon className="size-[18px]" strokeWidth={2} />
              </Link>
              <Link
                href={buildPageHref(page + 1)}
                aria-label="Next page"
                aria-disabled={!hasNext}
                className={cn(
                  'rounded-control grid size-12 place-items-center',
                  hasNext
                    ? 'text-ink hover:bg-panel-2'
                    : 'text-ink-3 pointer-events-none opacity-40',
                )}
              >
                <ChevronRightIcon className="size-[18px]" strokeWidth={2} />
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
