'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FlagIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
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
import { flagReferral } from '../_lib/actions';
import { REFERRAL_FLAGS, referralFlagMeta } from '../_lib/flags';
import type { ReferralRow } from '../_lib/queries';

const flagFormSchema = z.object({
  flag: z.enum(REFERRAL_FLAGS),
  note: z.string().trim().min(3, 'Add a short note — it shows in the audit log'),
});
type FlagFormValues = z.infer<typeof flagFormSchema>;

export interface FlagReferralDialogProps {
  referral: ReferralRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FlagReferralDialog({ referral, open, onOpenChange }: FlagReferralDialogProps) {
  const form = useForm<FlagFormValues>({
    resolver: zodResolver(flagFormSchema),
    defaultValues: { flag: 'other', note: '' },
  });
  const { register, handleSubmit, watch, formState, reset } = form;
  const { errors, isSubmitting } = formState;

  React.useEffect(() => {
    if (open) reset({ flag: 'other', note: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, referral?.id]);

  const onSubmit = handleSubmit(async (values) => {
    if (!referral?.id) return;
    const result = await flagReferral({ id: referral.id, flag: values.flag, note: values.note });
    if (!result.ok) {
      toast.add({ title: "Couldn't flag referral", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: 'Referral flagged',
      description: referralFlagMeta(values.flag).label,
      type: 'success',
    });
    onOpenChange(false);
  });

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle className="flex items-center gap-2">
            <FlagIcon className="size-4" />
            Flag referral
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {referral
              ? `${referral.referrer_name ?? 'Referrer'} → ${referral.invitee_name ?? 'Invitee'}`
              : 'Pick the reason and add a short note.'}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <form id="flag-referral-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field data-invalid={errors.flag ? true : undefined}>
                <FieldLabel htmlFor="flag-select">Reason</FieldLabel>
                <NativeSelect
                  id="flag-select"
                  className="w-full"
                  disabled={isSubmitting}
                  {...register('flag')}
                >
                  {REFERRAL_FLAGS.map((f) => (
                    <NativeSelectOption key={f} value={f}>
                      {referralFlagMeta(f).label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldDescription>{referralFlagMeta(watch('flag')).hint}</FieldDescription>
                <FieldError errors={[errors.flag]} />
              </Field>
              <Field data-invalid={errors.note ? true : undefined}>
                <FieldLabel htmlFor="flag-note">Note</FieldLabel>
                <Textarea
                  id="flag-note"
                  rows={3}
                  placeholder="What did you see? Shown in the audit log."
                  disabled={isSubmitting}
                  aria-invalid={errors.note ? true : undefined}
                  {...register('note')}
                />
                <FieldError errors={[errors.note]} />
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
          <Button type="submit" form="flag-referral-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Flag referral
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
