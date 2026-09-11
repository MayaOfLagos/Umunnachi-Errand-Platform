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
      commissionMaxNaira: undefined,
      payoutSpeed: 'next_day',
      payoutFeeNaira: 0,
      dispatchBoost: 0,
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
    commissionMaxNaira:
      plan.commission_max_kobo != null ? plan.commission_max_kobo / 100 : undefined,
    payoutSpeed: (plan.payout_speed as 'next_day' | 'same_day' | 'instant') ?? 'next_day',
    payoutFeeNaira: (plan.payout_fee_kobo ?? 0) / 100,
    dispatchBoost: plan.dispatch_boost ?? 0,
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
            Plans are never deleted; deactivating hides a plan from the people who can buy it and
            keeps past invoices intact.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="plan-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="plan-audience">Sold to</FieldLabel>
                <Select
                  value={watch('audience')}
                  onValueChange={(v) => {
                    const next = v as 'vendor' | 'runner';
                    setValue('audience', next, { shouldDirty: true });
                    // The two audiences do not share a single feature key, so
                    // carrying a tick across would send `unknown_feature` and
                    // lose the operator's work on save.
                    setValue('features', [], { shouldDirty: true });
                  }}
                  disabled={isSubmitting || isEdit}
                >
                  <SelectTrigger id="plan-audience" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="vendor">Vendors</SelectItem>
                    <SelectItem value="runner">Runners</SelectItem>
                  </SelectContent>
                </Select>
                <FieldDescription>
                  {isEdit
                    ? 'Fixed once a plan exists — a plan with subscribers cannot change sides, and one without would silently change what its features mean.'
                    : 'Decides which feature keys the plan may list and which surfaces offer it.'}
                </FieldDescription>
              </Field>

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
                  {watch('audience') === 'runner'
                    ? 'What Errand takes from each trip while this plan is live. Leave blank to fall back to the platform default.'
                    : 'The vendor’s platform fee while subscribed and active. Leave blank to fall back to the platform default.'}
                </FieldDescription>
                <FieldError errors={[errors.commissionPct]} />
              </Field>

              {watch('audience') === 'runner' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={errors.commissionMaxNaira ? true : undefined}>
                    <FieldLabel htmlFor="plan-cap">Commission cap (₦)</FieldLabel>
                    <Input
                      id="plan-cap"
                      type="number"
                      min={0}
                      step="1"
                      inputMode="decimal"
                      disabled={isSubmitting}
                      {...register('commissionMaxNaira', {
                        setValueAs: (v) => (v === '' ? undefined : Number(v)),
                      })}
                    />
                    <FieldDescription>
                      The most Errand may take from one trip, however long it is. This is the number
                      riders repeat to each other.
                    </FieldDescription>
                    <FieldError errors={[errors.commissionMaxNaira]} />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="plan-payout-speed">Payout speed</FieldLabel>
                    <Select
                      value={watch('payoutSpeed') ?? 'next_day'}
                      onValueChange={(v) =>
                        setValue('payoutSpeed', v as 'next_day' | 'same_day' | 'instant', {
                          shouldDirty: true,
                        })
                      }
                      disabled={isSubmitting}
                    >
                      <SelectTrigger id="plan-payout-speed" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="next_day">Next day</SelectItem>
                        <SelectItem value="same_day">Same day</SelectItem>
                        <SelectItem value="instant">Instant</SelectItem>
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      Next-day payouts are free at every tier — payouts are a basic, not a lever.
                    </FieldDescription>
                  </Field>

                  <Field data-invalid={errors.payoutFeeNaira ? true : undefined}>
                    <FieldLabel htmlFor="plan-payout-fee">Instant-payout fee (₦)</FieldLabel>
                    <Input
                      id="plan-payout-fee"
                      type="number"
                      min={0}
                      step="1"
                      inputMode="decimal"
                      disabled={isSubmitting}
                      {...register('payoutFeeNaira', {
                        setValueAs: (v) => (v === '' ? 0 : Number(v)),
                      })}
                    />
                    <FieldDescription>Charged only for same-minute withdrawal.</FieldDescription>
                    <FieldError errors={[errors.payoutFeeNaira]} />
                  </Field>

                  <Field data-invalid={errors.dispatchBoost ? true : undefined}>
                    <FieldLabel htmlFor="plan-boost">Dispatch boost</FieldLabel>
                    <Input
                      id="plan-boost"
                      type="number"
                      min={0}
                      max={2}
                      step="1"
                      disabled={isSubmitting}
                      {...register('dispatchBoost', {
                        setValueAs: (v) => (v === '' ? 0 : Number(v)),
                      })}
                    />
                    <FieldDescription>
                      0, 1 or 2 — and no higher. A tie-break inside the same distance band{' '}
                      <em>and</em> the same grade. The gap between two grades is 10, so money can
                      never put a worse rider ahead of a better one.
                    </FieldDescription>
                    <FieldError errors={[errors.dispatchBoost]} />
                  </Field>
                </div>
              )}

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
