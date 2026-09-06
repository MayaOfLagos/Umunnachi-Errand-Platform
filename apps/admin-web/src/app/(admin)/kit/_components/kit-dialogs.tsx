'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BanIcon, CheckIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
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
} from '@/components/admin/responsive-dialog';
import type { ActionResult } from '@/lib/actions';
import { kitPing, type KitPingOutput } from '../_lib/actions';
import { KitLabel } from './kit-section';

// ---------------------------------------------------------------------------
// ConfirmDialog — four outcomes through the real adminAction
// ---------------------------------------------------------------------------

export function KitConfirmDialogs() {
  const [last, setLast] = React.useState<ActionResult<KitPingOutput> | null>(null);

  const run = async (input: Parameters<typeof kitPing>[0]) => {
    const result = await kitPing(input);
    setLast(result);
    return result;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <ConfirmDialog
          trigger={
            <Button variant="outline">
              <CheckIcon />
              Approve payout
            </Button>
          }
          title="Approve this payout?"
          description="₦42,500 is sent to Eke Kitchen's GTBank account. Paystack confirms within a minute."
          confirmLabel="Approve payout"
          onConfirm={() => run({ label: 'approve payout', outcome: 'ok' })}
          successToast={{
            title: 'Payout approved',
            description: 'Eke Kitchen · ₦42,500 · processing',
          }}
        />

        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <BanIcon />
              Suspend vendor
            </Button>
          }
          variant="destructive"
          title="Suspend Eke Kitchen?"
          description="The vendor disappears from customers until reinstated. Orders already accepted continue."
          confirmLabel="Suspend vendor"
          requireReason={{ placeholder: 'e.g. Three hygiene complaints this week' }}
          typedConfirmation="SUSPEND"
          onConfirm={(reason) => run({ label: 'suspend vendor', reason, outcome: 'ok' })}
          successToast={(data) => ({
            title: 'Vendor suspended',
            description: `Reason recorded: ${(data as KitPingOutput).reason ?? '—'}`,
          })}
        />

        <ConfirmDialog
          trigger={<Button variant="outline">Action that is rejected</Button>}
          title="Refund ₦12,000?"
          description="The RPC raises an exception; the message comes back verbatim and the dialog stays open."
          confirmLabel="Refund"
          onConfirm={() => run({ label: 'refund', outcome: 'reject' })}
        />

        <ConfirmDialog
          trigger={<Button variant="outline">Action without permission</Button>}
          title="Grant admin role?"
          description="Simulates Postgres 42501 from has_role — mapped to a plain-English error."
          confirmLabel="Grant"
          onConfirm={() => run({ label: 'grant role', outcome: 'forbidden' })}
        />
      </div>

      <div>
        <KitLabel>Last ActionResult</KitLabel>
        <pre className="bg-muted/50 mt-1 max-h-40 overflow-auto rounded-lg border p-3 font-mono text-xs">
          {last ? JSON.stringify(last, null, 2) : 'Run one of the actions above.'}
        </pre>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ResponsiveDialog — Field form with react-hook-form + zod
// ---------------------------------------------------------------------------

const vendorSchema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters').max(60),
  category: z.enum(['food', 'groceries', 'pharmacy', 'other']),
  tagline: z.string().trim().max(120).optional(),
});
type VendorForm = z.infer<typeof vendorSchema>;

export function KitResponsiveDialog() {
  const [open, setOpen] = React.useState(false);
  const form = useForm<VendorForm>({
    resolver: zodResolver(vendorSchema),
    defaultValues: { name: '', category: 'food', tagline: '' },
  });
  const { register, handleSubmit, formState, reset } = form;
  const { errors, isSubmitting } = formState;

  const onSubmit = handleSubmit(async (values) => {
    const result = await kitPing({ label: `create vendor ${values.name}`, outcome: 'ok' });
    if (!result.ok) {
      toast.add({ title: "Couldn't create vendor", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: 'Vendor created',
      description: `${values.name} · ${values.category}`,
      type: 'success',
    });
    reset();
    setOpen(false);
  });

  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen}>
      <ResponsiveDialogTrigger asChild>
        <Button>
          <PlusIcon />
          New vendor
        </Button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>New vendor</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Dialog on desktop, drawer on mobile — resize the window.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <form id="kit-vendor-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field data-invalid={errors.name ? true : undefined}>
                <FieldLabel htmlFor="kit-vendor-name">Name</FieldLabel>
                <Input
                  id="kit-vendor-name"
                  placeholder="Eke Kitchen"
                  aria-invalid={errors.name ? true : undefined}
                  disabled={isSubmitting}
                  {...register('name')}
                />
                <FieldError errors={[errors.name]} />
              </Field>
              <Field data-invalid={errors.category ? true : undefined}>
                <FieldLabel htmlFor="kit-vendor-category">Category</FieldLabel>
                <NativeSelect
                  id="kit-vendor-category"
                  className="w-full"
                  disabled={isSubmitting}
                  {...register('category')}
                >
                  <NativeSelectOption value="food">Food</NativeSelectOption>
                  <NativeSelectOption value="groceries">Groceries</NativeSelectOption>
                  <NativeSelectOption value="pharmacy">Pharmacy</NativeSelectOption>
                  <NativeSelectOption value="other">Other</NativeSelectOption>
                </NativeSelect>
                <FieldError errors={[errors.category]} />
              </Field>
              <Field data-invalid={errors.tagline ? true : undefined}>
                <FieldLabel htmlFor="kit-vendor-tagline">Tagline</FieldLabel>
                <Textarea
                  id="kit-vendor-tagline"
                  placeholder="Hot jollof, every market day"
                  rows={2}
                  disabled={isSubmitting}
                  {...register('tagline')}
                />
                <FieldDescription>
                  Shown under the vendor name in the customer app.
                </FieldDescription>
                <FieldError errors={[errors.tagline]} />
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
          <Button type="submit" form="kit-vendor-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Create vendor
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export function KitToasts() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          toast.add({
            title: 'Vendor suspended',
            description: 'Eke Kitchen is hidden from customers.',
            type: 'success',
          })
        }
      >
        success
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          toast.add({
            title: 'Payout failed',
            description: 'Paystack: insufficient balance. Top up and retry.',
            type: 'error',
          })
        }
      >
        error
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          toast.add({
            title: 'Runner offline',
            description: 'Chidi went offline mid-delivery.',
            type: 'warning',
          })
        }
      >
        warning
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          toast.add({
            title: 'Settings saved',
            description: 'Awaiting a second approval.',
            type: 'info',
          })
        }
      >
        info
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          toast.promise(new Promise((resolve) => setTimeout(resolve, 1500)), {
            loading: { title: 'Re-dispatching…' },
            success: { title: 'Runner found', description: 'Offer sent to Emeka (1.2 km).' },
            error: { title: 'Dispatch failed' },
          })
        }
      >
        promise
      </Button>
    </div>
  );
}
