'use client';

/**
 * The dispatch monitor: every attempt the `dispatch-order` function has made, newest first,
 * and — for whichever attempt is selected — the offers it sent and what each runner did
 * with them. Live via `dispatch_events` and `runner_offers`.
 *
 * Selection lives in the URL (`?attempt=`), so a link to a particular attempt is a real
 * link an operator can paste into a message.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, RadioIcon, SearchXIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Separator } from '@/components/ui/separator';
import { DataTableFacetedFilter, DataTableToolbar } from '@/components/admin/data-table';
import { EmptyState } from '@/components/admin/empty-state';
import { ErrorState } from '@/components/admin/error-state';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { DispatchOutcomeBadge } from '@/components/orders/dispatch-outcome-badge';
import {
  DISPATCH_OUTCOME_OPTIONS,
  dispatchOutcomeMeta,
  formatDistance,
  formatMs,
  whyNotPicked,
} from '@/components/orders/dispatch-outcomes';
import { useRealtimeRefresh } from '@/components/orders/use-realtime-refresh';
import type { DispatchAttemptRow, DispatchOfferRow } from '@/components/orders/types';
import { useIsDesktop } from '@/hooks/use-media-query';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface DispatchMonitorProps {
  attempts: DispatchAttemptRow[];
  attemptsError: string | null;
  selected: DispatchAttemptRow | null;
  offers: DispatchOfferRow[];
  offersError: string | null;
}

export function DispatchMonitor({
  attempts,
  attemptsError,
  selected,
  offers,
  offersError,
}: DispatchMonitorProps) {
  const { setParams } = useTableSearchParams();
  const isDesktop = useIsDesktop();
  const realtime = useRealtimeRefresh({
    tables: ['dispatch_events', 'runner_offers'],
    channel: 'admin-dispatch-monitor',
    idColumn: 'order_id',
  });

  const list = (
    <AttemptList
      attempts={attempts}
      error={attemptsError}
      selectedId={selected?.id ?? null}
      changedOrderIds={realtime.changed}
      onSelect={(id) => setParams({ attempt: id })}
    />
  );
  const detail = <OfferPanel attempt={selected} offers={offers} error={offersError} />;

  return (
    <div className="flex flex-col gap-3">
      <DataTableToolbar
        searchPlaceholder="Search by order ref…"
        showViewOptions={false}
        actions={<LiveIndicator status={realtime.status} lastEventAt={realtime.lastEventAt} />}
      >
        <DataTableFacetedFilter
          paramKey="outcome"
          title="Outcome"
          options={DISPATCH_OUTCOME_OPTIONS}
        />
      </DataTableToolbar>

      {isDesktop ? (
        <ResizablePanelGroup
          orientation="horizontal"
          className="h-[34rem] overflow-hidden rounded-xl border"
        >
          {/* Sizes are strings so the library reads them as percentages, not pixels. */}
          <ResizablePanel defaultSize="42" minSize="28" className="overflow-hidden">
            {list}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="58" minSize="30" className="overflow-hidden">
            {detail}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="max-h-96 overflow-y-auto rounded-xl border">{list}</div>
          <div className="rounded-xl border">{detail}</div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Left: attempts
// ---------------------------------------------------------------------------

