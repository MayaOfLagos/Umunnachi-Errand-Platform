'use client';

import * as React from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PencilLineIcon, PlusIcon, Trash2Icon } from 'lucide-react';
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
import { KYC_FIELD_TYPE_LABELS } from '@/components/vendor-admin/_lib/labels';
import { upsertRequirement } from '../_lib/actions';
import { requirementFormSchema, type RequirementFormValues } from '../_lib/schemas';
import type { KycRequirementRow } from '../_lib/queries';

export interface RequirementDialogProps {
  requirement?: KycRequirementRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function defaultsFor(row: KycRequirementRow | null | undefined): RequirementFormValues {
  if (!row) {
    return {
      key: '',
      label: '',
      help: '',
      type: 'text',
      options: [],
      required: true,
      isActive: true,
    };
  }
  return {
    key: row.key,
    label: row.label,
    help: row.help ?? '',
    type: row.type,
    options: ((row.options as { value: string; label: string }[] | null) ?? []).map((o) => ({
      value: o.value,
      label: o.label,
    })),
    required: row.required,
    isActive: row.is_active,
  };
}

export function RequirementDialog({ requirement, open, onOpenChange }: RequirementDialogProps) {
  const isEdit = Boolean(requirement);
  const { register, handleSubmit, watch, setValue, formState, reset, control } =
    useForm<RequirementFormValues>({
      resolver: zodResolver(requirementFormSchema),
      defaultValues: defaultsFor(requirement),
    });
  const { errors, isSubmitting } = formState;
  const { fields, append, remove } = useFieldArray({ control, name: 'options' });

  React.useEffect(() => {
    if (open) reset(defaultsFor(requirement));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, requirement?.key]);

  const type = watch('type');

  const onSubmit = handleSubmit(async (values) => {
    const result = await upsertRequirement(values);
    if (!result.ok) {
      toast.add({ title: "Couldn't save requirement", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: isEdit ? 'Requirement updated' : 'Requirement created',
      description: values.label,
      type: 'success',
    });
    onOpenChange(false);
  });

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle className="flex items-center gap-2">
            {isEdit ? <PencilLineIcon className="size-4" /> : <PlusIcon className="size-4" />}
            {isEdit ? 'Edit requirement' : 'New requirement'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Shown as a step in the vendor&rsquo;s Know-Your-Vendor wizard.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="requirement-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={errors.label ? true : undefined}>
                  <FieldLabel htmlFor="req-label">Label</FieldLabel>
                  <Input
                    id="req-label"
                    placeholder="Government-issued ID"
                    disabled={isSubmitting}
                    {...register('label')}
                  />
                  <FieldError errors={[errors.label]} />
                </Field>
                <Field data-invalid={errors.key ? true : undefined}>
                  <FieldLabel htmlFor="req-key">Key</FieldLabel>
                  <Input
                    id="req-key"
                    placeholder="govt_id"
                    disabled={isSubmitting || isEdit}
                    {...register('key')}
                  />
                  <FieldError errors={[errors.key]} />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="req-help">Help text (optional)</FieldLabel>
                <Textarea id="req-help" rows={2} disabled={isSubmitting} {...register('help')} />
                <FieldError errors={[errors.help]} />
              </Field>

              <Field>
                <FieldLabel htmlFor="req-type">Field type</FieldLabel>
                <Select
                  value={type}
                  onValueChange={(v) => setValue('type', v, { shouldDirty: true })}
                  disabled={isSubmitting || isEdit}
                >
                  <SelectTrigger id="req-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(KYC_FIELD_TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              {type === 'select' && (
                <Field>
                  <FieldLabel>Options</FieldLabel>
                  <div className="flex flex-col gap-2">
                    {fields.map((field, index) => (
                      <div key={field.id} className="flex gap-2">
                        <Input
                          placeholder="value"
                          disabled={isSubmitting}
                          {...register(`options.${index}.value` as const)}
                        />
                        <Input
                          placeholder="Label shown to the vendor"
                          disabled={isSubmitting}
                          {...register(`options.${index}.label` as const)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Remove option"
                          disabled={isSubmitting}
                          onClick={() => remove(index)}
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="self-start"
                      disabled={isSubmitting}
                      onClick={() => append({ value: '', label: '' })}
                    >
                      <PlusIcon /> Add option
                    </Button>
                  </div>
                  <FieldError
                    errors={
                      Array.isArray(errors.options)
                        ? errors.options.flatMap((o) => [o?.value, o?.label])
                        : [errors.options as { message?: string } | undefined]
                    }
                  />
                </Field>
              )}

              <div className="flex flex-wrap gap-6">
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="req-required">Required</FieldLabel>
                  <Switch
                    id="req-required"
                    checked={watch('required')}
                    disabled={isSubmitting}
                    onCheckedChange={(checked) =>
                      setValue('required', checked, { shouldDirty: true })
                    }
                  />
                </Field>
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="req-active">Active</FieldLabel>
                  <Switch
                    id="req-active"
                    checked={watch('isActive')}
                    disabled={isSubmitting}
                    onCheckedChange={(checked) =>
                      setValue('isActive', checked, { shouldDirty: true })
                    }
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
          <Button type="submit" form="requirement-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            {isEdit ? 'Save changes' : 'Create requirement'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
