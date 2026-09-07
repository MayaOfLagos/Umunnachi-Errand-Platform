'use client';

/**
 * Park an order in `disputed` while support works it out. Consequential rather than
 * destructive — the order stops moving and shows up in the "needs attention" filters — so
 * it is still a confirm with a required reason.
 */

import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { StatusBadge } from '@/components/admin/status-badge';
import { markOrderDisputed } from './order-actions';
import type { OrderRow } from './types';

export interface MarkDisputedDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderRow | null;
  onDone?: () => void;
}

export function MarkDisputedDialog({
  open,
  onOpenChange,
  order,
  onDone,
}: MarkDisputedDialogProps) {
  const ref = order?.ref ? `#${order.ref}` : 'this order';

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Mark ${ref} as disputed?`}
      description="The order stops where it is and waits for someone to resolve it. Resolving it later sets the final outcome and any refund."
      confirmLabel="Mark disputed"
      requireReason={{
        label: 'What is the dispute?',
        placeholder: 'e.g. Customer says two items were missing from the bag',
        description: 'Kept on the timeline so whoever picks this up knows the story.',
      }}
      onConfirm={(reason) =>
        order?.id ? markOrderDisputed({ order_id: order.id, reason: reason ?? '' }) : undefined
      }
      onSuccess={onDone}
      successToast={{
        title: 'Order disputed',
        description: `${ref} is on hold until the dispute is resolved.`,
      }}
    >
      <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
        <span className="text-muted-foreground text-xs">Current status</span>
        <StatusBadge kind="order" value={order?.status} />
      </div>
    </ConfirmDialog>
  );
}
