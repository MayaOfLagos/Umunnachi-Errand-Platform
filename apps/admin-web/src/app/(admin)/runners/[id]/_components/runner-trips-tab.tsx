'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, PackageIcon, PaperclipIcon } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { toast } from '@/components/ui/toast';
import { getRunnerMediaUrl } from '../_lib/actions';
import type { RunnerTripRow } from '../_lib/queries';

type OutcomeFilter = 'all' | 'delivered' | 'active' | 'disputed' | 'cancelled';

export function RunnerTripsTab({ runnerId, trips }: { runnerId: string; trips: RunnerTripRow[] }) {
  const [outcome, setOutcome] = React.useState<OutcomeFilter>('all');

  const filtered = outcome === 'all' ? trips : trips.filter((t) => t.outcome === outcome);

  if (trips.length === 0) {
    return (
      <EmptyState
        icon={PackageIcon}
        title="No trips yet"
        description="Delivered, active and cancelled orders this runner carried appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {/* ToggleGroup is a single unbreakable flex row (w-fit), so on a narrow viewport it
            scrolls inside its own strip rather than pushing the page wider — same pattern as
            the tab lists. */}
        <div className="-mx-1 max-w-full overflow-x-auto px-1 pb-1">
          <ToggleGroup
            type="single"
            value={outcome}
            onValueChange={(v) => v && setOutcome(v as OutcomeFilter)}
            variant="outline"
          >
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="delivered">Delivered</ToggleGroupItem>
            <ToggleGroupItem value="active">Active</ToggleGroupItem>
            <ToggleGroupItem value="disputed">Disputed</ToggleGroupItem>
            <ToggleGroupItem value="cancelled">Cancelled</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <span className="text-muted-foreground ml-auto text-xs">
          {filtered.length} of {trips.length} trips
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={PackageIcon} title="No trips match" description="Try another filter." />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Order</TableHead>
                <TableHead className="bg-muted/40">Status</TableHead>
                <TableHead className="bg-muted/40">From</TableHead>
                <TableHead className="bg-muted/40">Village</TableHead>
                <TableHead className="bg-muted/40">Placed</TableHead>
                <TableHead className="bg-muted/40 text-right">Earnings</TableHead>
                <TableHead className="bg-muted/40">Rating</TableHead>
                <TableHead className="bg-muted/40">Proof</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((trip) => (
                <TableRow key={trip.order_id}>
                  <TableCell>
                    {trip.order_id ? (
                      <Link
                        href={`/orders/${trip.order_id}` as Route}
                        className="text-primary inline-flex items-center gap-1 font-mono text-xs hover:underline"
                      >
                        #{trip.ref}
                        <ArrowUpRightIcon className="size-3" />
                      </Link>
                    ) : (
                      <span className="font-mono text-xs">#{trip.ref}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="order" value={trip.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {trip.vendor_name ?? '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {trip.village_name ?? '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    <RelativeTime value={trip.placed_at} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={trip.earnings_kobo} mono />
                    {(trip.tip_kobo ?? 0) > 0 && (
                      <div className="text-muted-foreground text-xs">
                        incl. <Money kobo={trip.tip_kobo} /> tip
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {trip.rating != null ? (
                      <span className="font-mono text-xs">{trip.rating}★</span>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {trip.has_proof_photo && trip.delivery_photo_path ? (
                      <ProofPhotoLink runnerId={runnerId} path={trip.delivery_photo_path} />
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function ProofPhotoLink({ runnerId, path }: { runnerId: string; path: string }) {
  const [pending, setPending] = React.useState(false);

  const open = async () => {
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    setPending(true);
    const result = await getRunnerMediaUrl({ runnerId, path });
    setPending(false);
    if (!result.ok) {
      tab?.close();
      toast.add({ title: "Couldn't open photo", description: result.error, type: 'error' });
      return;
    }
    if (tab) tab.location.href = result.data;
    else window.open(result.data, '_blank', 'noopener,noreferrer');
  };

  return (
    <Button variant="link" size="sm" className="h-auto p-0" disabled={pending} onClick={open}>
      <PaperclipIcon className="size-3.5" />
      Photo
    </Button>
  );
}
