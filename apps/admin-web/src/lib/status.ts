/**
 * Status vocabularies for the admin — one map per enum, each value carrying a
 * human label and a visual tone. Render with `<StatusBadge kind="order" value={row.status} />`
 * from `@/components/admin/status-badge`; build filter options with `statusOptions('order')`.
 *
 * Tones map onto Badge variants (`default | secondary | destructive | outline`) plus two
 * kit-only tints (`success | warning`) painted by StatusBadge with `dark:` variants.
 *
 * Keys are the generated enums from `@errand/db-types`, so a new enum value fails the
 * typecheck here until it gets a label — the maps cannot drift from the database.
 */
import type { Database } from '@errand/db-types';

type Enums = Database['public']['Enums'];

export type StatusTone =
  'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning';

export interface StatusMeta {
  /** Sentence-case label shown in the badge. */
  label: string;
  tone: StatusTone;
  /** Short operator-facing hint for tooltips and legends. */
  hint?: string;
}

/** Identity helper that keeps the literal keys while enforcing the value shape. */
function defineStatuses<const K extends string>(map: Record<K, StatusMeta>): Record<K, StatusMeta> {
  return map;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export type OrderStatus = Enums['order_status'];

export const ORDER_STATUS = defineStatuses<OrderStatus>({
  created: { label: 'Created', tone: 'outline', hint: 'Placed, payment not yet confirmed' },
  vendor_pending: {
    label: 'Awaiting vendor',
    tone: 'warning',
    hint: 'Waiting for the vendor to accept',
  },
  vendor_accepted: { label: 'Vendor accepted', tone: 'secondary' },
  preparing: { label: 'Preparing', tone: 'secondary' },
  ready_for_pickup: { label: 'Ready for pickup', tone: 'warning', hint: 'Needs a runner' },
  runner_offered: { label: 'Runner offered', tone: 'secondary', hint: 'Dispatch offer out' },
  runner_accepted: { label: 'Runner accepted', tone: 'secondary' },
  picked_up: { label: 'Picked up', tone: 'default' },
  en_route: { label: 'En route', tone: 'default' },
  delivered: { label: 'Delivered', tone: 'success' },
  cancelled_by_customer: { label: 'Cancelled by customer', tone: 'destructive' },
  cancelled_by_vendor: { label: 'Cancelled by vendor', tone: 'destructive' },
  cancelled_by_admin: { label: 'Cancelled by admin', tone: 'destructive' },
  failed_no_runner: { label: 'No runner found', tone: 'destructive', hint: 'Dispatch exhausted' },
  disputed: { label: 'Disputed', tone: 'warning', hint: 'Needs a resolution' },
});

export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  'created',
  'vendor_pending',
  'vendor_accepted',
  'preparing',
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
  'picked_up',
  'en_route',
];

export const TERMINAL_ORDER_STATUSES: readonly OrderStatus[] = [
  'delivered',
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'cancelled_by_admin',
  'failed_no_runner',
];

/** Statuses an ops admin has to do something about. */
export const ATTENTION_ORDER_STATUSES: readonly OrderStatus[] = [
  'vendor_pending',
  'ready_for_pickup',
  'failed_no_runner',
  'disputed',
];

export type OrderType = Enums['order_type'];

export const ORDER_TYPE = defineStatuses<OrderType>({
  vendor_order: { label: 'Vendor order', tone: 'outline' },
  custom_errand: { label: 'Custom errand', tone: 'secondary' },
  diaspora: { label: 'Diaspora', tone: 'default' },
});

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export type PaymentStatus = Enums['payment_intent_status'];

export const PAYMENT_STATUS = defineStatuses<PaymentStatus>({
  pending: { label: 'Pending', tone: 'outline' },
  processing: { label: 'Processing', tone: 'secondary' },
  authorized: { label: 'Authorized', tone: 'secondary' },
  captured: { label: 'Captured', tone: 'success' },
  settled: { label: 'Settled', tone: 'success' },
  failed: { label: 'Failed', tone: 'destructive' },
  refunded: { label: 'Refunded', tone: 'outline' },
  partially_refunded: { label: 'Partially refunded', tone: 'warning' },
  disputed: { label: 'Disputed', tone: 'warning' },
});

export type PayoutStatus = Enums['payout_status'];

export const PAYOUT_STATUS = defineStatuses<PayoutStatus>({
  pending: { label: 'Pending', tone: 'warning', hint: 'Awaiting approval' },
  processing: { label: 'Processing', tone: 'secondary', hint: 'Sent to the provider' },
  paid: { label: 'Paid', tone: 'success' },
  failed: { label: 'Failed', tone: 'destructive' },
  cancelled: { label: 'Cancelled', tone: 'outline' },
});

export type TransactionStatus = Enums['tx_status'];

export const TRANSACTION_STATUS = defineStatuses<TransactionStatus>({
  pending: { label: 'Pending', tone: 'warning' },
  completed: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'destructive' },
  reversed: { label: 'Reversed', tone: 'outline' },
});

export type TransactionType = Enums['tx_type'];

