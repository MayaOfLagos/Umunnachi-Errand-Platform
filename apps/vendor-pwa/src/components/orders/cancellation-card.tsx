'use client';

/**
 * What happened to an order that never arrived, in the vendor's words.
 *
 * The old card printed `orders.cancel_reason` raw, which after the care build
 * means a stall owner reads "ordered_by_mistake" — a value written for an enum
 * check, not for a person. The cancel RPCs write the same reason vocabularies
 * plus a `cancelled_by_*` event carrying the reason and the previous status, so
 * the words on this card come off the order itself.
 *
 * THE MONEY COMES OFF THE STALL'S OWN WALLET. Owner decision, 2026-09-17: when
 * a customer (or Errand) cancels a paid order after the stall accepted it, the
 * part of the food money the customer does not get back is paid to the stall
 * for the food it prepared, as one `earning` credit keyed
 * `cancel-vendor:<order_id>`. The page reads that row and hands its amount in
 * as `creditKobo`; this card only says it. When there is no row — the stall
 * had not accepted yet, the stall turned it down, no runner could be found, or
 * the order was cancelled before the rule existed — the card says nothing was
 * added, which is then the truth. A stall is never debited by a cancel: the
 * customer's refund comes out of what the customer paid.
 */
import type { ReactNode } from 'react';
import { CircleSlashIcon } from 'lucide-react';
import { Card, CardMeta, CardTitle, Well } from '@/components/ahia/surface';
import { Money } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
import { formatNaira, formatNairaExact } from '@/lib/format';
import { humanize } from '@/lib/status';
import type { OrderDetail, OrderDetailEvent } from '@/components/orders/types';

/** `customer_cancel_order`'s vocabulary, and `vendor_reject_order`'s. */
const REASON_COPY: Record<string, string> = {
  // customer
  changed_mind: 'They changed their mind',
  too_slow: 'They felt it was taking too long',
  wrong_address: 'They had given the wrong address',
  ordered_by_mistake: 'They ordered by mistake',
  // vendor — your own words, read back
  out_of_stock: 'You had run out of an item',
  closed: 'You were closing',
  too_busy: 'You were too busy to cook it',
  cannot_deliver_there: 'You do not serve that drop-off',
  other: 'No reason given',
};

interface CancelPayload {
  reason?: string;
  refund_kobo?: number;
  previous_status?: string;
}

function payloadOf(event: OrderDetailEvent | undefined): CancelPayload {
  const raw = event?.payload;
  if (typeof raw !== 'object' || raw === null) return {};
  const p = raw as Record<string, unknown>;
  return {
    reason: typeof p.reason === 'string' ? p.reason : undefined,
    refund_kobo: typeof p.refund_kobo === 'number' ? p.refund_kobo : undefined,
    previous_status: typeof p.previous_status === 'string' ? p.previous_status : undefined,
  };
}

const CANCEL_EVENTS = new Set([
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'cancelled_by_admin',
]);

/** Kobo shown when there are any, so the figure matches the wallet line to the kobo. */
function naira(kobo: number): string {
  return kobo % 100 === 0 ? formatNaira(kobo) : formatNairaExact(kobo);
}

export interface CancellationCardProps {
  order: OrderDetail;
  events: readonly OrderDetailEvent[];
  /** The `cancel-vendor:<order_id>` credit in the stall's wallet, or null when none was written. */
  creditKobo?: number | null;
  /** A kitchen prepared food; a pharmacy or a shop got the order ready. */
  isKitchen?: boolean;
}

/** Renders nothing unless the order was actually cancelled. */
export function CancellationCard({
  order: o,
  events,
  creditKobo = null,
  isKitchen = true,
}: CancellationCardProps) {
  const status = o.status ?? '';
  if (!status.startsWith('cancelled') && status !== 'failed_no_runner') return null;

  const event = [...events].reverse().find((e) => CANCEL_EVENTS.has(e.type));
  const payload = payloadOf(event);
  const reasonKey = payload.reason ?? o.cancel_reason ?? '';
  const reason = REASON_COPY[reasonKey] ?? (reasonKey ? humanize(reasonKey) : null);

  const refundKobo = payload.refund_kobo ?? o.refunded_kobo ?? 0;
  const credit = creditKobo != null && creditKobo > 0 ? creditKobo : null;
  const work = isKitchen ? 'the food you prepared' : 'getting the order ready';
  const who: ReactNode =
    status === 'cancelled_by_customer'
      ? 'The customer cancelled this order'
      : status === 'cancelled_by_vendor'
        ? 'You could not take this order'
        : status === 'cancelled_by_admin'
          ? 'Errand support cancelled this order'
          : 'No runner could be found for this order';

  return (
    <Card as="section">
      <div className="flex items-start gap-3">
        <span className="rounded-control bg-danger-soft text-danger grid size-9 shrink-0 place-items-center">
          <CircleSlashIcon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <CardTitle>{who}</CardTitle>
          <CardMeta>
            {o.cancelled_at ? <RelativeTime value={o.cancelled_at} /> : 'Cancelled'}
            {payload.previous_status ? ` · it was ${humanize(payload.previous_status)}` : ''}
          </CardMeta>
        </div>
      </div>

      {reason && <p className="text-body mt-3">{reason}.</p>}

      <Well className="mt-3 flex flex-col gap-2 text-[13.5px]">
        {credit != null && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-text-muted">Paid to you for {work}</span>
            <Money kobo={credit} tone="credit" exact={credit % 100 !== 0} />
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <span className="text-text-muted">Refunded to the customer</span>
          <Money kobo={refundKobo} exact={refundKobo % 100 !== 0} />
        </div>
        <p className="text-text-muted leading-relaxed">
          {credit != null ? (
            <>
              <span className="text-text font-semibold">
                You received {naira(credit)} for {work}.
              </span>{' '}
              It is in your wallet now, and no commission was taken from it: a cancelled order is
              not a sale. The customer&rsquo;s refund came out of what they paid, not out of your
              wallet.
            </>
          ) : (
            noCreditLine(status, payload.previous_status, refundKobo)
          )}
        </p>
      </Well>
    </Card>
  );
}

/**
 * Why nothing reached the stall, when that is knowable from the order; plain
 * "nothing was added" when it is not (an order cancelled before the owner's
 * rule of 2026-09-17, or one paid in cash).
 */
function noCreditLine(status: string, previous: string | undefined, refundKobo: number): string {
  const none = 'Nothing was added to or taken from your wallet.';
  const everything = refundKobo > 0 ? ' got back everything they paid' : ' was not charged';
  if (status === 'cancelled_by_vendor')
    return `You could not take it, so the customer${everything}. ${none}`;
  if (status === 'failed_no_runner')
    return `No runner could collect it, so the customer${everything}. ${none}`;
  if (previous === 'vendor_pending' || previous === 'created')
    return `It was cancelled before you accepted it. ${none}`;
  return none;
}
