/**
 * The two ways an order can go wrong, in the customer's vocabulary.
 *
 * Pure data and pure functions, no server imports, so the tracking page (a
 * server component), the drawers (client) and the server actions all read the
 * same reasons, the same thresholds and the same refund policy. It sits beside
 * `order-display.ts` — which decides what an order is CALLED — and answers a
 * different question: what a customer is still allowed to do to it.
 *
 * THE STATUSES ARE THE CONTRACT'S, NOT THE STAGE'S. `customer_orders.stage`
 * collapses `runner_accepted`, `picked_up` and `en_route` into one
 * `delivering`, and the cancel rule falls exactly between them: a rider who has
 * accepted but not collected is still cancellable, a rider holding the food is
 * not (`docs/care-build/01-CONTRACT.md` §2). So the button keys off `status`,
 * which the view carries beside `stage` for this reason, and the server stays
 * the authority — `order_not_cancellable` comes back with a hint and is shown.
 *
 * NOTHING HERE DECIDES ANYTHING. The refund a customer is shown is the same
 * `cancellation.refund_pct` policy `admin_cancel_order` and
 * `customer_cancel_order` read, quoted rather than computed independently; the
 * number the drawer promises is the number the server will pay. If ops change
 * the policy between the render and the tap, the server's figure wins and the
 * toast says what actually came back.
 */
import type { OrderRow, OrderStatus } from '@/lib/orders';

// ---------------------------------------------------------------------------
// Cancelling
// ---------------------------------------------------------------------------

export type CancelReason =
  'changed_mind' | 'too_slow' | 'wrong_address' | 'ordered_by_mistake' | 'other';

/** The five in the contract, worded the way a customer would say them. */
export const CANCEL_REASONS: { value: CancelReason; label: string }[] = [
  { value: 'changed_mind', label: 'I changed my mind' },
  { value: 'too_slow', label: 'It is taking too long' },
  { value: 'wrong_address', label: 'Wrong address' },
  { value: 'ordered_by_mistake', label: 'I ordered by mistake' },
  { value: 'other', label: 'Something else' },
];

/**
 * Every status a customer may still cancel from, in the contract's order.
 *
 * `picked_up` and `en_route` are deliberately absent: the rider is already
 * carrying it and a cancel there is a dispute wearing the wrong name.
 */
export const CANCELLABLE_STATUSES: readonly OrderStatus[] = [
  'created',
  'vendor_pending',
  'vendor_accepted',
  'preparing',
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
];

export function isCancellable(status: OrderStatus): boolean {
  return CANCELLABLE_STATUSES.includes(status);
}

/** An order at `created` has not been paid for, so there is nothing to refund. */
export function isUnpaid(status: OrderStatus): boolean {
  return status === 'created';
}

/**
 * `cancellation.refund_pct` is keyed by the stage a customer recognises, not by
 * the status enum, and three statuses price as another one.
 *
 * Lifted from `customer_cancel_order`
 * (`20260915000002_customer_and_vendor_can_say_no.sql`, which lifted it from
 * `admin_cancel_order`): the food is made and nobody has carried it yet at both
 * `runner_offered` and `runner_accepted`, so both price as `ready_for_pickup`
 * (20% today), and `en_route` prices as `picked_up`. Without this the drawer
 * reads a key the policy does not have, says "No refund at this stage", and the
 * server then pays 20% – a promise broken in the customer's favour is still a
 * promise broken, and this is the stage people cancel from most.
 */
function refundPctKey(status: OrderStatus): string {
  switch (status) {
    case 'runner_offered':
    case 'runner_accepted':
      return 'ready_for_pickup';
    case 'en_route':
      return 'picked_up';
    default:
      return status;
  }
}

/**
 * What `cancellation.refund_pct` promises at this status, 0–100.
 *
 * A key the policy has no entry for is read as 0 rather than as "unknown", and
 * so is the RPC's `coalesce(..., 0)`, so the drawer and the server agree even
 * on a stage ops have not priced.
 */
export function refundPct(status: OrderStatus, settings: Record<string, unknown>): number {
  const raw = settings['cancellation.refund_pct'];
  if (!raw || typeof raw !== 'object') return 0;
  const value = (raw as Record<string, unknown>)[refundPctKey(status)];
  const pct = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(pct)) return 0;
  return Math.min(100, Math.max(0, pct));
}

/** The same arithmetic `customer_cancel_order` does: total × pct / 100, floored. */
export function refundKobo(totalKobo: number, pct: number): number {
  return Math.floor((totalKobo * pct) / 100);
}

// ---------------------------------------------------------------------------
// Disputing
// ---------------------------------------------------------------------------

export type DisputeReason =
  | 'not_received'
  | 'wrong_items'
  | 'missing_items'
  | 'damaged'
  | 'overcharged'
  | 'rider_conduct'
  | 'other';

