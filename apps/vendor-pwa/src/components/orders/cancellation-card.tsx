'use client';

/**
 * What happened to an order that never arrived, in the vendor's words.
 *
 * The old card printed `orders.cancel_reason` raw, which after the care build
 * means a stall owner reads "ordered_by_mistake" — a value written for an enum
 * check, not for a person. Both cancel RPCs write the same five-ish reason
 * vocabularies plus a `cancelled_by_*` event carrying `{reason, refund_kobo,
 * refund_pct, previous_status}`, so everything this card says comes off the
 * order itself.
 *
 * The money line is the customer's refund, said as the customer's refund. A
 * vendor is never debited by a cancel: settlement only runs at delivery, so an
 * order that did not arrive never credited the stall in the first place and
 * there is nothing to take back. Saying so is the difference between a stall
 * that trusts the number and a stall that rings us about it.
 */
import type { ReactNode } from 'react';
import { CircleSlashIcon } from 'lucide-react';
import { Card, CardMeta, CardTitle, Well } from '@/components/ahia/surface';
import { Money } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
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
  refund_pct?: number;
  previous_status?: string;
}

function payloadOf(event: OrderDetailEvent | undefined): CancelPayload {
  const raw = event?.payload;
  if (typeof raw !== 'object' || raw === null) return {};
  const p = raw as Record<string, unknown>;
  return {
    reason: typeof p.reason === 'string' ? p.reason : undefined,
    refund_kobo: typeof p.refund_kobo === 'number' ? p.refund_kobo : undefined,
    refund_pct: typeof p.refund_pct === 'number' ? p.refund_pct : undefined,
    previous_status: typeof p.previous_status === 'string' ? p.previous_status : undefined,
  };
}

const CANCEL_EVENTS = new Set([
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'cancelled_by_admin',
]);

export interface CancellationCardProps {
  order: OrderDetail;
  events: readonly OrderDetailEvent[];
}

/** Renders nothing unless the order was actually cancelled. */
export function CancellationCard({ order: o, events }: CancellationCardProps) {
  const status = o.status ?? '';
  if (!status.startsWith('cancelled') && status !== 'failed_no_runner') return null;

  const event = [...events].reverse().find((e) => CANCEL_EVENTS.has(e.type));
  const payload = payloadOf(event);
  const reasonKey = payload.reason ?? o.cancel_reason ?? '';
  const reason = REASON_COPY[reasonKey] ?? (reasonKey ? humanize(reasonKey) : null);

  const refundKobo = payload.refund_kobo ?? o.refunded_kobo ?? 0;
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
        <div className="flex items-center justify-between gap-3">
          <span className="text-text-muted">
            Refunded to the customer
            {payload.refund_pct != null ? ` (${payload.refund_pct}% of the order)` : ''}
          </span>
          <Money kobo={refundKobo} />
        </div>
        <p className="text-text-muted leading-relaxed">
          {refundKobo > 0
            ? 'Errand paid that back, not you. An order that is never delivered is never settled, so nothing was added to or taken from your wallet.'
            : 'Nothing was added to or taken from your wallet — an order that is never delivered is never settled.'}
        </p>
      </Well>
    </Card>
  );
}
