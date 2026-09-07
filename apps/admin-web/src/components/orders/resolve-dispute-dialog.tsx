'use client';

/**
 * Close a dispute: decide whether the order counts as delivered or cancelled, write what
 * was decided, and optionally refund part of the total. The refund is capped here at
 * total − already refunded, which is the same cap `admin_resolve_dispute` applies.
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
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/utils';
import { resolveOrderDispute } from './order-actions';
import type { OrderRow } from './types';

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
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setOutcome('delivered');
      setResolution('');
      setNairaText('');
      setError(null);
    }
  }, [open]);

  const remainingKobo = Math.max(0, (order?.total_kobo ?? 0) - (order?.refunded_kobo ?? 0));
  const naira = Number(nairaText);
  const refundEntered = nairaText.trim() !== '';
  const refundValid = !refundEntered || (Number.isFinite(naira) && naira >= 0);
  const refundKobo = refundEntered && refundValid ? Math.round(naira * 100) : 0;
  const overCap = refundKobo > remainingKobo;
  const resolutionValid = resolution.trim().length >= 3;
  const canSubmit = resolutionValid && refundValid && !overCap;
  const ref = order?.ref ? `#${order.ref}` : 'this order';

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
                {OUTCOMES.map((o) => (
                  <label
                    key={o.value}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors',
                      outcome === o.value ? 'border-primary bg-primary/5' : 'hover:bg-muted/40',
                    )}
                  >
                    <RadioGroupItem value={o.value} className="mt-0.5" />
                    <span className="flex flex-col gap-0.5">
                      <span className="font-medium">{o.title}</span>
                      <span className="text-muted-foreground text-xs">{o.hint}</span>
                    </span>
                  </label>
                ))}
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
                      (order?.refunded_kobo ?? 0) > 0
                        ? ` (${formatNaira(order?.refunded_kobo ?? 0)} already refunded)`
                        : ''
                    }. Credited to the customer's wallet.`}
              </FieldDescription>
            </Field>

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
