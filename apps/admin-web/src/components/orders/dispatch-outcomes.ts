/**
 * The vocabulary `dispatch_events.outcome` uses — written by the `dispatch-order` edge
 * function and by the seed. It is a plain `text` column rather than an enum, so unknown
 * values degrade to a humanised outline badge instead of breaking the monitor.
 */
import type { FacetOption } from '@/components/admin/data-table';
import type { StatusTone } from '@/lib/status';
import type { DispatchOfferRow } from './types';

export interface OutcomeMeta {
  label: string;
  tone: StatusTone;
  /** One line explaining what the attempt actually did. */
  hint: string;
}

export const DISPATCH_OUTCOMES: Record<string, OutcomeMeta> = {
  accepted: {
    label: 'Accepted',
    tone: 'success',
    hint: 'A runner took the order on this attempt.',
  },
  searching: {
    label: 'Searching',
    tone: 'warning',
    hint: 'Offers are out and the function is waiting for an answer.',
  },
  all_declined: {
    label: 'All declined',
    tone: 'destructive',
    hint: 'Every runner offered on this attempt said no.',
  },
  all_expired: {
    label: 'All expired',
    tone: 'destructive',
    hint: 'Nobody answered before the offers timed out.',
  },
  no_candidates: {
    label: 'Nobody nearby',
    tone: 'destructive',
    hint: 'No online runner with a fresh location inside the radius.',
  },
  exhausted: {
    label: 'Gave up',
    tone: 'destructive',
    hint: 'Every radius was tried. The order was marked "No runner found".',
  },
};

export function dispatchOutcomeMeta(outcome: string | null | undefined): OutcomeMeta {
  if (!outcome) return { label: '—', tone: 'outline', hint: 'No outcome recorded.' };
  return (
    DISPATCH_OUTCOMES[outcome] ?? {
      label: outcome.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()),
      tone: 'outline',
      hint: 'An outcome this console does not have a description for yet.',
    }
  );
}

export const DISPATCH_OUTCOME_OPTIONS: FacetOption[] = Object.entries(DISPATCH_OUTCOMES).map(
  ([value, meta]) => ({ value, label: meta.label }),
);

/**
 * Why a runner did not end up with the order, phrased for a human reading the monitor at
 * 9pm trying to work out what went wrong.
 */
export function whyNotPicked(offer: DispatchOfferRow): string {
  switch (offer.status) {
    case 'accepted':
      return 'Took the order.';
    case 'declined':
      return offer.response_ms != null
        ? `Declined after ${formatMs(offer.response_ms)}.`
        : 'Declined the offer.';
    case 'expired':
      return 'Never answered — the offer timed out and moved to the next runner.';
    case 'pending':
      return 'Offer is still open; waiting for an answer.';
    default:
      return 'No response recorded.';
  }
}

/** 1 200 ms → "1.2s"; 800 → "0.8s"; 65 000 → "1m 5s". */
export function formatMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${Math.round(s % 60)}s`;
}

/** 1 350 m → "1.4 km"; 420 → "420 m". */
export function formatDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return '—';
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}
