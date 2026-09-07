'use client';

/**
 * The order's actions in the page header: the one an operator most likely wants right now
 * as a button, everything else behind "More" so the header still fits a phone.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontalIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  availableOrderActions,
  OrderActionDialogs,
  OrderActionMenuItems,
  type OrderAction,
  type OrderActionTarget,
} from '@/components/orders/order-actions-ui';
import type { OrderRow, RefundPolicy } from '@/components/orders/types';

export interface OrderHeaderActionsProps {
  order: OrderRow;
  refundPolicy: RefundPolicy;
}

/** What an operator opening this order most likely came to do. */
const PRIMARY_ORDER: OrderAction[] = ['resolve', 'redispatch', 'reassign', 'note'];

export function OrderHeaderActions({ order, refundPolicy }: OrderHeaderActionsProps) {
  const router = useRouter();
  const [target, setTarget] = React.useState<OrderActionTarget | null>(null);

  const available = availableOrderActions(order);
  const primary = PRIMARY_ORDER.map((a) => available.find((s) => s.action === a)).find(Boolean);
  const PrimaryIcon = primary?.icon;

  return (
    <>
      {primary && PrimaryIcon && (
        <Button size="sm" onClick={() => setTarget({ order, action: primary.action })}>
          <PrimaryIcon />
          {primary.label(order)}
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" aria-label={`More actions for order ${order.ref}`}>
            <MoreHorizontalIcon />
            More
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <OrderActionMenuItems
            order={order}
            onPick={(action) => setTarget({ order, action })}
          />
        </DropdownMenuContent>
      </DropdownMenu>

      <OrderActionDialogs
        target={target}
        onClose={() => setTarget(null)}
        refundPolicy={refundPolicy}
        onDone={() => router.refresh()}
      />
    </>
  );
}
