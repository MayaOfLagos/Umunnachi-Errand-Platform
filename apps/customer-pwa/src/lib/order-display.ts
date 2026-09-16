/**
 * How an order is described to the customer.
 *
 * Pure data and pure functions, no server imports, so the list, the tracking
 * page and the client-side sheets all read from the same vocabulary. The
 * `stage` these key off is computed in SQL (`customer_orders`), so the two
 * pages cannot drift apart either.
 *
 * The one rule that matters here: **`created` is not "placed"**. An order at
 * `created` has not been paid for, `vendor_orders_queue` filters it out, and no
 * kitchen has seen it. Calling it confirmed would be a lie the customer finds
 * out about when nothing arrives.
 */
import { formatNaira } from '@/lib/format';
import type { OrderDetailRow, OrderEvent, OrderRow, OrderStage, OrderType } from '@/lib/orders';

export type Tone = 'orange' | 'emerald' | 'ink' | 'muted' | 'diaspora';

interface StageMeta {
  label: string;
  /** The line under the heading on the tracking page. */
  blurb: string;
  tone: Tone;
  /** Whether to show the pulsing "live" dot. */
  live: boolean;
}

const STAGES: Record<OrderStage, StageMeta> = {
  awaiting_payment: {
    label: 'Awaiting payment',
    blurb: 'Nobody has started on this yet — finish paying and it goes straight to the stall.',
    tone: 'muted',
    live: false,
  },
  placed: {
    label: 'Sent to the stall',
    blurb: 'Paid for and waiting for the stall to accept.',
    tone: 'orange',
    live: true,
  },
  preparing: {
    label: 'Being prepared',
    blurb: 'The stall has your order and is putting it together.',
    tone: 'orange',
    live: true,
  },
  finding_rider: {
    label: 'Finding a rider',
    blurb: 'Your order is ready. We are matching it to a rider nearby.',
    tone: 'orange',
    live: true,
  },
  delivering: {
    label: 'On the way',
    blurb: 'A rider has your order and is heading to you.',
    tone: 'orange',
    live: true,
  },
  delivered: {
    label: 'Delivered',
    blurb: 'Delivered. Thanks for ordering.',
    tone: 'emerald',
    live: false,
  },
  disputed: {
    label: 'Under review',
    blurb: 'Something went wrong with this one and our team is looking at it.',
    tone: 'ink',
    live: false,
  },
  no_rider: {
    label: 'No rider found',
    blurb: 'No rider could be found, so this order was cancelled.',
    tone: 'muted',
    live: false,
  },
  cancelled: {
    label: 'Cancelled',
    blurb: 'This order was cancelled.',
    tone: 'muted',
    live: false,
  },
};

/**
 * A custom errand has no stall, and four of the stages above say it has one.
 *
 * `customer_orders.stage` is computed from `status` alone, so an errand paid
 * for and waiting to be offered to a rider sits at `vendor_pending` and comes
 * back as `placed` — which the table above calls "Sent to the stall", over a
 * timeline built from `ERRAND_STEPS` that says "We are finding someone to run
 * it". Two sentences on one screen, disagreeing, and the one in the bigger
 * type is the false one: nobody is waiting on a stall, because there is none.
 *
 * Only the stages whose wording names a stall are overridden. `delivered`,
 * `disputed` and the rest say nothing an errand cannot say.
 */
const ERRAND_STAGES: Partial<Record<OrderStage, StageMeta>> = {
  awaiting_payment: {
    label: 'Awaiting payment',
    blurb: 'Nobody has started on this yet — finish paying and a rider can take it on.',
    tone: 'muted',
    live: false,
  },
  placed: {
    label: 'Finding a rider',
    blurb: 'Paid for. We are finding someone to run it.',
    tone: 'orange',
    live: true,
  },
  preparing: {
    label: 'Being shopped for',
    blurb: 'Your rider is getting the things on your list.',
    tone: 'orange',
    live: true,
  },
  delivering: {
    label: 'On the way',
    blurb: 'A rider has your errand and is heading to you.',
    tone: 'orange',
    live: true,
  },
};

export function stageMeta(stage: OrderStage, type?: OrderType): StageMeta {
  if (type === 'custom_errand') {
    const errand = ERRAND_STAGES[stage];
    if (errand) return errand;
  }
  return STAGES[stage] ?? STAGES.cancelled;
}

// ---------------------------------------------------------------------------
// When dispatch gives up
// ---------------------------------------------------------------------------

/** What the page says about the money on a `failed_no_runner` order. */
export interface NoRiderMoney {
  text: string;
  /** `back`: money is in the wallet. `owed`: it was paid and is not back yet. `none`: nothing was paid. */
  kind: 'back' | 'owed' | 'none';
}

/** A card payment that went through: the provider holds the customer's money. */
const CARD_PAID = new Set(['captured', 'settled', 'refunded', 'partially_refunded', 'disputed']);

