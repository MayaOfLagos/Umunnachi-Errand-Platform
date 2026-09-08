'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface AcceptCountdownProps {
  /** `vendor_orders_queue.accept_deadline_at`. */
  deadline: string | null | undefined;
  className?: string;
}

/** Live "3:42" → "Overdue" countdown to an order's accept deadline. Ticks every second. */
export function AcceptCountdown({ deadline, className }: AcceptCountdownProps) {
  const [now, setNow] = React.useState<number | null>(null);

  React.useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadline]);

  if (!deadline) return null;
  const deadlineMs = new Date(deadline).getTime();
  if (Number.isNaN(deadlineMs)) return null;

  // Server-rendered first pass (now === null): show nothing alarming, avoid a hydration
  // mismatch — the effect ticks it alive within a second.
  if (now === null) {
    return (
      <span
        suppressHydrationWarning
        className={cn(
          'rounded-pill bg-surface-2 text-text-muted inline-flex items-center px-2 py-0.5 text-[12px] font-semibold tabular-nums',
          className,
        )}
      >
        …
      </span>
    );
  }

  const remainingMs = deadlineMs - now;
  const overdue = remainingMs <= 0;
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const soon = !overdue && remainingMs <= 2 * 60_000;

  return (
    <span
      role="timer"
      aria-live="polite"
      className={cn(
        'rounded-pill inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 text-[12px] font-semibold tabular-nums',
        overdue
          ? 'bg-danger-soft text-danger-ink'
          : soon
            ? 'bg-warn-soft text-warn-ink'
            : 'bg-surface-2 text-text-muted',
        className,
      )}
    >
      {overdue ? 'Overdue' : `${minutes}:${String(seconds).padStart(2, '0')}`}
    </span>
  );
}
