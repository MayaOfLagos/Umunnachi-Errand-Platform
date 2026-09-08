'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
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
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import {
  InputField,
  MoneyField,
  SelectField,
  SwitchField,
  TextareaField,
} from '@/components/ahia/fields';
import { toast } from '@/components/ahia/toast';
import { PhotoUpload } from '@/components/catalog/photo-upload';
import { MENU_SECTIONS, MENU_SECTION_LABELS, type MenuRow } from '@/components/catalog/types';
import { upsertMenuItem } from '@/app/(vendor)/menu/_lib/actions';

const schema = z.object({
  name: z.string().trim().min(1, 'Give the dish a name').max(80, 'Keep it under 80 characters'),
  description: z.string().trim().max(500, 'Keep it under 500 characters').optional(),
  section: z.enum(['starter', 'main', 'side', 'drink', 'dessert', 'combo', 'other']),
  price_kobo: z
    .number({ invalid_type_error: 'Enter a price' })
    .int()
    .positive('Enter a price above ₦0'),
  is_available: z.boolean(),
  image_path: z.string().nullable(),
});
type Values = z.infer<typeof schema>;

const SECTION_OPTIONS = MENU_SECTIONS.map((value) => ({
  value,
  label: MENU_SECTION_LABELS[value],
}));

function defaultsFor(item: MenuRow | null | undefined): Values {
  return {
    name: item?.name ?? '',
    description: item?.description ?? '',
    section: (item?.section as Values['section']) ?? 'main',
    price_kobo: item?.price_kobo ?? 0,
    is_available: item?.is_available ?? true,
    image_path: item?.image_path ?? null,
  };
}

export interface MenuItemDialogProps {
  vendorId: string;
  item?: MenuRow | null;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Add / edit a menu dish — name, section, price, description, photo, availability. */
export function MenuItemDialog({
  vendorId,
  item,
  trigger,
  open,
  onOpenChange,
}: MenuItemDialogProps) {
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
    const result = await upsertMenuItem({ ...values, id: item?.id ?? undefined });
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
            {isEdit ? 'Edit menu item' : 'Add a menu item'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Customers see this as soon as you save it.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <form id="menu-item-form" onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
            <InputField
              control={form.control}
              name="name"
              label="Item name"
              placeholder="Jollof rice"
              help="As customers see it"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="section"
                label="Section"
                options={SECTION_OPTIONS}
              />
              <MoneyField control={form.control} name="price_kobo" label="Price" />
            </div>
            <TextareaField
              control={form.control}
              name="description"
              label="Short description"
              placeholder="Smoky, with fried plantain"
            />
            <Field>
              <FieldLabel>Photo</FieldLabel>
              <PhotoUpload
                vendorId={vendorId}
                folder="menu"
                path={form.watch('image_path')}
                onChange={(path) => form.setValue('image_path', path, { shouldDirty: true })}
                onUploadingChange={setPhotoUploading}
                label="photo"
              />
              <FieldDescription>Square photos look best on the customer app.</FieldDescription>
            </Field>
            <SwitchField
              control={form.control}
              name="is_available"
              label="Available today"
              help="Customers can order it right now"
            />
          </form>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </ResponsiveDialogClose>
          <Button
            type="submit"
            form="menu-item-form"
            disabled={form.formState.isSubmitting || photoUploading}
          >
            {isEdit ? 'Save changes' : 'Add item'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
