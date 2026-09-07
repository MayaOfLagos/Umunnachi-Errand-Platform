'use client';

import * as React from 'react';
import {
  BookOpenIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CoffeeIcon,
  FuelIcon,
  GiftIcon,
  PackageCheckIcon,
  PackageIcon,
  PencilLineIcon,
  PillIcon,
  ShirtIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  Trash2Icon,
  UtensilsIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { EmptyState } from '@/components/admin/empty-state';
import { StatusBadge } from '@/components/admin/status-badge';
import { VENDOR_CATEGORY_LABELS, type CategoryRow } from '@/components/commerce/types';
import { formatNumber } from '@/lib/format';
import { deleteCategory, reorderCategories, setCategoryEnabled } from '../_lib/actions';
import { CategoryDialog } from './category-dialog';

const ICON_COMPONENTS: Record<string, LucideIcon> = {
  utensils: UtensilsIcon,
  'shopping-basket': ShoppingBasketIcon,
  pill: PillIcon,
  package: PackageIcon,
  fuel: FuelIcon,
  'package-check': PackageCheckIcon,
  'shopping-cart': ShoppingCartIcon,
  coffee: CoffeeIcon,
  shirt: ShirtIcon,
  wrench: WrenchIcon,
  gift: GiftIcon,
  'book-open': BookOpenIcon,
};

function CategoryIcon({ name }: { name: string | null }) {
  const Icon = (name && ICON_COMPONENTS[name]) || PackageIcon;
  return (
    <div className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
      <Icon className="size-4" />
    </div>
  );
}

export function CategoriesTable({ rows: initialRows }: { rows: CategoryRow[] }) {
  const [rows, setRows] = React.useState(initialRows);
  const [editing, setEditing] = React.useState<CategoryRow | null | undefined>(undefined);
  const [deleting, setDeleting] = React.useState<CategoryRow | null>(null);
  const [, startReorder] = React.useTransition();

  React.useEffect(() => setRows(initialRows), [initialRows]);

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    const tmp = next[index]!;
    next[index] = next[target]!;
    next[target] = tmp;
    setRows(next);
    startReorder(async () => {
      const ids = next.map((r) => r.id ?? '').filter(Boolean);
      const result = await reorderCategories({ ids });
      if (!result.ok) {
        setRows(initialRows);
        toast.add({ title: "Couldn't reorder", description: result.error, type: 'error' });
      }
    });
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={PackageIcon}
        title="No categories yet"
        description="Create the first category customers see in the home screen rail."
      />
    );
  }

  return (
    <>
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="bg-muted/40">Category</TableHead>
              <TableHead className="bg-muted/40">Slug</TableHead>
              <TableHead className="bg-muted/40">Vendor category</TableHead>
              <TableHead className="bg-muted/40 text-right">Vendors</TableHead>
              <TableHead className="bg-muted/40">Enabled</TableHead>
              <TableHead className="bg-muted/40 text-right">Order</TableHead>
              <TableHead className="bg-muted/40 w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={row.id}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <CategoryIcon name={row.icon} />
                    <div className="min-w-0">
                      <div className="font-medium">{row.name}</div>
                      {row.description && (
                        <div className="text-muted-foreground truncate text-xs">
                          {row.description}
                        </div>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs">
                  {row.slug}
                </TableCell>
                <TableCell>
                  {row.vendor_category ? (
                    <StatusBadge tone="outline">
                      {VENDOR_CATEGORY_LABELS[row.vendor_category]}
                    </StatusBadge>
                  ) : (
                    <span className="text-muted-foreground text-xs">Not mapped</span>
                  )}
                </TableCell>
                <TableCell className="text-right font-mono text-xs tabular-nums">
                  {formatNumber(row.vendors_count)}
                </TableCell>
                <TableCell>
                  <CategoryEnabledSwitch row={row} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === 0}
                      aria-label={`Move ${row.name} up`}
                      onClick={() => move(index, -1)}
                    >
                      <ChevronUpIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === rows.length - 1}
                      aria-label={`Move ${row.name} down`}
                      onClick={() => move(index, 1)}
                    >
                      <ChevronDownIcon />
                    </Button>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Edit ${row.name}`}
                      onClick={() => setEditing(row)}
                    >
                      <PencilLineIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={(row.vendors_count ?? 0) > 0}
                      aria-label={
                        (row.vendors_count ?? 0) > 0
                          ? `${row.name} is mapped to ${row.vendors_count} vendors — reassign them first`
                          : `Delete ${row.name}`
                      }
                      title={
                        (row.vendors_count ?? 0) > 0
                          ? `Mapped to ${row.vendors_count} vendor${row.vendors_count === 1 ? '' : 's'} — reassign them first`
                          : undefined
                      }
                      onClick={() => setDeleting(row)}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <CategoryDialog
        key={editing?.id ?? 'none'}
        category={editing}
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        variant="destructive"
        title={deleting ? `Delete "${deleting.name}"?` : 'Delete category?'}
        description="Removed from the customer app’s category rail. This cannot be undone."
        confirmLabel="Delete category"
        onConfirm={() => deleteCategory({ id: deleting?.id ?? '' })}
        successToast={{ title: 'Category deleted' }}
      />
    </>
  );
}

function CategoryEnabledSwitch({ row }: { row: CategoryRow }) {
  const [pending, startTransition] = React.useTransition();
  const [checked, setChecked] = React.useState(row.is_enabled ?? false);

  React.useEffect(() => setChecked(row.is_enabled ?? false), [row.is_enabled]);

  const onCheckedChange = (next: boolean) => {
    setChecked(next);
    startTransition(async () => {
      const result = await setCategoryEnabled({ id: row.id ?? '', is_enabled: next });
      if (!result.ok) {
        setChecked(!next);
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: next ? 'Category enabled' : 'Category disabled',
        description: row.name ?? undefined,
        type: 'success',
      });
    });
  };

  return (
    <Switch
      checked={checked}
      disabled={pending}
      onCheckedChange={onCheckedChange}
      aria-label={checked ? `Disable ${row.name}` : `Enable ${row.name}`}
    />
  );
}
