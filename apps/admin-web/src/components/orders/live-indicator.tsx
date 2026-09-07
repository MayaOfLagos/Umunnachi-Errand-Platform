'use client';

/**
 * "Live · updated 12s ago" for pages driven by a realtime subscription. It tells the truth
 * about the connection: when the channel drops it says so rather than sitting on a stale
 * list pretending to be live.
 */

import * as React from 'react';
import { cn } from '@/lib/utils';
import type { RealtimeStatus } from './use-realtime-refresh';

export interface LiveIndicatorProps {
  status: RealtimeStatus;
  lastEventAt: number | null;
  className?: string;
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

export function LiveIndicator({ status, lastEventAt, className }: LiveIndicatorProps) {
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const id = setInterval(tick, 5000);
    return () => clearInterval(id);
  }, []);

  const label =
    status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Not live';
  const detail =
    status === 'offline'
      ? 'Refresh the page to reconnect'
      : lastEventAt
        ? `updated ${ago(Date.now() - lastEventAt)}`
        : 'waiting for the first change';

  return (
    <span
      className={cn('text-muted-foreground inline-flex items-center gap-1.5 text-xs', className)}
      role="status"
      aria-live="polite"
    >
      <span
        aria-hidden
        className={cn(
          'size-2 rounded-full',
          status === 'live' && 'animate-pulse bg-emerald-500',
          status === 'connecting' && 'bg-amber-500',
          status === 'offline' && 'bg-muted-foreground/40',
        )}
      />
      <span className="font-medium">{label}</span>
      <span>· {detail}</span>
    </span>
  );
}
