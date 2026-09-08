'use client';

/**
 * A plain integer field bound to react-hook-form. The kit's `InputField` spreads
 * `{...field}` after `{...input}`, so `field.onChange` (which stores the raw event / string)
 * always wins over a custom `onChange` — wrong for a numeric value a zod `z.number()`
 * schema needs to see as a number while the vendor is still typing. This coerces on every
 * keystroke instead.
 */
import * as React from 'react';
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface NumberFieldProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
  label: React.ReactNode;
  help?: React.ReactNode;
  min?: number;
  max?: number;
  className?: string;
}

export function NumberField<T extends FieldValues>({
  control,
  name,
  label,
  help,
  min,
  max,
  className,
}: NumberFieldProps<T>) {
  const id = React.useId();
  const { field, fieldState } = useController({ control, name });
  const error = fieldState.error?.message;
  const value = typeof field.value === 'number' ? field.value : Number(field.value ?? 0);

  return (
    <Field className={className} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id} className="text-[13.5px] font-medium">
        {label}
      </FieldLabel>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const n = e.target.value === '' ? 0 : Math.trunc(Number(e.target.value));
          field.onChange(Number.isFinite(n) ? n : 0);
        }}
        onBlur={field.onBlur}
        aria-invalid={Boolean(error) || undefined}
        className={cn('rounded-control bg-surface h-11 px-3.5 text-base md:h-10 md:text-sm')}
      />
      {help && !error && <FieldDescription className="text-[12.5px]">{help}</FieldDescription>}
      {error && <FieldError className="text-[12.5px]">{error}</FieldError>}
    </Field>
  );
}
