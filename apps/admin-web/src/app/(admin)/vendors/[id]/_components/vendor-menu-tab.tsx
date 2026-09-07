'use client';

import * as React from 'react';
import Image from 'next/image';
import {
  BoxIcon,
  EllipsisIcon,
  PencilLineIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UtensilsIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { MenuAvailabilitySwitch } from '@/components/commerce/menu-availability-switch';
import { deleteMenuItem } from '@/components/commerce/menu-item-actions';
import { MenuItemDialog } from '@/components/commerce/menu-item-dialog';
import { sectionLabel, type MenuItemKind, type MenuItemRow } from '@/components/commerce/types';

export function VendorMenuTab({
  vendorId,
  vendorName,
  items,
}: {
  vendorId: string;
  vendorName: string;
  items: MenuItemRow[];
}) {
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<MenuItemRow | null>(null);
  const [deleting, setDeleting] = React.useState<MenuItemRow | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setAdding(true)}>
          <PlusIcon />
          Add item
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={UtensilsIcon}
          title="No items yet"
          description="Add the first menu or stock item for this vendor."
          action={
            <Button size="sm" onClick={() => setAdding(true)}>
              Add item
            </Button>
          }
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Item</TableHead>
                <TableHead className="bg-muted/40">Section</TableHead>
                <TableHead className="bg-muted/40 text-right">Price</TableHead>
                <TableHead className="bg-muted/40 text-right">Stock</TableHead>
                <TableHead className="bg-muted/40">Available</TableHead>
                <TableHead className="bg-muted/40 w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={`${item.kind}:${item.id}`}>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-2">
                      {item.image_url ? (
                        <Image
                          src={item.image_url}
                          alt=""
                          width={32}
                          height={32}
                          className="size-8 shrink-0 rounded-md object-cover"
                          unoptimized
                        />
                      ) : (
                        <div className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
                          {item.kind === 'inventory' ? (
                            <BoxIcon className="size-4" />
                          ) : (
                            <UtensilsIcon className="size-4" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-medium">{item.name}</div>
                        {item.is_low_stock && (
                          <div className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                            <TriangleAlertIcon className="size-3" /> Low stock
                          </div>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {sectionLabel(item.kind as MenuItemKind, item.section)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={item.price_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {item.kind === 'inventory' ? (item.stock_qty ?? 0) : '—'}
                  </TableCell>
                  <TableCell>
                    <MenuAvailabilitySwitch
                      kind={item.kind as MenuItemKind}
                      id={item.id ?? ''}
                      name={item.name ?? 'item'}
                      available={item.is_available ?? false}
                      vendorId={vendorId}
                    />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Actions for ${item.name}`}
                        >
                          <EllipsisIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(item)}>
                          <PencilLineIcon />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(item)}>
                          <Trash2Icon />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <MenuItemDialog
        vendorId={vendorId}
        vendorName={vendorName}
        open={adding}
        onOpenChange={setAdding}
      />
      <MenuItemDialog
        key={editing ? `${editing.kind}:${editing.id}` : 'none'}
        item={editing}
        vendorId={vendorId}
        vendorName={vendorName}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        variant="destructive"
        title={deleting ? `Delete "${deleting.name}"?` : 'Delete item?'}
        description="Removed from this vendor's menu immediately. This cannot be undone."
        confirmLabel="Delete item"
        onConfirm={() =>
          deleteMenuItem({
            kind: (deleting?.kind ?? 'menu') as MenuItemKind,
            id: deleting?.id ?? '',
            vendorId,
          })
        }
        successToast={{ title: 'Item deleted' }}
      />
    </div>
  );
}
