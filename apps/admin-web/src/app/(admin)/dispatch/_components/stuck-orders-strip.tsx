'use client';

/**
 * Orders dispatch has not managed to place: waiting for pickup, out on an offer, or already
 * marked "no runner found". This strip is the reason an operator opens the monitor, so it
 * sits above the split with the two actions that unstick an order.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BikeIcon, RadioIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { OrderActionDialogs, type OrderActionTarget } from '@/components/orders/order-actions-ui';
import type { OrderRow, RefundPolicy } from '@/components/orders/types';

export interface StuckOrdersStripProps {
  orders: OrderRow[];
  refundPolicy: RefundPolicy;
}

export function StuckOrdersStrip({ orders, refundPolicy }: StuckOrdersStripProps) {
  const router = useRouter();
  const [target, setTarget] = React.useState<OrderActionTarget | null>(null);

  if (orders.length === 0) return null;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Waiting on a runner
            <StatusBadge tone="warning">{orders.length}</StatusBadge>
          </CardTitle>
          <p className="text-muted-foreground text-sm">
            Dispatch has not placed these yet. Re-dispatch widens the search again; assigning a
            runner skips dispatch entirely.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {orders.map((order) => (
            <div
              key={order.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3"
            >
              <Link
                href={`/orders/${order.id}` as Route}
                className="text-primary font-mono text-xs hover:underline"
              >
                #{order.ref}
              </Link>
              <StatusBadge kind="order" value={order.status} dot />
              <span className="text-muted-foreground truncate text-xs">
                {order.vendor_name ?? 'No vendor'}
                {order.village_name ? ` · ${order.village_name}` : ''}
              </span>
              <span className="text-muted-foreground text-xs">
                ready <RelativeTime value={order.ready_at ?? order.placed_at} />
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => setTarget({ order, action: 'reassign' })}
                >
                  <BikeIcon />
                  Assign runner
                </Button>
                <Button size="xs" onClick={() => setTarget({ order, action: 'redispatch' })}>
                  <RadioIcon />
                  Re-dispatch
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <OrderActionDialogs
        target={target}
        onClose={() => setTarget(null)}
        refundPolicy={refundPolicy}
        onDone={() => router.refresh()}
      />
    </>
  );
}
