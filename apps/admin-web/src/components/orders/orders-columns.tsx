'use client';

/**
 * The column set both order lists use. `/orders` and `/orders-all` show the same row —
 * they differ only in which orders they load — so there is one definition, not two.
 */

import type { Route } from 'next';
import Link from 'next/link';
import { DataTableColumnHeader, createAdminColumnHelper } from '@/components/admin/data-table';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { OrderIssueBadge } from './order-issue-badge';
import type { OrderRow } from './types';

const col = createAdminColumnHelper<OrderRow>();

/**
 * Hide a column below a breakpoint. A phone gets ref, customer and status; everything else
 * appears as the screen allows, and the row's Sheet carries the whole order either way.
 */
const AT_WIDTH = {
  // Written out in full: Tailwind only generates classes it can find literally in the source.
  sm: 'hidden sm:table-cell',
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
} as const;

function atWidth(bp: keyof typeof AT_WIDTH) {
  return { className: AT_WIDTH[bp], headerClassName: AT_WIDTH[bp] };
}

/** Past this point an order without a runner is a problem, not a stage. */
const RUNNER_EXPECTED = new Set([
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
  'picked_up',
  'en_route',
  'failed_no_runner',
]);

export const orderColumns = col.columns([
  col.accessor('ref', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Ref" />,
    enableHiding: false,
    cell: ({ row }) => (
      <Link
        href={`/orders/${row.original.id}` as Route}
        onClick={(e) => e.stopPropagation()}
        className="text-primary font-mono text-xs hover:underline"
      >
        #{row.original.ref}
      </Link>
    ),
    meta: { label: 'Ref' },
  }),
  col.accessor('customer_name', {
    id: 'customer_name',
    header: 'Customer',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip
        name={row.original.customer_name}
        phone={row.original.customer_phone}
        size="sm"
        href={
          row.original.customer_id ? (`/customers?q=${row.original.customer_id}` as Route) : null
        }
      />
    ),
    // Capped on a phone so ref + customer + status fit without a sideways swipe.
    meta: { label: 'Customer', className: 'max-w-[8.5rem] sm:max-w-none' },
  }),
  col.accessor('vendor_name', {
    id: 'vendor_name',
    header: 'Vendor',
    enableSorting: false,
    cell: ({ row }) =>
      row.original.vendor_id ? (
        <Link
          href={`/vendors/${row.original.vendor_id}` as Route}
          onClick={(e) => e.stopPropagation()}
          className="text-sm hover:underline"
        >
          {row.original.vendor_name ?? 'Vendor'}
        </Link>
      ) : (
        <span className="text-muted-foreground text-xs">No vendor</span>
      ),
    meta: { label: 'Vendor', ...atWidth('lg') },
  }),
  col.accessor('runner_name', {
    id: 'runner_name',
    header: 'Runner',
    enableSorting: false,
    cell: ({ row }) => {
      if (row.original.runner_id) {
        return (
          <Link
            href={`/runners/${row.original.runner_id}` as Route}
            onClick={(e) => e.stopPropagation()}
            className="text-sm hover:underline"
          >
            {row.original.runner_name ?? 'Runner'}
          </Link>
        );
      }
      return RUNNER_EXPECTED.has(row.original.status ?? '') ? (
        <StatusBadge tone="warning">Unassigned</StatusBadge>
      ) : (
        <span className="text-muted-foreground text-xs">—</span>
      );
    },
    meta: { label: 'Runner', ...atWidth('md') },
  }),
  col.accessor('status', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
    cell: ({ getValue }) => <StatusBadge kind="order" value={getValue()} dot />,
    meta: { label: 'Status' },
  }),
  col.accessor('type', {
    id: 'type',
    header: 'Type',
    enableSorting: false,
    cell: ({ getValue }) => <StatusBadge kind="orderType" value={getValue()} />,
    meta: { label: 'Type' },
  }),
  col.accessor('village_name', {
    id: 'village_name',
    header: 'Village',
    enableSorting: false,
    cell: ({ getValue }) => (
      <span className="text-muted-foreground text-xs">{getValue() ?? '—'}</span>
    ),
    meta: { label: 'Village' },
  }),
  col.accessor('total_kobo', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
    cell: ({ row }) => (
      <span className="flex flex-col items-end">
        <Money kobo={row.original.total_kobo} />
        {(row.original.refunded_kobo ?? 0) > 0 && (
          <span className="text-muted-foreground text-[11px]">
            −<Money kobo={row.original.refunded_kobo} /> refunded
          </span>
        )}
      </span>
    ),
    meta: { align: 'right', sortDescFirst: true, label: 'Total', ...atWidth('sm') },
  }),
  col.accessor('placed_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Placed" />,
    cell: ({ getValue }) => <RelativeTime value={getValue()} className="text-xs" />,
    meta: { sortDescFirst: true, label: 'Placed', ...atWidth('md') },
  }),
  col.accessor('issue', {
    id: 'issue',
    header: 'Issue',
    enableSorting: false,
    cell: ({ getValue }) => <OrderIssueBadge issue={getValue()} />,
    meta: { label: 'Issue', ...atWidth('sm') },
  }),
]);

/**
 * Columns hidden until someone turns them on in "View". Ten columns do not fit a laptop
 * beside the sidebar, so each list starts with the ones its own job needs: the live list
 * keeps the issue flag, the historical list keeps the order type.
 */
export const LIVE_HIDDEN_COLUMNS = { village_name: false, type: false } as const;
export const ALL_HIDDEN_COLUMNS = { village_name: false, issue: false } as const;
