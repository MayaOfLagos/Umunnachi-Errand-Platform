/**
 * TanStack Table v9 feature set shared by every admin table. The DataTable runs in
 * manual mode — the server pages, sorts and filters; the table only renders.
 *
 *   const col = createAdminColumnHelper<OrderRow>();
 *   export const columns = col.columns([
 *     col.accessor('ref', { header: 'Ref', cell: ({ getValue }) => <span className="font-mono">{getValue()}</span> }),
 *     col.accessor('placed_at', { id: 'placed_at', header: ({ column }) => <DataTableColumnHeader column={column} title="Placed" />, meta: { align: 'right' } }),
 *     col.display({ id: 'actions', enableHiding: false, cell: ({ row }) => <OrderRowActions order={row.original} /> }),
 *   ]);
 *
 * A column's `id` (or `accessorKey`) is what lands in `?sort=`; keep it equal to the
 * column name the server accepts.
 */
import {
  columnVisibilityFeature,
  createColumnHelper,
  metaHelper,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table';

export interface AdminColumnMeta {
  /** Label in the "View" column toggle when the header is not a plain string. */
  label?: string;
  /** Classes for every body cell of the column. */
  className?: string;
  /** Classes for the header cell. */
  headerClassName?: string;
  /** Text alignment for header + cells. Numbers and money go right. */
  align?: 'left' | 'center' | 'right';
  /** First click sorts descending (dates, amounts). Default ascending. */
  sortDescFirst?: boolean;
}

export const adminTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  columnVisibilityFeature,
  columnMeta: metaHelper<AdminColumnMeta>(),
});

export type AdminTableFeatures = typeof adminTableFeatures;

export type AdminColumnDef<TData extends RowData, TValue = unknown> = ColumnDef<
  AdminTableFeatures,
  TData,
  TValue
>;

export function createAdminColumnHelper<TData extends RowData>() {
  return createColumnHelper<AdminTableFeatures, TData>();
}

export function columnMeta(column: { columnDef: { meta?: AdminColumnMeta } }): AdminColumnMeta {
  return column.columnDef.meta ?? {};
}

export const ALIGN_CLASS: Record<NonNullable<AdminColumnMeta['align']>, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};
