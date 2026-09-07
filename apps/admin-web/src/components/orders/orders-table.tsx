'use client';

/**
 * The order list, in two modes:
 *
 * - `live`   — `/orders`: only orders still in flight, kept fresh by a realtime
 *              subscription on `orders` with the rows that moved briefly highlighted.
 * - `all`    — `/orders-all`: every order ever, with CSV export of the page or of
 *              everything matching the current filters.
 *
 * Both use the same columns, the same row Sheet and the same six actions.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRightIcon } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  DataTable,
  DataTableFacetedFilter,
  DataTableToolbar,
  type FacetOption,
} from '@/components/admin/data-table';
import { CsvExportButton } from '@/components/admin/csv-export-button';
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { EmptyState } from '@/components/admin/empty-state';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { statusOptions } from '@/lib/status';
import { serializeTableSearchParams, type SortDir } from '@/lib/table-search-params';
import { LiveIndicator } from './live-indicator';
import { exportAllOrders } from './order-actions';
import {
  OrderActionDialogs,
  OrderActionMenuItems,
  type OrderActionTarget,
} from './order-actions-ui';
import { ORDER_CSV_COLUMNS } from './order-csv';
import { OrderSheet } from './order-sheet';
import { ALL_HIDDEN_COLUMNS, LIVE_HIDDEN_COLUMNS, orderColumns } from './orders-columns';
import { useRealtimeRefresh } from './use-realtime-refresh';
import { ORDER_ISSUE_LABEL, type OrderRow, type RefundPolicy } from './types';

const ISSUE_OPTIONS: FacetOption[] = [
  { value: 'any', label: 'Any issue' },
  ...Object.entries(ORDER_ISSUE_LABEL).map(([value, label]) => ({ value, label })),
];

const LIVE_STATUS_OPTIONS = statusOptions('order', [
  'created',
  'vendor_pending',
  'vendor_accepted',
  'preparing',
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
  'picked_up',
  'en_route',
  'disputed',
]);

export interface OrdersTableProps {
  rows: OrderRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  villageOptions: FacetOption[];
  refundPolicy: RefundPolicy;
  mode: 'live' | 'all';
}

export function OrdersTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  villageOptions,
  refundPolicy,
  mode,
}: OrdersTableProps) {
  const router = useRouter();
  const { params } = useTableSearchParams();
  const [target, setTarget] = React.useState<OrderActionTarget | null>(null);

  const live = mode === 'live';
  const realtime = useRealtimeRefresh({
    tables: ['orders'],
    channel: 'admin-live-orders',
    enabled: live,
  });

  const currentQuery = React.useMemo(() => serializeTableSearchParams(params).toString(), [params]);

  const fetchAllMatching = React.useCallback(async () => {
    const result = await exportAllOrders({ query: currentQuery, activeOnly: live });
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }, [currentQuery, live]);

  return (
    <>
      <DataTable
        columns={orderColumns}
        data={rows}
        total={total}
        page={page}
        size={size}
        sort={sort}
        dir={dir}
        caption={live ? 'Live orders' : 'All orders'}
        getRowId={(row) => row.id ?? ''}
        defaultColumnVisibility={live ? { ...LIVE_HIDDEN_COLUMNS } : { ...ALL_HIDDEN_COLUMNS }}
        // A row that just moved gets an amber wash for a few seconds. Amber rather than a
        // theme token so it reads as "this changed" in both light and dark without being
        // mistaken for a status colour.
        rowClassName={(row) =>
          row.id && realtime.changed.has(row.id)
            ? 'bg-amber-500/10 dark:bg-amber-400/10 transition-colors duration-700'
            : 'transition-colors duration-700'
        }
        emptyState={
          live ? (
            <EmptyState
              bordered={false}
              title="Nothing in flight"
              description="Every order has been delivered, cancelled or closed. New orders appear here the moment they are placed."
              action={
                <Link
                  href={'/orders-all' as Route}
                  className="text-primary inline-flex items-center gap-1 text-sm hover:underline"
                >
                  Look at all orders
                  <ArrowUpRightIcon className="size-3.5" />
                </Link>
              }
            />
          ) : undefined
        }
        rowActionsLabel={(row) => `Actions for order ${row.ref}`}
        rowActions={(row) => (
          <OrderActionMenuItems order={row} onPick={(action) => setTarget({ order: row, action })}>
            <DropdownMenuItem asChild>
              <Link href={`/orders/${row.id}` as Route}>
                <ArrowUpRightIcon />
                Open order
              </Link>
            </DropdownMenuItem>
          </OrderActionMenuItems>
        )}
        renderRowDetail={(row, close) => (
          <OrderSheet
            order={row}
            close={close}
            onPickAction={(order, action) => setTarget({ order, action })}
          />
        )}
      >
        <DataTableToolbar
          searchPlaceholder="Search ref, customer, phone…"
          actions={
            live ? (
              <LiveIndicator status={realtime.status} lastEventAt={realtime.lastEventAt} />
            ) : (
              <>
                <CsvExportButton
                  rows={rows}
                  columns={ORDER_CSV_COLUMNS}
                  filename="orders-page"
                  label="Export page"
                  variant="ghost"
                />
                <CsvExportButton
                  getRows={fetchAllMatching}
                  columns={ORDER_CSV_COLUMNS}
                  filename="orders"
                  label="Export all matching"
                />
              </>
            )
          }
        >
          <DataTableFacetedFilter
            paramKey="status"
            title="Status"
            options={live ? LIVE_STATUS_OPTIONS : statusOptions('order')}
          />
          <DataTableFacetedFilter
            paramKey="type"
            title="Type"
            options={statusOptions('orderType')}
          />
          <DataTableFacetedFilter
            paramKey="village"
            title="Village"
            options={villageOptions}
            single
          />
          <DataTableFacetedFilter paramKey="issue" title="Issue" options={ISSUE_OPTIONS} />
          <DateRangePicker title="Placed" />
        </DataTableToolbar>
      </DataTable>

      <OrderActionDialogs
        target={target}
        onClose={() => setTarget(null)}
        refundPolicy={refundPolicy}
        onDone={() => router.refresh()}
      />
    </>
  );
}
