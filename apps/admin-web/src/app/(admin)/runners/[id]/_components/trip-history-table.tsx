'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon } from 'lucide-react';
import {
  DataTable,
  DataTableColumnHeader,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import type { SortDir } from '@/lib/table-search-params';
import type { RunnerTripRow } from '../_lib/queries';

const col = createAdminColumnHelper<RunnerTripRow>();

const columns = col.columns([
  col.accessor('ref', {
    id: 'ref',
    header: 'Order',
    enableSorting: false,
    cell: ({ row }) =>
      row.original.order_id ? (
        <Link
          href={`/orders/${row.original.order_id}` as Route}
          className="text-primary inline-flex items-center gap-1 font-mono text-xs hover:underline"
        >
          #{row.original.ref}
          <ArrowUpRightIcon className="size-3" />
        </Link>
      ) : (
        <span className="font-mono text-xs">#{row.original.ref}</span>
      ),
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    cell: ({ getValue }) => <StatusBadge kind="order" value={getValue()} />,
  }),
  col.accessor('vendor_name', {
    id: 'vendor_name',
    header: 'From',
    enableSorting: false,
    cell: ({ getValue }) => (
      <span className="text-muted-foreground text-xs">{getValue() ?? '—'}</span>
    ),
  }),
  col.accessor('village_name', {
    id: 'village_name',
    header: 'Village',
    enableSorting: false,
    cell: ({ getValue }) => (
      <span className="text-muted-foreground text-xs">{getValue() ?? '—'}</span>
    ),
  }),
  col.accessor('placed_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Placed" />,
    cell: ({ getValue }) => <RelativeTime value={getValue()} />,
    meta: { sortDescFirst: true },
  }),
  col.accessor('earnings_kobo', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Earnings" />,
    cell: ({ getValue }) => <Money kobo={getValue()} />,
    meta: { align: 'right', sortDescFirst: true },
  }),
  col.accessor('rating', {
    id: 'rating',
    header: 'Rating',
    enableSorting: false,
    cell: ({ row }) =>
      row.original.rating != null ? (
        <span className="font-mono text-xs">{row.original.rating}★</span>
      ) : (
        <span className="text-muted-foreground text-xs">—</span>
      ),
  }),
]);

export interface TripHistoryTableProps {
  rows: RunnerTripRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
}

export function TripHistoryTable({ rows, total, page, size, sort, dir }: TripHistoryTableProps) {
  return (
    <DataTable
      columns={columns}
      data={rows}
      total={total}
      page={page}
      size={size}
      sort={sort}
      dir={dir}
      caption="Trip history"
      getRowId={(row) => row.order_id ?? ''}
    />
  );
}
