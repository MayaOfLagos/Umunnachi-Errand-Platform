'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { Route } from 'next';
import {
  BoxIcon,
  CircleOffIcon,
  PencilLineIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UtensilsIcon,
} from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { Button } from '@/components/ui/button';
import { MenuAvailabilitySwitch } from '@/components/commerce/menu-availability-switch';
import {
  bulkSetMenuAvailability,
  deleteMenuItem,
  setMenuItemAvailability,
} from '@/components/commerce/menu-item-actions';
import { MenuItemDialog, type MenuItemVendorOption } from '@/components/commerce/menu-item-dialog';
import { sectionLabel, type MenuItemKind, type MenuItemRow } from '@/components/commerce/types';
import type { SortDir } from '@/lib/table-search-params';

const col = createAdminColumnHelper<MenuItemRow>();

function rowKey(row: MenuItemRow): string {
  return `${row.kind}:${row.id}`;
}

export interface MenuTableProps {
  rows: MenuItemRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  vendors: MenuItemVendorOption[];
  sections: string[];
}

export function MenuTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  vendors,
  sections,
}: MenuTableProps) {
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [editing, setEditing] = React.useState<MenuItemRow | null>(null);
  const [deleting, setDeleting] = React.useState<MenuItemRow | null>(null);
  const [bulkPending, startBulkTransition] = React.useTransition();

  // The current page replaced the selectable set — drop stale keys from a previous page.
  React.useEffect(() => {
    setSelected((prev) => {
      const keys = new Set(rows.map(rowKey));
      const next = new Set([...prev].filter((k) => keys.has(k)));
      return next.size === prev.size ? prev : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(rowKey(r)));
  const someSelected = rows.some((r) => selected.has(rowKey(r)));

  const toggleAll = () => {
    setSelected((prev) => {
      if (allSelected) return new Set();
      const next = new Set(prev);
      for (const r of rows) next.add(rowKey(r));
      return next;
    });
  };

  const toggleRow = (row: MenuItemRow) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const key = rowKey(row);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const bulkSetAvailability = (available: boolean) => {
    const items = rows
      .filter((r) => selected.has(rowKey(r)))
      .map((r) => ({ kind: r.kind as MenuItemKind, id: r.id ?? '' }));
    if (items.length === 0) return;
    startBulkTransition(async () => {
      const result = await bulkSetMenuAvailability({ items, available });
      if (!result.ok) {
        toast.add({ title: "Couldn't update items", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: available ? 'Items marked available' : 'Items marked unavailable',
        description: `${result.data} item${result.data === 1 ? '' : 's'} changed`,
        type: 'success',
      });
      setSelected(new Set());
    });
  };

  const columns = React.useMemo(
    () =>
      col.columns([
        col.display({
          id: 'select',
          enableHiding: false,
          header: () => (
            <Checkbox
              checked={allSelected ? true : someSelected ? 'indeterminate' : false}
              onCheckedChange={toggleAll}
              aria-label="Select all rows on this page"
            />
          ),
          cell: ({ row }) => (
            <Checkbox
              checked={selected.has(rowKey(row.original))}
              onCheckedChange={() => toggleRow(row.original)}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${row.original.name ?? 'item'}`}
            />
          ),
          meta: { className: 'w-10' },
        }),
        col.accessor('name', {
          id: 'name',
          header: ({ column }) => <DataTableColumnHeader column={column} title="Item" />,
          cell: ({ row }) => (
            <div className="flex min-w-0 items-center gap-2">
              {row.original.image_url ? (
                <Image
                  src={row.original.image_url}
                  alt=""
                  width={32}
                  height={32}
                  className="size-8 shrink-0 rounded-md object-cover"
                  unoptimized
                />
              ) : (
                <div className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
                  {row.original.kind === 'inventory' ? (
                    <BoxIcon className="size-4" />
                  ) : (
                    <UtensilsIcon className="size-4" />
                  )}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate font-medium">{row.original.name}</div>
                {row.original.is_low_stock && (
                  <div className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                    <TriangleAlertIcon className="size-3" /> Low stock
                  </div>
                )}
              </div>
            </div>
          ),
        }),
        col.accessor('vendor_name', {
          id: 'vendor_name',
          header: ({ column }) => <DataTableColumnHeader column={column} title="Vendor" />,
          cell: ({ row }) => (
            <Link
              href={`/vendors/${row.original.vendor_id}` as Route}
              className="text-sm hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {row.original.vendor_name ?? '—'}
            </Link>
          ),
        }),
        col.accessor('section', {
          id: 'section',
          header: 'Section',
          enableSorting: false,
          cell: ({ row }) => (
            <span className="text-muted-foreground text-xs">
              {sectionLabel(row.original.kind as MenuItemKind, row.original.section)}
            </span>
          ),
        }),
        col.accessor('price_kobo', {
          id: 'price_kobo',
          header: ({ column }) => <DataTableColumnHeader column={column} title="Price" />,
          cell: ({ getValue }) => <Money kobo={getValue()} mono />,
          meta: { align: 'right' },
        }),
        col.accessor('is_available', {
          id: 'is_available',
          header: 'Available',
          enableSorting: false,
          cell: ({ row }) => (
            <MenuAvailabilitySwitch
              kind={row.original.kind as MenuItemKind}
              id={row.original.id ?? ''}
              name={row.original.name ?? 'item'}
              available={row.original.is_available ?? false}
            />
          ),
        }),
        col.accessor('stock_qty', {
          id: 'stock_qty',
          header: ({ column }) => <DataTableColumnHeader column={column} title="Stock" />,
          cell: ({ row }) =>
            row.original.kind === 'inventory' ? (
              <span className="font-mono text-xs tabular-nums">{row.original.stock_qty ?? 0}</span>
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
          meta: { align: 'right' },
        }),
        col.accessor('updated_at', {
          id: 'updated_at',
          header: ({ column }) => <DataTableColumnHeader column={column} title="Updated" />,
          cell: ({ getValue }) => (
            <RelativeTime className="text-muted-foreground text-xs" value={getValue()} />
          ),
          meta: { sortDescFirst: true },
        }),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, allSelected, someSelected, rows],
  );

  const selectedCount = selected.size;

  return (
    <>
      {selectedCount > 0 && (
        <div className="bg-muted/50 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm">
          <span className="font-medium">
            {selectedCount} item{selectedCount === 1 ? '' : 's'} selected
          </span>
          <div className="ml-auto flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={bulkPending}
              onClick={() => bulkSetAvailability(true)}
            >
              Set available
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkPending}
              onClick={() => bulkSetAvailability(false)}
            >
              Set unavailable
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        data={rows}
        total={total}
        page={page}
        size={size}
        sort={sort}
        dir={dir}
        caption="Menu items"
        getRowId={rowKey}
        rowActionsLabel={(row) => `Actions for ${row.name ?? 'item'}`}
        rowActions={(row) => (
          <>
            <DropdownMenuItem onSelect={() => setEditing(row)}>
              <PencilLineIcon />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                void (async () => {
                  const result = await setMenuItemAvailability({
                    kind: row.kind as MenuItemKind,
                    id: row.id ?? '',
                    available: !row.is_available,
                  });
                  if (!result.ok) {
                    toast.add({
                      title: "Couldn't update",
                      description: result.error,
                      type: 'error',
                    });
                    return;
                  }
                  toast.add({
                    title: row.is_available ? 'Item marked unavailable' : 'Item available',
                    description: row.name ?? undefined,
                    type: 'success',
                  });
                })();
              }}
            >
              <CircleOffIcon />
              {row.is_available ? 'Mark unavailable' : 'Mark available'}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(row)}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </>
        )}
      >
        <DataTableToolbar searchPlaceholder="Search item, vendor…">
          <DataTableFacetedFilter
            paramKey="vendor"
            title="Vendor"
            options={vendors.map((v) => ({ value: v.id, label: v.name }))}
          />
          <DataTableFacetedFilter
            paramKey="section"
            title="Section"
            options={sections.map((s) => ({ value: s, label: s }))}
          />
          <DataTableFacetedFilter
            paramKey="availability"
            title="Availability"
            single
            options={[
              { value: 'available', label: 'Available' },
              { value: 'unavailable', label: 'Unavailable' },
            ]}
          />
          <DataTableFacetedFilter
            paramKey="low_stock"
            title="Stock"
            single
            options={[{ value: 'yes', label: 'Low stock' }]}
          />
        </DataTableToolbar>
      </DataTable>

      <MenuItemDialog
        key={editing ? rowKey(editing) : 'none'}
        item={editing}
        vendorId={editing?.vendor_id ?? undefined}
        vendorName={editing?.vendor_name ?? undefined}
        vendors={vendors}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        variant="destructive"
        title={deleting ? `Delete "${deleting.name}"?` : 'Delete item?'}
        description="Removed from the vendor's menu immediately. This cannot be undone."
        confirmLabel="Delete item"
        onConfirm={() =>
          deleteMenuItem({
            kind: (deleting?.kind ?? 'menu') as MenuItemKind,
            id: deleting?.id ?? '',
          })
        }
        successToast={{ title: 'Item deleted' }}
      />
    </>
  );
}