function AttemptList({
  attempts,
  error,
  selectedId,
  changedOrderIds,
  onSelect,
}: {
  attempts: DispatchAttemptRow[];
  error: string | null;
  selectedId: string | null;
  changedOrderIds: ReadonlySet<string>;
  onSelect: (id: string) => void;
}) {
  if (error) {
    return (
      <div className="p-4">
        <ErrorState variant="inline" title="Couldn't load attempts" message={error} />
      </div>
    );
  }

  if (attempts.length === 0) {
    return (
      <div className="p-4">
        <EmptyState
          bordered={false}
          icon={SearchXIcon}
          title="No dispatch attempts"
          description="Dispatch runs when a vendor marks an order ready for pickup: it offers the order to the nearest online runners and widens the radius until someone accepts. Attempts show up here as they happen."
        />
      </div>
    );
  }

  return (
    <ul className="divide-border h-full divide-y overflow-y-auto">
      {attempts.map((attempt) => {
        const isSelected = attempt.id === selectedId;
        const flashed = attempt.order_id ? changedOrderIds.has(attempt.order_id) : false;
        return (
          <li key={attempt.id}>
            <button
              type="button"
              onClick={() => attempt.id && onSelect(attempt.id)}
              aria-current={isSelected || undefined}
              className={cn(
                'focus-visible:ring-ring/50 focus-visible:ring-3 flex w-full flex-col gap-1.5 p-3 text-left outline-none transition-colors',
                isSelected ? 'bg-muted' : 'hover:bg-muted/50',
                flashed && !isSelected && 'bg-amber-500/10 dark:bg-amber-400/10',
              )}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">#{attempt.order_ref}</span>
                <span className="text-muted-foreground text-xs">
                  attempt {attempt.attempt_number}
                </span>
                <DispatchOutcomeBadge outcome={attempt.outcome} />
                <RelativeTime
                  value={attempt.created_at}
                  className="text-muted-foreground ml-auto text-xs"
                />
              </span>
              <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                <span>{attempt.radius_km ?? '—'} km radius</span>
                <span>·</span>
                <span>{formatNumber(attempt.candidates_count)} nearby</span>
                <span>·</span>
                <span>
                  {formatNumber(attempt.offers_count)} offer
                  {attempt.offers_count === 1 ? '' : 's'}
                </span>
                <span>·</span>
                <span>{formatMs(attempt.duration_ms)}</span>
              </span>
              {attempt.vendor_name && (
                <span className="text-muted-foreground truncate text-xs">
                  {attempt.vendor_name}
                  {attempt.village_name ? ` · ${attempt.village_name}` : ''}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Right: the selected attempt's offers
// ---------------------------------------------------------------------------

function OfferPanel({
  attempt,
  offers,
  error,
}: {
  attempt: DispatchAttemptRow | null;
  offers: DispatchOfferRow[];
  error: string | null;
}) {
  if (!attempt) {
    return (
      <div className="p-4">
        <EmptyState
          bordered={false}
          icon={RadioIcon}
          title="Pick an attempt"
          description="Choose an attempt on the left to see which runners were offered the order and what each of them did."
        />
      </div>
    );
  }

  const meta = dispatchOutcomeMeta(attempt.outcome);

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <Card className="rounded-none border-0 shadow-none">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Link
              href={`/orders/${attempt.order_id}` as Route}
              className="text-primary font-mono text-sm hover:underline"
            >
              #{attempt.order_ref}
            </Link>
            <StatusBadge kind="order" value={attempt.order_status} />
            <DispatchOutcomeBadge outcome={attempt.outcome} />
          </CardTitle>
          <p className="text-muted-foreground text-sm">{meta.hint}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Fact label="Attempt">{attempt.attempt_number ?? '—'}</Fact>
            <Fact label="Radius">
              {attempt.radius_km != null ? `${attempt.radius_km} km` : '—'}
            </Fact>
            <Fact label="Runners nearby">{formatNumber(attempt.candidates_count)}</Fact>
            <Fact label="Took">{formatMs(attempt.duration_ms)}</Fact>
          </dl>

          <Separator />

          <div className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Offers on this attempt
            </h3>
            {error ? (
              <ErrorState variant="inline" title="Couldn't load the offers" message={error} />
            ) : offers.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No offer was sent — there was no online runner with a fresh location inside{' '}
                {attempt.radius_km ?? '?'} km.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {offers.map((offer) => (
                  <li key={offer.id} className="flex flex-col gap-1.5 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <UserChip
                        name={offer.runner_name}
                        phone={offer.runner_phone}
                        size="sm"
                        href={offer.runner_id ? (`/runners/${offer.runner_id}` as Route) : null}
                      />
                      <StatusBadge kind="offer" value={offer.status} />
                      <StatusBadge kind="runner" value={offer.runner_status} />
                    </div>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span>{formatDistance(offer.distance_meters)} away</span>
                      {offer.runner_rating != null && (
                        <>
                          <span>·</span>
                          <span>{offer.runner_rating.toFixed(1)}★</span>
                        </>
                      )}
                      <span>·</span>
                      <span>
                        offered <RelativeTime value={offer.offered_at} />
                      </span>
                      {offer.response_ms != null && (
                        <>
                          <span>·</span>
                          <span>answered in {formatMs(offer.response_ms)}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm">{whyNotPicked(offer)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Button variant="outline" size="sm" className="w-fit" asChild>
            <Link href={`/orders/${attempt.order_id}` as Route}>
              Open the order
              <ArrowUpRightIcon />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}
