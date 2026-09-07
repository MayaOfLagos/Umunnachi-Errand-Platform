'use client';

/**
 * The quick peek behind a list row: who, what, how much, what just happened, and the same
 * actions the detail page offers. Items and events load when the Sheet opens so the list
 * behind it stays one query.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { CopyButton } from '@/components/admin/copy-button';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { ErrorState } from '@/components/admin/error-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { formatNumber } from '@/lib/format';
import { eventLabel } from '@/lib/order-events';
import { humanize } from '@/lib/status';
import { loadOrderSheetDetail, type OrderSheetDetail } from './order-actions';
import { OrderActionButtons, type OrderAction } from './order-actions-ui';
import { OrderIssueBadge } from './order-issue-badge';
import type { OrderRow } from './types';

export interface OrderSheetProps {
  order: OrderRow;
  close: () => void;
  /** Opens one of the shared dialogs; the caller owns the dialog state. */
  onPickAction: (order: OrderRow, action: OrderAction) => void;
}

function Party({
  label,
  name,
  phone,
  href,
}: {
  label: string;
  name: string | null;
  phone: string | null;
  href: Route | null;
}) {
  if (!name) {
    return (
      <DetailItem label={label}>
        <span className="text-muted-foreground">Nobody assigned</span>
      </DetailItem>
    );
  }
  return (
    <DetailItem label={label}>
      <span className="flex flex-wrap items-center gap-1.5">
        <UserChip name={name} phone={phone} href={href} size="sm" />
        {phone && <CopyButton value={phone} label={`Copy ${label.toLowerCase()} phone`} />}
      </span>
    </DetailItem>
  );
}

export function OrderSheet({ order, close, onPickAction }: OrderSheetProps) {
  const [detail, setDetail] = React.useState<OrderSheetDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    loadOrderSheetDetail({ id: order.id ?? '' }).then((result) => {
      if (cancelled) return;
      if (result.ok) setDetail(result.data);
      else setError(result.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [order.id]);

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono">#{order.ref}</span>
            <StatusBadge kind="order" value={order.status} dot />
            <OrderIssueBadge issue={order.issue} hideWhenNone />
          </SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="orderType" value={order.type} />
            <span>
              Placed <RelativeTime value={order.placed_at} />
            </span>
            {order.village_name && <span>· {order.village_name}</span>}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
          <DetailList columns={1}>
            <Party
              label="Customer"
              name={order.customer_name}
              phone={order.customer_phone}
              href={order.customer_id ? (`/customers?q=${order.customer_id}` as Route) : null}
            />
            <Party
              label="Vendor"
              name={order.vendor_name}
              phone={order.vendor_phone}
              href={order.vendor_id ? (`/vendors/${order.vendor_id}` as Route) : null}
            />
            <Party
              label="Runner"
              name={order.runner_name}
              phone={order.runner_phone}
              href={order.runner_id ? (`/runners/${order.runner_id}` as Route) : null}
            />
            <DetailItem label="Drop-off" hint={order.dropoff_label ?? undefined}>
              {order.dropoff_address ?? '—'}
            </DetailItem>
          </DetailList>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Items
            </h3>
            {loading ? (
              <Skeleton className="h-16" />
            ) : error ? (
              <ErrorState variant="inline" title="Couldn't load the items" message={error} />
            ) : detail && detail.items.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {detail.items.map((item) => (
                  <li key={item.id} className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">
                      <span className="text-muted-foreground tabular-nums">
                        {formatNumber(item.qty)}×{' '}
                      </span>
                      {item.name}
                    </span>
                    <Money kobo={item.subtotal_kobo} className="shrink-0" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                No line items — this is a custom errand or the items were not recorded.
              </p>
            )}
          </section>

          <section className="flex flex-col gap-1.5">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Money
            </h3>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <Money kobo={order.subtotal_kobo} />
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">Delivery + service</span>
              <Money kobo={(order.delivery_fee_kobo ?? 0) + (order.service_fee_kobo ?? 0)} />
            </div>
            {(order.tip_kobo ?? 0) > 0 && (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground">Tip</span>
                <Money kobo={order.tip_kobo} />
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-sm font-medium">
              <span>Total</span>
              <Money kobo={order.total_kobo} />
            </div>
            {(order.refunded_kobo ?? 0) > 0 && (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground">Refunded</span>
                <Money kobo={order.refunded_kobo} tone="credit" />
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">Paid with</span>
              <span className="flex items-center gap-1.5">
                {order.paid_with === 'wallet' ? 'Wallet' : humanize(order.paid_with)}
                {order.payment_status && (
                  <StatusBadge kind="payment" value={order.payment_status} />
                )}
              </span>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Last 5 events
            </h3>
            {loading ? (
              <Skeleton className="h-16" />
            ) : detail && detail.events.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {detail.events.map((event) => (
                  <li key={event.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">
                      {eventLabel[event.type ?? ''] ?? event.type ?? 'Event'}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {event.actor_name ?? 'System'}
                    </span>
                    <RelativeTime
                      value={event.created_at}
                      className="text-muted-foreground shrink-0 text-xs"
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">Nothing recorded yet.</p>
            )}
          </section>
        </div>

        <SheetFooter className="flex-row flex-wrap gap-2">
          <Button variant="secondary" asChild>
            <Link href={`/orders/${order.id}` as Route} onClick={close}>
              Open order
              <ArrowUpRightIcon />
            </Link>
          </Button>
          <OrderActionButtons
            order={order}
            size="default"
            onPick={(action) => {
              close();
              onPickAction(order, action);
            }}
          />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
