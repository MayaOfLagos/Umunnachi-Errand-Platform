'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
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
import { setVendorSubscription } from '../_lib/actions';
import type { PlanOption, VendorBillingRow } from '../_lib/queries';

const STATUSES = ['trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired'] as const;

export interface AssignSubscriptionDialogProps {
  vendorId: string;
  vendorName: string;
  billing: VendorBillingRow | null;
  plans: PlanOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AssignSubscriptionDialog({
  vendorId,
  vendorName,
  billing,
  plans,
  open,
  onOpenChange,
}: AssignSubscriptionDialogProps) {
  const isReplace = Boolean(billing?.subscription_id);
  const [planId, setPlanId] = React.useState(billing?.plan_id ?? '');
  const [status, setStatus] = React.useState<(typeof STATUSES)[number]>('active');
  const [periodEnd, setPeriodEnd] = React.useState('');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setPlanId(billing?.plan_id ?? '');
      setStatus('active');
      setPeriodEnd('');
      setNote('');
      setError(null);
    }
  }, [open, billing]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planId) {
      setError('Pick a plan.');
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await setVendorSubscription({
        vendorId,
        planId,
        status,
        periodEnd: periodEnd ? new Date(periodEnd).toISOString() : undefined,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: "Couldn't set subscription", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: isReplace ? 'Subscription replaced' : 'Subscription assigned',
        description: vendorName,
        type: 'success',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>
            {isReplace ? 'Replace subscription' : 'Assign subscription'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Puts {vendorName} directly on a plan, bypassing checkout.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="assign-subscription-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="sub-plan">Plan</FieldLabel>
                <Select value={planId} onValueChange={setPlanId} disabled={isSubmitting}>
                  <SelectTrigger id="sub-plan" className="w-full">
                    <SelectValue placeholder="Choose a plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="sub-status">Status</FieldLabel>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as (typeof STATUSES)[number])}
                  disabled={isSubmitting}
                >
                  <SelectTrigger id="sub-status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="sub-period-end">Period end (optional)</FieldLabel>
                <Input
                  id="sub-period-end"
                  type="date"
                  disabled={isSubmitting}
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="sub-note">Note (optional)</FieldLabel>
                <Textarea
                  id="sub-note"
                  rows={2}
                  disabled={isSubmitting}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Shown in the vendor audit log."
                />
              </Field>

              <FieldError errors={[error ? { message: error } : undefined]} />
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="assign-subscription-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            {isReplace ? 'Replace' : 'Assign'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
