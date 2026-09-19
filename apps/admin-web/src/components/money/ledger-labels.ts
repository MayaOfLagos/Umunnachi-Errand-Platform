/**
 * Names and ordering for `public.ledger_source` — the four levers Errand earns
 * from and the three ways it pays money back out.
 *
 * The order here is the order every revenue surface uses: earners first, in
 * descending size, then the outgoings. A stacked chart that reshuffles its
 * series between renders is unreadable, so the order is a constant and not a
 * sort of whatever the database happened to return.
 *
 * Kept next to `provider-badge` in `components/money` rather than in the shared
 * `lib/status.ts` registry, which is the supervisor's and keyed by enums that
 * render through `StatusBadge kind=`.
 */
import type { Database } from '@errand/db-types';

export type LedgerSource = Database['public']['Enums']['ledger_source'];

export const LEDGER_SOURCES: readonly LedgerSource[] = [
  'vendor_commission',
  'service_fee',
  'runner_commission',
  'vendor_subscription',
  'runner_subscription',
  'runner_payout_fee',
  'cancellation_retained',
  'refund_deduction',
  'adjustment',
  'runner_incentive',
  'refund',
  'referral',
] as const;

export const LEDGER_SOURCE_LABELS: Record<string, string> = {
  vendor_commission: 'Vendor commission',
  service_fee: 'Service fee',
  runner_commission: 'Runner commission',
  vendor_subscription: 'Vendor subscriptions',
  runner_subscription: 'Runner subscriptions',
  runner_payout_fee: 'Instant-payout fees',
  cancellation_retained: 'Kept on cancellations',
  refund_deduction: 'Kept out of refunds',
  runner_incentive: 'Runner incentives',
  refund: 'Refunds',
  referral: 'Referral rewards',
  adjustment: 'Adjustments',
};

/** One line an operator can read, for the tooltip beside each source. */
export const LEDGER_SOURCE_NOTES: Record<string, string> = {
  vendor_commission: "Errand's share of the basket, taken at settlement.",
  service_fee: 'The fee on the customer’s receipt.',
  runner_commission:
    'A capped percentage of the rider’s fee. Never more than the cap, however long the trip.',
  vendor_subscription: 'Monthly plan fees paid by vendors.',
  runner_subscription: 'Monthly plan fees paid by riders.',
  runner_payout_fee: 'Charged only for same-minute withdrawal. Next-day payouts are always free.',
  cancellation_retained:
    'What Errand kept of a cancelled order’s payment after the customer’s refund and the stall’s and rider’s shares: its service fee, and the part of the delivery fee the rider was not paid. Cancellations recorded before that split was built kept everything that was not refunded.',
  refund_deduction:
    'The fee Errand keeps out of a refund before crediting the customer’s wallet, from Settings → Refunds & wallet. ₦0 today, so there are no rows of this source at all.',
  runner_incentive: 'Money paid out to riders — rain pay, market-day uplift. Always negative.',
  refund: 'Money returned to a customer out of Errand’s own margin.',
  referral:
    'Paid to both sides when an invited customer’s first order is delivered. Always negative.',
  adjustment:
    'Everything else that moves the platform’s balance: the delivery margin, and debt written off as uncollectable.',
};

/** Whether a source is income or an outgoing. Decides tone, never the sign. */
export const LEDGER_SOURCE_IS_COST: Record<string, boolean> = {
  runner_incentive: true,
  refund: true,
  referral: true,
};

export function ledgerSourceLabel(source: string | null | undefined): string {
  if (!source) return '—';
  return LEDGER_SOURCE_LABELS[source] ?? source.replace(/_/g, ' ');
}

/**
 * The five neutral chart steps this admin ships, assigned to a source by its
 * position in `LEDGER_SOURCES` so a series keeps its shade between renders and
 * between pages. The palette is greyscale on purpose — it is the whole admin's
 * design language, and a stack separated by lightness reads correctly in both
 * themes and in a screenshot.
 *
 * Darkest first, deliberately. `--chart-1` is `oklch(0.87 0 0)`, which is a
 * legitimate fill for a single-series area and disappears as a bar on a white
 * card. Ordering the ramp downwards puts the darkest step on the largest source
 * and leaves the faintest for the smallest.
 */
export function ledgerSourceColor(source: string): string {
  const i = LEDGER_SOURCES.indexOf(source as LedgerSource);
  const step = i < 0 ? 3 : 5 - (i % 5);
  return `var(--chart-${step})`;
}

/** Tabular-friendly percentage: "10.4%", "—" when the denominator is zero. */
export function formatPct(value: number | string | null | undefined, digits = 1): string {
  if (value == null) return '—';
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return '—';
  return `${n.toFixed(digits)}%`;
}

/** Metres as a short distance: "480 m", "4.6 km". */
export function formatDistance(metres: number | null | undefined): string {
  if (metres == null) return '—';
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}
