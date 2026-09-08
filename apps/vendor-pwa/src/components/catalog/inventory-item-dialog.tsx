'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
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
import {
  InputField,
  MoneyField,
  SelectField,
  SwitchField,
  TextareaField,
} from '@/components/ahia/fields';
import { toast } from '@/components/ahia/toast';
import { NumberField } from '@/components/catalog/number-field';
import { PhotoUpload } from '@/components/catalog/photo-upload';
import { UNIT_OPTIONS } from '@/components/catalog/units';
import type { MenuRow } from '@/components/catalog/types';
import { upsertInventoryItem } from '@/app/(vendor)/inventory/_lib/actions';

const schema = z.object({
  name: z.string().trim().min(1, 'Give the item a name').max(80, 'Keep it under 80 characters'),
  description: z.string().trim().max(500).optional(),
  category_tag: z.string().trim().max(60).optional(),
  unit: z.enum([
    'piece',
    'paint',
    'custard',
    'bottle',
    'tuber',
    'basket',
    'bag',
    'kg',
    'gram',
    'litre',
    'pack',
    'crate',
    'bunch',
    'roll',
    'tin',
  ]),
  price_kobo: z
    .number({ invalid_type_error: 'Enter a price' })
    .int()
    .positive('Enter a price above ₦0'),
  stock_qty: z
    .number({ invalid_type_error: 'Enter a stock count' })
    .int()
    .min(0, 'Cannot be negative'),
  low_stock_threshold: z.number().int().min(0, 'Cannot be negative'),
  is_available: z.boolean(),
  image_path: z.string().nullable(),
});
type Values = z.infer<typeof schema>;

function defaultsFor(item: MenuRow | null | undefined): Values {
  return {
    name: item?.name ?? '',
    description: item?.description ?? '',
    category_tag: item?.section ?? '',
    unit: (item?.unit as Values['unit']) ?? 'piece',
    price_kobo: item?.price_kobo ?? 0,
    stock_qty: item?.stock_qty ?? 0,
    low_stock_threshold: item?.low_stock_threshold ?? 5,
    is_available: item?.is_available ?? true,
    image_path: item?.image_path ?? null,
  };
}

export interface InventoryItemDialogProps {
  vendorId: string;
  item?: MenuRow | null;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Add / edit a stock item — name, category, unit, price, opening stock, threshold, photo. */
export function InventoryItemDialog({
  vendorId,
  item,
  trigger,
  open,
  onOpenChange,
}: InventoryItemDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolledOpen;
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );
  const [photoUploading, setPhotoUploading] = React.useState(false);

  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaultsFor(item) });
  React.useEffect(() => {
    if (isOpen) form.reset(defaultsFor(item));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, item?.id]);

  const isEdit = Boolean(item?.id);

  const onSubmit = form.handleSubmit(async (values) => {
    const result = await upsertInventoryItem({ ...values, id: item?.id ?? undefined });
    if (!result.ok) {
      toast.error('Could not save the item', { description: result.error });
      return;
    }
    toast.success(isEdit ? 'Item updated' : 'Item added', { description: values.name });
    setOpen(false);
  });

  return (
    <ResponsiveDialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <ResponsiveDialogTrigger asChild>{trigger}</ResponsiveDialogTrigger>}
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>
            {isEdit ? 'Edit stock item' : 'Add a stock item'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {isEdit
              ? 'Changing the stock count here is logged as an adjustment.'
              : 'Set the opening stock — you can restock or adjust it any time after.'}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <form
            id="inventory-item-form"
            onSubmit={onSubmit}
            className="flex flex-col gap-4"
            noValidate
          >
            <InputField
              control={form.control}
              name="name"
              label="Item name"
              placeholder="Rice · 5kg bag"
              help="As it appears in your stock list"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <InputField
                control={form.control}
                name="category_tag"
                label="Category"
                placeholder="Staples, produce, oils…"
              />
              <SelectField control={form.control} name="unit" label="Unit" options={UNIT_OPTIONS} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <MoneyField control={form.control} name="price_kobo" label="Price per unit" />
              <NumberField
                control={form.control}
                name="stock_qty"
                label={isEdit ? 'Current stock' : 'Opening stock'}
                min={0}
              />
              <NumberField
                control={form.control}
                name="low_stock_threshold"
                label="Low-stock at"
                min={0}
              />
            </div>
            <TextareaField
              control={form.control}
              name="description"
              label="Note (optional)"
              placeholder="Where it's stored, supplier, anything worth remembering"
            />
            <Field>
              <FieldLabel>Photo</FieldLabel>
              <PhotoUpload
                vendorId={vendorId}
                folder="inventory"
                path={form.watch('image_path')}
                onChange={(path) => form.setValue('image_path', path, { shouldDirty: true })}
                onUploadingChange={setPhotoUploading}
                label="photo"
              />
              <FieldDescription>Helps you tell items apart at a glance.</FieldDescription>
            </Field>
            <SwitchField
              control={form.control}
              name="is_available"
              label="Available today"
              help="Turns off on its own once stock reaches zero"
            />
          </form>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </ResponsiveDialogClose>
          <Button
            type="submit"
            form="inventory-item-form"
            disabled={form.formState.isSubmitting || photoUploading}
          >
            {isEdit ? 'Save changes' : 'Add item'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
