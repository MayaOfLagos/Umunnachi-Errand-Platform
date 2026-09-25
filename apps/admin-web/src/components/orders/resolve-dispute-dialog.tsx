'use client';

/**
 * Close a dispute: decide whether the order counts as delivered or cancelled, write what
 * was decided, and optionally refund part of the total.
 *
 * Since admin-control K6, resolving a never-settled order as cancelled runs the same
 * `order__cancel_split` an admin cancel runs, at the stage the order was disputed FROM:
 * the stall is paid for food it cooked, the rider for the trip they made and for goods
 * they bought, Errand its service, and the customer the rest. Before that the order kept
 * everything not refunded as Errand's, and a stall that had cooked got nothing.
 *
 * So the money is no longer "the number the admin types". `admin_dispute_preview` is asked
 * as soon as the dialog opens and again when the figure settles, and it says what will
 * happen — including that the admin's figure wins when it is larger than the table's, and
 * where the extra comes from. Nothing here recomputes a kobo of it.
 */

import * as React from 'react';
import { GavelIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Money } from '@/components/admin/money';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/utils';
import { previewResolveDispute, resolveOrderDispute } from './order-actions';
import type { AdminDisputePreview, OrderRow } from './types';

export interface ResolveDisputeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderRow | null;
  onDone?: () => void;
}

const OUTCOMES = [
  {
    value: 'delivered' as const,
    title: 'Delivered',
    hint: 'The customer got the order. It counts towards the vendor and the runner.',
  },
  {
    value: 'cancelled' as const,
    title: 'Cancelled',
    hint: 'The order did not stand. It closes as cancelled by the admin.',
  },
];

