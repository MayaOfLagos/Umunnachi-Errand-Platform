import type { ReactNode } from 'react';
import { HistoryIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/admin/empty-state';
import { ErrorState } from '@/components/admin/error-state';
import { JsonViewer } from '@/components/admin/json-viewer';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import type { OrderTimelineRow } from '@/components/orders/types';
import { eventLabel } from '@/lib/order-events';
import { statusMeta } from '@/lib/status';
import { cn } from '@/lib/utils';

export interface OrderTimelineProps {
  events: OrderTimelineRow[];
  error?: string;
}

/** Dot colour per event family — green for progress, red for anything that ended badly. */
function dotClass(type: string | null): string {
  if (type === 'delivered') return 'bg-emerald-500';
  if (type === 'refunded') return 'bg-amber-500';
  if (
    type === 'disputed' ||
    type === 'failed_no_runner' ||
    type === 'vendor_declined' ||
    type === 'runner_declined' ||
    (type ?? '').startsWith('cancelled')
  ) {
    return 'bg-destructive';
  }
  if (type === 'note_added') return 'bg-muted-foreground/50';
  return 'bg-primary/60';
}

const ROLE_LABEL: Record<string, string> = {
  customer: 'Customer',
  vendor: 'Vendor',
  runner: 'Runner',
  admin: 'Admin',
  system: 'System',
  user: 'User',
};

type Payload = Record<string, unknown>;

function asPayload(value: unknown): Payload | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Payload)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function kobo(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * The payload rendered for a human where we know its shape, and as a collapsible tree
 * where we do not. Empty payloads render nothing at all.
 */
function PayloadView({ payload }: { payload: unknown }) {
  const p = asPayload(payload);
  if (!p || Object.keys(p).length === 0) return null;

  const note = text(p.note);
  const reason = text(p.reason);
  const resolution = text(p.resolution);
  const refund = kobo(p.refund_kobo) ?? kobo(p.amount_kobo);
  const pct = kobo(p.pct) ?? kobo(p.refund_pct);
  const outcome = text(p.outcome);

  const lines: ReactNode[] = [];
  if (note)
    lines.push(
      <p key="note" className="text-foreground text-pretty">
        {note}
      </p>,
    );
  if (reason)
    lines.push(
      <p key="reason" className="text-pretty">
        <span className="text-muted-foreground">Reason: </span>
        {reason}
      </p>,
    );
  if (resolution)
    lines.push(
      <p key="resolution" className="text-pretty">
        <span className="text-muted-foreground">Decision: </span>
        {resolution}
      </p>,
    );
  if (outcome)
    lines.push(
      <p key="outcome">
        <span className="text-muted-foreground">Outcome: </span>
        {outcome === 'delivered' ? 'Counted as delivered' : 'Counted as cancelled'}
      </p>,
    );
  if (refund != null && refund > 0)
    lines.push(
      <p key="refund" className="flex items-center gap-1">
        <span className="text-muted-foreground">Refund: </span>
        <Money kobo={refund} tone="credit" />
        {pct != null && pct > 0 && <span className="text-muted-foreground">({pct}%)</span>}
      </p>,
    );
  if (p.by_admin === true)
    lines.push(
      <p key="by_admin" className="text-muted-foreground">
        Assigned by an admin rather than dispatch.
      </p>,
    );
  if (p.redispatch === true)
    lines.push(
      <p key="redispatch" className="text-muted-foreground">
        Sent back through dispatch by an admin.
      </p>,
    );

  // The lifecycle events the seed and the apps write: small, well-known shapes.
  const items = kobo(p.items);
  const total = kobo(p.total_kobo);
  if (items != null || total != null)
    lines.push(
      <p key="basket" className="text-muted-foreground flex items-center gap-1">
        {items != null && (
          <span>
            {items} item{items === 1 ? '' : 's'}
          </span>
        )}
        {items != null && total != null && <span>·</span>}
        {total != null && <Money kobo={total} />}
      </p>,
    );
  const attempt = kobo(p.attempt);
  const pending = kobo(p.pending);
  if (attempt != null || pending != null)
    lines.push(
      <p key="attempt" className="text-muted-foreground">
        {attempt != null ? `Dispatch attempt ${attempt}` : 'Dispatch'}
        {pending != null ? ` · ${pending} offer${pending === 1 ? '' : 's'} out` : ''}
      </p>,
    );
  const pickupCode = text(p.pickup_code);
  if (pickupCode)
    lines.push(
      <p key="pickup" className="text-muted-foreground">
        Pickup code <span className="text-foreground font-mono">{pickupCode}</span>
      </p>,
    );
  const previous = text(p.previous_status);
  if (previous)
    lines.push(
      <p key="previous" className="text-muted-foreground">
        Was {statusMeta('order', previous).label.toLowerCase()} before this.
      </p>,
    );

  if (lines.length > 0) {
    return <div className="mt-1 flex flex-col gap-1 text-sm">{lines}</div>;
  }

  // Unknown shape (a runner's decline metadata, a provider blob): show it, don't hide it.
  return (
    <div className="mt-1">
      <JsonViewer value={payload} defaultExpandedDepth={1} maxHeightClassName="max-h-48" />
    </div>
  );
}

export function OrderTimeline({ events, error }: OrderTimelineProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Timeline</CardTitle>
      </CardHeader>
      <CardContent>
        {error ? (
          <ErrorState variant="inline" title="Couldn't load the timeline" message={error} />
        ) : events.length === 0 ? (
          <EmptyState
            bordered={false}
            icon={HistoryIcon}
            size="sm"
            title="Nothing has happened yet"
            description="Events appear here as the order moves through the vendor, dispatch and the runner."
          />
        ) : (
          <ol className="flex flex-col">
            {events.map((event, index) => (
              <li key={event.id ?? index} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    aria-hidden
                    className={cn('mt-1.5 size-2 shrink-0 rounded-full', dotClass(event.type))}
                  />
                  {index < events.length - 1 && (
                    <span aria-hidden className="bg-border w-px flex-1" />
                  )}
                </div>
                <div className={cn('min-w-0 flex-1', index < events.length - 1 && 'pb-4')}>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="text-sm font-medium">
                      {eventLabel[event.type ?? ''] ?? event.type ?? 'Event'}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {event.actor_name ?? ROLE_LABEL[event.actor_role ?? 'system'] ?? 'System'}
                      {event.actor_name && event.actor_role
                        ? ` · ${ROLE_LABEL[event.actor_role] ?? event.actor_role}`
                        : ''}
                    </span>
                    <RelativeTime
                      value={event.created_at}
                      className="text-muted-foreground ml-auto text-xs"
                    />
                  </div>
                  <PayloadView payload={event.payload} />
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

/** Used by the header meta line. */
export function LastEventBadge({ type }: { type: string | null }) {
  if (!type) return null;
  return <StatusBadge tone="outline">{eventLabel[type] ?? type}</StatusBadge>;
}
