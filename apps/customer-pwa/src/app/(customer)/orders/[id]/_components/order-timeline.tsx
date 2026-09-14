import { Check, X } from 'lucide-react';
import { buildTimeline, stageMeta } from '@/lib/order-display';
import { reasonLabel } from '@/lib/order-care';
import { formatRelativeTime, formatTime } from '@/lib/format';
import type { OrderDetailRow } from '@/lib/orders';
import { cn } from '@/lib/cn';

/**
 * The long form of the home banner: the same order, drawn step by step.
 *
 * The rail runs down to the step that is happening and `cream-200` after it —
 * the banner's progress bar, stood on its end — so a customer who tapped an
 * orange bar on home lands on the same shape telling them the same thing. It
 * used to be emerald the whole way, which made a finished step and a delivered
 * order look identical and left orange doing nothing but marking one dot.
 *
 * WHAT COLOUR THE TRAVELLED RAIL IS, is the order's own state and not a
 * constant. Orange is the live state and only that (`01-DESIGN.md`), so an
 * order actually moving gets the orange rail; a delivered one gets emerald, to
 * match the rail on its header and the check at the end; and everything else —
 * unpaid, cancelled, under review — gets grey, because nothing is happening and
 * a colour that says "happening" would be the screen's loudest lie. That
 * matters most on an unpaid order: `buildTimeline` marks "Order placed" as the
 * current step there (the order IS active), and drawing it orange would put the
 * live colour on a screen where the only thing anybody can do is pay.
 *
 * The step in progress is not a colour change alone. At 360px, in daylight,
 * one orange dot among seven is not findable; it gets the tinted band, the
 * larger label and the pulse, and the three together are the answer to "where
 * is my order" without reading.
 *
 * `buildTimeline` decides what the steps ARE — which happened, which are still
 * to come, which are news rather than milestones. Nothing here re-derives any
 * of that.
 */
interface Accent {
  dot: string;
  rail: string;
  band: string;
  label: string;
  time: string;
  ring: string;
  pulse: boolean;
}

const ACCENTS: Record<'live' | 'done' | 'idle', Accent> = {
  live: {
    dot: 'bg-orange-500',
    rail: 'bg-orange-500',
    band: 'bg-orange-50',
    label: 'text-orange-700',
    time: 'text-orange-600',
    ring: 'bg-orange-100',
    pulse: true,
  },
  done: {
    dot: 'bg-emerald-500',
    rail: 'bg-emerald-500',
    band: 'bg-cream-100',
    label: 'text-ink',
    time: 'text-ink-muted',
    ring: 'bg-cream-200',
    pulse: false,
  },
  idle: {
    dot: 'bg-ink-faint',
    rail: 'bg-ink-faint',
    band: 'bg-cream-100',
    label: 'text-ink',
    time: 'text-ink-muted',
    ring: 'bg-cream-200',
    pulse: false,
  },
};

export function OrderTimeline({ order }: { order: OrderDetailRow }) {
  const steps = buildTimeline(order);
  const accent =
    order.stage === 'delivered'
      ? ACCENTS.done
      : stageMeta(order.stage).live
        ? ACCENTS.live
        : ACCENTS.idle;

  return (
    <section className="rounded-xl2 border-ink/5 border bg-white p-5">
      <h2 className="font-display text-display-md text-ink font-bold">Progress</h2>

      <ol className="mt-4">
        {steps.map((step, i) => {
          const last = i === steps.length - 1;
          const done = step.state === 'done';
          const active = step.state === 'active';
          // `buildTimeline` files every notable event under `problem`, refunds
          // included — right for a rail that has stopped, wrong for the entry
          // itself: money coming back is the good news on a cancelled order,
          // and three identical black crosses in a row made it look like a
          // third thing going wrong.
          const refund = step.key.startsWith('refunded-');
          // `buildTimeline` prefers `order_events.reason` over its own subtitle
          // wherever there is one, and the care RPCs store a token
          // (`changed_mind`) rather than a sentence. On a refund the reason is
          // the wrong fact whatever shape it is in — the customer wants to know
          // where the money went, not why the order ended, and the reason is
          // already spelled out on the cancellation entry right above. The
          // token test used to be the guard, and it let the seed's free prose
          // through: E14557 read "Refunded — Vendor did not accept in time".
          const sub = refund ? 'The money is back in your Errand wallet' : reasonLabel(step.sub);
          const problem = step.state === 'problem' && !refund;
          // The end of the journey is the one green thing on a live order's
          // rail: orange means moving, and an order that has arrived is not.
          const arrived = (done && step.key === 'delivered') || refund;

          return (
            <li key={step.key} className="flex gap-3">
              <div className="flex flex-col items-center" aria-hidden="true">
                <span className="grid h-6 w-6 shrink-0 place-items-center">
                  {arrived ? (
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                  ) : problem ? (
                    <span className="bg-ink grid h-6 w-6 place-items-center rounded-full text-white">
                      <X className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                  ) : active ? (
                    <span
                      className={cn(
                        'grid h-6 w-6 place-items-center rounded-full',
                        accent.ring,
                        accent.pulse && 'animate-pulse-soft',
                      )}
                    >
                      <span className={cn('h-2.5 w-2.5 rounded-full', accent.dot)} />
                    </span>
                  ) : (
                    <span
                      className={cn('h-2.5 w-2.5 rounded-full', done ? accent.dot : 'bg-cream-200')}
                    />
                  )}
                </span>
                {!last && (
                  <span
                    className={cn(
                      'mt-1 w-0.5 flex-1',
                      done || problem || refund ? accent.rail : 'bg-cream-200',
                    )}
                  />
                )}
              </div>

              <div className={cn('min-w-0 flex-1', last ? 'pb-0' : 'pb-5')}>
                <div
                  className={cn(
                    active && ['-mx-2.5 -mt-1.5 rounded-xl px-2.5 py-1.5', accent.band],
                  )}
                >
                  {/* Not `flex-wrap`: with a long label — "The stall could
                      not take it" — the time was the thing that wrapped, and
                      it landed on its own line above the subtitle where it
                      read as a stray number. The label wraps inside its own
                      column instead, and the time keeps the first baseline. */}
                  <div className="flex items-baseline justify-between gap-x-3">
                    <p
                      className={cn(
                        'min-w-0 font-semibold',
                        active
                          ? ['text-body', accent.label]
                          : step.state === 'upcoming'
                            ? 'text-body-sm text-ink-faint'
                            : 'text-body-sm text-ink',
                      )}
                    >
                      {step.label}
                    </p>
                    {step.at && (
                      <time
                        dateTime={step.at}
                        suppressHydrationWarning
                        className={cn(
                          'text-caption shrink-0 tabular-nums',
                          active ? accent.time : 'text-ink-faint',
                        )}
                      >
                        {formatTime(step.at)}
                      </time>
                    )}
                  </div>
                  {sub && (
                    <p
                      className={cn(
                        'text-body-sm mt-0.5',
                        active
                          ? 'text-ink-soft'
                          : step.state === 'upcoming'
                            ? 'text-ink-faint'
                            : 'text-ink-muted',
                      )}
                    >
                      {sub}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <p className="text-caption text-ink-faint mt-1">
        Placed {formatRelativeTime(order.placed_at)}
      </p>
    </section>
  );
}
