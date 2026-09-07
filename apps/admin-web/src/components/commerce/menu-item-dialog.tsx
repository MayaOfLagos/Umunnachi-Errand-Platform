'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PencilLineIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { upsertMenuItem } from './menu-item-actions';
import {
  defaultMenuItemFormValues,
  menuItemFormSchema,
  type MenuItemFormValues,
} from './menu-item-schemas';
import {
  INVENTORY_UNITS,
  INVENTORY_UNIT_LABELS,
  MENU_SECTIONS,
  MENU_SECTION_LABELS,
  type MenuItemKind,
  type MenuItemRow,
  type VendorCategory,
} from './types';

export interface MenuItemVendorOption {
  id: string;
  name: string;
  category: VendorCategory;
}

export interface MenuItemDialogProps {
  /** `null`/absent = new item. */
  item?: MenuItemRow | null;
  /** Fixed vendor (the vendor detail page's Menu tab). Omit to show a vendor picker. */
  vendorId?: string;
  vendorName?: string;
  /** Required when `vendorId` is omitted — the cross-vendor `/menu` page's picker. */
  vendors?: MenuItemVendorOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function defaultKindFor(category: VendorCategory | undefined): MenuItemKind {
  return category === 'food' || category === 'other' ? 'menu' : 'inventory';
}

function defaultsFor(
  item: MenuItemRow | null | undefined,
  vendorId: string | undefined,
): MenuItemFormValues {
  if (!item) return defaultMenuItemFormValues('menu', vendorId);
  const kind = (item.kind as MenuItemKind) ?? 'menu';
  return {
    id: item.id ?? undefined,
    kind,
    vendor_id: item.vendor_id ?? vendorId ?? '',
    name: item.name ?? '',
    name_ig: item.name_ig ?? '',
    description: item.description ?? '',
    price_naira: item.price_kobo != null ? String(item.price_kobo / 100) : '',
    is_available: item.is_available ?? true,
    image_url: item.image_url ?? '',
    section: (item.section as MenuItemFormValues['section']) ?? 'main',
    is_popular: item.is_popular ?? false,
    is_spicy: item.is_spicy ?? false,
    is_new: item.is_new ?? false,
    display_order: item.display_order != null ? String(item.display_order) : '',
    unit: (item.unit as MenuItemFormValues['unit']) ?? 'piece',
    stock_qty: item.stock_qty != null ? String(item.stock_qty) : '',
    low_stock_threshold: item.low_stock_threshold != null ? String(item.low_stock_threshold) : '5',
    category_tag: item.section ?? '',
  };
}

/**
 * Create/edit `ResponsiveDialog` for a menu (food) or inventory (groceries/pharmacy) item.
 * Shared by `/menu` (cross-vendor, with a vendor picker) and the Menu tab on
 * `/vendors/[id]` (vendor fixed) — hence living in `components/commerce`.
 */
export function MenuItemDialog({
  item,
  vendorId,
  vendorName,
  vendors,
  open,
  onOpenChange,
}: MenuItemDialogProps) {
  const isEdit = Boolean(item);
  const fixedVendor = Boolean(vendorId);
  const form = useForm<MenuItemFormValues>({
    resolver: zodResolver(menuItemFormSchema),
    defaultValues: defaultsFor(item, vendorId),
  });
  const { register, handleSubmit, watch, setValue, formState, reset } = form;
  const { errors, isSubmitting } = formState;
  const kindTouched = React.useRef(false);

  React.useEffect(() => {
    if (open) {
      reset(defaultsFor(item, vendorId));
      kindTouched.current = isEdit;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id, vendorId]);

  const kind = watch('kind');
  const selectedVendorId = watch('vendor_id');

  const onVendorPick = (id: string) => {
    setValue('vendor_id', id, { shouldValidate: true, shouldDirty: true });
    if (!kindTouched.current) {
      const vendor = vendors?.find((v) => v.id === id);
      setValue('kind', defaultKindFor(vendor?.category), { shouldDirty: true });
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    const result = await upsertMenuItem(values);
    if (!result.ok) {
      toast.add({ title: "Couldn't save item", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: isEdit ? 'Item updated' : 'Item added',
      description: values.name,
      type: 'success',
    });
    onOpenChange(false);
  });

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle className="flex items-center gap-2">
            {isEdit ? <PencilLineIcon className="size-4" /> : <PlusIcon className="size-4" />}
            {isEdit ? 'Edit item' : 'Add item'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {fixedVendor
              ? `Added to ${vendorName ?? 'this vendor'}.`
              : 'Pick a vendor, then fill in the details.'}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="menu-item-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              {!fixedVendor && (
                <Field data-invalid={errors.vendor_id ? true : undefined}>
                  <FieldLabel htmlFor="item-vendor">Vendor</FieldLabel>
                  {/* Locked on edit: the RPC allows reassigning an item's vendor, but that's
                      an unusual data-fix operation, not a routine edit — moving it here would
                      make "wrong vendor picked by accident" too easy. Delete and re-add instead. */}
                  <Select
                    value={selectedVendorId || undefined}
                    onValueChange={onVendorPick}
                    disabled={isSubmitting || isEdit}
                  >
                    <SelectTrigger id="item-vendor" className="w-full">
                      <SelectValue placeholder="Pick a vendor" />
                    </SelectTrigger>
                    <SelectContent>
                      {(vendors ?? []).map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={[errors.vendor_id]} />
                </Field>
              )}

              {!isEdit && (
                <Field>
                  <FieldLabel>Kind</FieldLabel>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    value={kind}
                    onValueChange={(v) => {
                      if (!v) return;
                      kindTouched.current = true;
                      setValue('kind', v as MenuItemKind, { shouldDirty: true });
                    }}
                    disabled={isSubmitting}
                  >
                    <ToggleGroupItem value="menu">Menu item</ToggleGroupItem>
                    <ToggleGroupItem value="inventory">Stock item</ToggleGroupItem>
                  </ToggleGroup>
                </Field>
              )}

              <Field data-invalid={errors.name ? true : undefined}>
                <FieldLabel htmlFor="item-name">Name</FieldLabel>
                <Input
                  id="item-name"
                  placeholder="Jollof rice"
                  disabled={isSubmitting}
                  aria-invalid={errors.name ? true : undefined}
                  {...register('name')}
                />
                <FieldError errors={[errors.name]} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="item-name-ig">Name in Igbo (optional)</FieldLabel>
                  <Input id="item-name-ig" disabled={isSubmitting} {...register('name_ig')} />
                </Field>
                <Field data-invalid={errors.price_naira ? true : undefined}>
                  <FieldLabel htmlFor="item-price">Price (₦)</FieldLabel>
                  <Input
                    id="item-price"
                    inputMode="decimal"
                    placeholder="2500"
                    disabled={isSubmitting}
                    aria-invalid={errors.price_naira ? true : undefined}
                    {...register('price_naira')}
                  />
                  <FieldError errors={[errors.price_naira]} />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="item-description">Description (optional)</FieldLabel>
                <Textarea
                  id="item-description"
                  rows={2}
                  disabled={isSubmitting}
                  {...register('description')}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="item-image">Image URL (optional)</FieldLabel>
                <Input
                  id="item-image"
                  placeholder="https://…"
                  disabled={isSubmitting}
                  {...register('image_url')}
                />
              </Field>

              <FieldSeparator />

              {kind === 'menu' ? (
                <>
                  <Field>
                    <FieldLabel htmlFor="item-section">Section</FieldLabel>
                    <Select
                      value={watch('section') ?? 'main'}
                      onValueChange={(v) =>
                        setValue('section', v as MenuItemFormValues['section'], {
                          shouldDirty: true,
                        })
                      }
                      disabled={isSubmitting}
                    >
                      <SelectTrigger id="item-section" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MENU_SECTIONS.map((s) => (
                          <SelectItem key={s} value={s}>
                            {MENU_SECTION_LABELS[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <div className="flex flex-wrap gap-4">
                    <FieldLabel className="w-fit flex-row items-center gap-2 font-normal">
                      <Checkbox
                        checked={watch('is_popular')}
                        disabled={isSubmitting}
                        onCheckedChange={(c) =>
                          setValue('is_popular', c === true, { shouldDirty: true })
                        }
                      />
                      Popular
                    </FieldLabel>
                    <FieldLabel className="w-fit flex-row items-center gap-2 font-normal">
                      <Checkbox
                        checked={watch('is_spicy')}
                        disabled={isSubmitting}
                        onCheckedChange={(c) =>
                          setValue('is_spicy', c === true, { shouldDirty: true })
                        }
                      />
                      Spicy
                    </FieldLabel>
                    <FieldLabel className="w-fit flex-row items-center gap-2 font-normal">
                      <Checkbox
                        checked={watch('is_new')}
                        disabled={isSubmitting}
                        onCheckedChange={(c) =>
                          setValue('is_new', c === true, { shouldDirty: true })
                        }
                      />
                      New
                    </FieldLabel>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field data-invalid={errors.unit ? true : undefined}>
                      <FieldLabel htmlFor="item-unit">Unit</FieldLabel>
                      <Select
                        value={watch('unit') ?? 'piece'}
                        onValueChange={(v) =>
                          setValue('unit', v as MenuItemFormValues['unit'], { shouldDirty: true })
                        }
                        disabled={isSubmitting}
                      >
                        <SelectTrigger id="item-unit" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {INVENTORY_UNITS.map((u) => (
                            <SelectItem key={u} value={u}>
                              {INVENTORY_UNIT_LABELS[u]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FieldError errors={[errors.unit]} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="item-category-tag">Shelf / tag (optional)</FieldLabel>
                      <Input
                        id="item-category-tag"
                        placeholder="Cold drinks"
                        disabled={isSubmitting}
                        {...register('category_tag')}
                      />
                    </Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="item-stock">Stock quantity</FieldLabel>
                      <Input
                        id="item-stock"
                        inputMode="numeric"
                        placeholder="0"
                        disabled={isSubmitting}
                        {...register('stock_qty')}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="item-low-stock">Low-stock threshold</FieldLabel>
                      <Input
                        id="item-low-stock"
                        inputMode="numeric"
                        placeholder="5"
                        disabled={isSubmitting}
                        {...register('low_stock_threshold')}
                      />
                    </Field>
                  </div>
                </>
              )}

              <Field orientation="horizontal">
                <FieldLabel htmlFor="item-available">Available</FieldLabel>
                <Switch
                  id="item-available"
                  checked={watch('is_available')}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) =>
                    setValue('is_available', checked, { shouldDirty: true })
                  }
                />
              </Field>
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="menu-item-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            {isEdit ? 'Save changes' : 'Add item'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
