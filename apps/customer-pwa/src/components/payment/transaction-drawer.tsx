'use client';

/**
 * One movement of the customer's money, in full.
 *
 * The wallet list has to stay scannable, so it shows a title, a relative time
 * and a figure. Everything else a customer might reasonably ask — the exact
 * date and time, the status, the note the ledger actually carries, and which
 * order it belongs to — lives here rather than being cut from the product.
 *
 * A drawer and not a page: this is a detail view of a row the customer is
 * already looking at, and sending them to a route loses their scroll position
 * in a list that can be a hundred rows long. It is also the house rule for
 * every modal in this app.
 *
 * Nothing here is recomputed. The figure, the sign and the status are the ones
 * `wallet_transactions` recorded, so the drawer cannot disagree with the row
 * that opened it or with the receipt on the order.
 */

import Link from 'next/link';
import type { Route } from 'next';
import { ArrowDownLeft, ArrowUpRight, Receipt } from 'lucide-react';
import { Drawer } from '@/components/drawer';
import { formatNaira } from '@/lib/format';
import { businessTimeZone } from '@/lib/time-zone';
import { cn } from '@/lib/cn';
import type { WalletTx } from '@/lib/payments';

const KIND_LABEL: Record<WalletTx['kind'], string> = {
  fund: 'Wallet top-up',
  spend: 'Order payment',
  tip: 'Tip to your rider',
  refund: 'Refund',
  referral_credit: 'Referral credit',
  other: 'Wallet movement',
};

/**
 * A status a customer can act on reads differently from one they cannot.
 *
 * Exported because the wallet's own row needs the same table: it used to print
 * `wallet_transactions.status` raw, so a row read "processing" or "failed" in
 * lower case — the column's value, not a sentence — and in orange whatever it
 * said, which put the live colour on a charge that had failed. `short` is the
 * word for the row, where "Failed — you were not charged" has no room.
 */
export const STATUS_COPY: Record<
  WalletTx['status'],
  { label: string; short: string; tone: string; rowTone: string }
> = {
  completed: {
    label: 'Completed',
    short: 'Completed',
    tone: 'bg-emerald-50 text-emerald-700',
    rowTone: 'text-emerald-700',
  },
  pending: {
    label: 'Pending',
    short: 'Pending',
    tone: 'bg-orange-50 text-orange-700',
    rowTone: 'text-orange-600',
  },
  failed: {
    label: 'Failed — you were not charged',
    short: 'Failed',
    tone: 'bg-red-50 text-red-700',
    rowTone: 'text-red-600',
  },
  reversed: {
    label: 'Reversed',
    short: 'Reversed',
    tone: 'bg-slate-100 text-ink-muted',
    rowTone: 'text-ink-muted',
  },
};

function fullTimestamp(iso: string) {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: businessTimeZone(),
  }).format(d);
}

export function TransactionDrawer({
  tx,
  onOpenChange,
}: {
  tx: WalletTx | null;
  onOpenChange: (open: boolean) => void;
}) {
  const status = tx ? STATUS_COPY[tx.status] : null;

  return (
    <Drawer open={tx !== null} onOpenChange={onOpenChange} title="Transaction">
      {tx && status && (
        <div className="pb-2">
          {/* The figure first — it is what the customer opened this for. */}
          <div className="flex flex-col items-center gap-3 pb-5 pt-1 text-center">
            <span
              className={cn(
                'grid h-12 w-12 place-items-center rounded-2xl',
                tx.credit ? 'bg-emerald-50 text-emerald-600' : 'bg-cream-100 text-ink',
              )}
            >
              {tx.credit ? (
                <ArrowDownLeft className="h-5 w-5" />
              ) : (
                <ArrowUpRight className="h-5 w-5" />
              )}
            </span>
            <div>
              <p
                className={cn(
                  'font-display text-display-xl font-bold tabular-nums',
                  tx.credit ? 'text-emerald-600' : 'text-ink',
                )}
              >
                {tx.credit ? '+' : '−'}
                {formatNaira(tx.amountKobo)}
              </p>
              <p className="text-body-sm text-ink-muted mt-1">{KIND_LABEL[tx.kind]}</p>
            </div>
            <span className={cn('text-caption rounded-full px-3 py-1 font-semibold', status.tone)}>
              {status.label}
            </span>
          </div>

          <dl className="text-body-sm border-ink/5 divide-ink/5 divide-y border-y">
            <Row label="When" value={fullTimestamp(tx.at)} />
            {tx.orderRef && <Row label="Order" value={tx.orderRef} />}
            {/* The ledger's own words, so a customer querying a charge is told
                what support sees rather than a friendlier paraphrase that then
                fails to match. Skipped when it only restates the order line
                above it — most order notes are literally "Order E14556". */}
            {tx.note && !(tx.orderRef && tx.note.includes(tx.orderRef)) && (
              <Row label="Description" value={tx.note} />
            )}
            <Row label="Reference" value={tx.id.slice(0, 8).toUpperCase()} mono />
          </dl>

          {tx.orderId ? (
            <Link
              href={`/orders/${tx.orderId}` as Route}
              onClick={() => onOpenChange(false)}
              className="bg-ink text-body mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold text-white"
            >
              <Receipt className="h-4 w-4" />
              View this order
            </Link>
          ) : (
            <p className="text-caption text-ink-muted mt-5 text-center">
              Keep the reference if you need to ask us about this.
            </p>
          )}
        </div>
      )}
    </Drawer>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="text-ink-muted shrink-0">{label}</dt>
      <dd
        className={cn(
          'text-ink text-right font-medium tabular-nums',
          mono && 'text-caption font-mono',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
