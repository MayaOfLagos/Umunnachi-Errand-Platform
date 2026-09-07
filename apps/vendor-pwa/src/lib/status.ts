/**
 * Status vocabularies for the vendor app — one map per enum, each value carrying a
 * vendor-facing label and an Ahịa tone. Render with `<StatusBadge kind="order" value={row.status} />`
 * from `@/components/ahia/status-badge`; build filter options with `statusOptions('order')`.
 *
 * Tones are the preset's: `neutral` (surface-2) · `accent` · `good` · `warn` · `danger` · `faint`.
 *
 * Keys are the generated enums from `@errand/db-types` where they exist, so a new enum value
 * fails the typecheck until it gets a label. `subscription` and `kyc` are local unions until
 * Obi's migration adds the enums; swap them for `Enums['sub_status']` / `Enums['kyc_status']` then.
 */
import type { Database } from '@errand/db-types';

type Enums = Database['public']['Enums'];

export type StatusTone = 'neutral' | 'accent' | 'good' | 'warn' | 'danger' | 'faint';

export interface StatusMeta {
  /** Sentence-case label shown in the badge. */
  label: string;
  tone: StatusTone;
  /** Short hint for tooltips and legends. */
  hint?: string;
}

function defineStatuses<const K extends string>(map: Record<K, StatusMeta>): Record<K, StatusMeta> {
  return map;
}

// ---------------------------------------------------------------------------
// Orders — the vendor's view of the journey
// ---------------------------------------------------------------------------

export type OrderStatus = Enums['order_status'];

export const ORDER_STATUS = defineStatuses<OrderStatus>({
  created: { label: 'Placed', tone: 'faint', hint: 'Payment not confirmed yet' },
  vendor_pending: { label: 'Waiting for you', tone: 'warn', hint: 'Accept or decline' },
  vendor_accepted: { label: 'Accepted', tone: 'accent' },
  preparing: { label: 'Preparing', tone: 'accent' },
  ready_for_pickup: { label: 'Ready for pickup', tone: 'warn', hint: 'Waiting for a runner' },
  runner_offered: { label: 'Finding a runner', tone: 'neutral' },
  runner_accepted: { label: 'Runner on the way', tone: 'neutral' },
  picked_up: { label: 'Picked up', tone: 'neutral' },
  en_route: { label: 'On its way', tone: 'neutral' },
  delivered: { label: 'Delivered', tone: 'good' },
  cancelled_by_customer: { label: 'Cancelled by customer', tone: 'danger' },
  cancelled_by_vendor: { label: 'Declined', tone: 'danger' },
  cancelled_by_admin: { label: 'Cancelled by Errand', tone: 'danger' },
  failed_no_runner: { label: 'No runner found', tone: 'danger' },
  disputed: { label: 'Disputed', tone: 'warn', hint: 'Errand is looking into it' },
});

export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  'vendor_pending',
  'vendor_accepted',
  'preparing',
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
  'picked_up',
  'en_route',
];

/** Statuses the vendor has to do something about. */
export const ATTENTION_ORDER_STATUSES: readonly OrderStatus[] = ['vendor_pending', 'disputed'];

export const TERMINAL_ORDER_STATUSES: readonly OrderStatus[] = [
  'delivered',
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'cancelled_by_admin',
  'failed_no_runner',
];

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export type PayoutStatus = Enums['payout_status'];

export const PAYOUT_STATUS = defineStatuses<PayoutStatus>({
  pending: { label: 'Requested', tone: 'warn', hint: 'Waiting for approval' },
  processing: { label: 'On its way', tone: 'accent', hint: 'Sent to the bank' },
  paid: { label: 'Paid', tone: 'good' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'faint' },
});

export type TransactionStatus = Enums['tx_status'];

export const TRANSACTION_STATUS = defineStatuses<TransactionStatus>({
  pending: { label: 'Pending', tone: 'warn' },
  completed: { label: 'Completed', tone: 'good' },
  failed: { label: 'Failed', tone: 'danger' },
  reversed: { label: 'Reversed', tone: 'faint' },
});

export type TransactionType = Enums['tx_type'];

export const TRANSACTION_TYPE = defineStatuses<TransactionType>({
  fund: { label: 'Top-up', tone: 'good' },
  spend: { label: 'Spend', tone: 'neutral' },
  tip: { label: 'Tip', tone: 'good' },
  payout: { label: 'Payout', tone: 'accent' },
  refund: { label: 'Refund', tone: 'warn' },
  referral_credit: { label: 'Referral credit', tone: 'good' },
  commission: { label: 'Errand fee', tone: 'neutral' },
  adjustment: { label: 'Adjustment', tone: 'warn' },
  earning: { label: 'Sale', tone: 'good' },
});

