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

/**
 * `admin_cancel_preview(_order_id, _refund_pct)` (cancel-split build): what an admin cancel
 * would pay, and to whom. Since `20260917000011` a cancel after the stall accepted pays the
 * stall for the food and, once a rider accepted, the rider for the trip, so "total × pct"
 * is no longer what the customer gets back; the dialog shows this instead. The four
 * shares always add up to `paid − already refunded`.
 */
export interface AdminCancelPreview {
  allowed: boolean;
  refusal: string | null;
  hint: string | null;
  /** `nothing_paid`, `no_rider_accepted`, `rider_accepted`, `admin_full_refund`, … */
  rule: string | null;
  /** The share of the food refunded that the split used. */
  refundPct: number | null;
  paidKobo: number;
  alreadyRefundedKobo: number;
  refundKobo: number;
  vendorKobo: number;
  runnerKobo: number;
  platformKobo: number;
  /**
   * K5: what this cancel repays the rider of the money they laid out on a
   * custom errand, and what they recorded spending. The repayment is capped at
   * the errand's budget and at what the customer actually paid, and it is cut
   * last — after Errand's share, the rider's trip and the stall's food — because
   * a rider's own money is not Errand's to give away.
   */
  errandSpendKobo: number;
  errandSpendRecordedKobo: number;
  /** K6: the figure the admin typed, and whose figure the refund turned out to be. */
  adminRefundKobo: number | null;
  refundSource: string | null;
  riderReportedProblem: boolean;
}

/**
 * `admin_dispute_preview(_order_id, _refund_kobo)` (admin-control K6): what
 * resolving this dispute as cancelled would pay. Same shape as the cancel
 * preview plus two facts only a dispute has.
 */
export interface AdminDisputePreview extends AdminCancelPreview {
  /** True when delivery settlement already paid everybody. */
  settled: boolean;
  /** True only on a settled order: resolving as delivered is refused otherwise. */
  canResolveDelivered: boolean;
}

function n(v: unknown): number {
  const x = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(x) ? Math.trunc(x) : 0;
}

function s(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

export function parseAdminCancelPreview(raw: unknown): AdminCancelPreview {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const refusal = s(r.refusal);
  return {
    allowed: r.allowed === true && !refusal,
    refusal,
    hint: s(r.hint),
    rule: s(r.rule),
    refundPct: r.refund_pct == null ? null : n(r.refund_pct),
    paidKobo: n(r.paid_kobo),
    alreadyRefundedKobo: n(r.already_refunded_kobo),
    refundKobo: n(r.refund_kobo),
    vendorKobo: n(r.vendor_kobo),
    runnerKobo: n(r.runner_kobo),
    platformKobo: n(r.platform_kobo),
    errandSpendKobo: n(r.errand_spend_kobo),
    errandSpendRecordedKobo: n(r.errand_spend_recorded_kobo),
    adminRefundKobo: r.admin_refund_kobo == null ? null : n(r.admin_refund_kobo),
    refundSource: s(r.refund_source),
    riderReportedProblem: r.rider_reported_problem === true,
  };
}

export function parseAdminDisputePreview(raw: unknown): AdminDisputePreview {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    ...parseAdminCancelPreview(raw),
    settled: r.settled === true,
    canResolveDelivered: r.can_resolve_delivered === true,
  };
}
