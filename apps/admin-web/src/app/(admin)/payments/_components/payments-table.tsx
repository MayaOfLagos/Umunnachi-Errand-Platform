'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, ReceiptTextIcon } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
  type FacetOption,
} from '@/components/admin/data-table';
import { CsvExportButton } from '@/components/admin/csv-export-button';
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { MonoRef } from '@/components/money/mono-ref';
import { ProviderBadge } from '@/components/money/provider-badge';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { exportPayments } from '../_lib/actions';
import { PAYMENT_CSV_COLUMNS } from '../_lib/csv';
import type { PaymentRow } from '../_lib/queries';
import { PaymentSheet } from './payment-sheet';

const PROVIDER_OPTIONS: FacetOption[] = [
  { value: 'paystack', label: 'Paystack' },
  { value: 'flutterwave', label: 'Flutterwave' },
  { value: 'stripe', label: 'Stripe' },
  { value: 'internal', label: 'Wallet' },
];

const col = createAdminColumnHelper<PaymentRow>();

export interface PaymentsTableProps {
  rows: PaymentRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  currencyOptions: FacetOption[];
}

export function PaymentsTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  currencyOptions,
}: PaymentsTableProps) {
  const { params } = useTableSearchParams();

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor('external_ref', {
          id: 'external_ref',
          header: 'Reference',
          enableSorting: false,
          cell: ({ row }) => (
            <MonoRef value={row.original.external_ref} label="Payment reference" />
          ),
          enableHiding: false,
        }),
        col.accessor('provider', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Provider" />,
          cell: ({ getValue }) => <ProviderBadge provider={getValue()} />,
        }),
        col.accessor('amount_minor', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Amount" />,
          cell: ({ row }) => (
            <span className="inline-flex items-center gap-1.5">
              <Money kobo={row.original.amount_minor} mono />
              {row.original.currency && row.original.currency !== 'NGN' && (
                <span className="text-muted-foreground text-[10px] font-medium">
                  {row.original.currency}
                </span>
              )}
            </span>
          ),
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('status', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
          cell: ({ row }) => (
            <span className="inline-flex flex-col items-start gap-0.5">
              <StatusBadge kind="payment" value={row.original.status} />
              {(row.original.refunded_kobo ?? 0) > 0 && (
                <span className="text-muted-foreground text-[10px]">
                  refunded ₦
                  {Math.round((row.original.refunded_kobo ?? 0) / 100).toLocaleString('en-NG')}
                </span>
              )}
            </span>
          ),
        }),
        col.accessor('user_name', {
          id: 'user_name',
          header: 'Customer',
          enableSorting: false,
          cell: ({ row }) => (
            <UserChip name={row.original.user_name} phone={row.original.user_phone} />
          ),
        }),
        col.accessor('order_ref', {
          id: 'order_ref',
          header: 'Order',
          enableSorting: false,
          cell: ({ row }) =>
            row.original.order_id && row.original.order_ref ? (
              <Link
                href={`/orders/${row.original.order_id}` as Route}
                onClick={(e) => e.stopPropagation()}
                className="text-primary inline-flex items-center gap-1 font-mono text-xs hover:underline"
              >
                #{row.original.order_ref}
                <ArrowUpRightIcon className="size-3" />
              </Link>
            ) : (
              <span className="text-muted-foreground text-xs">
                {row.original.purpose === 'wallet_fund' ? 'Wallet top-up' : '—'}
              </span>
            ),
        }),
        col.accessor('created_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Created" />,
          cell: ({ getValue }) => <RelativeTime value={getValue()} />,
          meta: { sortDescFirst: true },
        }),
        col.accessor('settled_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Settled" />,
          cell: ({ getValue }) =>
            getValue() ? (
              <RelativeTime value={getValue()} />
            ) : (
              <span className="text-muted-foreground text-xs">—</span>
            ),
          meta: { sortDescFirst: true },
        }),
      ]),
    [],
  );

  const fetchAllRows = React.useCallback(async () => {
    const result = await exportPayments({ q: params.q, facets: params.facets });
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }, [params.q, params.facets]);

  return (
    <DataTable
      columns={columns}
      data={rows}
      total={total}
      page={page}
      size={size}
      sort={sort}
      dir={dir}
      caption="Payments"
      getRowId={(row) => row.id ?? ''}
      defaultColumnVisibility={{ settled_at: false }}
      rowActionsLabel={(row) => `Actions for payment ${row.external_ref ?? ''}`}
      rowActions={(row) =>
        row.order_id ? (
          <DropdownMenuItem asChild>
            <Link href={`/orders/${row.order_id}` as Route}>
              <ReceiptTextIcon />
              View order
            </Link>
          </DropdownMenuItem>
        ) : null
      }
      renderRowDetail={(row, close) => <PaymentSheet row={row} close={close} />}
    >
      <DataTableToolbar
        searchPlaceholder="Search reference, customer, order…"
        actions={
          <CsvExportButton
            getRows={fetchAllRows}
            columns={PAYMENT_CSV_COLUMNS}
            filename="payments"
            label="Export CSV"
          />
        }
      >
        <DataTableFacetedFilter
          paramKey="status"
          title="Status"
          options={statusOptions('payment')}
        />
        <DataTableFacetedFilter paramKey="provider" title="Provider" options={PROVIDER_OPTIONS} />
        {currencyOptions.length > 1 && (
          <DataTableFacetedFilter paramKey="currency" title="Currency" options={currencyOptions} />
        )}
        <DateRangePicker title="Created" />
      </DataTableToolbar>
    </DataTable>
  );
}
