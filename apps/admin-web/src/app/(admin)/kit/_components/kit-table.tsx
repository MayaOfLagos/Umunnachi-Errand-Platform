'use client';

import * as React from 'react';
import type { Route } from 'next';
import { EyeIcon, MessageSquarePlusIcon, XCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { CopyButton } from '@/components/admin/copy-button';
import { CsvExportButton } from '@/components/admin/csv-export-button';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { JsonViewer } from '@/components/admin/json-viewer';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import type { CsvColumn } from '@/lib/csv';
import { formatNaira, formatRelativeTime } from '@/lib/format';
import { statusMeta, statusOptions } from '@/lib/status';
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
      <UserChip name={row.original.customer_name} secondary={row.original.village_name} size="sm" />
    ),
    meta: { label: 'Customer' },
  }),
  col.accessor('vendor_name', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Vendor" />,
    cell: ({ getValue }) => getValue() ?? <span className="text-muted-foreground">—</span>,
    meta: { label: 'Vendor' },
  }),
  col.accessor('total_kobo', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
    cell: ({ getValue }) => <Money kobo={getValue()} mono />,
    meta: { label: 'Total', align: 'right', sortDescFirst: true },
  }),
  col.accessor('placed_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Placed" />,
    cell: ({ getValue }) => (
      <RelativeTime value={getValue()} className="text-muted-foreground text-xs" />
    ),
    meta: { label: 'Placed', align: 'right', sortDescFirst: true },
  }),
]);

const CSV_COLUMNS: CsvColumn<DemoOrder>[] = [
  { key: 'ref', header: 'Ref' },
  { key: 'status', header: 'Status', value: (r) => statusMeta('order', r.status).label },
  { key: 'type', header: 'Type', value: (r) => statusMeta('orderType', r.type).label },
  { key: 'customer_name', header: 'Customer' },
  { key: 'village_name', header: 'Village' },
  { key: 'vendor_name', header: 'Vendor' },
  { key: 'total_kobo', header: 'Total (₦)', value: (r) => r.total_kobo / 100 },
  { key: 'placed_at', header: 'Placed' },
];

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
  // One ConfirmDialog for the whole table; row menus and the Sheet just pick the order.
  const [cancelling, setCancelling] = React.useState<DemoOrder | null>(null);

  return (
    <>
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
        rowActionsLabel={(o) => `Actions for order ${o.ref}`}
        rowActions={(o) => (
          <>
            <DropdownMenuItem
              onSelect={() =>
                toast.add({
                  title: `Open #${o.ref}`,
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
                  description: `Saved on #${o.ref}.`,
                  type: 'success',
                })
              }
            >
              <MessageSquarePlusIcon />
              Add note
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setCancelling(o)}>
              <XCircleIcon />
              Cancel order
            </DropdownMenuItem>
          </>
        )}
        renderRowDetail={(o, close) => (
          <Sheet open onOpenChange={(open) => !open && close()}>
            <SheetContent className="sm:max-w-md">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2 font-mono">
                  #{o.ref}
                  <StatusBadge kind="order" value={o.status} dot />
                </SheetTitle>
                <SheetDescription>
                  {statusMeta('orderType', o.type).label} · {o.village_name}
                </SheetDescription>
              </SheetHeader>
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
                <DetailList columns={2}>
                  <DetailItem label="Customer">
                    <UserChip
                      name={o.customer_name}
                      secondary={o.village_name}
                      href={`/customers/${o.id}` as Route}
                    />
                  </DetailItem>
                  <DetailItem label="Vendor">
                    {o.vendor_name ?? <span className="text-muted-foreground">Custom errand</span>}
                  </DetailItem>
                  <DetailItem label="Total">
                    <Money kobo={o.total_kobo} />
                  </DetailItem>
                  <DetailItem label="Placed" hint="Africa/Lagos in the tooltip">
                    <RelativeTime value={o.placed_at} />
                  </DetailItem>
                  <DetailItem label="Order ID" span>
                    <span className="inline-flex items-center gap-1">
                      <span className="font-mono text-xs">{o.id}</span>
                      <CopyButton value={o.id} label="Copy order ID" toastLabel="Order ID" />
                    </span>
                  </DetailItem>
                </DetailList>
                <JsonViewer value={o} defaultExpandedDepth={1} />
              </div>
              <SheetFooter>
                <Button
                  variant="destructive"
                  onClick={() => {
                    close();
                    setCancelling(o);
                  }}
                >
                  Cancel order
                </Button>
                <SheetClose asChild>
                  <Button variant="outline">Close</Button>
                </SheetClose>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        )}
      >
        <DataTableToolbar
          searchPlaceholder="Search ref, customer, vendor…"
          actions={<CsvExportButton rows={rows} columns={CSV_COLUMNS} filename="demo-orders" />}
        >
          <DataTableFacetedFilter
            paramKey="status"
            title="Status"
            options={statusOptions('order')}
          />
          <DataTableFacetedFilter
            paramKey="type"
            title="Type"
            options={statusOptions('orderType')}
          />
          <DataTableFacetedFilter
            paramKey="village"
            title="Village"
            options={DEMO_VILLAGES}
            single
          />
          <DateRangePicker title="Placed" />
        </DataTableToolbar>
      </DataTable>

      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => !open && setCancelling(null)}
        variant="destructive"
        title={cancelling ? `Cancel order #${cancelling.ref}?` : 'Cancel order?'}
        description={
          cancelling
            ? `${cancelling.customer_name} is refunded ${formatNaira(cancelling.total_kobo)} to their wallet and the vendor is notified. This cannot be undone.`
            : undefined
        }
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        requireReason
        onConfirm={(reason) =>
          kitPing({ label: `cancel ${cancelling?.ref ?? '?'}`, reason, outcome: 'ok' })
        }
        successToast={{
          title: 'Order cancelled',
          description: cancelling
            ? `#${cancelling.ref} refunded to wallet (demo, placed ${formatRelativeTime(cancelling.placed_at)}).`
            : undefined,
        }}
      />
    </>
  );
}