export const DISPUTE_REASONS: { value: DisputeReason; label: string }[] = [
  { value: 'not_received', label: 'It never arrived' },
  { value: 'wrong_items', label: 'Wrong items' },
  { value: 'missing_items', label: 'Something is missing' },
  { value: 'damaged', label: 'Damaged or spoiled' },
  { value: 'overcharged', label: 'I was overcharged' },
  { value: 'rider_conduct', label: 'A problem with the rider' },
  { value: 'other', label: 'Something else' },
];

export const DETAILS_MIN = 10;
export const DETAILS_MAX = 1000;

/** `disputes.window_hours`, defaulting to the contract's 48. */
export function disputeWindowHours(settings: Record<string, unknown>): number {
  const raw = settings['disputes.window_hours'];
  const hours = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(hours) && hours > 0 ? hours : 48;
}

/** Milliseconds left in the window, or null when the order has not arrived. */
export function disputeMsLeft(
  deliveredAt: string | null,
  windowHours: number,
  now: number = Date.now(),
): number | null {
  if (!deliveredAt) return null;
  const at = new Date(deliveredAt).getTime();
  if (Number.isNaN(at)) return null;
  return at + windowHours * 3_600_000 - now;
}

/**
 * Whether the "Something wrong with this order?" prompt is offered.
 *
 * Delivered, inside the window, and not already raised. An order that is
 * already `disputed` has its own card on the page saying so.
 */
export function canDispute(
  order: Pick<OrderRow, 'status' | 'delivered_at'>,
  windowHours: number,
  now: number = Date.now(),
): boolean {
  if (order.status !== 'delivered') return false;
  const left = disputeMsLeft(order.delivered_at, windowHours, now);
  return left != null && left > 0;
}

/** "about 44 hours left" / "about 3 hours left" / "under an hour left". */
export function windowLeftLabel(msLeft: number): string {
  if (msLeft <= 0) return 'closed';
  const hours = msLeft / 3_600_000;
  if (hours < 1) return 'under an hour left';
  const rounded = Math.floor(hours);
  return `about ${rounded} ${rounded === 1 ? 'hour' : 'hours'} left`;
}

// ---------------------------------------------------------------------------
// What a cancelled order is called
// ---------------------------------------------------------------------------

/**
 * The label for an order that ended, where `stage` only says "cancelled".
 *
 * `stageMeta` lives in the frozen `lib/order-display.ts` and keys off `stage`,
 * which folds `cancelled_by_customer`, `cancelled_by_vendor` and
 * `cancelled_by_admin` into one word. Who cancelled is the first thing a
 * customer wants to know when they open a cancelled order, so the three are
 * told apart here and everything else falls through to the frozen table.
 */
export function cancelledBy(
  status: OrderStatus,
): { label: string; blurb: string; refundIsFull: boolean } | null {
  switch (status) {
    case 'cancelled_by_customer':
      return { label: 'You cancelled', blurb: 'You cancelled this order.', refundIsFull: false };
    case 'cancelled_by_vendor':
      return {
        label: "The stall couldn't take it",
        blurb: 'The stall could not take this order, so it was cancelled.',
        refundIsFull: true,
      };
    case 'cancelled_by_admin':
      return {
        label: 'Cancelled by Errand',
        blurb: 'Errand cancelled this order.',
        refundIsFull: false,
      };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Reasons, read back
// ---------------------------------------------------------------------------

/**
 * Every reason token the three RPCs store, in the words a customer picked.
 *
 * `customer_cancel_order` writes `_reason` straight into `orders.cancel_reason`
 * and into the event payload, so what comes back out of the database is
 * `changed_mind`, not "I changed my mind". The tracking page quotes that field
 * in italics under the heading and the timeline uses it as an entry's subtitle,
 * which means a customer who cancels an order is shown a snake_case identifier
 * for their own sentence. This turns it back.
 *
 * The vendor's five are here too: a customer reads `out_of_stock` on their own
 * order as soon as the vendor app can decline one, and that copy is the
 * customer's problem wherever it is written.
 *
 * Anything not in the table is returned unchanged — `admin_cancel_order` stores
 * free prose ("Power outage, cannot cook") and that is already a sentence.
 */
const REASON_LABELS: Record<string, string> = {
  // customer_cancel_order
  changed_mind: 'I changed my mind',
  too_slow: 'It was taking too long',
  wrong_address: 'Wrong address',
  ordered_by_mistake: 'Ordered by mistake',
  // vendor_reject_order
  out_of_stock: 'Out of stock',
  closed: 'The stall was closed',
  too_busy: 'The stall was too busy',
  cannot_deliver_there: 'They could not deliver there',
  // customer_dispute_order
  not_received: 'It never arrived',
  wrong_items: 'Wrong items',
  missing_items: 'Something was missing',
  damaged: 'Damaged or spoiled',
  overcharged: 'Overcharged',
  rider_conduct: 'A problem with the rider',
  // shared by all three, and the one that says nothing on its own
  other: 'Something else',
};

export function isReasonToken(value: string | null | undefined): boolean {
  return typeof value === 'string' && value in REASON_LABELS;
}

export function reasonLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return REASON_LABELS[value] ?? value;
}
