'use client';

/**
 * Force-cancel an order. Destructive, so it is an `AlertDialog` (`ConfirmDialog`) with the
 * refund spelled out before the operator commits: the percentage comes from
 * `admin_settings.cancellation.refund_pct` keyed by the stage the order is in right now,
 * which is exactly what `admin_cancel_order` recomputes server-side.
 */

import * as React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { Money } from '@/components/admin/money';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatNaira } from '@/lib/format';
import { cancelOrder } from './order-actions';
import { refundKoboFor, refundPctFor, wasPaid, type OrderRow, type RefundPolicy } from './types';

export interface CancelOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderRow | null;
  refundPolicy: RefundPolicy;
  onDone?: () => void;
}

export function CancelOrderDialog({
  open,
  onOpenChange,
  order,
  refundPolicy,
  onDone,
}: CancelOrderDialogProps) {
  const fieldId = React.useId();
  const [override, setOverride] = React.useState(false);
  const [pctText, setPctText] = React.useState('');

  React.useEffect(() => {
    if (!open) {
      setOverride(false);
      setPctText('');
    }
  }, [open]);

  const policyPct = refundPctFor(refundPolicy, order?.status);
  const typedPct = Number(pctText);
  const overrideValid =
    pctText.trim() !== '' && Number.isFinite(typedPct) && typedPct >= 0 && typedPct <= 100;
  const effectivePct = override && overrideValid ? Math.round(typedPct) : policyPct;
  const paid = order ? wasPaid(order) : false;
  const refundKobo = paid ? refundKoboFor(order?.total_kobo, effectivePct) : 0;
  const ref = order?.ref ? `#${order.ref}` : 'this order';

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      variant="destructive"
      title={`Cancel ${ref}?`}
      description="The order stops here and everyone involved sees it as cancelled by the admin. This cannot be undone."
      confirmLabel="Cancel order"
      cancelLabel="Keep order"
      typedConfirmation="CANCEL"
      requireReason={{
        label: 'Reason for cancelling',
        placeholder: 'e.g. Vendor closed unexpectedly and cannot prepare the order',
        description: 'Shown on the timeline, in the audit log and on the refund note.',
      }}
      onConfirm={(reason) =>
        order?.id
          ? cancelOrder({
              order_id: order.id,
              reason: reason ?? '',
              refund_pct: override && overrideValid ? Math.round(typedPct) : null,
            })
          : undefined
      }
      onSuccess={onDone}
      // The refund shown above is this page's reading of the policy; the toast reports what
      // the database actually moved, in case the order changed stage in between.
      successToast={(data) => {
        const row = data as OrderRow | undefined;
        const moved = Math.max(0, (row?.refunded_kobo ?? 0) - (order?.refunded_kobo ?? 0));
        return {
          title: 'Order cancelled',
          description:
            moved > 0
              ? `${ref} is cancelled and ${formatNaira(moved)} went back to the customer's wallet.`
              : `${ref} is cancelled. No refund was due at this stage.`,
        };
      }}
    >
      <div className="bg-muted/40 flex flex-col gap-3 rounded-lg border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs">Cancelling from</span>
          <StatusBadge kind="order" value={order?.status} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs">Order total</span>
          <Money kobo={order?.total_kobo} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground text-xs">
            Refund at {effectivePct}%{override && overrideValid ? ' (overridden)' : ' (policy)'}
          </span>
          {paid ? (
            <Money kobo={refundKobo} tone={refundKobo > 0 ? 'credit' : 'neutral'} />
          ) : (
            <span className="text-muted-foreground text-xs">Nothing was charged</span>
          )}
        </div>

        <label className="flex items-start gap-2 text-sm font-normal">
          <Checkbox
            checked={override}
            onCheckedChange={(c) => setOverride(c === true)}
            aria-label="Override the refund percentage"
          />
          Refund a different percentage
        </label>

        {override && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-pct`}>Refund percentage</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id={`${fieldId}-pct`}
                inputMode="numeric"
                placeholder={String(policyPct)}
                value={pctText}
                onChange={(e) => setPctText(e.target.value)}
                aria-invalid={pctText.length > 0 && !overrideValid ? true : undefined}
              />
              <InputGroupAddon align="inline-end">%</InputGroupAddon>
            </InputGroup>
            <FieldDescription>
              {overrideValid
                ? `${formatNaira(refundKoboFor(order?.total_kobo, Math.round(typedPct)))} instead of the policy's ${formatNaira(refundKoboFor(order?.total_kobo, policyPct))}.`
                : 'A whole number between 0 and 100. Leave the box unticked to use the policy.'}
            </FieldDescription>
          </Field>
        )}
      </div>
    </ConfirmDialog>
  );
}
