'use client';

import * as React from 'react';
import {
  functionalUpdate,
  useTable,
  type PaginationState,
  type ReactTable,
  type RowData,
  type SortingState,
  type Updater,
  type ColumnVisibilityState,
} from '@tanstack/react-table';
import { SearchXIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/ahia/states';
import { Surface } from '@/components/ahia/surface';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { humanize } from '@/lib/status';
import { hasActiveFilters, pageCount, type SortDir } from '@/lib/table-search-params';
import { cn } from '@/lib/utils';
import { DataTableContext, type DataTableContextValue } from './context';
import { DataTablePagination } from './data-table-pagination';
import { DataTableRowActions } from './data-table-row-actions';
import {
  ALIGN_CLASS,
  ahiaTableFeatures,
  columnMeta,
  createAhiaColumnHelper,
  type AhiaColumnDef,
  type AhiaTableFeatures,
} from './features';

export interface DataTableProps<TData extends RowData> {
  columns: ReadonlyArray<AhiaColumnDef<TData>>;
  /** The current page of rows, already paged/sorted/filtered by the server. */
  data: TData[];
  /** Total matching rows (from `{ count: 'exact' }`). */
  total: number;
  /** Current URL state, parsed on the server with `parseTableSearchParams`. */
  page: number;
  size: number;
  sort?: string | null;
  dir?: SortDir;
  /** Render skeleton rows instead of `data`. */
  isLoading?: boolean;
  /** Shown when `data` is empty. Default explains the filters or the absence of rows. */
  emptyState?: React.ReactNode;
  /** Stable row key. Defaults to `row.id` when present, else the index. */
  getRowId?: (row: TData, index: number) => string;
  /** Makes rows clickable (keyboard too). Row actions stop propagation themselves. */
  onRowClick?: (row: TData) => void;
  rowClassName?: (row: TData) => string | undefined;
  /** Appends the `⋯` menu column; return the row's `DropdownMenuItem`s. */
  rowActions?: (row: TData) => React.ReactNode;
  /** Accessible name for the `⋯` trigger: `(o) => \`Actions for order ${o.ref}\``. */
  rowActionsLabel?: (row: TData) => string;
  /** Row click (and Enter/Space) opens a detail slot — render a Sheet/ResponsiveDialog here. */
  renderRowDetail?: (row: TData, close: () => void) => React.ReactNode;
  /** Columns hidden until toggled in "View": `{ village_name: false }`. */
  defaultColumnVisibility?: ColumnVisibilityState;
  /** Toolbar slot — `<DataTableToolbar>` with facets. Rendered above the table. */
  children?: React.ReactNode;
  hidePagination?: boolean;
  /** Below 480px rows stack into label/value pairs (default true). Turn off for 2-column tables. */
  stack?: boolean;
  /** Visually hidden caption for screen readers, e.g. "Orders". */
  caption?: string;
  className?: string;
}

const EMPTY: never[] = [];

function defaultRowId<TData extends RowData>(row: TData, index: number): string {
  const id = (row as { id?: unknown }).id;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : String(index);
}

/**
 * Server-driven table on TanStack Table v9 (manual sorting + pagination, URL state), on a
 * surface: `surface-2` header with eyebrow labels, hairline rows, no border on the last
 * row, stacked rows on narrow phones.
 *
 *   <DataTable columns={columns} data={rows} total={total} page={params.page} size={params.size} sort={params.sort} dir={params.dir}>
 *     <DataTableToolbar searchPlaceholder="Search orders…">
 *       <DataTableFacetedFilter paramKey="status" title="Status" options={statusOptions('order')} />
 *     </DataTableToolbar>
 *   </DataTable>
 */
export function DataTable<TData extends RowData>({
  columns,
  data,
  total,
  page,
  size,
  sort = null,
  dir = 'desc',
  isLoading = false,
  emptyState,
  getRowId = defaultRowId,
  onRowClick,
  rowClassName,
  rowActions,
  rowActionsLabel,
  renderRowDetail,
  defaultColumnVisibility,
  children,
  hidePagination = false,
  stack = true,
  caption,
  className,
}: DataTableProps<TData>) {
  const { params, setParams, clearFilters, isPending } = useTableSearchParams();
  const [detailRow, setDetailRow] = React.useState<TData | null>(null);
  const closeDetail = React.useCallback(() => setDetailRow(null), []);

  // Read the callbacks through refs so an inline `rowActions={(o) => …}` (new identity every
  // render) does not rebuild the column set — TanStack re-derives columns on identity change.
  const rowActionsRef = React.useRef(rowActions);
  rowActionsRef.current = rowActions;
  const rowActionsLabelRef = React.useRef(rowActionsLabel);
  rowActionsLabelRef.current = rowActionsLabel;
  const hasRowActions = Boolean(rowActions);

  const allColumns = React.useMemo<ReadonlyArray<AhiaColumnDef<TData>>>(() => {
    if (!hasRowActions) return columns;
    const col = createAhiaColumnHelper<TData>();
    return [
      ...columns,
      col.display({
        id: '__actions',
        enableHiding: false,
        cell: ({ row }) => (
          <DataTableRowActions label={rowActionsLabelRef.current?.(row.original) ?? 'Row actions'}>
            {rowActionsRef.current?.(row.original)}
          </DataTableRowActions>
        ),
        meta: { className: 'w-10 pr-3', headerClassName: 'w-10', label: '' },
      }),
    ];
  }, [columns, hasRowActions]);

  const sorting = React.useMemo<SortingState>(
    () => (sort ? [{ id: sort, desc: dir === 'desc' }] : []),
    [sort, dir],
  );
  const pagination = React.useMemo<PaginationState>(
    () => ({ pageIndex: Math.max(0, page - 1), pageSize: size }),
    [page, size],
  );
  const [columnVisibility, setColumnVisibility] = React.useState<ColumnVisibilityState>(
    () => defaultColumnVisibility ?? {},
  );

  const onSortingChange = React.useCallback(
    (updater: Updater<SortingState>) => {
      const next = functionalUpdate(updater, sorting);
      const first = next[0];
      setParams({ sort: first?.id ?? null, dir: first ? (first.desc ? 'desc' : 'asc') : null });
    },
    [setParams, sorting],
  );

  const onPaginationChange = React.useCallback(
    (updater: Updater<PaginationState>) => {
      const next = functionalUpdate(updater, pagination);
      setParams({ page: next.pageIndex + 1, size: next.pageSize });
    },
    [setParams, pagination],
  );

  const table = useTable<AhiaTableFeatures, TData>({
    features: ahiaTableFeatures,
    columns: allColumns,
    data: isLoading ? (EMPTY as TData[]) : data,
    getRowId,
    manualSorting: true,
    manualPagination: true,
    rowCount: total,
    enableMultiSort: false,
    enableSortingRemoval: false,
    state: { sorting, pagination, columnVisibility },
    onSortingChange,
    onPaginationChange,
    onColumnVisibilityChange: setColumnVisibility,
  });

  const contextValue = React.useMemo<DataTableContextValue>(
    () => ({
      table: table as unknown as ReactTable<AhiaTableFeatures, RowData>,
      total,
      page,
      size,
      isLoading,
      isPending,
    }),
    [table, total, page, size, isLoading, isPending],
  );

  const rows = table.getRowModel().rows;
  const visibleColumnCount = table.getVisibleLeafColumns().length;
  const busy = isPending || isLoading;
  const filtered = hasActiveFilters(params);
  const lastPage = pageCount(total, size);
  const outOfRange = total > 0 && page > lastPage;

  const labelFor = (column: {
    id: string;
    columnDef: { header?: unknown; meta?: { label?: string } };
  }) => {
    const meta = columnMeta(column);
    if (meta.label !== undefined) return meta.label;
    const header = column.columnDef.header;
    return typeof header === 'string' ? header : humanize(column.id);
  };

  return (
    <DataTableContext.Provider value={contextValue}>
      <div data-slot="data-table" className={cn('flex flex-col gap-3', className)}>
        {children}

        <Surface
          padded={false}
          data-stack={stack ? 'true' : undefined}
          className="overflow-hidden"
          aria-busy={busy || undefined}
        >
          {isPending && (
            <div
              aria-hidden
              className="bg-accent/70 absolute inset-x-0 top-0 z-10 h-0.5 animate-pulse"
            />
          )}
          <Table>
            {caption && <caption className="sr-only">{caption}</caption>}
            <TableHeader className="[&_tr]:border-0">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="bg-surface-2 hover:bg-surface-2">
                  {headerGroup.headers.map((header) => {
                    const meta = columnMeta(header.column);
                    const sorted = header.column.getCanSort() ? header.column.getIsSorted() : null;
                    return (
                      <TableHead
                        key={header.id}
                        colSpan={header.colSpan}
                        aria-sort={
                          sorted === null
                            ? undefined
                            : sorted === 'asc'
                              ? 'ascending'
                              : sorted === 'desc'
                                ? 'descending'
                                : 'none'
                        }
                        className={cn(
                          'text-eyebrow h-10 px-4 first:pl-5 last:pr-5',
                          meta.align && ALIGN_CLASS[meta.align],
                          meta.headerClassName,
                        )}
                      >
                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>

            <TableBody className={cn(busy && 'opacity-60 transition-opacity')}>
              {isLoading ? (
                <SkeletonRows rows={Math.min(size, 10)} columns={visibleColumnCount} />
              ) : rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={visibleColumnCount}
                    data-label=""
                    className="whitespace-normal p-4"
                  >
                    {outOfRange ? (
                      <EmptyState
                        variant="inline"
                        icon={<SearchXIcon />}
                        title="Nothing on this page"
                        description={`Only ${lastPage} ${lastPage === 1 ? 'page matches' : 'pages match'} — this link points past the end.`}
                        action={
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setParams({ page: lastPage })}
                          >
                            Go to page {lastPage}
                          </Button>
                        }
                      />
                    ) : (
                      (emptyState ?? (
                        <EmptyState
                          variant="inline"
                          icon={filtered ? <SearchXIcon /> : undefined}
                          title={filtered ? 'No matches' : 'Nothing here yet'}
                          description={
                            filtered
                              ? 'Nothing matches your search and filters.'
                              : 'Rows appear here as soon as there is something to show.'
                          }
                          action={
                            filtered ? (
                              <Button variant="outline" size="sm" onClick={clearFilters}>
                                Clear filters
                              </Button>
                            ) : undefined
                          }
                        />
                      ))
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => {
                  const clickable = Boolean(onRowClick || renderRowDetail);
                  const activate = () => {
                    onRowClick?.(row.original);
                    if (renderRowDetail) setDetailRow(row.original);
                  };
                  return (
                    <TableRow
                      key={row.id}
                      data-row-id={row.id}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={clickable ? activate : undefined}
                      onKeyDown={
                        clickable
                          ? (e) => {
                              if (e.target !== e.currentTarget) return;
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                activate();
                              }
                            }
                          : undefined
                      }
                      className={cn(
                        'border-hairline hover:bg-accent-soft/40',
                        clickable && 'focus-visible:bg-accent-soft/60 cursor-pointer outline-none',
                        rowClassName?.(row.original),
                      )}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const meta = columnMeta(cell.column);
                        return (
                          <TableCell
                            key={cell.id}
                            data-label={labelFor(cell.column)}
                            className={cn(
                              'px-4 py-3 first:pl-5 last:pr-5',
                              meta.align && ALIGN_CLASS[meta.align],
                              meta.className,
                            )}
                          >
                            <table.FlexRender cell={cell} />
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </Surface>

        {!hidePagination && <DataTablePagination />}

        {renderRowDetail && detailRow !== null && renderRowDetail(detailRow, closeDetail)}
      </div>
    </DataTableContext.Provider>
  );
}

function SkeletonRows({ rows, columns }: { rows: number; columns: number }) {
  const widths = ['w-3/5', 'w-2/5', 'w-4/5', 'w-1/2', 'w-1/3'];
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <TableRow key={r} className="border-hairline hover:bg-transparent">
          {Array.from({ length: Math.max(1, columns) }, (_, c) => (
            <TableCell key={c} data-label="" className="px-4 py-3 first:pl-5 last:pr-5">
              <Skeleton className={cn('h-4', widths[(r + c) % widths.length])} />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}
