'use client';

/**
 * "Something wrong with this order?" — the customer's side of a dispute.
 *
 * A QUIET ROW, because on a delivered order the loud thing is already the
 * orange card asking for a rating. A second bright block inviting a complaint
 * would make every delivered order look like a problem waiting to be reported,
 * which is the opposite of what a market town's app should say about its own
 * riders. So this is white on cream with a hairline, it says how long is left
 * to raise it, and the orange appears once — on the drawer's own button.
 *
 * NO MONEY MOVES HERE, and the drawer says so in as many words.
 * `customer_dispute_order` writes a status, an event and an audit row and
 * nothing else; `admin_resolve_dispute` — untouched by this build — is where a
 * refund is decided. Promising money at this point would be a promise the
 * screen cannot keep.
 *
 * The window is `disputes.window_hours`, a public setting the page reads, so
 * the row disappears on its own when the window closes rather than opening a
 * drawer that can only fail. A customer who was reading the page as it expired
 * still gets the server's `dispute_window_closed` hint instead of a shrug.
 */
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquareWarning } from 'lucide-react';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { disputeOrder } from '@/lib/order-actions';
import { DETAILS_MAX, DETAILS_MIN, DISPUTE_REASONS, type DisputeReason } from '@/lib/order-care';
import { cn } from '@/lib/cn';
import { DisputePhoto } from './dispute-photo';

interface Props {
  orderId: string;
  /** How long the window still runs, already worded: "about 41 hours left". */
  windowLeft: string;
  /** `/support?…&dispute=1` and the support page's order rows land here open. */
  autoOpen?: boolean;
}

export function DisputeOrder({ orderId, windowLeft, autoOpen }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<DisputeReason | null>(null);
  const [details, setDetails] = useState('');
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Opening from a link is a one-shot: closing it must not re-open on the next
  // render, and the customer should not have to strip a query string to get
  // rid of it.
  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen]);

  const trimmed = details.trim();
  const short = trimmed.length < DETAILS_MIN;
  const long = trimmed.length > DETAILS_MAX;
  const ready = Boolean(reason) && !short && !long;

  function submit() {
    if (!reason || !ready) return;
    start(async () => {
      const res = await disputeOrder({ orderId, reason, details: trimmed, photoPath });
      if (!res.ok) {
        toast.error('We could not open that', { description: res.error });
        return;
      }
      setOpen(false);
      toast.success('We have it', { description: 'Our team is looking at this order now.' });
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-xl2 border-ink/5 flex w-full items-center gap-3.5 border bg-white p-5 text-left transition active:scale-[0.99]"
      >
        <span className="bg-cream-100 text-ink-soft grid h-12 w-12 shrink-0 place-items-center rounded-2xl">
          <MessageSquareWarning className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-display text-display-md text-ink block font-bold">
            Something wrong with this order?
          </span>
          <span className="text-body-sm text-ink-muted mt-0.5 block">
            Tell us what happened and we will look at it — {windowLeft}.
          </span>
        </span>
      </button>

      <Drawer
        open={open}
        onOpenChange={setOpen}
        title="What went wrong?"
        description="Our team reads every one of these. No money moves until they have decided what is fair."
      >
        <div className="space-y-5 pb-2">
          <div>
            <p className="text-body-sm text-ink mb-2 font-semibold">What happened?</p>
            <div className="flex flex-wrap gap-2">
              {DISPUTE_REASONS.map((r) => {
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

          <div>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <label htmlFor="dispute-details" className="text-body-sm text-ink font-semibold">
                Tell us a bit more
              </label>
              <span
                className={cn(
                  'text-caption tabular-nums',
                  long ? 'font-semibold text-red-600' : 'text-ink-faint',
                )}
              >
                {trimmed.length} / {DETAILS_MAX}
              </span>
            </div>
            <textarea
              id="dispute-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={4}
              placeholder="What arrived, what was wrong with it, and when you noticed."
              className="border-ink/10 bg-cream-50 text-ink placeholder:text-ink-faint w-full resize-none rounded-xl border p-3 focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-100"
            />
            <p
              className={cn(
                'text-caption mt-1.5',
                long ? 'font-semibold text-red-600' : 'text-ink-faint',
              )}
            >
              {long
                ? `That is ${trimmed.length - DETAILS_MAX} characters too many.`
                : short
                  ? `At least ${DETAILS_MIN} characters — a sentence is plenty.`
                  : 'Thank you. That is enough to work from.'}
            </p>
          </div>

          <DisputePhoto orderId={orderId} path={photoPath} onChange={setPhotoPath} />

          <p className="bg-cream-100 text-caption text-ink-muted rounded-xl p-3">
            The order goes to “Under review” while our team looks at it. If money is owed back, they
            send it to your Errand wallet and you will see it there.
          </p>

          <div className="space-y-2">
            <Button
              size="lg"
              className="w-full"
              loading={pending}
              disabled={!ready}
              onClick={submit}
            >
              {reason ? 'Open a dispute' : 'Pick what happened'}
            </Button>
            <Button
              variant="ghost"
              size="lg"
              className="w-full"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Not now
            </Button>
          </div>
        </div>
      </Drawer>
    </>
  );
}
