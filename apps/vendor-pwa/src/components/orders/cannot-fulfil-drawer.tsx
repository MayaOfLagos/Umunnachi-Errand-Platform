'use client';

/**
 * "Can't take this order" — the admission a stall makes after it has already
 * accepted, when the fish is off or the gas has finished.
 *
 * Not the same button as Decline. Decline answers "will you take this?" in the
 * five minutes an order waits at `vendor_pending`; this is the hour-later
 * version, and it is the only one that runs `vendor_reject_order`. The two
 * never appear together, because the statuses they apply to do not overlap.
 *
 * `ResponsiveDialog`, so it is a bottom drawer on a phone and a dialog on a
 * desktop (`01-GUIDELINES.md`: never `window.confirm`). The reason is a radio
 * list, not a free-text box: the RPC only accepts five values and raises
 * `bad_reason` for anything else, so typing was never an option here — and a
 * fixed list is one tap instead of a sentence, which is the point when a
 * kitchen is busy enough that this is happening at all.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Spinner } from '@/components/ui/spinner';
import { Well } from '@/components/ahia/surface';
import { toast } from '@/components/ahia/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/ahia/responsive-dialog';
import { rejectOrder } from '@/app/(vendor)/orders/_lib/actions';
import {
  REJECT_REASONS,
  REJECT_REASON_COPY,
  type RejectReason,
} from '@/components/orders/reject-reasons';
import { cn } from '@/lib/utils';

export interface CannotFulfilDrawerProps {
  orderId: string;
  orderRef: string | null;
  /** Sits inside the trigger; defaults to a full-width outline button. */
  trigger?: React.ReactNode;
  /**
   * Called once the RPC has succeeded. The queue board keeps its rows in client
   * state and otherwise only refreshes them when realtime says something moved
   * — which is a round trip through Supabase for a change the vendor just made
   * on this device, and leaves the order sitting in "In progress" for as long
   * as that takes. Pass the board's own `refetch` and it is gone immediately.
   */
  onDone?: () => void;
  className?: string;
}

export function CannotFulfilDrawer({
  orderId,
  orderRef,
  trigger,
  onDone,
  className,
}: CannotFulfilDrawerProps) {
  const router = useRouter();
  const id = React.useId();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState<RejectReason | ''>('');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  // Fresh every time it opens: a reason picked and abandoned last night must not
  // be pre-selected on a different order this morning.
  React.useEffect(() => {
    if (!open) {
      setReason('');
      setError(null);
    }
  }, [open]);

  function submit() {
    if (!reason || isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await rejectOrder({ order_id: orderId, reason });
      if (!result.ok) {
        setError(result.error);
        toast.error('That did not go through', { description: result.error });
        return;
      }
      toast.success(orderRef ? `Order #${orderRef} cancelled` : 'Order cancelled', {
        description: 'The customer has been refunded in full and told.',
      });
      setOpen(false);
      onDone?.();
      router.refresh();
    });
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
      <ResponsiveDialogTrigger asChild>
        {trigger ?? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className={cn('w-full sm:w-auto', className)}
          >
            Can&rsquo;t take this order
          </Button>
        )}
      </ResponsiveDialogTrigger>

      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>
            {orderRef ? `Can't take order #${orderRef}?` : "Can't take this order?"}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            The customer is refunded in full — they pay nothing for an order a stall could not make.
            This cannot be undone.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <fieldset className="min-w-0">
            <legend className="text-meta mb-2">Why? The customer is told.</legend>
            <RadioGroup
              value={reason}
              onValueChange={(v) => {
                setReason(v as RejectReason);
                setError(null);
              }}
              disabled={isPending}
            >
              {REJECT_REASONS.map((value) => {
                const copy = REJECT_REASON_COPY[value];
                return (
                  <label
                    key={value}
                    htmlFor={`${id}-${value}`}
                    className={cn(
                      'rounded-control border-border bg-surface flex min-h-14 cursor-pointer items-start gap-3 border p-3.5 transition-colors',
                      'has-data-checked:border-accent has-data-checked:bg-accent-soft',
                      isPending && 'pointer-events-none opacity-60',
                    )}
                  >
                    <RadioGroupItem id={`${id}-${value}`} value={value} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold">{copy.label}</span>
                      <span className="text-text-muted block text-[12.5px]">{copy.hint}</span>
                    </span>
                  </label>
                );
              })}
            </RadioGroup>
          </fieldset>

          <Well className="text-[13px] leading-relaxed">
            A runner already on the way is released and told. Turning an order down costs you
            nothing, but it does affect how often customers see you.
          </Well>

          {error && (
            <p role="alert" className="text-danger-ink text-[13.5px]">
              {error}
            </p>
          )}
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button type="button" variant="outline" size="lg" disabled={isPending}>
              Keep the order
            </Button>
          </ResponsiveDialogClose>
          <Button
            type="button"
            variant="destructive"
            size="lg"
            onClick={submit}
            disabled={!reason || isPending}
            aria-busy={isPending || undefined}
          >
            {isPending && <Spinner />}
            Cancel and refund the customer
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
