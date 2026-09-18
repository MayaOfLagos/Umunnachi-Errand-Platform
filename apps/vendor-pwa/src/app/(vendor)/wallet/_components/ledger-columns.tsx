'use client';

import type { Route } from 'next';
import Link from 'next/link';
import type { Database } from '@errand/db-types';
import { createAhiaColumnHelper, DataTableColumnHeader } from '@/components/ahia/data-table';
import { Money } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
import { StatusBadge } from '@/components/ahia/status-badge';

export type LedgerRow = Database['public']['Views']['vendor_wallet_ledger']['Row'] & {
  /**
   * Set by the page for a `cancel-vendor:<order_id>` credit: what a cancellation paid
   * the stall for food it prepared. The view types it `earning` ("Sale"), and a
   * cancelled order is not a sale.
   */
  cancel_share?: boolean;
};

const col = createAhiaColumnHelper<LedgerRow>();

/**
 * `amount_kobo` is an unsigned magnitude — never coloured or summed (08-FINDINGS).
 * `signed_kobo` carries the direction and is what every column here uses.
 */
export const LEDGER_COLUMNS = col.columns([
  col.accessor('created_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Date" />,
    cell: ({ getValue }) => <RelativeTime value={getValue()} />,
    meta: { label: 'Date' },
  }),
  col.accessor('type', {
    header: 'Type',
    enableSorting: false,
    cell: ({ getValue, row }) =>
      row.original.cancel_share ? (
        <StatusBadge tone="good">Cancellation</StatusBadge>
      ) : (
        <StatusBadge kind="transactionType" value={getValue()} />
      ),
    meta: { label: 'Type' },
  }),
  col.display({
    id: 'description',
    header: 'Description',
    cell: ({ row }) => {
      const r = row.original;
      const label = r.label ?? (r.order_ref ? `Order #${r.order_ref}` : '—');
      // `note` often just restates `label` with a detail appended, e.g. "Order earnings
      // (10% commission)" over the label "Order earnings" — keep only the added part.
      // A cancel share's note ("Food prepared for cancelled order E…") says what the
      // label and the order link beside it already say.
      const extra = r.cancel_share
        ? null
        : r.note
          ? r.note.startsWith(label)
            ? r.note.slice(label.length).trim() || null
            : r.note
          : null;
      return (
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-medium">{label}</p>
          <p className="text-text-muted truncate text-[12px]">
            {extra}
            {extra && r.order_id ? ' · ' : ''}
            {r.order_id && (
              <Link
                href={`/orders/${r.order_id}` as Route}
                className="text-accent font-medium hover:underline"
              >
                Order #{r.order_ref ?? r.order_id.slice(0, 8)}
              </Link>
            )}
          </p>
        </div>
      );
    },
    meta: { label: 'Description', className: 'max-w-64' },
  }),
  col.accessor('signed_kobo', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Amount" />,
    cell: ({ getValue }) => <Money kobo={getValue()} tone="auto" className="font-semibold" />,
    meta: { align: 'right', sortDescFirst: true, label: 'Amount' },
  }),
  col.accessor('balance_after', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Balance" />,
    cell: ({ getValue }) => <Money kobo={getValue()} />,
    meta: { align: 'right', label: 'Balance after' },
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    cell: ({ getValue }) => <StatusBadge kind="transaction" value={getValue()} dot />,
    meta: { label: 'Status' },
  }),
]);
