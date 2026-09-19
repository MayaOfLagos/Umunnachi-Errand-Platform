import { ChevronDown } from 'lucide-react';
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
 *
 * THE LINES ARE FOLDED. A six-item order laid out in full pushed the total —
 * the one number anybody scrolls here for — off the bottom of a 360px screen.
 * They collapse to "6 items · ₦12,400" and open in place, as a native
 * `<details>` so it costs no JavaScript and the keyboard gets it for free.
 */
export function MoneyBreakdown({ order }: { order: OrderDetailRow }) {
  const isErrand = order.type === 'custom_errand';
  const unpaid = order.stage === 'awaiting_payment';
  const delivered = order.stage === 'delivered';
  // Only a cancel that had money in it. `paid_with` is 'unknown' when there is
  // neither a wallet spend nor a payment intent (`order_payment_summary`), and
  // an order nobody ever paid for has no money to account for. A failed
  // dispatch is refunded in full and says so in the header, so it is not here.
  const cancelled = order.stage === 'cancelled' && order.paid_with !== 'unknown';
  const units = order.items.reduce((n, l) => n + l.qty, 0);

  return (
    <section className="rounded-xl2 border-ink/5 border bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="font-display text-display-md text-ink font-bold">
          {unpaid ? 'What you will pay' : 'What you paid'}
        </h2>
        <span className="text-caption text-ink-muted tabular-nums">
          #{order.ref}
          {!unpaid && <> · paid with {paidWithLabel(order.paid_with)}</>}
        </span>
      </div>

      {order.items.length > 0 && (
        <details className="group">
          <summary className="bg-cream-100 flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3.5 py-3.5 [&::-webkit-details-marker]:hidden">
            <span className="text-body-sm text-ink font-semibold tabular-nums">
              {units} {units === 1 ? 'item' : 'items'} · {formatNaira(order.subtotal_kobo)}
            </span>
            <ChevronDown
              className="text-ink-muted h-4 w-4 shrink-0 transition group-open:rotate-180"
              strokeWidth={2.5}
              aria-hidden="true"
            />
          </summary>
          <ul className="mt-3 space-y-2.5 px-0.5">
            {order.items.map((line) => (
              <li key={line.id} className="text-body-sm flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-ink">
                    <span className="font-semibold tabular-nums">{line.qty} ×</span> {line.name}
                    {line.unit && <span className="text-ink-muted"> ({line.unit})</span>}
                  </p>
                  {line.qty > 1 && (
                    <p className="text-caption text-ink-faint mt-0.5 tabular-nums">
                      {formatNaira(line.unit_price_kobo)} each
                    </p>
                  )}
                  {line.notes && (
                    <p className="text-caption text-ink-muted mt-0.5 italic">“{line.notes}”</p>
                  )}
                </div>
                <span className="text-ink shrink-0 font-semibold tabular-nums">
                  {formatNaira(line.subtotal_kobo)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {isErrand && order.errand_description && (
        <div className="bg-cream-100 rounded-xl px-3.5 py-3">
          <p className="text-body-sm text-ink">{order.errand_description}</p>
          {order.errand_budget_kobo != null && (
            <p className="text-caption text-ink-muted mt-1 tabular-nums">
              Shopping budget {formatNaira(order.errand_budget_kobo)}
              {order.errand_reimbursement_kobo != null && (
                <> · actually spent {formatNaira(order.errand_reimbursement_kobo)}</>
              )}
            </p>
          )}
        </div>
      )}

      <dl className="text-body-sm mt-4 space-y-1.5">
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
          <dd className="font-display text-display-md text-ink font-bold tabular-nums">
            {formatNaira(order.total_kobo)}
          </dd>
        </div>

        {order.refunded_kobo > 0 && (
          <div className="mt-2 flex items-baseline justify-between rounded-xl bg-emerald-50 px-3 py-2">
            <dt className="text-body-sm font-semibold text-emerald-700">Refunded to your wallet</dt>
            <dd className="text-body-sm font-bold tabular-nums text-emerald-700">
              {formatNaira(order.refunded_kobo)}
            </dd>
          </div>
        )}
      </dl>

      {cancelled && <WhereItWent order={order} />}
    </section>
  );
}

/**
 * Where the money went on a cancelled order (W10).
 *
 * The owner's rule for a cancel (2026-09-17) is that what a customer does not
 * get back goes to whoever did the work, and the drawer says so before the tap.
 * Afterwards the page said only "₦X is back in your wallet", which answers half
 * the question and leaves the other half — where the rest is — to a customer's
 * imagination.
 *
 * EVERY FIGURE HERE IS A COLUMN, never arithmetic. The refund is
 * `orders.refunded_kobo`, written by the same transaction that paid the shares.
 * The stall's, the rider's and Errand's shares are `order__cancel_split`'s
 * `vendor_kobo`, `runner_kobo` and `platform_kobo`, and they are not readable by
 * a customer on an order already cancelled: `customer_cancel_preview` answers
 * with the refusal and nulls once the order is closed, and the wallet rows that
 * hold them belong to the stall and the rider. So the three are named in words
 * and none of them is guessed at here. `05-REQUESTS.md` asks for the small
 * read-only RPC that would let this panel print them.
 */
function WhereItWent({ order }: { order: OrderDetailRow }) {
  const nothingBack = order.refunded_kobo === 0;
  return (
    <div className="border-ink/5 mt-4 border-t pt-4">
      <h3 className="font-display text-display-sm text-ink font-semibold">Where your money went</h3>
      <dl className="mt-2 space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-body-sm text-ink-muted">Back in your Errand wallet</dt>
          <dd className="text-body-sm font-semibold tabular-nums text-emerald-700">
            {formatNaira(order.refunded_kobo)}
          </dd>
        </div>
      </dl>
      <p className="text-body-sm text-ink-muted mt-2">
        {nothingBack
          ? 'What you paid stayed with the people who had already done the work: the stall for what it had prepared, your rider for the trip they had started, and Errand for its service fee.'
          : 'The rest stayed with the people who had already done the work: the stall for what it had prepared, your rider for the trip they had started, and Errand for its service fee.'}{' '}
        Message us if that does not look right.
      </p>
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
        {note && <span className="text-caption text-ink-faint block">{note}</span>}
      </dt>
      <dd
        className={
          tone === 'emerald'
            ? 'font-semibold tabular-nums text-emerald-700'
            : 'text-ink-soft tabular-nums'
        }
      >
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
