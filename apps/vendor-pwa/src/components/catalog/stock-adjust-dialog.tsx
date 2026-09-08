'use client';

import * as React from 'react';
import { MinusIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/ahia/responsive-dialog';
import { toast } from '@/components/ahia/toast';
import { formatStock } from '@/components/catalog/units';
import type { InventoryEventType, InventoryUnit } from '@/components/catalog/types';
import { adjustStock } from '@/app/(vendor)/inventory/_lib/actions';

export interface StockAdjustDialogProps {
  itemId: string;
  itemName: string;
  unit: InventoryUnit | null;
  currentQty: number;
  trigger: React.ReactNode;
  onAdjusted?: (nextQty: number, available: boolean) => void;
}

const TYPE_OPTIONS: { value: InventoryEventType; label: string }[] = [
  { value: 'restock', label: 'Restock' },
  { value: 'waste', label: 'Waste / spoilage' },
  { value: 'return', label: 'Returned' },
  { value: 'adjustment', label: 'Count correction' },
];

/** Restock, log waste, or correct a count — a delta, a type and an optional reason. */
export function StockAdjustDialog({
  itemId,
  itemName,
  unit,
  currentQty,
  trigger,
  onAdjusted,
}: StockAdjustDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [amount, setAmount] = React.useState(1);
  const [direction, setDirection] = React.useState<'in' | 'out'>('in');
  const [type, setType] = React.useState<InventoryEventType>('restock');
  const [reason, setReason] = React.useState('');
  const [pending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!open) {
      setAmount(1);
      setDirection('in');
      setType('restock');
      setReason('');
    }
  }, [open]);

  React.useEffect(() => {
    setType(direction === 'in' ? 'restock' : 'waste');
  }, [direction]);

  const delta = direction === 'in' ? amount : -amount;
  const nextQty = currentQty + delta;
  const invalid = amount <= 0 || nextQty < 0;

  const handleSubmit = () => {
    if (invalid) return;
    startTransition(async () => {
      const result = await adjustStock({
        id: itemId,
        delta,
        type,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      if (!result.ok) {
        toast.error('Could not adjust stock', { description: result.error });
        return;
      }
      toast.success('Stock updated', {
        description: `${itemName} · now ${formatStock(nextQty, unit)}`,
      });
      onAdjusted?.(nextQty, nextQty > 0);
      setOpen(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen}>
      <ResponsiveDialogTrigger asChild>{trigger}</ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Adjust stock — {itemName}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Currently {formatStock(currentQty, unit)}. This is kept in the item&apos;s history.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-center gap-4">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Decrease amount"
                onClick={() => setAmount((a) => Math.max(1, a - 1))}
              >
                <MinusIcon aria-hidden />
              </Button>
              <div className="text-center">
                <p className="text-[28px] font-bold tabular-nums tracking-[-0.02em]">
                  {direction === 'in' ? '+' : '−'}
                  {amount}
                </p>
                <p className="text-meta">{formatStock(amount, unit)}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Increase amount"
                onClick={() => setAmount((a) => a + 1)}
              >
                <PlusIcon aria-hidden />
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={direction === 'in' ? 'default' : 'outline'}
                onClick={() => setDirection('in')}
              >
                Add stock
              </Button>
              <Button
                type="button"
                variant={direction === 'out' ? 'default' : 'outline'}
                onClick={() => setDirection('out')}
              >
                Remove stock
              </Button>
            </div>

            <Field>
              <FieldLabel htmlFor="adjust-type">Reason type</FieldLabel>
              <NativeSelect
                id="adjust-type"
                value={type}
                onChange={(e) => setType(e.target.value as InventoryEventType)}
                className="rounded-control bg-surface h-11 px-3.5 text-base md:h-10 md:text-sm"
              >
                {TYPE_OPTIONS.map((o) => (
                  <NativeSelectOption key={o.value} value={o.value}>
                    {o.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>

            <Field>
              <FieldLabel htmlFor="adjust-reason">Note (optional)</FieldLabel>
              <Textarea
                id="adjust-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Delivery from Eke market, or three bags spoiled"
                className="rounded-control bg-surface min-h-20 px-3.5 py-2.5 text-base md:text-sm"
              />
              <FieldDescription>Kept in this item&apos;s stock history.</FieldDescription>
            </Field>

            {nextQty < 0 && (
              <p role="alert" className="text-danger-ink text-sm">
                That would take stock below zero — only {formatStock(currentQty, unit)} left.
              </p>
            )}
          </div>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </ResponsiveDialogClose>
          <Button
            onClick={handleSubmit}
            disabled={invalid || pending}
            aria-busy={pending || undefined}
          >
            Save
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
