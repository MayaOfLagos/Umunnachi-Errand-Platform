'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { PhoneIcon, TruckIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ahia/surface';
import { Money } from '@/components/ahia/display';
import { RelativeTime, UserChip } from '@/components/ahia/display-client';
import { StatusBadge } from '@/components/ahia/status-badge';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { humanize } from '@/lib/status';
import { formatPhone } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ActionButton } from '@/components/orders/action-button';
import { AcceptCountdown } from '@/components/orders/accept-countdown';
import { CannotFulfilDrawer } from '@/components/orders/cannot-fulfil-drawer';
import { canReject } from '@/components/orders/reject-reasons';
import { advanceOrder, respondToOrder } from '@/app/(vendor)/orders/_lib/actions';
import type { QueueOrder } from '@/components/orders/types';

export interface OrderCardProps {
  order: QueueOrder;
  /** Highlight briefly — a new order arrived through realtime. */
  highlight?: boolean;
  /** The board's `refetch`, for an action that must not wait on realtime. */
  onChanged?: () => void;
  className?: string;
}

export function OrderCard({ order: o, highlight, onChanged, className }: OrderCardProps) {
  const href = `/orders/${o.id}` as Route;

  return (
    <Card
      data-slot="order-card"
      className={cn(
        'flex flex-col gap-3 transition-colors',
        highlight && 'ring-accent ring-2',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={href} className="text-[15px] font-semibold hover:underline">
              #{o.ref}
            </Link>
            <StatusBadge kind="order" value={o.status} dot size="sm" />
            {o.has_issue && o.issue && (
              <StatusBadge tone="danger" size="sm">
                {humanize(o.issue)}
              </StatusBadge>
            )}
          </div>
          <p className="text-text-muted mt-0.5 truncate text-[12.5px]">
            {o.items_summary ?? `${o.items_count ?? 0} items`}
          </p>
        </div>
        {o.status === 'vendor_pending' && (
          <AcceptCountdown deadline={o.accept_deadline_at} className="shrink-0" />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <UserChip name={o.customer_name} phone={o.customer_phone} size="sm" />
        <span className="text-text-muted text-[12.5px]">
          Placed <RelativeTime value={o.placed_at} />
        </span>
      </div>

      {(o.status === 'ready_for_pickup' ||
        o.status === 'runner_offered' ||
        o.status === 'runner_accepted' ||
        o.status === 'picked_up' ||
        o.status === 'en_route') && (
        <div className="rounded-control bg-surface-2 flex items-center gap-2 px-3 py-2 text-[13px]">
          <TruckIcon className="text-text-muted size-4 shrink-0" aria-hidden />
          {o.runner_name ? (
            <span className="min-w-0 flex-1 truncate">
              {o.runner_name}
              {o.runner_phone && (
                <>
                  {' · '}
                  <a
                    href={`tel:${o.runner_phone}`}
                    className="text-accent inline-flex items-center gap-1 hover:underline"
                  >
                    <PhoneIcon className="size-3" aria-hidden />
                    {formatPhone(o.runner_phone)}
                  </a>
                </>
              )}
            </span>
          ) : (
            <span className="text-text-muted">Waiting for a runner to pick this up</span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Money kobo={o.total_kobo} className="text-[15px] font-semibold" />
        <div className="flex flex-1 flex-wrap justify-end gap-2">
          {/* Once the stall has said yes, "Decline" is the wrong word and the
              wrong RPC: this is `vendor_reject_order`, a full refund, and it
              stays available right up until the runner collects the order. */}
          {canReject(o.status) && (
            <CannotFulfilDrawer orderId={o.id ?? ''} orderRef={o.ref ?? null} onDone={onChanged} />
          )}
          {o.status === 'vendor_pending' && (
            <>
              <ConfirmDialog
                trigger={
                  <Button type="button" variant="outline" size="lg" className="w-full sm:w-auto">
                    Decline
                  </Button>
                }
                variant="destructive"
                title={`Decline order #${o.ref}?`}
                description="The customer is told straight away and can order elsewhere."
                confirmLabel="Decline order"
                requireReason={{ label: 'Reason', placeholder: 'Out of an item, closing early…' }}
                onConfirm={(reason) =>
                  respondToOrder({ order_id: o.id ?? '', action: 'decline', reason })
                }
                successToast={{ title: 'Order declined' }}
              />
              <ActionButton
                run={() => respondToOrder({ order_id: o.id ?? '', action: 'accept' })}
                successTitle="Order accepted"
                successDescription="Start preparing when you're ready."
                size="lg"
                className="w-full sm:w-auto"
              >
                Accept
              </ActionButton>
            </>
          )}
          {o.status === 'vendor_accepted' && (
            <ActionButton
              run={() => advanceOrder({ order_id: o.id ?? '', to: 'preparing' })}
              successTitle="Marked as preparing"
              size="lg"
              className="w-full sm:w-auto"
            >
              Start preparing
            </ActionButton>
          )}
          {o.status === 'preparing' && (
            <ActionButton
              run={() => advanceOrder({ order_id: o.id ?? '', to: 'ready_for_pickup' })}
              successTitle="Ready for pickup"
              successDescription="We're finding a runner now."
              size="lg"
              className="w-full sm:w-auto"
            >
              Ready for pickup
            </ActionButton>
          )}
          {(o.status === 'ready_for_pickup' ||
            o.status === 'runner_offered' ||
            o.status === 'runner_accepted' ||
            o.status === 'picked_up' ||
            o.status === 'en_route' ||
            o.status === 'delivered' ||
            o.status === 'disputed' ||
            (o.status ?? '').startsWith('cancelled')) && (
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href={href}>View order</Link>
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
