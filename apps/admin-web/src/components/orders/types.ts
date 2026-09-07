/**
 * Row shapes shared by `/orders`, `/orders/[id]`, `/orders-all` and `/dispatch`.
 * Straight aliases of Obi's generated view types — never hand-written copies.
 */
import type { Database } from '@errand/db-types';

export type OrderRow = Database['public']['Views']['admin_orders']['Row'];
export type OrderTimelineRow = Database['public']['Views']['admin_order_timeline']['Row'];
export type DispatchAttemptRow = Database['public']['Views']['admin_dispatch_attempts']['Row'];
export type DispatchOfferRow = Database['public']['Views']['admin_dispatch_offers']['Row'];
export type OrderItemRow = Database['public']['Tables']['order_items']['Row'];
export type OrderStatus = Database['public']['Enums']['order_status'];

/** `admin_orders.issue` — the five literals the view computes, plus null. */
export type OrderIssue = 'disputed' | 'no_runner' | 'stuck_dispatch' | 'vendor_slow' | 'stale';

export const ORDER_ISSUE_LABEL: Record<OrderIssue, string> = {
  disputed: 'Disputed',
  no_runner: 'No runner',
  stuck_dispatch: 'Stuck in dispatch',
  vendor_slow: 'Vendor slow',
  stale: 'Stale',
};

export const ORDER_ISSUE_HINT: Record<OrderIssue, string> = {
  disputed: 'A customer or the vendor raised a dispute. Resolve it to close the order.',
  no_runner: 'Dispatch tried every radius and found nobody. Re-dispatch or assign a runner.',
  stuck_dispatch: 'Waiting on a runner for more than 10 minutes.',
  vendor_slow: 'The vendor has not accepted within the configured timeout.',
  stale: 'Active but nothing has happened for two hours.',
};

/** Statuses an admin can re-dispatch from (matches `admin_redispatch_order`). */
export const REDISPATCHABLE: readonly OrderStatus[] = [
  'ready_for_pickup',
  'runner_offered',
  'failed_no_runner',
];

/** Statuses an admin can reassign a runner from (matches `admin_reassign_runner`). */
export const REASSIGNABLE: readonly OrderStatus[] = [
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
  'failed_no_runner',
];

/** Statuses `admin_cancel_order` refuses. */
export const NOT_CANCELLABLE: readonly OrderStatus[] = [
  'delivered',
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'cancelled_by_admin',
  'failed_no_runner',
];

export function canRedispatch(status: OrderStatus | null | undefined): boolean {
  return status != null && REDISPATCHABLE.includes(status);
}

export function canReassign(status: OrderStatus | null | undefined): boolean {
  return status != null && REASSIGNABLE.includes(status);
}

export function canCancel(status: OrderStatus | null | undefined): boolean {
  return status != null && !NOT_CANCELLABLE.includes(status);
}

/**
 * `cancellation.refund_pct` from `admin_settings`: a percentage per pre-cancel stage.
 * `runner_offered`/`runner_accepted` fall back to `ready_for_pickup` and `en_route` to
 * `picked_up` — exactly the mapping `admin_cancel_order` applies server-side.
 */
export type RefundPolicy = Record<string, number>;

/** The setting's jsonb → `{ stage: pct }`, ignoring anything that is not a number. */
export function normalisePolicy(value: unknown): RefundPolicy {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const out: RefundPolicy = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const n = typeof raw === 'number' ? raw : Number(raw);
    if (Number.isFinite(n)) out[key] = n;
  }
  return out;
}

const REFUND_STAGE_ALIAS: Partial<Record<OrderStatus, string>> = {
  runner_offered: 'ready_for_pickup',
  runner_accepted: 'ready_for_pickup',
  en_route: 'picked_up',
};

/** The refund percentage the RPC will apply to an order cancelled from `status`. */
export function refundPctFor(
  policy: RefundPolicy | null | undefined,
  status: OrderStatus | null | undefined,
): number {
  if (!policy || !status) return 0;
  const key = REFUND_STAGE_ALIAS[status] ?? status;
  const pct = policy[key];
  return typeof pct === 'number' && Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0;
}

/** Kobo the customer gets back — only ever charged orders are refunded by the RPC. */
export function refundKoboFor(totalKobo: number | null | undefined, pct: number): number {
  return Math.round(((totalKobo ?? 0) * pct) / 100);
}

/** Was this order actually paid? A cancel only refunds when it was. */
export function wasPaid(order: Pick<OrderRow, 'paid_with' | 'payment_status'>): boolean {
  if (order.paid_with === 'wallet') return true;
  return (
    order.payment_status === 'captured' ||
    order.payment_status === 'settled' ||
    order.payment_status === 'authorized' ||
    order.payment_status === 'partially_refunded'
  );
}