export const TRANSACTION_TYPE = defineStatuses<TransactionType>({
  fund: { label: 'Fund', tone: 'success' },
  spend: { label: 'Spend', tone: 'outline' },
  tip: { label: 'Tip', tone: 'success' },
  payout: { label: 'Payout', tone: 'secondary' },
  refund: { label: 'Refund', tone: 'success' },
  referral_credit: { label: 'Referral credit', tone: 'success' },
  commission: { label: 'Commission', tone: 'outline' },
  adjustment: { label: 'Adjustment', tone: 'warning' },
  earning: { label: 'Earning', tone: 'success' },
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
// People & fleet
// ---------------------------------------------------------------------------

export type RunnerStatus = Enums['runner_availability'];

export const RUNNER_STATUS = defineStatuses<RunnerStatus>({
  offline: { label: 'Offline', tone: 'outline' },
  online: { label: 'Online', tone: 'success', hint: 'Accepting offers' },
  on_delivery: { label: 'On delivery', tone: 'default' },
  break: { label: 'On break', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'destructive' },
});

export type VendorStatus = Enums['vendor_status'];

export const VENDOR_STATUS = defineStatuses<VendorStatus>({
  open: { label: 'Open', tone: 'success' },
  closed: { label: 'Closed', tone: 'outline' },
  suspended: { label: 'Suspended', tone: 'destructive' },
  pending_review: { label: 'Pending review', tone: 'warning' },
});

export type AppRole = Enums['app_role'];

export const APP_ROLE = defineStatuses<AppRole>({
  customer: { label: 'Customer', tone: 'outline' },
  runner: { label: 'Runner', tone: 'secondary' },
  vendor_owner: { label: 'Vendor owner', tone: 'secondary' },
  admin: { label: 'Admin', tone: 'default' },
});

// ---------------------------------------------------------------------------
// Dispatch, growth, notifications
// ---------------------------------------------------------------------------

export type OfferStatus = Enums['offer_status'];

export const OFFER_STATUS = defineStatuses<OfferStatus>({
  pending: { label: 'Pending', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'destructive' },
  expired: { label: 'Expired', tone: 'outline' },
});

export type ReferralStatus = Enums['referral_status'];

export const REFERRAL_STATUS = defineStatuses<ReferralStatus>({
  pending: { label: 'Pending', tone: 'outline', hint: 'Invitee has not ordered yet' },
  credited: { label: 'Credited', tone: 'success' },
  ineligible: { label: 'Ineligible', tone: 'secondary' },
  fraud_flagged: { label: 'Fraud flagged', tone: 'destructive' },
});

export type NotificationStatus = Enums['notification_status'];

export const NOTIFICATION_STATUS = defineStatuses<NotificationStatus>({
  pending: { label: 'Pending', tone: 'outline' },
  sent: { label: 'Sent', tone: 'secondary' },
  delivered: { label: 'Delivered', tone: 'success' },
  failed: { label: 'Failed', tone: 'destructive' },
  bounced: { label: 'Bounced', tone: 'destructive' },
});

export type NotificationChannel = Enums['notification_channel'];

export const NOTIFICATION_CHANNEL = defineStatuses<NotificationChannel>({
  push: { label: 'Push', tone: 'outline' },
  sms: { label: 'SMS', tone: 'outline' },
  whatsapp: { label: 'WhatsApp', tone: 'outline' },
  email: { label: 'Email', tone: 'outline' },
  in_app: { label: 'In-app', tone: 'outline' },
});

// ---------------------------------------------------------------------------
// Registry + lookups
// ---------------------------------------------------------------------------

export const STATUS_MAPS = {
  order: ORDER_STATUS,
  orderType: ORDER_TYPE,
  payment: PAYMENT_STATUS,
  payout: PAYOUT_STATUS,
  transaction: TRANSACTION_STATUS,
  transactionType: TRANSACTION_TYPE,
  runner: RUNNER_STATUS,
  vendor: VENDOR_STATUS,
  role: APP_ROLE,
  offer: OFFER_STATUS,
  referral: REFERRAL_STATUS,
  notification: NOTIFICATION_STATUS,
  channel: NOTIFICATION_CHANNEL,
} as const satisfies Record<string, Record<string, StatusMeta>>;

export type StatusKind = keyof typeof STATUS_MAPS;

/** `ready_for_pickup` → `Ready for pickup`. Used as the fallback for unknown values. */
export function humanize(value: string | null | undefined): string {
  const s = (value ?? '').replace(/[_-]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—';
}

const UNKNOWN: StatusMeta = { label: '—', tone: 'outline' };

/**
 * Label + tone for any value of a known kind. Unknown or null values degrade to a
 * humanised outline badge instead of throwing, so a new enum value never breaks a page.
 */
export function statusMeta(kind: StatusKind, value: string | null | undefined): StatusMeta {
  if (value == null || value === '') return UNKNOWN;
  const map: Record<string, StatusMeta> = STATUS_MAPS[kind];
  return map[value] ?? { label: humanize(value), tone: 'outline' };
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
    const meta = map[value] ?? { label: humanize(value), tone: 'outline' as const };
    return { value, label: meta.label, tone: meta.tone };
  });
}
