'use client';

/**
 * The way out of an order that has not been collected yet.
 *
 * A QUIET TEXT BUTTON, deliberately. One loud thing per screen
 * (`docs/customer-build/01-DESIGN.md`), and on a live order the loud thing is
 * the order: the orange rail, the ETA, the rider's card. An orange "Cancel"
 * next to them would make leaving the brightest thing on a screen whose whole
 * job is to say your food is coming. So the trigger is a line of type under the
 * timeline, and the orange appears once — inside the drawer, on the button that
 * actually does it.
 *
 * THE REFUND IS QUOTED BEFORE IT IS TAKEN. `cancellation.refund_pct` is a
 * public setting and the page reads it, so the drawer can say "You get ₦2,700
 * back" or "No refund at this stage" before the tap rather than after. It is a
 * quote, not a calculation anyone should trust over the server:
 * `customer_cancel_order` decides and pays, and the toast repeats whatever
 * actually came back, so an ops change between the render and the tap surfaces
 * as the truth rather than as a broken promise.
 *
 * The server is the authority on whether this is allowed at all. The button is
 * only offered for the statuses `01-CONTRACT.md` §2 lists, but an order that
 * moves between the render and the tap comes back `order_not_cancellable` with
 * the hint written for exactly that case, and the hint is what the customer
 * reads.
 */
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { cancelOrder } from '@/lib/order-actions';
import { CANCEL_REASONS, type CancelReason } from '@/lib/order-care';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

interface Props {
  orderId: string;
  /** Nothing has been charged yet, so there is nothing to refund. */
  unpaid: boolean;
  refundKobo: number;
  refundPct: number;
  totalKobo: number;
}

export function CancelOrder({ orderId, unpaid, refundKobo, refundPct, totalKobo }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    if (!reason) return;
    start(async () => {
      const res = await cancelOrder({ orderId, reason });
      if (!res.ok) {
        toast.error('We could not cancel that', { description: res.error });
        return;
      }
      setOpen(false);
      const paid = res.refundKobo ?? 0;
      toast.success('Order cancelled', {
        description:
          paid > 0
            ? `${formatNaira(paid)} is back in your Errand wallet.`
            : unpaid
              ? 'Nothing was charged for it.'
              : 'Nothing came back at this stage — that is the cancellation policy.',
      });
      router.refresh();
    });
  }

  return (
    <>
      <div className="pt-1 text-center">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-body-sm text-ink-muted hover:text-ink inline-flex h-11 items-center px-4 font-semibold underline underline-offset-4 transition"
        >
          Cancel this order
        </button>
      </div>

      <Drawer
        open={open}
        onOpenChange={setOpen}
        title="Cancel this order?"
        description={
          unpaid
            ? 'Nothing has been charged for this one, so nothing has to come back.'
            : 'What you get back depends on how far along it is. Here is where it stands now.'
        }
      >
        <div className="space-y-5 pb-2">
          {!unpaid && (
            <div
              className={cn('rounded-xl2 p-4', refundKobo > 0 ? 'bg-emerald-50' : 'bg-cream-100')}
            >
              <p className={cn('eyebrow', refundKobo > 0 ? 'text-emerald-700' : 'text-ink-muted')}>
                If you cancel now
              </p>
              {refundKobo > 0 ? (
                <>
                  {/* display-lg, not display-xl: at 360 "You get N2,424
                      back" wrapped and left "back" alone on its own line,
                      and a cancel drawer is not the place to shout. */}
                  <p className="font-display text-display-lg mt-0.5 font-bold tabular-nums text-emerald-700">
                    You get {formatNaira(refundKobo)} back
                  </p>
                  <p className="text-body-sm mt-1 tabular-nums text-emerald-700">
                    {refundPct}% of {formatNaira(totalKobo)}, back in your Errand wallet within a
                    minute.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-display text-display-lg text-ink mt-0.5 font-bold">
                    No refund at this stage
                  </p>
                  <p className="text-body-sm text-ink-muted mt-1">
                    The stall has already spent time and ingredients on this one. If you think that
                    is wrong, cancel and then message support.
                  </p>
                </>
              )}
            </div>
          )}

          <div>
            <p className="text-body-sm text-ink mb-2 font-semibold">Why are you cancelling?</p>
            <div className="flex flex-wrap gap-2">
              {CANCEL_REASONS.map((r) => {
                const on = reason === r.value;
                return (
                  <button
                    key={r.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setReason(r.value)}
                    className={cn(
                      'text-body-sm inline-flex h-10 items-center rounded-full px-3.5 font-semibold transition active:scale-95',
                      on
                        ? 'bg-orange-50 text-orange-700 ring-1 ring-orange-200'
                        : 'bg-cream-100 text-ink-soft hover:bg-cream-200',
                    )}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Button
              size="lg"
              className="w-full"
              loading={pending}
              disabled={!reason}
              onClick={submit}
            >
              {reason ? 'Cancel order' : 'Pick a reason'}
            </Button>
            <Button
              variant="ghost"
              size="lg"
              className="w-full"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Keep the order
            </Button>
          </div>
        </div>
      </Drawer>
    </>
  );
}
