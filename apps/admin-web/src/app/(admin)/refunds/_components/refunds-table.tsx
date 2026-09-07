'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, RotateCcwIcon } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { CsvExportButton } from '@/components/admin/csv-export-button';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
  type FacetOption,
} from '@/components/admin/data-table';
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { exportRefunds } from '../_lib/actions';
import { REFUND_CSV_COLUMNS } from '../_lib/csv';
import type { RefundRow } from '../_lib/queries';

const SOURCE_OPTIONS: FacetOption[] = [
  { value: 'admin', label: 'Issued by an admin' },
  { value: 'system', label: 'Automatic' },
];

const col = createAdminColumnHelper<RefundRow>();

export interface RefundsTableProps {
  rows: RefundRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
}

export function RefundsTable({ rows, total, page, size, sort, dir }: RefundsTableProps) {
  const { params } = useTableSearchParams();

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor('order_ref', {
          id: 'order_ref',
          header: 'Order',
          enableSorting: false,
          enableHiding: false,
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
              <span className="text-muted-foreground text-xs">No order</span>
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
        col.accessor('amount_kobo', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Refunded" />,
          cell: ({ row }) => (
            <span className="flex flex-col items-end">
              <Money kobo={row.original.amount_kobo} mono />
              {row.original.order_total_kobo != null && (
                <span className="text-muted-foreground text-[10px]">
                  of ₦
                  {Math.round((row.original.order_total_kobo ?? 0) / 100).toLocaleString('en-NG')}
                </span>
              )}
            </span>
          ),
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('reason', {
          id: 'reason',
          header: 'Reason',
          enableSorting: false,
          cell: ({ getValue }) => (
            <span className="block max-w-[32ch] truncate text-sm" title={getValue() ?? undefined}>
              {getValue() ?? '—'}
            </span>
          ),
        }),
        col.accessor('status', {
          id: 'status',
          header: 'Status',
          enableSorting: false,
          cell: ({ getValue }) => <StatusBadge kind="transaction" value={getValue()} />,
        }),
        col.accessor('created_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="When" />,
          cell: ({ getValue }) => <RelativeTime value={getValue()} />,
          meta: { sortDescFirst: true },
        }),
        col.accessor('issued_by_name', {
          id: 'issued_by_name',
          header: 'Issued by',
          enableSorting: false,
          cell: ({ getValue }) =>
            getValue() ? (
              <span className="text-sm">{getValue()}</span>
            ) : (
              <span className="text-muted-foreground text-xs">System</span>
            ),
        }),
      ]),
    [],
  );

  const fetchAllRows = React.useCallback(async () => {
    const result = await exportRefunds({ q: params.q, facets: params.facets });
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
      caption="Refunds"
      getRowId={(row) => row.id ?? ''}
      emptyState={
        <EmptyState
          icon={RotateCcwIcon}
          title="No refunds match this view"
          description="Refunds appear here whether an admin issued them from this page or a cancellation produced them automatically."
        />
      }
      rowActionsLabel={(row) => `Actions for the refund on order ${row.order_ref ?? ''}`}
      rowActions={(row) => (
        <>
          {row.order_id && (
            <DropdownMenuItem asChild>
              <Link href={`/orders/${row.order_id}` as Route}>View order</Link>
            </DropdownMenuItem>
          )}
          {row.intent_id && (
            <DropdownMenuItem asChild>
              <Link
                href={`/payments?q=${encodeURIComponent(row.intent_external_ref ?? '')}` as Route}
              >
                View original payment
              </Link>
            </DropdownMenuItem>
          )}
        </>
      )}
    >
      <DataTableToolbar
        searchPlaceholder="Search order, customer, reason…"
        actions={
          <CsvExportButton getRows={fetchAllRows} columns={REFUND_CSV_COLUMNS} filename="refunds" />
        }
      >
        <DataTableFacetedFilter
          paramKey="status"
          title="Status"
          options={statusOptions('transaction')}
        />
        <DataTableFacetedFilter paramKey="source" title="Source" options={SOURCE_OPTIONS} single />
        <DateRangePicker title="Issued" />
      </DataTableToolbar>
    </DataTable>
  );
}
