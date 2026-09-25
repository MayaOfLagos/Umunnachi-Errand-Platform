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
 * NOTHING HERE DECIDES ANYTHING. What a cancel pays whom is decided by
 * `customer_cancel_preview` (cancel-split build D3), which runs the same
 * `order__cancel_split` that `customer_cancel_order` then pays with. This file
 * only reads its answer and puts it into sentences; not one kobo of it is
 * computed here. If the order moves between the render and the tap, the
 * server's figure wins and the toast says what actually came back.
 */
import type { OrderRow, OrderStatus, OrderType } from '@/lib/orders';
import { formatNairaExact } from '@/lib/format';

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

// ---------------------------------------------------------------------------
// What a cancel would pay, and to whom
// ---------------------------------------------------------------------------

/**
 * `customer_cancel_preview(_order_id)`, read into camelCase.
 *
 * Owner decision, 2026-09-17 (`docs/cancel-split-build/00-BRIEF.md`): the
 * money a customer does not get back goes to whoever did the work — the stall
 * for food it prepared, the rider for a trip they accepted, Errand for its
 * service. The server splits what was paid through Errand into those four
 * shares and they always add up to it: `refund + vendor + runner + platform =
 * paid − already refunded`.
 */
export interface CancelPreview {
  /** The status the split was priced at. */
  stage: OrderStatus | null;
  /** False when the server would refuse; `refusal` then says why. */
  allowed: boolean;
  refusal: string | null;
  /** The server's own sentence for a refusal, when it wrote one. */
  hint: string | null;
  /** Paid through Errand: wallet spend and captured card. Zero for unpaid and cash. */
  paidKobo: number;
  /** Refunded before this cancel (an earlier goodwill refund). */
  alreadyRefundedKobo: number;
  /** Gross refund figure computed by the cancel split. */
  refundKobo: number;
  /** Where this refund lands ('wallet' | 'source'). */
  destination: string | null;
  /** Amount kept out of the refund as fee/penalty before crediting wallet. */
  deductionKobo: number;
  /** What actually lands in the customer's Errand wallet (refundKobo minus deductionKobo). */
  walletCreditKobo: number;
  /** The stall's share, for food it prepared. */
  vendorKobo: number;
  /** The rider's share, for a trip they accepted. */
  runnerKobo: number;
  /** What Errand keeps: its service fee and whatever of the delivery fee the rider was not paid. */
  platformKobo: number;
}

function int(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Tolerant of a missing key, never of a wrong type: anything unreadable is zero or null. */
export function parseCancelPreview(raw: unknown): CancelPreview | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const refusal = str(r.refusal);
  const refundKobo = int(r.refund_kobo);
  const deductionKobo = int(r.deduction_kobo);
  const walletCreditKobo =
    r.wallet_credit_kobo !== undefined
      ? int(r.wallet_credit_kobo)
      : Math.max(0, refundKobo - deductionKobo);

  return {
    stage: (str(r.stage) as OrderStatus | null) ?? null,
    allowed: r.allowed === true && !refusal,
    refusal,
    hint: str(r.hint),
    paidKobo: int(r.paid_kobo),
    alreadyRefundedKobo: int(r.already_refunded_kobo),
    refundKobo,
    destination: str(r.destination) ?? 'wallet',
    deductionKobo,
    walletCreditKobo,
    vendorKobo: int(r.vendor_kobo),
    runnerKobo: int(r.runner_kobo),
    platformKobo: int(r.platform_kobo),
  };
}

/** What the drawer knows about the order besides the preview: names, not money. */
export interface CancelContext {
  type: OrderType;
  status: OrderStatus;
  vendorName: string | null;
  vendorCategory: OrderRow['vendor_category'];
  runnerName: string | null;
  paidWith: string | null;
}

function stallName(ctx: CancelContext): string {
  return ctx.vendorName?.trim() || 'The stall';
}

/**
 * What the stall's share is for, in the stall's own trade. The owner's rule
 * says "food it prepared", which is right for a kitchen and wrong for a
 * pharmacy: there the stall has picked and packed the order.
 */
function stallWork(ctx: CancelContext): string {
  return ctx.vendorCategory === 'food'
    ? 'for the food it prepared'
    : 'for getting your order ready';
}

/**
 * One sentence for what has already happened, at the stage the server priced.
 *
 * The drawer's description, above the money: it is the reason the amount is
 * what it is, so it is read first.
 */
