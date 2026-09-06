'use client';

import * as React from 'react';
import { EyeIcon, MessageSquarePlusIcon, XCircleIcon } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableRowActions,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatNaira, formatRelativeTime } from '@/lib/format';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { kitPing } from '../_lib/actions';
import { DEMO_VILLAGES, type DemoOrder } from '../_lib/demo-data';

const col = createAdminColumnHelper<DemoOrder>();

const columns = col.columns([
  col.accessor('ref', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Ref" />,
    cell: ({ getValue }) => <span className="font-mono text-xs">#{getValue()}</span>,
    enableHiding: false,
  }),
  col.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => <StatusBadge kind="order" value={getValue()} />,
    enableSorting: false,
  }),
  col.accessor('type', {
    header: 'Type',
    cell: ({ getValue }) => <StatusBadge kind="orderType" value={getValue()} />,
    enableSorting: false,
  }),
  col.accessor('customer_name', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Customer" />,
    cell: ({ row }) => (
      <div className="min-w-0">
        <div className="truncate font-medium">{row.original.customer_name}</div>
        <div className="text-muted-foreground truncate text-xs">{row.original.village_name}</div>
      </div>
    ),
  }),
  col.accessor('vendor_name', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Vendor" />,
    cell: ({ getValue }) => getValue() ?? <span className="text-muted-foreground">—</span>,
  }),
  col.accessor('total_kobo', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
    cell: ({ getValue }) => (
      <span className="font-mono tabular-nums">{formatNaira(getValue())}</span>
    ),
    meta: { align: 'right', sortDescFirst: true },
  }),
  col.accessor('placed_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Placed" />,
    cell: ({ getValue }) => (
      <span
        className="text-muted-foreground text-xs"
        title={new Date(getValue()).toLocaleString('en-NG')}
      >
        {formatRelativeTime(getValue())}
      </span>
    ),
    meta: { align: 'right', sortDescFirst: true },
  }),
  col.display({
    id: 'actions',
    enableHiding: false,
    cell: ({ row }) => <KitRowActions order={row.original} />,
    meta: { className: 'w-10 pr-2', headerClassName: 'w-10' },
  }),
]);

function KitRowActions({ order }: { order: DemoOrder }) {
  const [confirm, setConfirm] = React.useState<'cancel' | null>(null);
  return (
    <>
      <DataTableRowActions label={`Actions for order ${order.ref}`}>
        <DropdownMenuItem
          onSelect={() =>
            toast.add({
              title: `Open #${order.ref}`,
              description: 'A real page would navigate here.',
              type: 'info',
            })
          }
        >
          <EyeIcon />
          View order
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            toast.add({
              title: 'Note added',
              description: `Saved on #${order.ref}.`,
              type: 'success',
            })
          }
        >
          <MessageSquarePlusIcon />
          Add note
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => setConfirm('cancel')}>
          <XCircleIcon />
          Cancel order
        </DropdownMenuItem>
      </DataTableRowActions>

      <ConfirmDialog
        open={confirm === 'cancel'}
        onOpenChange={(open) => !open && setConfirm(null)}
        variant="destructive"
        title={`Cancel order #${order.ref}?`}
        description={`${order.customer_name} is refunded ${formatNaira(order.total_kobo)} to their wallet and the vendor is notified. This cannot be undone.`}
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        requireReason
        onConfirm={(reason) => kitPing({ label: `cancel ${order.ref}`, reason, outcome: 'ok' })}
        successToast={{
          title: 'Order cancelled',
          description: `#${order.ref} refunded to wallet (demo).`,
        }}
      />
    </>
  );
}

export function KitTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
}: {
  rows: DemoOrder[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
}) {
  return (
    <DataTable
      columns={columns}
      data={rows}
      total={total}
      page={page}
      size={size}
      sort={sort}
      dir={dir}
      caption="Demo orders"
      defaultColumnVisibility={{ type: false }}
      onRowClick={(row) =>
        toast.add({ title: `Row #${row.ref}`, description: 'onRowClick fired.', type: 'info' })
      }
    >
      <DataTableToolbar searchPlaceholder="Search ref, customer, vendor…">
        <DataTableFacetedFilter paramKey="status" title="Status" options={statusOptions('order')} />
        <DataTableFacetedFilter paramKey="type" title="Type" options={statusOptions('orderType')} />
        <DataTableFacetedFilter paramKey="village" title="Village" options={DEMO_VILLAGES} single />
      </DataTableToolbar>
    </DataTable>
  );
}