/** Wallet movement types that add to the balance; everything else subtracts. */
export const CREDIT_TRANSACTION_TYPES: ReadonlySet<string> = new Set([
  'fund',
  'refund',
  'referral_credit',
  'tip',
  'earning',
]);

// ---------------------------------------------------------------------------
// Stall, billing, onboarding
// ---------------------------------------------------------------------------

export type VendorStatus = Enums['vendor_status'];

export const VENDOR_STATUS = defineStatuses<VendorStatus>({
  open: { label: 'Open', tone: 'good' },
  closed: { label: 'Closed', tone: 'neutral' },
  suspended: { label: 'Suspended', tone: 'danger', hint: 'Talk to Errand support' },
  pending_review: { label: 'Under review', tone: 'warn' },
});

/** Local until `Enums['sub_status']` is generated. */
export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'suspended'
  | 'cancelled'
  | 'expired'
  | 'none';

export const SUBSCRIPTION_STATUS = defineStatuses<SubscriptionStatus>({
  trialing: { label: 'Trial', tone: 'accent' },
  active: { label: 'Active', tone: 'good' },
  past_due: { label: 'Payment due', tone: 'warn', hint: 'Renew before the grace period ends' },
  suspended: { label: 'Suspended', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'faint' },
  expired: { label: 'Expired', tone: 'danger' },
  none: { label: 'No plan', tone: 'neutral' },
});

/** Local until `Enums['kyc_status']` is generated. */
export type KycStatus =
  | 'not_started'
  | 'in_progress'
  | 'submitted'
  | 'changes_requested'
  | 'approved'
  | 'rejected';

export const KYC_STATUS = defineStatuses<KycStatus>({
  not_started: { label: 'Not started', tone: 'neutral' },
  in_progress: { label: 'In progress', tone: 'accent' },
  submitted: { label: 'Under review', tone: 'warn' },
  changes_requested: { label: 'Changes needed', tone: 'warn' },
  approved: { label: 'Approved', tone: 'good' },
  rejected: { label: 'Rejected', tone: 'danger' },
});

export type InventoryEventType = Enums['inventory_event_type'];

export const INVENTORY_EVENT = defineStatuses<InventoryEventType>({
  restock: { label: 'Restocked', tone: 'good' },
  sale: { label: 'Sold', tone: 'neutral' },
  waste: { label: 'Waste', tone: 'danger' },
  adjustment: { label: 'Adjusted', tone: 'warn' },
  return: { label: 'Returned', tone: 'accent' },
});

// ---------------------------------------------------------------------------
// Registry + lookups
// ---------------------------------------------------------------------------

export const STATUS_MAPS = {
  order: ORDER_STATUS,
  payout: PAYOUT_STATUS,
  transaction: TRANSACTION_STATUS,
  transactionType: TRANSACTION_TYPE,
  vendor: VENDOR_STATUS,
  subscription: SUBSCRIPTION_STATUS,
  kyc: KYC_STATUS,
  inventoryEvent: INVENTORY_EVENT,
} as const satisfies Record<string, Record<string, StatusMeta>>;

export type StatusKind = keyof typeof STATUS_MAPS;

/** `ready_for_pickup` → `Ready for pickup`. Used as the fallback for unknown values. */
export function humanize(value: string | null | undefined): string {
  const s = (value ?? '').replace(/[_-]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—';
}

const UNKNOWN: StatusMeta = { label: '—', tone: 'faint' };

export function statusMeta(kind: StatusKind, value: string | null | undefined): StatusMeta {
  if (value == null || value === '') return UNKNOWN;
  const map: Record<string, StatusMeta> = STATUS_MAPS[kind];
  return map[value] ?? { label: humanize(value), tone: 'neutral' };
}

export interface StatusOption {
  value: string;
  label: string;
  tone: StatusTone;
}

/** Every value of a kind as `{ value, label, tone }` — feed straight into `DataTableFacetedFilter`. */
export function statusOptions(kind: StatusKind, only?: readonly string[]): StatusOption[] {
  const map: Record<string, StatusMeta> = STATUS_MAPS[kind];
  const keys = only ?? Object.keys(map);
  return keys.map((value) => {
    const meta = map[value] ?? { label: humanize(value), tone: 'neutral' as const };
    return { value, label: meta.label, tone: meta.tone };
  });
}
