'use client';

import * as React from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface RelativeTimeProps {
  value: string | Date | null | undefined;
  /** Re-render cadence so "2m ago" keeps moving (default 60 s; 0 disables). */
  refreshMs?: number;
  /** Shown when `value` is null. */
  fallback?: string;
  className?: string;
}

const FULL = new Intl.DateTimeFormat('en-NG', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Lagos',
});

/** "6 Sep 2026, 09:14" in Africa/Lagos, for tooltips and detail pages. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : FULL.format(d);
}

/**
 * `<RelativeTime value={row.placed_at} />` → "6m ago" with the full Lagos timestamp in a
 * tooltip and a machine-readable `<time dateTime>`. Ticks every minute.
 */
export function RelativeTime({
  value,
  refreshMs = 60_000,
  fallback = '—',
  className,
}: RelativeTimeProps) {
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  // Key the interval on the instant, not the `Date` identity, so a parent re-render
  // passing `new Date(x)` does not re-subscribe every time.
  const instant = value instanceof Date ? value.getTime() : (value ?? null);
  React.useEffect(() => {
    if (!refreshMs || instant === null) return;
    const id = setInterval(tick, refreshMs);
    return () => clearInterval(id);
  }, [refreshMs, instant]);

  if (!value) return <span className={cn('text-muted-foreground', className)}>{fallback}</span>;

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return <span className={cn('text-muted-foreground', className)}>{fallback}</span>;
  }
  const iso = date.toISOString();

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* Relative text drifts between server and client renders; that mismatch is expected. */}
        <time
          dateTime={iso}
          suppressHydrationWarning
          className={cn('whitespace-nowrap', className)}
        >
          {formatRelativeTime(iso)}
        </time>
      </TooltipTrigger>
      <TooltipContent>{formatDateTime(date)}</TooltipContent>
    </Tooltip>
  );
}
