import { humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Tones. There are only three, and two of them are semantic:
 *
 * - `quiet` — in progress, waiting, nothing to do. The overwhelming default.
 * - `go` — done, paid, delivered.
 * - `stop` — cancelled, failed, declined, expired.
 *
 * There is deliberately **no amber tone**. `--signal` marks the online state,
 * the primary action and the active nav tab (§4); a badge is none of those, and
 * a screen with amber pills plus an amber button has two loud things on it,
 * which is the one rule Ọsọ will not bend.
 */
type Tone = 'quiet' | 'go' | 'stop';

const TONE: Record<Tone, string> = {
  quiet: 'bg-panel-2 text-ink-2',
  go: 'bg-go-wash text-go-ink',
  stop: 'bg-stop-wash text-stop-ink',
};

export type StatusKind = 'order' | 'payout' | 'offer' | 'kyc';

/**
 * Copy is written from the **rider's** point of view, which is not the same as
 * the admin console's. `en_route` is "Delivering" to a rider and "En route" to
 * ops; `ready_for_pickup` is "Ready to collect", because that is the thing the
 * rider does about it.
 */
const MAP: Record<StatusKind, Record<string, { label: string; tone: Tone }>> = {
  order: {
    created: { label: 'New', tone: 'quiet' },
    vendor_pending: { label: 'With the stall', tone: 'quiet' },
    vendor_accepted: { label: 'Stall accepted', tone: 'quiet' },
    preparing: { label: 'Being prepared', tone: 'quiet' },
    ready_for_pickup: { label: 'Ready to collect', tone: 'quiet' },
    runner_offered: { label: 'Offered', tone: 'quiet' },
    runner_accepted: { label: 'Accepted', tone: 'quiet' },
    picked_up: { label: 'Collected', tone: 'quiet' },
    en_route: { label: 'Delivering', tone: 'quiet' },
    delivered: { label: 'Delivered', tone: 'go' },
    cancelled_by_customer: { label: 'Cancelled', tone: 'stop' },
    cancelled_by_vendor: { label: 'Cancelled by stall', tone: 'stop' },
    cancelled_by_admin: { label: 'Cancelled by Errand', tone: 'stop' },
    failed_no_runner: { label: 'No runner found', tone: 'stop' },
    disputed: { label: 'Disputed', tone: 'stop' },
  },
  payout: {
    pending: { label: 'Requested', tone: 'quiet' },
    processing: { label: 'On the way', tone: 'quiet' },
    paid: { label: 'Paid', tone: 'go' },
    failed: { label: 'Failed', tone: 'stop' },
    cancelled: { label: 'Cancelled', tone: 'stop' },
  },
  offer: {
    pending: { label: 'Waiting for you', tone: 'quiet' },
    accepted: { label: 'Accepted', tone: 'go' },
    declined: { label: 'Declined', tone: 'stop' },
    expired: { label: 'Expired', tone: 'stop' },
  },
  kyc: {
    not_started: { label: 'Not started', tone: 'quiet' },
    in_progress: { label: 'In progress', tone: 'quiet' },
    submitted: { label: 'With Errand', tone: 'quiet' },
    changes_requested: { label: 'Needs changes', tone: 'stop' },
    approved: { label: 'Approved', tone: 'go' },
    rejected: { label: 'Rejected', tone: 'stop' },
  },
};

export interface StatusPillProps {
  kind: StatusKind;
  /** The raw enum value from the database. */
  value: string | null | undefined;
  className?: string;
}

/**
 * A state, said in words a rider recognises.
 *
 * An unknown value is humanised (`runner_accepted` → "Runner accepted") rather
 * than dropped or shown raw — if Obiora adds a status before the copy for it
 * lands here, the screen still reads as English instead of going blank.
 *
 * 13px, which is the floor for this app (§3): a status a rider has to squint at
 * is not doing its job. Server-safe.
 */
export function StatusPill({ kind, value, className }: StatusPillProps) {
  if (!value) return null;
  const known = MAP[kind][value];
  const label = known?.label ?? humanize(value);
  const tone = known?.tone ?? 'quiet';

  return (
    <span
      data-slot="status-pill"
      data-kind={kind}
      data-value={value}
      className={cn(
        'rounded-pill inline-flex items-center whitespace-nowrap px-2.5 py-1 text-[13px] font-semibold',
        TONE[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}

/** The label alone, for a place a pill would be too much furniture. */
export function statusLabel(kind: StatusKind, value: string | null | undefined): string {
  if (!value) return '—';
  return MAP[kind][value]?.label ?? humanize(value);
}