/**
 * An order no rider would take ends `failed_no_runner`, and since the
 * fix-second build (R1, `order__fail_no_runner`) Errand gives back everything
 * the customer paid, automatically, in the same transaction, as `refund`
 * wallet rows on the order. So the page reads the refund from those rows
 * (`refunded_kobo`, completed `refund` wallet transactions on this order) and
 * never from the status: a status says what should have happened, the money
 * rows say what did.
 *
 * - Refund rows at least the order total: everything paid is back.
 * - Some refund, less than the total: say the amount and no more.
 * - No refund, but the order was paid (wallet spend, or a card payment that
 *   went through): say so plainly and point at support, rather than tell
 *   someone their money is back when it is not.
 * - No refund and nothing paid (a cash order, an order never paid for):
 *   nothing was taken.
 */
export function noRiderMoney(
  o: Pick<OrderDetailRow, 'total_kobo' | 'refunded_kobo' | 'paid_with' | 'payment_status'>,
): NoRiderMoney {
  const refunded = Number(o.refunded_kobo) || 0;
  if (refunded > 0) {
    return refunded >= o.total_kobo
      ? {
          kind: 'back',
          text: `Everything you paid, ${formatNaira(refunded)}, is back in your Errand wallet.`,
        }
      : { kind: 'back', text: `${formatNaira(refunded)} is back in your Errand wallet.` };
  }
  const paid = o.paid_with === 'wallet' || CARD_PAID.has(o.payment_status ?? '');
  return paid
    ? {
        kind: 'owed',
        text: 'What you paid is not back in your Errand wallet yet. Message support about this order.',
      }
    : { kind: 'none', text: 'Nothing was taken for it.' };
}

/**
 * How far along the thin progress bar is, 0..1, for the stages that move.
 * One table for the three surfaces that draw the bar — the home banner, the
 * orders list's rail card and the tracking page — so they cannot disagree.
 * 0 for every stage that is not moving: nothing fills because nothing is
 * happening.
 */
const PROGRESS: Partial<Record<OrderStage, number>> = {
  placed: 0.2,
  preparing: 0.45,
  finding_rider: 0.65,
  delivering: 0.88,
};

export function stageProgress(stage: OrderStage): number {
  return PROGRESS[stage] ?? 0;
}

/** "Mama Ngozi Kitchen", or what a custom errand should be called instead. */
export function orderTitle(o: Pick<OrderRow, 'vendor_name' | 'type'>): string {
  if (o.vendor_name) return o.vendor_name;
  return o.type === 'custom_errand' ? 'Custom errand' : 'Errand';
}

/** Vendors have no logo in the seed, so the category picks the placeholder. */
export function categoryGlyph(o: Pick<OrderRow, 'vendor_category' | 'type'>): string {
  if (o.type === 'custom_errand') return 'package';
  switch (o.vendor_category) {
    case 'food':
      return 'utensils';
    case 'groceries':
      return 'shopping-basket';
    case 'pharmacy':
      return 'pill';
    default:
      return 'store';
  }
}

// ---------------------------------------------------------------------------
// The timeline
// ---------------------------------------------------------------------------

export interface TimelineEntry {
  key: string;
  label: string;
  sub: string;
  at: string | null;
  state: 'done' | 'active' | 'upcoming' | 'problem';
}

interface StepDef {
  /** The `order_events.type` that completes this step. */
  event: string;
  label: string;
  sub: (o: OrderDetailRow) => string;
}

const VENDOR_STEPS: StepDef[] = [
  { event: 'created', label: 'Order placed', sub: (o) => `Sent to ${orderTitle(o)}` },
  { event: 'vendor_accepted', label: 'The stall accepted', sub: () => 'They have your order' },
  {
    event: 'preparing_started',
    label: 'Being prepared',
    sub: () => 'Your order is being put together',
  },
  { event: 'ready_for_pickup', label: 'Ready', sub: () => 'Waiting for a rider to collect it' },
  {
    event: 'runner_accepted',
    label: 'Rider assigned',
    sub: (o) =>
      o.runner_name
        ? `${o.runner_name} is on the way to collect it`
        : 'A rider is on the way to collect it',
  },
  {
    event: 'picked_up',
    label: 'On the way',
    sub: (o) => (o.eta_minutes ? `About ${o.eta_minutes} min away` : 'Heading to you'),
  },
  { event: 'delivered', label: 'Delivered', sub: () => 'Thanks for ordering' },
];

const ERRAND_STEPS: StepDef[] = [
  { event: 'created', label: 'Errand placed', sub: () => 'We are finding someone to run it' },
  {
    event: 'runner_accepted',
    label: 'Rider assigned',
    sub: (o) => (o.runner_name ? `${o.runner_name} took it on` : 'A rider took it on'),
  },
  { event: 'picked_up', label: 'Shopping done', sub: () => 'On the way to you' },
  { event: 'delivered', label: 'Delivered', sub: () => 'Thanks for using Errand' },
];

/** Events that are news in their own right rather than a milestone. */
const NOTABLE: Record<string, { label: string; sub: string }> = {
  vendor_declined: { label: 'The stall could not take it', sub: 'You have been refunded in full' },
  cancelled_by_customer: { label: 'You cancelled this order', sub: '' },
  cancelled_by_vendor: { label: 'The stall cancelled', sub: 'You have been refunded in full' },
  failed_no_runner: { label: 'No rider could be found', sub: 'The order was cancelled' },
  refunded: { label: 'Refunded', sub: 'The money is back in your Errand wallet' },
  disputed: { label: 'Raised for review', sub: 'Our team is looking into this order' },
  en_route: { label: 'Left the stall', sub: '' },
};

