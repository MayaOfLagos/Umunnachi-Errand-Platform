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
 * THE MONEY IS QUOTED BEFORE IT IS TAKEN, AND NOTHING HERE COMPUTES IT. Since
 * the owner's decision of 2026-09-17, what the customer does not get back goes
 * to whoever did the work: the stall for food it prepared, the rider for a trip
 * they accepted, Errand for its service. `customer_cancel_preview` splits the
 * payment the way `customer_cancel_order` will, and the drawer says it in three
 * steps: what has already happened (the description), the exact amount back
 * (the panel), and where the rest goes (one line, with amounts). The page
 * renders one preview and the drawer asks again as it opens, so a stall that
 * accepted in between cannot leave a stale figure on screen; the toast repeats
 * what the server actually paid.
 *
 * The server is also the authority on whether this is allowed at all. A custom
 * errand whose rider has already bought the goods with their own money is
 * refused (`errand_already_bought`), and the drawer says so in a sentence and
 * sends the customer to support instead of offering a button that would fail.
 */
import { useState, useTransition } from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { cancelOrder, previewCancel } from '@/lib/order-actions';
import {
  CANCEL_REASONS,
  cancelRefusal,
  cancelShareLine,
  cancelStageLine,
  type CancelContext,
  type CancelPreview,
  type CancelReason,
} from '@/lib/order-care';
import { formatNairaExact } from '@/lib/format';
import { cn } from '@/lib/cn';

interface Props {
  orderId: string;
  orderRef: string;
  /** `customer_cancel_preview`, as the page rendered it. */
  preview: CancelPreview;
  context: CancelContext;
}

export function CancelOrder({ orderId, orderRef, preview: rendered, context }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [fresh, setFresh] = useState<CancelPreview | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [pending, start] = useTransition();

  const preview = fresh ?? rendered;
  const refusal = cancelRefusal(preview, context);
  const errand = context.type === 'custom_errand';

  function openDrawer() {
    setOpen(true);
    startRefresh(async () => {
      const next = await previewCancel(orderId);
      if (next) setFresh(next);
    });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setFresh(null);
      setReason(null);
    }
  }

  function submit() {
    if (!reason) return;
    start(async () => {
      const res = await cancelOrder({ orderId, reason });
      if (!res.ok) {
        toast.error('We could not cancel that', { description: res.error });
        return;
      }
      onOpenChange(false);
      const back = res.walletCreditKobo ?? res.refundKobo ?? 0;
      toast.success('Order cancelled', {
        description:
          back > 0
            ? `${formatNairaExact(back)} is back in your Errand wallet.`
            : preview.paidKobo === 0
              ? 'Nothing was charged for it.'
              : 'Nothing came back at this stage: what you paid went to the work already done on it.',
      });
      router.refresh();
    });
  }

  return (
    <>
      <div className="pt-1 text-center">
        <button
          type="button"
          onClick={openDrawer}
          className="text-body-sm text-ink-muted hover:text-ink inline-flex h-11 items-center px-4 font-semibold underline underline-offset-4 transition"
        >
          Cancel this {errand ? 'errand' : 'order'}
        </button>
      </div>

      {refusal ? (
        <Drawer
          open={open}
          onOpenChange={onOpenChange}
          title={refusal.title}
          description={refusal.body}
        >
          <div className="space-y-2 pb-2">
            <Button
              size="lg"
              className="w-full"
              onClick={() => router.push(`/support?order=${orderRef}` as Route)}
            >
              Message support about this {errand ? 'errand' : 'order'}
            </Button>
            <Button
              variant="ghost"
              size="lg"
              className="w-full"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </div>
        </Drawer>
      ) : (
        <Drawer
          open={open}
          onOpenChange={onOpenChange}
          title={`Cancel this ${errand ? 'errand' : 'order'}?`}
          description={cancelStageLine(preview, context)}
        >
          <div className="space-y-5 pb-2">
            <CancelMoney preview={preview} context={context} />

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
              {/* Held while the fresh preview is on its way, so the figure the
                  customer confirms against is the one the server has now. */}
              <Button
                size="lg"
                className="w-full"
                loading={pending}
                disabled={!reason || refreshing}
                onClick={submit}
              >
                {reason ? `Cancel ${errand ? 'errand' : 'order'}` : 'Pick a reason'}
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="w-full"
                disabled={pending}
                onClick={() => onOpenChange(false)}
              >
                Keep the {errand ? 'errand' : 'order'}
              </Button>
            </div>
          </div>
        </Drawer>
      )}
    </>
  );
}

