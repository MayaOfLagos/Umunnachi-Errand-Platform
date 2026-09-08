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
import { BILLING_MODE_LABELS } from '@/components/vendor-admin/_lib/labels';
import { setVendorBillingOverride } from '../_lib/actions';
import type { PlanOption, VendorBillingRow } from '../_lib/queries';

type Mode = 'platform_pct' | 'subscription' | 'custom_pct' | 'exempt';

export interface BillingOverrideDialogProps {
  vendorId: string;
  vendorName: string;
  billing: VendorBillingRow | null;
  plans: PlanOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BillingOverrideDialog({
  vendorId,
  vendorName,
  billing,
  plans,
  open,
  onOpenChange,
}: BillingOverrideDialogProps) {
  const [mode, setMode] = React.useState<Mode>((billing?.override_mode as Mode) ?? 'platform_pct');
  const [planId, setPlanId] = React.useState<string>(billing?.override_plan_id ?? '');
  const [feePct, setFeePct] = React.useState<string>(
    billing?.override_fee_pct != null ? String(billing.override_fee_pct) : '',
  );
  const [note, setNote] = React.useState(billing?.override_note ?? '');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setMode((billing?.override_mode as Mode) ?? 'platform_pct');
      setPlanId(billing?.override_plan_id ?? '');
      setFeePct(billing?.override_fee_pct != null ? String(billing.override_fee_pct) : '');
      setNote(billing?.override_note ?? '');
      setError(null);
    }
  }, [open, billing]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'custom_pct' && (feePct.trim() === '' || Number.isNaN(Number(feePct)))) {
      setError('Enter a fee percentage between 0 and 100.');
      return;
    }
    if (mode === 'subscription' && !planId) {
      setError('Pick a plan for subscription mode.');
      return;
    }
    startTransition(async () => {
      const result = await setVendorBillingOverride({
        vendorId,
        mode,
        customFeePct: mode === 'custom_pct' ? Number(feePct) : undefined,
        planId: mode === 'subscription' ? planId : undefined,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: "Couldn't set override", description: result.error, type: 'error' });
        return;
      }
      toast.add({ title: 'Billing override set', description: vendorName, type: 'success' });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Set billing override</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Overrides the resolved mode and fee for {vendorName} until cleared.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="billing-override-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="billing-mode">Mode</FieldLabel>
                <Select
                  value={mode}
                  onValueChange={(v) => setMode(v as Mode)}
                  disabled={isSubmitting}
                >
                  <SelectTrigger id="billing-mode" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(BILLING_MODE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              {mode === 'custom_pct' && (
                <Field>
                  <FieldLabel htmlFor="billing-fee">Fee percentage</FieldLabel>
                  <Input
                    id="billing-fee"
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    inputMode="decimal"
                    disabled={isSubmitting}
                    value={feePct}
                    onChange={(e) => setFeePct(e.target.value)}
                  />
                </Field>
              )}

              {mode === 'subscription' && (
                <Field>
                  <FieldLabel htmlFor="billing-plan">Plan</FieldLabel>
                  <Select value={planId} onValueChange={setPlanId} disabled={isSubmitting}>
                    <SelectTrigger id="billing-plan" className="w-full">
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
              )}

              <Field>
                <FieldLabel htmlFor="billing-note">Note (optional)</FieldLabel>
                <Textarea
                  id="billing-note"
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
          <Button type="submit" form="billing-override-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Save override
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
