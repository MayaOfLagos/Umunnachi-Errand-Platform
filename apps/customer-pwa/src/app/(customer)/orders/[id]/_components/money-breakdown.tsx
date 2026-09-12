import { formatNaira } from '@/lib/format';
import type { OrderDetailRow } from '@/lib/orders';

/**
 * What the customer paid, itemised.
 *
 * Every figure here is a column on `orders`, written by `place_order` from the
 * server's own quote. Nothing on this screen is added up in TypeScript — not
 * even the total, which is `orders.total_kobo` rather than the sum of the lines
 * above it. If the two ever disagreed, showing the stored total is what makes
 * the disagreement visible instead of papering over it; `order__price_check`
 * is the thing that stops them disagreeing in the first place.
 *
 * The tip has a line of its own whenever there is one, and it says where it
 * went. A customer who is told "100% goes to your rider" at the moment they are
 * asked, and then never sees the line again, has been asked to take it on
 * trust. This is the receipt that makes it checkable.
 *
 * TENSE. On an order still at `created` nothing has been paid, so this says
 * "What you will pay", drops the "paid with" line entirely, and puts the tip in
 * the future. Heading a receipt "What you paid" two cards below a banner
 * reading "Not paid for yet" is the kind of small contradiction that makes a
 * customer stop believing the rest of the screen.
 */
export function MoneyBreakdown({ order }: { order: OrderDetailRow }) {
  const isErrand = order.type === 'custom_errand';
  const unpaid = order.stage === 'awaiting_payment';
  const delivered = order.stage === 'delivered';

  return (
    <div className="rounded-xl2 shadow-soft bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="font-display text-ink text-base font-bold">
          {unpaid ? 'What you will pay' : 'What you paid'}
        </h2>
        <span className="text-ink-muted text-xs">
          #{order.ref}
          {!unpaid && <> · paid with {paidWithLabel(order.paid_with)}</>}
        </span>
      </div>

      {order.items.length > 0 && (
        <>
          <ul className="space-y-2.5">
            {order.items.map((line) => (
              <li key={line.id} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="text-ink">
                    <span className="font-semibold">{line.qty} ×</span> {line.name}
                    {line.unit && <span className="text-ink-muted"> ({line.unit})</span>}
                  </p>
                  {line.qty > 1 && (
                    <p className="text-ink-faint mt-0.5 text-xs">
                      {formatNaira(line.unit_price_kobo)} each
                    </p>
                  )}
                  {line.notes && (
                    <p className="text-ink-muted mt-0.5 text-xs italic">“{line.notes}”</p>
                  )}
                </div>
                <span className="text-ink shrink-0 font-semibold">
                  {formatNaira(line.subtotal_kobo)}
                </span>
              </li>
            ))}
          </ul>
          <div className="bg-ink/5 my-3 h-px" />
        </>
      )}

      {isErrand && order.errand_description && (
        <>
          <p className="text-ink text-sm">{order.errand_description}</p>
          {order.errand_budget_kobo != null && (
            <p className="text-ink-muted mt-1 text-xs">
              Shopping budget {formatNaira(order.errand_budget_kobo)}
              {order.errand_reimbursement_kobo != null && (
                <> · actually spent {formatNaira(order.errand_reimbursement_kobo)}</>
              )}
            </p>
          )}
          <div className="bg-ink/5 my-3 h-px" />
        </>
      )}

      <dl className="space-y-1.5 text-sm">
        <Line label={isErrand ? 'Shopping' : 'Subtotal'} value={order.subtotal_kobo} />
        <Line label="Delivery" value={order.delivery_fee_kobo} />
        <Line label="Service fee" value={order.service_fee_kobo} />
        {order.tip_kobo > 0 && (
          <Line
            label="Tip for your rider"
            note={delivered ? '100% went to them' : '100% goes to them'}
            value={order.tip_kobo}
            tone="emerald"
          />
        )}

        <div className="border-ink/5 mt-2 flex items-baseline justify-between border-t pt-2.5">
          <dt className="font-display text-ink font-bold">Total</dt>
          <dd className="font-display text-ink text-lg font-bold">
            {formatNaira(order.total_kobo)}
          </dd>
        </div>

        {order.refunded_kobo > 0 && (
          <div className="mt-2 flex items-baseline justify-between rounded-xl bg-emerald-50 px-3 py-2">
            <dt className="text-sm font-semibold text-emerald-700">Refunded to your wallet</dt>
            <dd className="text-sm font-bold text-emerald-700">
              {formatNaira(order.refunded_kobo)}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function Line({
  label,
  value,
  note,
  tone = 'muted',
}: {
  label: string;
  value: number;
  note?: string;
  tone?: 'muted' | 'emerald';
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={tone === 'emerald' ? 'text-emerald-700' : 'text-ink-muted'}>
        {label}
        {/* Its own line, not a trailing span: at 320px an inline note orphans
            its last word under the label and the row reads as broken. */}
        {note && <span className="text-ink-faint block text-xs">{note}</span>}
      </dt>
      <dd className={tone === 'emerald' ? 'font-semibold text-emerald-700' : 'text-ink-soft'}>
        {formatNaira(value)}
      </dd>
    </div>
  );
}

function paidWithLabel(paidWith: string): string {
  switch (paidWith) {
    case 'wallet':
      return 'your Errand wallet';
    case 'paystack':
      return 'card';
    case 'cash':
      return 'cash on delivery';
    case 'unknown':
      return 'Errand';
    default:
      return paidWith;
  }
}
