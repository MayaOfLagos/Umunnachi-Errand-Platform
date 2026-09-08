'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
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
import { extendVendorSubscription } from '../_lib/actions';

export interface ExtendSubscriptionDialogProps {
  vendorId: string;
  vendorName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ExtendSubscriptionDialog({
  vendorId,
  vendorName,
  open,
  onOpenChange,
}: ExtendSubscriptionDialogProps) {
  const [days, setDays] = React.useState('7');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setDays('7');
      setNote('');
      setError(null);
    }
  }, [open]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(days);
    if (!Number.isInteger(n) || n === 0) {
      setError('Enter a non-zero whole number of days (negative to shorten).');
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await extendVendorSubscription({
        vendorId,
        days: n,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({
          title: "Couldn't extend subscription",
          description: result.error,
          type: 'error',
        });
        return;
      }
      toast.add({
        title: n > 0 ? 'Subscription extended' : 'Subscription shortened',
        description: `${vendorName} · ${n > 0 ? '+' : ''}${n} days`,
        type: 'success',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-sm">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Extend subscription</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Moves {vendorName}&rsquo;s current period end. Use a negative number to shorten it.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="extend-subscription-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="extend-days">Days</FieldLabel>
                <Input
                  id="extend-days"
                  type="number"
                  step="1"
                  disabled={isSubmitting}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="extend-note">Note (optional)</FieldLabel>
                <Textarea
                  id="extend-note"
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
          <Button type="submit" form="extend-subscription-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Extend
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
