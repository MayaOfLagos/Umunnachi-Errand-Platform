'use client';

/**
 * Postgres CDC → `router.refresh()`. Used by the live orders list (`orders`) and the
 * dispatch monitor (`dispatch_events`, `runner_offers`).
 *
 * The tables are in `supabase_realtime` and RLS still applies, so the browser client only
 * ever receives rows this admin could have read anyway. Bursts are coalesced into one
 * refresh, and the ids that moved come back so the table can flash those rows.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@errand/api-client/browser';

export type RealtimeStatus = 'connecting' | 'live' | 'offline';

export interface UseRealtimeRefreshOptions {
  /** Public tables to watch. Must be in the realtime publication. */
  tables: readonly string[];
  /** Channel name; make it unique per page. */
  channel: string;
  /** Row key to flash — usually `id` or `order_id`. */
  idColumn?: string;
  /** Wait this long for the burst to settle before refreshing (default 700 ms). */
  debounceMs?: number;
  /**
   * How long a changed row stays highlighted. Long enough that someone glancing at the
   * board a few seconds after the change still sees which row moved (default 12 s).
   */
  highlightMs?: number;
  enabled?: boolean;
}

export interface RealtimeRefreshState {
  status: RealtimeStatus;
  /** Epoch ms of the last change we saw, or null before the first one. */
  lastEventAt: number | null;
  /** Row ids that changed recently — feed into `rowClassName`. */
  changed: ReadonlySet<string>;
}

type ChangePayload = {
  new?: Record<string, unknown> | null;
  old?: Record<string, unknown> | null;
};

export function useRealtimeRefresh({
  tables,
  channel,
  idColumn = 'id',
  debounceMs = 700,
  highlightMs = 12000,
  enabled = true,
}: UseRealtimeRefreshOptions): RealtimeRefreshState {
  const router = useRouter();
  const [sb] = React.useState(() => createBrowserClient());
  const [status, setStatus] = React.useState<RealtimeStatus>('connecting');
  const [lastEventAt, setLastEventAt] = React.useState<number | null>(null);
  const [changed, setChanged] = React.useState<ReadonlySet<string>>(() => new Set());

  const refreshTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimers = React.useRef<ReturnType<typeof setTimeout>[]>([]);

  // Join on the values, not the array identity, so an inline `tables={['orders']}` does not
  // tear the subscription down on every render.
  const tableKey = tables.join(',');

  React.useEffect(() => {
    if (!enabled) {
      setStatus('offline');
      return;
    }

    const watched = tableKey.split(',').filter(Boolean);
    const ch = sb.channel(channel);

    const onChange = (payload: ChangePayload) => {
      const row = payload.new ?? payload.old ?? null;
      const id = row && typeof row[idColumn] === 'string' ? (row[idColumn] as string) : null;

      setLastEventAt(Date.now());
      if (id) {
        setChanged((prev) => new Set(prev).add(id));
        const timer = setTimeout(() => {
          // Drop this timer's own handle so a page left open for hours does not accumulate
          // one dead entry per change it ever saw.
          clearTimers.current = clearTimers.current.filter((t) => t !== timer);
          setChanged((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, highlightMs);
        clearTimers.current.push(timer);
      }

      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => router.refresh(), debounceMs);
    };

    for (const table of watched) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, onChange);
    }

    ch.subscribe((state) => {
      if (state === 'SUBSCRIBED') setStatus('live');
      else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
        setStatus('offline');
      }
    });

    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      for (const t of clearTimers.current) clearTimeout(t);
      clearTimers.current = [];
      void sb.removeChannel(ch);
    };
  }, [sb, channel, tableKey, idColumn, debounceMs, highlightMs, enabled, router]);

  return { status, lastEventAt, changed };
}
