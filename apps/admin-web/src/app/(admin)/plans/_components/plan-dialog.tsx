'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PencilLineIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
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
import { FeatureChecklist } from '@/components/vendor-admin/feature-checklist';
import { upsertPlan } from '../_lib/actions';
import { planFormSchema, type PlanFormValues } from '../_lib/schemas';
import type { PlanRow } from '../_lib/queries';

export interface PlanDialogProps {
  plan?: PlanRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function defaultsFor(plan: PlanRow | null | undefined): PlanFormValues {
  if (!plan) {
    return {
      code: '',
      name: '',
      description: '',
      priceNaira: 0,
      interval: 'month',
      trialDays: 0,
      features: [],
      commissionPct: undefined,
      isActive: true,
      audience: 'vendor',
    };
  }
  return {
    id: plan.id ?? undefined,
    code: plan.code ?? '',
    name: plan.name ?? '',
    description: plan.description ?? '',
    priceNaira: (plan.price_kobo ?? 0) / 100,
    interval: (plan.interval as 'month' | 'year') ?? 'month',
    trialDays: plan.trial_days ?? 0,
    features: plan.features ?? [],
    commissionPct: plan.commission_pct ?? undefined,
    isActive: plan.is_active ?? true,
    audience: (plan.audience as 'vendor' | 'runner') ?? 'vendor',
  };
}

export function PlanDialog({ plan, open, onOpenChange }: PlanDialogProps) {
  const isEdit = Boolean(plan);
  const { register, handleSubmit, watch, setValue, formState, reset } = useForm<PlanFormValues>({
    resolver: zodResolver(planFormSchema),
    defaultValues: defaultsFor(plan),
  });
  const { errors, isSubmitting } = formState;

  React.useEffect(() => {
    if (open) reset(defaultsFor(plan));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.id]);

  const onSubmit = handleSubmit(async (values) => {
    const result = await upsertPlan(values);
    if (!result.ok) {
      toast.add({ title: "Couldn't save plan", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: isEdit ? 'Plan updated' : 'Plan created',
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
            {isEdit ? 'Edit plan' : 'New plan'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Plans are never deleted; deactivating hides a plan from vendors and keeps past invoices
            intact.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="plan-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={errors.name ? true : undefined}>
                  <FieldLabel htmlFor="plan-name">Name</FieldLabel>
                  <Input
                    id="plan-name"
                    placeholder="Pro"
                    disabled={isSubmitting}
                    aria-invalid={errors.name ? true : undefined}
                    {...register('name')}
                  />
                  <FieldError errors={[errors.name]} />
                </Field>
                <Field data-invalid={errors.code ? true : undefined}>
                  <FieldLabel htmlFor="plan-code">Code</FieldLabel>
                  <Input
                    id="plan-code"
                    placeholder="pro"
                    disabled={isSubmitting || isEdit}
                    aria-invalid={errors.code ? true : undefined}
                    {...register('code')}
                  />
                  <FieldError errors={[errors.code]} />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="plan-description">Description (optional)</FieldLabel>
                <Textarea
                  id="plan-description"
                  rows={2}
                  disabled={isSubmitting}
                  {...register('description')}
                />
                <FieldError errors={[errors.description]} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field data-invalid={errors.priceNaira ? true : undefined}>
                  <FieldLabel htmlFor="plan-price">Price (₦)</FieldLabel>
                  <Input
                    id="plan-price"
                    type="number"
                    min={0}
                    step="1"
                    inputMode="decimal"
                    disabled={isSubmitting}
                    {...register('priceNaira', { valueAsNumber: true })}
                  />
                  <FieldError errors={[errors.priceNaira]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="plan-interval">Interval</FieldLabel>
                  <Select
                    value={watch('interval')}
                    onValueChange={(v) =>
                      setValue('interval', v as 'month' | 'year', { shouldDirty: true })
                    }
                    disabled={isSubmitting}
                  >
                    <SelectTrigger id="plan-interval" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="month">Monthly</SelectItem>
                      <SelectItem value="year">Yearly</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field data-invalid={errors.trialDays ? true : undefined}>
                  <FieldLabel htmlFor="plan-trial">Trial days</FieldLabel>
                  <Input
                    id="plan-trial"
                    type="number"
                    min={0}
                    step="1"
                    disabled={isSubmitting}
                    {...register('trialDays', { valueAsNumber: true })}
                  />
                  <FieldError errors={[errors.trialDays]} />
                </Field>
              </div>

              <Field data-invalid={errors.commissionPct ? true : undefined}>
                <FieldLabel htmlFor="plan-commission">Commission % (optional)</FieldLabel>
                <Input
                  id="plan-commission"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  disabled={isSubmitting}
                  {...register('commissionPct', {
                    setValueAs: (v) => (v === '' ? undefined : Number(v)),
                  })}
                />
                <FieldDescription>
                  The vendor&rsquo;s platform fee while subscribed and active. Leave blank to fall
                  back to the platform default.
                </FieldDescription>
                <FieldError errors={[errors.commissionPct]} />
              </Field>

              <Field>
                <FieldLabel>Features included</FieldLabel>
                <FeatureChecklist
                  value={watch('features')}
                  onChange={(next) => setValue('features', next, { shouldDirty: true })}
                  disabled={isSubmitting}
                  audience={watch('audience')}
                />
              </Field>

              <Field orientation="horizontal">
                <FieldLabel htmlFor="plan-active">Active</FieldLabel>
                <Switch
                  id="plan-active"
                  checked={watch('isActive')}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) =>
                    setValue('isActive', checked, { shouldDirty: true })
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
          <Button type="submit" form="plan-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            {isEdit ? 'Save changes' : 'Create plan'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
