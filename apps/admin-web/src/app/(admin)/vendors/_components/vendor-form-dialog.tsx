'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MapPinIcon, PencilLineIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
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
import { UserChip } from '@/components/admin/user-chip';
import {
  VENDOR_CATEGORIES,
  VENDOR_CATEGORY_LABELS,
  type VendorRow,
} from '@/components/commerce/types';
import { createVendor, updateVendor } from '../_lib/actions';
import type { OwnerOption, VendorFormLookups } from '../_lib/queries';
import { vendorFormSchema, type VendorFormValues } from '../_lib/schemas';

const NONE = '__none__';

export interface VendorFormDialogProps {
  /** `null`/absent = create a new vendor; a row = edit it. */
  vendor?: VendorRow | null;
  lookups: VendorFormLookups;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function defaultsFor(vendor: VendorRow | null | undefined): VendorFormValues {
  if (!vendor) {
    return {
      name: '',
      owner_id: '',
      category: 'food',
      market_id: '',
      village_id: '',
      lat: '',
      lng: '',
      phone: '',
      tagline: '',
      opens_at: '',
      closes_at: '',
      min_order_naira: '',
    };
  }
  return {
    id: vendor.id ?? undefined,
    name: vendor.name ?? '',
    owner_id: vendor.owner_id ?? '',
    category: (vendor.category ?? 'food') as VendorFormValues['category'],
    market_id: vendor.market_id ?? '',
    village_id: vendor.village_id ?? '',
    lat: vendor.lat != null ? String(vendor.lat) : '',
    lng: vendor.lng != null ? String(vendor.lng) : '',
    phone: vendor.phone ?? '',
    tagline: vendor.tagline ?? '',
    opens_at: (vendor.opens_at ?? '').slice(0, 5),
    closes_at: (vendor.closes_at ?? '').slice(0, 5),
    min_order_naira:
      vendor.min_order_kobo != null ? String(Math.round(vendor.min_order_kobo / 100)) : '',
  };
}

/**
 * Create/edit `ResponsiveDialog`, shared by `/vendors` (create) and `/vendors/[id]`
 * (edit). The owner can only be chosen on create — `admin_update_vendor` does not
 * accept `owner_id` by contract, so edit shows it as a fixed fact instead.
 */
export function VendorFormDialog({ vendor, lookups, open, onOpenChange }: VendorFormDialogProps) {
  const isEdit = Boolean(vendor);
  const form = useForm<VendorFormValues>({
    resolver: zodResolver(vendorFormSchema),
    defaultValues: defaultsFor(vendor),
  });
  const { register, handleSubmit, watch, setValue, formState, reset } = form;
  const { errors, isSubmitting } = formState;

  const [ownerQuery, setOwnerQuery] = React.useState('');
  const [selectedOwner, setSelectedOwner] = React.useState<OwnerOption | null>(null);

  React.useEffect(() => {
    if (open) {
      reset(defaultsFor(vendor));
      setOwnerQuery('');
      setSelectedOwner(
        vendor?.owner_id
          ? { id: vendor.owner_id, name: vendor.owner_name ?? 'Owner', phone: vendor.owner_phone }
          : null,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vendor?.id]);

  const filteredOwners = React.useMemo(() => {
    const q = ownerQuery.trim().toLowerCase();
    if (!q) return lookups.owners.slice(0, 50);
    return lookups.owners
      .filter((o) => o.name.toLowerCase().includes(q) || (o.phone ?? '').includes(q))
      .slice(0, 50);
  }, [ownerQuery, lookups.owners]);

  const marketId = watch('market_id');
  const marketCoords = marketId ? lookups.marketCoordinates[marketId] : undefined;

  const useMarketLocation = () => {
    if (!marketCoords) return;
    setValue('lat', marketCoords.lat.toFixed(6), { shouldValidate: true, shouldDirty: true });
    setValue('lng', marketCoords.lng.toFixed(6), { shouldValidate: true, shouldDirty: true });
  };

  const onSubmit = handleSubmit(async (values) => {
    const result = isEdit
      ? await updateVendor({ ...values, id: vendor!.id! })
      : await createVendor(values);
    if (!result.ok) {
      toast.add({ title: "Couldn't save vendor", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: isEdit ? 'Vendor updated' : 'Vendor created',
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
            {isEdit ? 'Edit vendor' : 'New vendor'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {isEdit
              ? 'Update the shop’s details. The owner and status change from their own actions.'
              : 'Creates the vendor and grants the owner the vendor role.'}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="vendor-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field data-invalid={errors.name ? true : undefined}>
                <FieldLabel htmlFor="vendor-name">Shop name</FieldLabel>
                <Input
                  id="vendor-name"
                  placeholder="Eke Kitchen"
                  disabled={isSubmitting}
                  aria-invalid={errors.name ? true : undefined}
                  {...register('name')}
                />
                <FieldError errors={[errors.name]} />
              </Field>

              <Field data-invalid={errors.owner_id ? true : undefined}>
                <FieldLabel>Owner</FieldLabel>
                {isEdit ? (
                  <div className="rounded-md border p-2">
                    <UserChip
                      name={vendor?.owner_name}
                      phone={vendor?.owner_phone}
                      href={undefined}
                    />
                  </div>
                ) : (
                  <Combobox
                    items={filteredOwners}
                    value={selectedOwner}
                    onValueChange={(next: OwnerOption | null) => {
                      setSelectedOwner(next);
                      setValue('owner_id', next?.id ?? '', {
                        shouldValidate: true,
                        shouldDirty: true,
                      });
                    }}
                    inputValue={ownerQuery}
                    onInputValueChange={setOwnerQuery}
                    filter={null}
                    itemToStringValue={(o: OwnerOption) => `${o.name} ${o.phone ?? ''}`}
                    itemToStringLabel={(o: OwnerOption) => o.name}
                    isItemEqualToValue={(a: OwnerOption, b: OwnerOption) => a.id === b.id}
                  >
                    <ComboboxInput
                      placeholder="Search by name or phone…"
                      disabled={isSubmitting}
                      aria-invalid={errors.owner_id ? true : undefined}
                    />
                    <ComboboxContent>
                      <ComboboxEmpty>No matching profiles.</ComboboxEmpty>
                      <ComboboxList>
                        {(item: OwnerOption) => (
                          <ComboboxItem key={item.id} value={item}>
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate">{item.name}</span>
                              {item.phone && (
                                <span className="text-muted-foreground text-xs">{item.phone}</span>
                              )}
                            </span>
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                )}
                <FieldError errors={[errors.owner_id]} />
              </Field>

              <Field data-invalid={errors.category ? true : undefined}>
                <FieldLabel htmlFor="vendor-category">Category</FieldLabel>
                <Select
                  value={watch('category')}
                  onValueChange={(v) =>
                    setValue('category', v as VendorFormValues['category'], {
                      shouldValidate: true,
                      shouldDirty: true,
                    })
                  }
                  disabled={isSubmitting}
                >
                  <SelectTrigger id="vendor-category" className="w-full">
                    <SelectValue placeholder="Pick a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {VENDOR_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {VENDOR_CATEGORY_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError errors={[errors.category]} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="vendor-market">Market (optional)</FieldLabel>
                  <Select
                    value={watch('market_id') || NONE}
                    onValueChange={(v) =>
                      setValue('market_id', v === NONE ? '' : v, { shouldDirty: true })
                    }
                    disabled={isSubmitting}
                  >
                    <SelectTrigger id="vendor-market" className="w-full">
                      <SelectValue placeholder="No market" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No market</SelectItem>
                      {lookups.markets.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="vendor-village">Village (optional)</FieldLabel>
                  <Select
                    value={watch('village_id') || NONE}
                    onValueChange={(v) =>
                      setValue('village_id', v === NONE ? '' : v, { shouldDirty: true })
                    }
                    disabled={isSubmitting}
                  >
                    <SelectTrigger id="vendor-village" className="w-full">
                      <SelectValue placeholder="No village" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No village</SelectItem>
                      {lookups.villages.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={errors.lat ? true : undefined}>
                  <FieldLabel htmlFor="vendor-lat">Latitude</FieldLabel>
                  <Input
                    id="vendor-lat"
                    inputMode="decimal"
                    placeholder="5.9631"
                    disabled={isSubmitting}
                    aria-invalid={errors.lat ? true : undefined}
                    {...register('lat')}
                  />
                  <FieldError errors={[errors.lat]} />
                </Field>
                <Field data-invalid={errors.lng ? true : undefined}>
                  <FieldLabel htmlFor="vendor-lng">Longitude</FieldLabel>
                  <Input
                    id="vendor-lng"
                    inputMode="decimal"
                    placeholder="7.3986"
                    disabled={isSubmitting}
                    aria-invalid={errors.lng ? true : undefined}
                    {...register('lng')}
                  />
                  <FieldError errors={[errors.lng]} />
                </Field>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={!marketCoords || isSubmitting}
                onClick={useMarketLocation}
              >
                <MapPinIcon />
                Use market location
              </Button>

              <FieldSeparator />

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="vendor-phone">Phone (optional)</FieldLabel>
                  <Input
                    id="vendor-phone"
                    placeholder="+234…"
                    disabled={isSubmitting}
                    {...register('phone')}
                  />
                </Field>
                <Field data-invalid={errors.min_order_naira ? true : undefined}>
                  <FieldLabel htmlFor="vendor-min-order">Minimum order (₦, optional)</FieldLabel>
                  <Input
                    id="vendor-min-order"
                    inputMode="numeric"
                    placeholder="1000"
                    disabled={isSubmitting}
                    aria-invalid={errors.min_order_naira ? true : undefined}
                    {...register('min_order_naira')}
                  />
                  <FieldError errors={[errors.min_order_naira]} />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="vendor-tagline">Tagline (optional)</FieldLabel>
                <Input
                  id="vendor-tagline"
                  placeholder="Best jollof in Umunnachi"
                  disabled={isSubmitting}
                  aria-invalid={errors.tagline ? true : undefined}
                  {...register('tagline')}
                />
                <FieldError errors={[errors.tagline]} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="vendor-opens">Opens at (optional)</FieldLabel>
                  <Input
                    id="vendor-opens"
                    type="time"
                    disabled={isSubmitting}
                    {...register('opens_at')}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="vendor-closes">Closes at (optional)</FieldLabel>
                  <Input
                    id="vendor-closes"
                    type="time"
                    disabled={isSubmitting}
                    {...register('closes_at')}
                  />
                </Field>
              </div>
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="vendor-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            {isEdit ? 'Save changes' : 'Create vendor'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
