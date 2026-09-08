'use client';

import * as React from 'react';
import Image from 'next/image';
import {
  BoxesIcon,
  HistoryIcon,
  MinusIcon,
  PackagePlusIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { Card, CardHeader, CardTitle, Rows } from '@/components/ahia/surface';
import { Money } from '@/components/ahia/display';
import { EmptyState } from '@/components/ahia/states';
import { toast } from '@/components/ahia/toast';
import { AvailabilitySwitch } from '@/components/catalog/availability-switch';
import { InventoryItemDialog } from '@/components/catalog/inventory-item-dialog';
import { StockAdjustDialog } from '@/components/catalog/stock-adjust-dialog';
import { StockHistoryDialog } from '@/components/catalog/stock-history-dialog';
import { mediaUrl } from '@/components/catalog/media';
import { formatStock } from '@/components/catalog/units';
import type { MenuRow } from '@/components/catalog/types';
import {
  adjustStock,
  deleteInventoryItem,
  setInventoryAvailability,
} from '@/app/(vendor)/inventory/_lib/actions';

export interface InventoryBoardProps {
  vendorId: string;
  initialItems: MenuRow[];
}

const UNCATEGORISED = 'Stock';

export function InventoryBoard({ vendorId, initialItems }: InventoryBoardProps) {
  const [items, setItems] = React.useState(initialItems);
  const [addOpen, setAddOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<MenuRow | null>(null);

  React.useEffect(() => setItems(initialItems), [initialItems]);

  const patchItem = React.useCallback((id: string, patch: Partial<MenuRow>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }, []);

  const byCategory = React.useMemo(() => {
    const groups = new Map<string, MenuRow[]>();
    for (const item of items) {
      const key = item.section?.trim() || UNCATEGORISED;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return groups;
  }, [items]);

  if (items.length === 0) {
    return (
      <>
        <EmptyState
          icon={BoxesIcon}
          title="No stock items yet"
          description="Add ingredients or supplies to track how much you have on hand."
          action={<Button onClick={() => setAddOpen(true)}>Add item</Button>}
        />
        <InventoryItemDialog vendorId={vendorId} open={addOpen} onOpenChange={setAddOpen} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <Button onClick={() => setAddOpen(true)}>
          <PlusIcon aria-hidden /> Add item
        </Button>
      </div>
      <InventoryItemDialog vendorId={vendorId} open={addOpen} onOpenChange={setAddOpen} />
      {editing && (
        <InventoryItemDialog
          vendorId={vendorId}
          item={editing}
          open={Boolean(editing)}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}

      {Array.from(byCategory.entries()).map(([category, rows]) => (
        <Card key={category} as="section">
          <CardHeader>
            <div>
              <CardTitle>{category}</CardTitle>
            </div>
          </CardHeader>
          <Rows>
            {rows.map((item) => (
              <InventoryItemRow
                key={item.id}
                item={item}
                onEdit={() => setEditing(item)}
                onDeleted={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
                onPatch={(patch) => patchItem(item.id!, patch)}
              />
            ))}
          </Rows>
        </Card>
      ))}
    </div>
  );
}

function InventoryItemRow({
  item,
  onEdit,
  onDeleted,
  onPatch,
}: {
  item: MenuRow;
  onEdit: () => void;
  onDeleted: () => void;
  onPatch: (patch: Partial<MenuRow>) => void;
}) {
  const [stepping, startStep] = React.useTransition();
  const qty = item.stock_qty ?? 0;
  const url = mediaUrl(item.image_path, item.image_url);

  const quickStep = (delta: number) => {
    if (qty + delta < 0) return;
    const previousQty = qty;
    onPatch({ stock_qty: previousQty + delta });
    startStep(async () => {
      const result = await adjustStock({ id: item.id!, delta });
      if (!result.ok) {
        onPatch({ stock_qty: previousQty });
        toast.error('Could not adjust stock', { description: result.error });
        return;
      }
      const data = result.data as { stock_qty?: number; is_available?: boolean } | null;
      onPatch({
        stock_qty: data?.stock_qty ?? previousQty + delta,
        is_available: data?.is_available ?? item.is_available,
      });
    });
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="rounded-control bg-surface-2 ring-hairline relative size-14 shrink-0 overflow-hidden ring-1 ring-inset">
          {url ? (
            <Image src={url} alt="" fill sizes="56px" className="object-cover" />
          ) : (
            <div className="text-text-faint grid size-full place-items-center">
              <BoxesIcon className="size-5" aria-hidden />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate font-semibold">{item.name}</p>
            {item.is_out_of_stock && (
              <Badge variant="destructive" className="text-[10.5px]">
                Out of stock
              </Badge>
            )}
            {!item.is_out_of_stock && item.is_low_stock && (
              <Badge className="bg-warn-soft text-warn-ink text-[10.5px]">Low stock</Badge>
            )}
          </div>
          <p className="text-text-muted text-[13px]">
            {formatStock(qty, item.unit)}
            {item.low_stock_threshold != null
              ? ` · low-stock at ${formatStock(item.low_stock_threshold, item.unit)}`
              : ''}
          </p>
        </div>
        <Money kobo={item.price_kobo} className="shrink-0 font-semibold" />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <div className="border-hairline flex items-center overflow-hidden rounded-full border">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-none"
            aria-label={`Remove one ${item.name}`}
            disabled={stepping || qty <= 0}
            onClick={() => quickStep(-1)}
          >
            <MinusIcon className="size-3.5" aria-hidden />
          </Button>
          <span className="w-8 text-center text-[13px] font-semibold tabular-nums">{qty}</span>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-none"
            aria-label={`Add one ${item.name}`}
            disabled={stepping}
            onClick={() => quickStep(1)}
          >
            <PlusIcon className="size-3.5" aria-hidden />
          </Button>
        </div>

        <StockAdjustDialog
          itemId={item.id!}
          itemName={item.name ?? 'Item'}
          unit={item.unit}
          currentQty={qty}
          onAdjusted={(nextQty, available) =>
            onPatch({ stock_qty: nextQty, is_available: available })
          }
          trigger={
            <Button variant="outline" size="icon" aria-label={`Adjust stock for ${item.name}`}>
              <PackagePlusIcon aria-hidden />
            </Button>
          }
        />

        <StockHistoryDialog
          itemId={item.id!}
          itemName={item.name ?? 'Item'}
          unit={item.unit}
          trigger={
            <Button variant="ghost" size="icon" aria-label={`Stock history for ${item.name}`}>
              <HistoryIcon aria-hidden />
            </Button>
          }
        />

        <AvailabilitySwitch
          checked={item.is_available ?? false}
          label={`${item.name} available`}
          onToggle={(available) => setInventoryAvailability({ id: item.id!, available })}
        />

        <Button variant="ghost" size="icon" aria-label={`Edit ${item.name}`} onClick={onEdit}>
          <PencilIcon aria-hidden />
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="icon" aria-label={`Delete ${item.name}`}>
              <Trash2Icon aria-hidden />
            </Button>
          }
          variant="destructive"
          title={`Delete ${item.name}?`}
          description="It disappears from your stock list. Past stock history is kept."
          confirmLabel="Delete item"
          onConfirm={() => deleteInventoryItem({ id: item.id! })}
          onSuccess={onDeleted}
          successToast={{ title: 'Item deleted', description: `${item.name} was removed.` }}
        />
      </div>
    </div>
  );
}