export function ResolveDisputeDialog({
  open,
  onOpenChange,
  order,
  onDone,
}: ResolveDisputeDialogProps) {
  const fieldId = React.useId();
  const [outcome, setOutcome] = React.useState<'delivered' | 'cancelled'>('delivered');
  const [resolution, setResolution] = React.useState('');
  const [nairaText, setNairaText] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<AdminDisputePreview | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setOutcome('delivered');
      setResolution('');
      setNairaText('');
      setError(null);
      setPreview(null);
      setPreviewError(null);
    }
  }, [open]);

  const naira = Number(nairaText);
  const refundEntered = nairaText.trim() !== '';
  const refundValid = !refundEntered || (Number.isFinite(naira) && naira >= 0);
  const refundKobo = refundEntered && refundValid ? Math.round(naira * 100) : 0;
  const orderId = order?.id ?? null;

  // Ask again whenever the dialog opens or the figure settles; the last answer wins.
  React.useEffect(() => {
    if (!open || !orderId || !refundValid) return;
    let live = true;
    const t = setTimeout(async () => {
      const res = await previewResolveDispute({ order_id: orderId, refund_kobo: refundKobo });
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
  }, [open, orderId, refundKobo, refundValid]);

  // What is still refundable, from the preview rather than from the row: a
  // settled order caps the refund there, and a never-settled one is capped by
  // the split itself, which pays the stall and the rider first.
  const remainingKobo = preview
    ? Math.max(0, preview.paidKobo - preview.alreadyRefundedKobo)
    : Math.max(0, (order?.total_kobo ?? 0) - (order?.refunded_kobo ?? 0));
  const overCap = refundKobo > remainingKobo;
  // A never-settled order cannot be resolved as delivered — settlement has to
  // run through the delivery path (`dispute_never_settled`).
  const deliveredAllowed = preview === null || preview.canResolveDelivered;
  const resolutionValid = resolution.trim().length >= 3;
  const canSubmit =
    resolutionValid &&
    refundValid &&
    !overCap &&
    (outcome === 'cancelled' || deliveredAllowed) &&
    (preview === null || preview.allowed || Boolean(previewError));
  const ref = order?.ref ? `#${order.ref}` : 'this order';

  React.useEffect(() => {
    if (!deliveredAllowed && outcome === 'delivered') setOutcome('cancelled');
  }, [deliveredAllowed, outcome]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isPending || !order?.id) return;
    setError(null);
    startTransition(async () => {
      const result = await resolveOrderDispute({
        order_id: order.id as string,
        outcome,
        resolution: resolution.trim(),
        refund_kobo: refundKobo,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Dispute not resolved', description: result.error, type: 'error' });
        return;
      }
      // Report what the database actually refunded — it caps the amount at whatever is left.
      const moved = Math.max(0, (result.data?.refunded_kobo ?? 0) - (order.refunded_kobo ?? 0));
      toast.add({
        title: 'Dispute resolved',
        description:
          moved > 0
            ? `${ref} closed as ${outcome} and ${formatNaira(moved)} went back to the customer's wallet.`
            : `${ref} closed as ${outcome} with no refund.`,
        type: 'success',
      });
      onOpenChange(false);
      onDone?.();
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="contents">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Resolve the dispute on {ref}</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Decide how the order ends and how much, if anything, goes back to the customer.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            <Field>
              <FieldLabel htmlFor={`${fieldId}-outcome`}>Outcome</FieldLabel>
              <RadioGroup
                id={`${fieldId}-outcome`}
                value={outcome}
                onValueChange={(v) => setOutcome(v as 'delivered' | 'cancelled')}
                disabled={isPending}
              >
                {OUTCOMES.map((o) => {
                  const blocked = o.value === 'delivered' && !deliveredAllowed;
                  return (
                    <label
                      key={o.value}
                      className={cn(
                        'flex items-start gap-3 rounded-lg border p-3 text-sm transition-colors',
                        blocked
                          ? 'cursor-not-allowed opacity-60'
                          : outcome === o.value
                            ? 'border-primary bg-primary/5 cursor-pointer'
                            : 'hover:bg-muted/40 cursor-pointer',
                      )}
                    >
                      <RadioGroupItem value={o.value} className="mt-0.5" disabled={blocked} />
                      <span className="flex flex-col gap-0.5">
                        <span className="font-medium">{o.title}</span>
                        <span className="text-muted-foreground text-xs">
                          {blocked
                            ? 'Not available: this order never went through delivery settlement, so nobody has been paid for it. It can only be closed as cancelled.'
                            : o.hint}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </RadioGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-resolution`}>What was decided</FieldLabel>
              <Textarea
                id={`${fieldId}-resolution`}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                placeholder="e.g. Vendor confirmed two items were missing; refunding their value and closing as delivered."
                rows={3}
                maxLength={1000}
                disabled={isPending}
                aria-invalid={resolution.length > 0 && !resolutionValid ? true : undefined}
              />
              <FieldDescription>
                Goes on the timeline and into the audit log. Write it for the next person.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-refund`}>Refund (optional)</FieldLabel>
              <InputGroup>
                <InputGroupAddon>₦</InputGroupAddon>
                <InputGroupInput
                  id={`${fieldId}-refund`}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={nairaText}
                  disabled={isPending}
                  aria-invalid={refundEntered && (!refundValid || overCap) ? true : undefined}
                  onChange={(e) => setNairaText(e.target.value)}
                />
              </InputGroup>
              <FieldDescription>
                {overCap
                  ? `Too much — at most ${formatNaira(remainingKobo)} is left to refund on this order.`
                  : `Up to ${formatNaira(remainingKobo)} is still refundable${
                      preview && preview.alreadyRefundedKobo > 0
                        ? ` (${formatNaira(preview.alreadyRefundedKobo)} already refunded)`
                        : ''
                    }. Credited to the customer's wallet.`}
              </FieldDescription>
            </Field>

            {outcome === 'cancelled' && (
              <div className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-3 text-sm">
                <p className="text-muted-foreground text-xs">What closing this as cancelled pays</p>
                <DisputeMoney preview={preview} error={previewError} />
              </div>
            )}

            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </ResponsiveDialogBody>

          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </ResponsiveDialogClose>
            <Button type="submit" disabled={isPending || !canSubmit}>
              {isPending ? <Spinner /> : <GavelIcon />}
              Resolve dispute
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

/** One line of the summary: a label, a figure, and what the figure is for. */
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

/**
 * `admin_dispute_preview`, rendered. Every figure is the database's — the same
 * `order__cancel_split` that `admin_resolve_dispute` pays with.
 */
function DisputeMoney({
  preview,
  error,
}: {
  preview: AdminDisputePreview | null;
  error: string | null;
}) {
  if (error) {
    return <p className="text-destructive text-xs">Could not work out the split: {error}</p>;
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
        {preview.hint ?? 'This dispute cannot be resolved right now.'}
      </p>
    );
  }
  if (preview.paidKobo === 0) {
    return (
      <p className="text-muted-foreground text-xs">
        Nothing was paid through Errand for this order, so no money moves.
      </p>
    );
  }
  if (preview.settled) {
    return (
      <div className="flex flex-col gap-2">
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
        <p className="text-muted-foreground text-xs">
          This order was delivered and settled, so the stall, the rider and Errand have already been
          paid. Only the refund moves.
        </p>
      </div>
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
      {preview.refundSource === 'admin' && (
        <p className="text-muted-foreground text-xs">
          Your figure is larger than the cancellation table&rsquo;s, so it wins. The extra comes out
          of Errand&rsquo;s share first, then the rider&rsquo;s trip, then the stall&rsquo;s food —
          never out of money the rider laid out on goods.
        </p>
      )}
      {preview.riderReportedProblem && (
        <p className="text-muted-foreground text-xs">
          The rider reported the problem, so no trip share is paid to them.
        </p>
      )}
    </div>
  );
}
