'use client';

/**
 * Force-cancel an order. Destructive, so it is an `AlertDialog` (`ConfirmDialog`) with the
 * money spelled out before the operator commits.
 *
 * The money comes from `admin_cancel_preview` (cancel-split build), asked when the dialog
 * opens and again whenever the override changes. Since the owner's decision of
 * 2026-09-17 a cancel after the stall accepted pays the stall for the food it prepared
 * and, once a rider accepted, the rider for the trip, out of the customer's payment; the
 * preview runs the same `order__cancel_split` that `admin_cancel_order` pays with, so the
 * dialog shows what will happen rather than recomputing it. The success toast still
 * reports what the database actually moved, in case the order changed in between.
 */

import * as React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { Money } from '@/components/admin/money';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatNaira } from '@/lib/format';
import { cancelOrder, previewCancelOrder } from './order-actions';
import { refundPctFor, type AdminCancelPreview, type OrderRow, type RefundPolicy } from './types';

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
  const [preview, setPreview] = React.useState<AdminCancelPreview | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setOverride(false);
      setPctText('');
      setPreview(null);
      setPreviewError(null);
    }
  }, [open]);

  // The stage's own row in the cancellation table: only a placeholder for the
  // override box. What a cancel pays is the preview's to say. `null` means the
  // table has no row for this stage, which the server reads as "refund the food
  // in full" — so the placeholder says 100 rather than 0 (defect 18).
  const policyPct = refundPctFor(refundPolicy, order?.status);
  const typedPct = Number(pctText);
  const overrideValid =
    pctText.trim() !== '' && Number.isFinite(typedPct) && typedPct >= 0 && typedPct <= 100;
  const overridePct = override && overrideValid ? Math.round(typedPct) : null;
  const orderId = order?.id ?? null;

  // Ask again whenever the dialog opens or the override settles; the last answer wins.
  React.useEffect(() => {
    if (!open || !orderId) return;
    let live = true;
    const t = setTimeout(async () => {
      const res = await previewCancelOrder({ order_id: orderId, refund_pct: overridePct });
      if (!live) return;
      if (res.ok) {
        setPreview(res.data);
        setPreviewError(null);
      } else {
        setPreview(null);
        setPreviewError(res.error);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, orderId, overridePct]);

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
      // Held while the preview is on its way, and for good when it says no
      // (errand_already_bought, order_not_cancellable): the cancel would be refused.
      // A preview that failed to load leaves the decision to the server.
      confirmDisabled={previewError ? false : !preview || !preview.allowed}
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
              refund_pct: overridePct,
            })
          : undefined
      }
      onSuccess={onDone}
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

        <CancelMoney preview={preview} error={previewError} />

        {/* No share to change on an order the preview refuses (errand_already_bought). */}
        {preview?.allowed !== false && (
          <label className="flex items-start gap-2 text-sm font-normal">
            <Checkbox
              checked={override}
              onCheckedChange={(c) => setOverride(c === true)}
              aria-label="Override the share of the food refunded"
            />
            Refund a different share of the food
          </label>
        )}

        {override && preview?.allowed !== false && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-pct`}>Share of the food refunded</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id={`${fieldId}-pct`}
                inputMode="numeric"
                placeholder={String(policyPct ?? 100)}
                value={pctText}
                onChange={(e) => setPctText(e.target.value)}
                aria-invalid={pctText.length > 0 && !overrideValid ? true : undefined}
              />
              <InputGroupAddon align="inline-end">%</InputGroupAddon>
            </InputGroup>
            <FieldDescription>
              {overrideValid
                ? 'The amounts above are for this share. 100 refunds everything and pays nobody else.'
                : 'A whole number between 0 and 100. Leave the box unticked to use the policy.'}
            </FieldDescription>
          </Field>
        )}
      </div>
    </ConfirmDialog>
  );
}

/** One row of the summary: a label, a figure, and what the figure is for. */
function Line({
  label,
  kobo,
  hint,
  credit = false,
}: {
  label: string;
  kobo: number;
  hint?: string;
  credit?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-0.5">
      <span className="text-muted-foreground text-xs">
        {label}
        {hint && <span className="block">{hint}</span>}
      </span>
      <Money kobo={kobo} tone={credit && kobo > 0 ? 'credit' : 'neutral'} />
    </div>
  );
}

function CancelMoney({
  preview,
  error,
}: {
  preview: AdminCancelPreview | null;
  error: string | null;
}) {
  if (error) {
    return <p className="text-destructive text-xs">Could not work out the refund: {error}</p>;
  }
  if (!preview) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    );
  }
  if (!preview.allowed) {
    return (
      <p className="text-destructive text-xs">
        {preview.hint ?? 'This order cannot be cancelled now.'}
      </p>
    );
  }
  if (preview.paidKobo === 0) {
    return (
      <p className="text-muted-foreground text-xs">
        Nothing was paid through Errand for this order (unpaid, or cash), so no money moves.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Line label="Paid through Errand" kobo={preview.paidKobo} />
      {preview.alreadyRefundedKobo > 0 && (
        <Line label="Already refunded" kobo={preview.alreadyRefundedKobo} />
      )}
      {preview.deductionKobo > 0 ? (
        <>
          <Line
            label="Gross refund"
            hint={`Errand credit (${preview.destination ?? 'wallet'})`}
            kobo={preview.refundKobo}
          />
          <Line
            label="Deduction kept by Errand"
            hint="Fee per cancellation rule"
            kobo={preview.deductionKobo}
          />
          <Line
            label="Credited to customer wallet"
            hint="Net amount"
            kobo={preview.walletCreditKobo}
            credit
          />
        </>
      ) : (
        <Line
          label="Refund to the customer"
          hint={`Errand credit (${preview.destination ?? 'wallet'})`}
          kobo={preview.refundKobo}
          credit
        />
      )}
      {/* K5: the rider laid this money out at a shop. It comes off the top, and
          it is the last thing a bigger refund can eat into — it is not Errand's
          to give away. */}
      {preview.errandSpendKobo > 0 && (
        <Line
          label="Repaid to the rider"
          hint="Their own money, spent on the goods"
          kobo={preview.errandSpendKobo}
        />
      )}
      {preview.vendorKobo > 0 && (
        <Line label="Paid to the stall" hint="For the food it prepared" kobo={preview.vendorKobo} />
      )}
      {preview.runnerKobo > 0 && (
        <Line label="Paid to the rider" hint="For the trip" kobo={preview.runnerKobo} />
      )}
      {preview.platformKobo > 0 && <Line label="Kept by Errand" kobo={preview.platformKobo} />}
      {preview.errandSpendRecordedKobo > preview.errandSpendKobo && (
        <p className="text-muted-foreground text-xs">
          The rider recorded spending {formatNaira(preview.errandSpendRecordedKobo)}. Only{' '}
          {formatNaira(preview.errandSpendKobo)} can be repaid from this order — the rest is above
          the errand budget the customer authorised, or above what they actually paid.
        </p>
      )}
      {preview.riderReportedProblem && (
        <p className="text-muted-foreground text-xs">
          The rider reported a problem with this order, so no trip share is paid.
        </p>
      )}
    </div>
  );
}