export function cancelStageLine(preview: CancelPreview, ctx: CancelContext): string {
  const stage = preview.stage ?? ctx.status;
  const errand = ctx.type === 'custom_errand';
  const stall = stallName(ctx);
  const rider = ctx.runnerName?.trim() || 'A rider';
  const food = ctx.vendorCategory === 'food' ? 'your food' : 'your order';

  if (preview.paidKobo === 0 && stage === 'created') {
    return 'Nothing has been charged for this one, so nothing has to come back.';
  }
  switch (stage) {
    case 'created':
    case 'vendor_pending':
      return errand
        ? 'No rider has taken your errand on yet.'
        : `${stall} has not accepted it yet, so nobody has started on it.`;
    case 'vendor_accepted':
      return `${stall} has accepted your order and started on it.`;
    case 'preparing':
      return `${stall} is already preparing ${food}.`;
    case 'ready_for_pickup':
      return errand
        ? 'Your errand is waiting for a rider.'
        : `${ctx.vendorCategory === 'food' ? 'Your food' : 'Your order'} is ready at ${stall}.`;
    case 'runner_offered':
      return errand
        ? 'We are asking a rider to take your errand.'
        : `${ctx.vendorCategory === 'food' ? 'Your food' : 'Your order'} is ready and we are asking a rider to collect it.`;
    case 'runner_accepted':
      return errand
        ? `${rider} has accepted your errand.`
        : `${ctx.vendorCategory === 'food' ? 'Your food' : 'Your order'} is ready and ${rider === 'A rider' ? 'a rider' : rider} has accepted the delivery.`;
    default:
      return 'Here is where it stands now.';
  }
}

/**
 * Where the money the customer does not get back goes, with amounts — or null
 * when all of it comes back.
 *
 * One sentence, because the customer reads it as one fact: "the rest pays for
 * work already done". Errand's share is named too, so the four figures on the
 * screen add up to what was paid rather than leaving a gap to wonder about.
 */
export function cancelShareLine(preview: CancelPreview, ctx: CancelContext): string | null {
  const rider = ctx.runnerName?.trim() || 'your rider';
  // Each share with the verb it needs when it opens the sentence, and without
  // it after a comma: "₦5,500 goes to the stall…, ₦925 to Emeka for the trip".
  const shares: { kobo: number; first: string; after: string }[] = [];
  if (preview.vendorKobo > 0) {
    const whom = `${stallName(ctx)} ${stallWork(ctx)}`;
    shares.push({ kobo: preview.vendorKobo, first: `goes to ${whom}`, after: `to ${whom}` });
  }
  if (preview.runnerKobo > 0) {
    const whom = `${rider} for the trip`;
    shares.push({ kobo: preview.runnerKobo, first: `goes to ${whom}`, after: `to ${whom}` });
  }
  if (preview.platformKobo > 0) {
    const kept = 'stays with Errand as its fees';
    shares.push({ kobo: preview.platformKobo, first: kept, after: kept });
  }
  if (shares.length === 0) return null;

  const parts = shares.map((s, i) => `${formatNairaExact(s.kobo)} ${i === 0 ? s.first : s.after}`);
  const last = parts.pop()!;
  return `${parts.length ? `${parts.join(', ')} and ${last}` : last}.`;
}

/**
 * A refusal the drawer says in its own words, in place of the reason picker.
 *
 * `errand_already_bought`: the rider has recorded a spend on a custom errand,
 * with their own money, and nothing would repay them if the customer walked
 * away now — so the customer cannot cancel it here, only through support.
 */
export function cancelRefusal(
  preview: CancelPreview,
  ctx: CancelContext,
): { title: string; body: string } | null {
  if (preview.allowed) return null;
  if (preview.refusal === 'errand_already_bought') {
    const rider = ctx.runnerName?.trim() || 'Your rider';
    return {
      title: 'This errand cannot be cancelled now',
      body: `${rider} has already bought your goods with their own money, so the errand can no longer be cancelled from here. Message support and we will sort it out with you.`,
    };
  }
  return {
    title: 'This order cannot be cancelled now',
    body: preview.hint ?? 'It has gone too far to cancel. Message support if something is wrong.',
  };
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
  // `> 0 ? hours : 48` turned an admin's 0 — "we are not taking disputes" —
  // into a two-day window the app offered and the server refused (A-O5). Zero
  // is a number an admin may set and it means zero; only a value that is not a
  // number at all is "not set", and the platform's shipped default answers that.
  return Number.isFinite(hours) && hours >= 0 ? hours : DISPUTE_WINDOW_DEFAULT_HOURS;
}

/**
 * What `disputes.window_hours` ships as, for the one case where the row cannot
 * be read at all (a settings query that failed, or a key an admin deleted). It
 * is not a floor: an admin's 0 is honoured above.
 */
const DISPUTE_WINDOW_DEFAULT_HOURS = 48;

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
  cancelReason?: string | null,
): { label: string; blurb: string; refundIsFull: boolean } | null {
  if (status === 'cancelled_by_admin' && cancelReason === 'unpaid_expired') {
    return {
      label: 'Payment timed out',
      blurb: 'This order was not paid for in time, so it was cancelled. Nothing has been charged.',
      refundIsFull: false,
    };
  }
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
  // orders_expire_unpaid
  unpaid_expired: 'Payment timed out',
  no_runner: 'No rider available',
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
