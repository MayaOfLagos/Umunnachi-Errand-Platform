'use client';

/**
 * Put an order back through dispatch. Two steps behind one confirm: `admin_redispatch_order`
 * resets the order to `ready_for_pickup` and expires any pending offer, then the
 * `dispatch-order` edge function does the actual searching. The second step can be slow,
 * absent or unreachable — the toast says which, and never claims a runner was found.
 */

import { RadioIcon } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { StatusBadge } from '@/components/admin/status-badge';
import { redispatchOrder, type RedispatchResult } from './order-actions';
import type { OrderRow } from './types';

export interface RedispatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderRow | null;
  onDone?: () => void;
}

const TOAST_BY_STATE: Record<
  RedispatchResult['state'],
  { title: string; type: 'success' | 'warning' | 'info' }
> = {
  accepted: { title: 'Runner found', type: 'success' },
  no_runner: { title: 'Still no runner', type: 'warning' },
  running: { title: 'Dispatch running', type: 'info' },
  not_configured: { title: 'Dispatch not configured', type: 'warning' },
  unreachable: { title: 'Dispatch unreachable', type: 'warning' },
  failed: { title: 'Dispatch failed to start', type: 'warning' },
};

export function RedispatchDialog({ open, onOpenChange, order, onDone }: RedispatchDialogProps) {
  const ref = order?.ref ? `#${order.ref}` : 'this order';

  return (
    <ConfirmDialog<RedispatchResult>
      open={open}
      onOpenChange={onOpenChange}
      icon={<RadioIcon />}
      title={`Re-dispatch ${ref}?`}
      description="The order goes back to ready for pickup, any offer still out expires, and dispatch searches again — widening the radius each attempt."
      confirmLabel="Re-dispatch"
      onConfirm={() => (order?.id ? redispatchOrder({ order_id: order.id }) : undefined)}
      successToast={false}
      onSuccess={(data) => {
        const look = TOAST_BY_STATE[data?.state ?? 'running'];
        toast.add({
          title: look.title,
          description: data?.message ?? `${ref} was sent back through dispatch.`,
          type: look.type,
        });
        onDone?.();
      }}
    >
      <div className="bg-muted/40 flex flex-col gap-3 rounded-lg border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs">Current status</span>
          <StatusBadge kind="order" value={order?.status} />
        </div>
        {order?.runner_name && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground text-xs">Runner on it now</span>
            <span>{order.runner_name} — will be unassigned</span>
          </div>
        )}
        <p className="text-muted-foreground text-xs">
          Searching can take up to a minute. This page waits a few seconds and then tells you it is
          still running; the dispatch monitor shows every attempt as it happens.
        </p>
      </div>
    </ConfirmDialog>
  );
}
