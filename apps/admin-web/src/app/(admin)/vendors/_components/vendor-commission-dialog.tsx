'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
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
import type { VendorRow } from '@/components/commerce/types';
import { setVendorCommission } from '../_lib/actions';

/** Local-only form schema (the action re-validates server-side against `vendorCommissionSchema`). */
const commissionFormSchema = z.object({
  pct: z
    .string()
    .trim()
    .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0 && Number(v) <= 100), {
      message: 'Must be between 0 and 100',
    }),
});

type FormValues = z.infer<typeof commissionFormSchema>;

export interface VendorCommissionDialogProps {
  vendor: VendorRow | null;
  platformCommissionPct: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Blank clears the override back to the platform default (`admin_settings.pricing.vendor_commission_pct`). */
export function VendorCommissionDialog({
  vendor,
  platformCommissionPct,
  open,
  onOpenChange,
}: VendorCommissionDialogProps) {
  const { register, handleSubmit, formState, reset } = useForm<FormValues>({
    resolver: zodResolver(commissionFormSchema),
    defaultValues: { pct: '' },
  });
  const { errors, isSubmitting } = formState;

  React.useEffect(() => {
    if (open) reset({ pct: vendor?.commission_pct != null ? String(vendor.commission_pct) : '' });
  }, [open, vendor?.id, vendor?.commission_pct, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!vendor?.id) return;
    const result = await setVendorCommission({ id: vendor.id, pct: values.pct });
    if (!result.ok) {
      toast.add({ title: "Couldn't update commission", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: 'Commission updated',
      description: values.pct
        ? `${vendor.name}: ${values.pct}%`
        : `${vendor.name}: platform default`,
      type: 'success',
    });
    onOpenChange(false);
  });

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-sm">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Set commission</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {vendor?.name} — the platform take on every delivered order.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <form id="commission-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field data-invalid={errors.pct ? true : undefined}>
                <FieldLabel htmlFor="vendor-commission-pct">Commission (%)</FieldLabel>
                <Input
                  id="vendor-commission-pct"
                  inputMode="decimal"
                  placeholder={
                    platformCommissionPct === null
                      ? 'Platform default'
                      : `Platform default (${platformCommissionPct}%)`
                  }
                  disabled={isSubmitting}
                  aria-invalid={errors.pct ? true : undefined}
                  {...register('pct')}
                />
                <FieldDescription>
                  {platformCommissionPct === null
                    ? 'Leave blank to use the platform default. That setting could not be read just now, so it is not shown here — it is on Settings → Pricing.'
                    : `Leave blank to use the platform default, currently ${platformCommissionPct}%.`}
                </FieldDescription>
                <FieldError errors={[errors.pct]} />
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
          <Button type="submit" form="commission-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Save
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
