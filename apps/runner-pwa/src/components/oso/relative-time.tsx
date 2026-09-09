'use client';

import { useEffect, useReducer } from 'react';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface RelativeTimeProps {
  value: string | Date | null | undefined;
  /**
   * How often to re-render so the text keeps moving. 60 s is right for a trip
   * list; an offer counting down wants 1000. `0` renders once and stops.
   */
  refreshMs?: number;
  fallback?: string;
  className?: string;
}

/**
 * "5m ago" and "in 9d" — both directions (`03-CONTRACT.md` §6).
 *
 * The future direction is not a nicety. Offers expire, payouts land and licences
 * lapse, and a rider told "just now" about something twenty seconds away has
 * been told the wrong thing.
 *
 * `suppressHydrationWarning` because the server renders this at its clock and
 * the client re-renders at the rider's, a second or two later. The `<time>`
 * element carries the machine-readable instant either way, and the full Lagos
 * time is in the title for anyone who long-presses it.
 *
 * Re-exported from `display.tsx`; import it from there.
 */
export function RelativeTime({
  value,
  refreshMs = 60_000,
  fallback = '—',
  className,
}: RelativeTimeProps) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const instant = value instanceof Date ? value.getTime() : (value ?? null);

  useEffect(() => {
    if (!refreshMs || instant === null) return;
    const id = setInterval(tick, refreshMs);
    return () => clearInterval(id);
  }, [refreshMs, instant]);

  if (!value) return <span className={cn('text-ink-3', className)}>{fallback}</span>;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return <span className={cn('text-ink-3', className)}>{fallback}</span>;
  }

  return (
    <time
      dateTime={date.toISOString()}
      title={formatDateTime(date)}
      suppressHydrationWarning
      className={cn('whitespace-nowrap', className)}
    >
      {formatRelativeTime(date)}
    </time>
  );
}