/**
 * The timeline, built from `order_events` rather than from the timestamps on
 * `orders`: the events are what actually happened, in the order they happened.
 * The milestones a customer expects are laid out in advance so the ones still
 * to come can be drawn greyed rather than simply missing — which is the
 * difference between "not yet" and "never".
 *
 * `runner_offered` and `runner_declined` never reach here; the view filters
 * them. A customer reading "a rider declined your order" three times learns
 * nothing they can act on.
 */
export function buildTimeline(o: OrderDetailRow): TimelineEntry[] {
  const steps = o.type === 'custom_errand' ? ERRAND_STEPS : VENDOR_STEPS;
  const firstOf = new Map<string, OrderEvent>();
  for (const e of o.events) if (!firstOf.has(e.type)) firstOf.set(e.type, e);

  const out: TimelineEntry[] = [];
  let lastDone = -1;

  steps.forEach((step, i) => {
    const ev = firstOf.get(step.event);
    if (ev) lastDone = i;
    out.push({
      key: step.event,
      label: step.label,
      sub: step.sub(o),
      at: ev?.created_at ?? null,
      state: ev ? 'done' : 'upcoming',
    });
  });

  // The furthest completed step is the one still happening, unless the order
  // has actually arrived.
  if (lastDone >= 0 && o.stage !== 'delivered' && o.is_active) {
    out[lastDone]!.state = 'active';
  }

  // Anything that is news rather than a milestone, dropped into place by time.
  // A cancel and its refund are written in one transaction and so share a
  // timestamp; the refund row happens to be inserted first. Read in that
  // order the timeline says "Refunded" before "You cancelled", which is
  // backwards for the person reading it, so ties break with the cause first.
  const AFTER_ITS_CAUSE = new Set(['refunded']);
  const news = [...o.events].sort((a, b) => {
    const byTime = a.created_at.localeCompare(b.created_at);
    if (byTime !== 0) return byTime;
    return Number(AFTER_ITS_CAUSE.has(a.type)) - Number(AFTER_ITS_CAUSE.has(b.type));
  });
  // A stall that declines writes BOTH `vendor_declined` and
  // `cancelled_by_vendor`, in the same transaction and usually the same minute
  // — 30 of the 44 vendor-cancelled orders on this project, and every order
  // that carries the first carries the second. Drawn in full that is two black
  // crosses in a row saying "The stall could not take it" and "The stall
  // cancelled", with the same reason under each. One thing happened, so the
  // timeline says it once; the decline is the cause and keeps the entry.
  const declined = firstOf.has('vendor_declined');

  for (const e of news) {
    if (declined && e.type === 'cancelled_by_vendor') continue;
    const notable = NOTABLE[e.type];
    if (!notable) {
      if (e.type === 'note_added') {
        out.push({
          key: `tip-${e.id}`,
          label: 'You added a tip',
          sub: 'All of it went to your rider',
          at: e.created_at,
          state: 'done',
        });
      }
      continue;
    }
    if (e.type === 'en_route') {
      // Not a step of its own — it refines "On the way".
      const onTheWay = out.find((x) => x.key === 'picked_up');
      if (onTheWay && e.eta_minutes) onTheWay.sub = `About ${e.eta_minutes} min away`;
      continue;
    }
    out.push({
      key: `${e.type}-${e.id}`,
      label: notable.label,
      sub: e.reason ?? notable.sub,
      at: e.created_at,
      state: 'problem',
    });
  }

  // An order that ended badly never reaches its remaining milestones; showing
  // them greyed suggests it still might.
  if (!o.is_active && o.stage !== 'delivered') {
    return out.filter((x) => x.state !== 'upcoming');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rating
// ---------------------------------------------------------------------------

/**
 * The chips on the rating sheet. The values are the vocabulary already in
 * `ratings.tags` across 366 seeded rows — `fast`, `polite`, `careful`,
 * `knows_area` — plus `good_comms`, which the approved rating mockup asks for
 * ("Good communication") and which nothing in the database had yet. `tags` is
 * `text[]`, so a fifth value costs no migration; it is noted in
 * `06-FINDINGS.md` so the admin console can pick it up.
 */
export const RUNNER_TAGS: { value: string; label: string }[] = [
  { value: 'fast', label: 'Fast delivery' },
  { value: 'polite', label: 'Very polite' },
  { value: 'careful', label: 'Careful with items' },
  { value: 'good_comms', label: 'Good communication' },
  { value: 'knows_area', label: 'Knows the area' },
];

export const TAG_LABELS: Record<string, string> = {
  ...Object.fromEntries(RUNNER_TAGS.map((t) => [t.value, t.label])),
  tasty: 'Tasty',
  fresh: 'Fresh',
  well_packed: 'Well packed',
  good_portion: 'Good portion',
};
