import type { Route } from 'next';
import Link from 'next/link';
import type { Database } from '@errand/db-types';
import {
  BanknoteIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RouteIcon,
  StarIcon,
  XIcon,
} from 'lucide-react';
import { Money, RelativeTime } from '@/components/oso/display';
import { EmptyState } from '@/components/oso/states';
import { StatusPill } from '@/components/oso/status-pill';
import { ListCard, ListStack } from '@/components/oso/list-card';
import { formatDistance, formatRating } from '@/lib/format';
import { cn } from '@/lib/utils';
import { dayKey, dayLabel } from '../_lib/day-label';

export type TripRow = Database['public']['Views']['runner_trips']['Row'];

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
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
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
            'rounded-pill inline-flex min-h-12 shrink-0 items-center whitespace-nowrap px-4 text-[13px] font-semibold transition-colors',
            active === f.key ? 'bg-ink text-panel shadow-card' : 'bg-panel text-ink-2 shadow-card',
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
      icon={delivered ? BanknoteIcon : failed ? XIcon : RouteIcon}
      tone={delivered ? 'go' : failed ? 'stop' : 'neutral'}
      title={
        <>
          {row.pickup_name ?? 'Pickup'} <span className="text-ink-3 font-normal">→</span>{' '}
          {destination}
        </>
      }
      subtitle={
        <>
          {formatDistance(row.distance_meters)}
          {row.rating != null && (
            <span className="inline-flex items-center gap-0.5">
              {' '}
              · <StarIcon className="size-3 fill-current" strokeWidth={0} aria-hidden />
              {formatRating(row.rating)}
            </span>
          )}
        </>
      }
      meta={<RelativeTime value={row.happened_at} />}
      amount={<Money kobo={row.earnings_kobo} size="inline" />}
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
                <div className="bg-road/90 text-label sticky top-14 z-10 -mx-4 mb-2.5 px-4 py-2 backdrop-blur-sm">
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