/**
 * The exact amount back, then where the rest goes.
 *
 * Every figure is one the preview returned. The panel is emerald only when
 * money is actually coming back; the share line sits under it in ink, because
 * it is information about other people's money rather than good news about the
 * customer's.
 */
function CancelMoney({ preview, context }: { preview: CancelPreview; context: CancelContext }) {
  const { paidKobo, alreadyRefundedKobo, refundKobo, deductionKobo, walletCreditKobo } = preview;
  // Nothing was taken through Errand: an unpaid order says so in the
  // description already, and a cash order was going to be paid at the door.
  if (paidKobo === 0) {
    if (preview.stage === 'created' || context.status === 'created') return null;
    return (
      <div className="rounded-xl2 bg-cream-100 p-4">
        <p className="eyebrow text-ink-muted">If you cancel now</p>
        <p className="font-display text-display-lg text-ink mt-0.5 font-bold">
          Nothing to pay back
        </p>
        <p className="text-body-sm text-ink-muted mt-1">
          {context.paidWith === 'cash'
            ? 'You were paying cash at the door, so nothing has been charged.'
            : 'Nothing has been charged for this one.'}
        </p>
      </div>
    );
  }

  const credit = walletCreditKobo > 0 ? walletCreditKobo : deductionKobo === 0 ? refundKobo : 0;
  const left = paidKobo - alreadyRefundedKobo;
  const shares = cancelShareLine(preview, context);

  return (
    <div className="space-y-3">
      <div className={cn('rounded-xl2 p-4', credit > 0 ? 'bg-emerald-50' : 'bg-cream-100')}>
        <p className={cn('eyebrow', credit > 0 ? 'text-emerald-700' : 'text-ink-muted')}>
          If you cancel now
        </p>
        {credit > 0 ? (
          <>
            {/* display-lg, not display-xl: at 360 "You get N2,424 back"
                wrapped and left "back" alone on its own line, and a cancel
                drawer is not the place to shout. */}
            <p className="font-display text-display-lg mt-0.5 font-bold tabular-nums text-emerald-700">
              You get {formatNairaExact(credit)} back
            </p>
            <p className="text-body-sm mt-1 tabular-nums text-emerald-700">
              {credit >= left
                ? 'Everything you paid, '
                : `Of the ${formatNairaExact(paidKobo)} you paid, `}
              back in your Errand wallet within a minute.
              {deductionKobo > 0 &&
                ` (${formatNairaExact(deductionKobo)} kept as cancellation fee)`}
            </p>
          </>
        ) : (
          <>
            <p className="font-display text-display-lg text-ink mt-0.5 font-bold">
              No refund at this stage
            </p>
            <p className="text-body-sm text-ink-muted mt-1 tabular-nums">
              The {formatNairaExact(paidKobo)} you paid goes to the work already done on it.
            </p>
          </>
        )}
        {alreadyRefundedKobo > 0 && (
          <p className="text-body-sm text-ink-muted mt-1 tabular-nums">
            {formatNairaExact(alreadyRefundedKobo)} of it was already refunded to you earlier.
          </p>
        )}
      </div>

      {shares && <p className="text-body-sm text-ink-soft px-1 tabular-nums">{shares}</p>}
    </div>
  );
}
