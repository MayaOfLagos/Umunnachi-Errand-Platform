'use client';

/**
 * The field set. Two layers:
 *
 * 1. Inputs: `MoneyInput` (₦, kobo under the hood), `PhoneInput` (E.164), `OtpInput`
 *    (six boxes). Plain controlled components; 16px on phones.
 * 2. react-hook-form fields: `InputField`, `TextareaField`, `SelectField`, `SwitchField`,
 *    `MoneyField`, `PhoneField` — label + control + help + error in one line of JSX.
 *
 *   const form = useForm<Values>({ resolver: zodResolver(schema) });
 *   <InputField control={form.control} name="name" label="Item name" help="As customers see it" />
 *   <MoneyField control={form.control} name="price_kobo" label="Price" />
 */
import * as React from 'react';
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/* Inputs on phones are 16px so iOS does not zoom; 14px from md. */
const INPUT = 'h-11 rounded-control bg-surface px-3.5 text-base md:h-10 md:text-sm';

// ---------------------------------------------------------------------------
// MoneyInput
// ---------------------------------------------------------------------------

export interface MoneyInputProps extends Omit<
  React.ComponentProps<'input'>,
  'value' | 'onChange' | 'type'
> {
  /** Integer kobo; null when empty. */
  value: number | null;
  onChange: (kobo: number | null) => void;
  /** Allow kobo (two decimals). Default whole naira. */
  allowKobo?: boolean;
}

function koboToText(kobo: number | null, allowKobo: boolean): string {
  if (kobo == null) return '';
  const n = kobo / 100;
  return allowKobo
    ? n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(n).toLocaleString('en-NG');
}

function textToKobo(text: string, allowKobo: boolean): number | null {
  const cleaned = text.replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const n = Number(allowKobo ? cleaned : cleaned.split('.')[0]);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

/** `₦` prefix, grouping on blur, digits-only keyboard. */
export function MoneyInput({
  value,
  onChange,
  allowKobo = false,
  className,
  onBlur,
  onFocus,
  ...props
}: MoneyInputProps) {
  const [text, setText] = React.useState(() => koboToText(value, allowKobo));
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    if (!focused) setText(koboToText(value, allowKobo));
  }, [value, allowKobo, focused]);

  return (
    <InputGroup className={cn(INPUT, 'px-0', className)}>
      <InputGroupAddon>
        <InputGroupText className="text-text-muted font-semibold">₦</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        {...props}
        type="text"
        inputMode={allowKobo ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          onChange(textToKobo(raw, allowKobo));
        }}
        onFocus={(e) => {
          setFocused(true);
          setText(value == null ? '' : String(allowKobo ? value / 100 : Math.round(value / 100)));
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          setText(koboToText(value, allowKobo));
          onBlur?.(e);
        }}
        className="text-base tabular-nums md:text-sm"
      />
    </InputGroup>
  );
}

// ---------------------------------------------------------------------------
// PhoneInput
// ---------------------------------------------------------------------------

export interface Country {
  code: string;
  dial: string;
  flag: string;
  label: string;
}

export const DEFAULT_COUNTRIES: Country[] = [
  { code: 'NG', dial: '+234', flag: '🇳🇬', label: 'Nigeria' },
  { code: 'GB', dial: '+44', flag: '🇬🇧', label: 'United Kingdom' },
  { code: 'US', dial: '+1', flag: '🇺🇸', label: 'United States' },
  { code: 'GH', dial: '+233', flag: '🇬🇭', label: 'Ghana' },
];

export interface PhoneInputProps {
  /** E.164, e.g. "+2348012345678"; "+234" alone means no digits yet. */
  value: string;
  onChange: (e164: string) => void;
  countries?: Country[];
  defaultCountry?: string;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  id?: string;
  'aria-invalid'?: boolean;
  className?: string;
}

function splitE164(value: string, countries: Country[], defaultDial: string) {
  const match = countries
    .slice()
    .sort((a, b) => b.dial.length - a.dial.length)
    .find((c) => value.startsWith(c.dial));
  if (match) return { dial: match.dial, national: value.slice(match.dial.length) };
  return { dial: defaultDial, national: value.startsWith('+') ? '' : value.replace(/\D/g, '') };
}

/** Country code + national number. A leading 0 is dropped (0801… → +234801…). */
export function PhoneInput({
  value,
  onChange,
  countries = DEFAULT_COUNTRIES,
  defaultCountry = 'NG',
  placeholder = '801 234 5678',
  disabled,
  autoFocus,
  id,
  className,
  ...aria
}: PhoneInputProps) {
  const defaultDial = React.useMemo(
    () => countries.find((c) => c.code === defaultCountry)?.dial ?? '+234',
    [countries, defaultCountry],
  );
  const { dial, national } = React.useMemo(
    () => splitE164(value, countries, defaultDial),
    [value, countries, defaultDial],
  );

  return (
    <InputGroup className={cn(INPUT, 'px-0', className)} aria-invalid={aria['aria-invalid']}>
      <InputGroupAddon className="pl-1">
        <NativeSelect
          value={dial}
          onChange={(e) => onChange(`${e.target.value}${national}`)}
          disabled={disabled}
          aria-label="Country code"
          size="sm"
          className="bg-surface-2 h-8 border-0 pl-2 pr-7 text-[14px] font-semibold shadow-none"
        >
          {countries.map((c) => (
            <NativeSelectOption key={`${c.code}-${c.dial}`} value={c.dial}>
              {c.flag} {c.dial}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </InputGroupAddon>
      <InputGroupInput
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        autoFocus={autoFocus}
        value={national}
        onChange={(e) => {
          let digits = e.target.value.replace(/\D/g, '');
          if (digits.startsWith('0')) digits = digits.slice(1);
          onChange(`${dial}${digits}`);
        }}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={aria['aria-invalid']}
        className="text-base tabular-nums md:text-sm"
      />
    </InputGroup>
  );
}

// ---------------------------------------------------------------------------
// OtpInput
// ---------------------------------------------------------------------------

export interface OtpInputProps {
  value: string;
  onChange: (code: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  'aria-invalid'?: boolean;
  className?: string;
  /** Fires when the user finishes typing / pasting a full-length code. */
  onComplete?: (code: string) => void;
}

/** Six boxes: auto-advance, paste the whole code, backspace walks back. */
export function OtpInput({
  value,
  onChange,
  length = 6,
  disabled,
  autoFocus,
  className,
  onComplete,
  ...aria
}: OtpInputProps) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([]);

  const setDigit = (index: number, digit: string) => {
    const arr = value.padEnd(length, ' ').split('');
    arr[index] = digit || ' ';
    const next = arr.join('').replace(/ /g, '').slice(0, length);
    onChange(next);
    if (next.length === length) onComplete?.(next);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    refs.current[Math.min(pasted.length, length - 1)]?.focus();
    if (pasted.length === length) onComplete?.(pasted);
  };

  return (
    <div
      className={cn('flex justify-between gap-2', className)}
      role="group"
      aria-label="One-time code"
    >
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          size={1}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          value={value[i] ?? ''}
          onChange={(e) => {
            const raw = e.target.value.replace(/\D/g, '');
            if (!raw) return setDigit(i, '');
            setDigit(i, raw.slice(-1));
            if (i < length - 1) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowRight' && i < length - 1) refs.current[i + 1]?.focus();
          }}
          onPaste={handlePaste}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={aria['aria-invalid']}
          className={cn(
            'rounded-control border-hairline bg-surface text-text h-14 min-w-0 max-w-12 flex-1 basis-0 border text-center text-2xl font-bold tabular-nums transition-[border-color,box-shadow]',
            'focus:border-accent focus:ring-3 focus:ring-accent/25 aria-invalid:border-danger focus:outline-none disabled:opacity-50',
          )}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// react-hook-form fields
// ---------------------------------------------------------------------------

interface BaseFieldProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
  label: React.ReactNode;
  help?: React.ReactNode;
  className?: string;
  disabled?: boolean;
}

function useRhf<T extends FieldValues>({
  control,
  name,
  disabled,
}: Pick<BaseFieldProps<T>, 'control' | 'name' | 'disabled'>) {
  const id = React.useId();
  const { field, fieldState } = useController({ control, name, disabled });
  const error = fieldState.error?.message;
  return { id, field, error, invalid: Boolean(fieldState.error) };
}

function FieldFrame({
  id,
  label,
  help,
  error,
  className,
  children,
}: {
  id: string;
  label: React.ReactNode;
  help?: React.ReactNode;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Field className={className} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id} className="text-[13.5px] font-medium">
        {label}
      </FieldLabel>
      {children}
      {help && !error && <FieldDescription className="text-[12.5px]">{help}</FieldDescription>}
      {error && <FieldError className="text-[12.5px]">{error}</FieldError>}
    </Field>
  );
}

export function InputField<T extends FieldValues>({
  control,
  name,
  label,
  help,
  className,
  disabled,
  ...input
}: BaseFieldProps<T> & Omit<React.ComponentProps<'input'>, 'name'>) {
  const { id, field, error, invalid } = useRhf({ control, name, disabled });
  return (
    <FieldFrame id={id} label={label} help={help} error={error} className={className}>
      <Input
        {...input}
        {...field}
        id={id}
        value={field.value ?? ''}
        aria-invalid={invalid || undefined}
        className={INPUT}
      />
    </FieldFrame>
  );
}

export function TextareaField<T extends FieldValues>({
  control,
  name,
  label,
  help,
  className,
  disabled,
  ...input
}: BaseFieldProps<T> & Omit<React.ComponentProps<'textarea'>, 'name'>) {
  const { id, field, error, invalid } = useRhf({ control, name, disabled });
  return (
    <FieldFrame id={id} label={label} help={help} error={error} className={className}>
      <Textarea
        {...input}
        {...field}
        id={id}
        value={field.value ?? ''}
        aria-invalid={invalid || undefined}
        className="rounded-control bg-surface min-h-24 px-3.5 py-2.5 text-base md:text-sm"
      />
    </FieldFrame>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export function SelectField<T extends FieldValues>({
  control,
  name,
  label,
  help,
  className,
  disabled,
  options,
  placeholder,
}: BaseFieldProps<T> & { options: readonly SelectOption[]; placeholder?: string }) {
  const { id, field, error, invalid } = useRhf({ control, name, disabled });
  return (
    <FieldFrame id={id} label={label} help={help} error={error} className={className}>
      <NativeSelect
        {...field}
        id={id}
        value={field.value ?? ''}
        aria-invalid={invalid || undefined}
        className={cn(INPUT, 'w-full')}
      >
        {placeholder && (
          <NativeSelectOption value="" disabled>
            {placeholder}
          </NativeSelectOption>
        )}
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </FieldFrame>
  );
}

export function SwitchField<T extends FieldValues>({
  control,
  name,
  label,
  help,
  className,
  disabled,
}: BaseFieldProps<T>) {
  const { id, field, error } = useRhf({ control, name, disabled });
  return (
    <Field
      orientation="horizontal"
      className={cn(
        'rounded-control bg-surface-2 items-center justify-between gap-4 px-4 py-3',
        className,
      )}
    >
      <div className="min-w-0">
        <FieldLabel htmlFor={id} className="text-[14px] font-medium">
          {label}
        </FieldLabel>
        {help && <FieldDescription className="text-[12.5px]">{help}</FieldDescription>}
        {error && <FieldError className="text-[12.5px]">{error}</FieldError>}
      </div>
      <Switch
        id={id}
        checked={Boolean(field.value)}
        onCheckedChange={field.onChange}
        onBlur={field.onBlur}
        disabled={field.disabled}
        name={field.name}
      />
    </Field>
  );
}

export function MoneyField<T extends FieldValues>({
  control,
  name,
  label,
  help,
  className,
  disabled,
  allowKobo,
  placeholder,
}: BaseFieldProps<T> & { allowKobo?: boolean; placeholder?: string }) {
  const { id, field, error, invalid } = useRhf({ control, name, disabled });
  return (
    <FieldFrame id={id} label={label} help={help} error={error} className={className}>
      <MoneyInput
        id={id}
        value={typeof field.value === 'number' ? field.value : null}
        onChange={field.onChange}
        onBlur={field.onBlur}
        disabled={field.disabled}
        allowKobo={allowKobo}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
      />
    </FieldFrame>
  );
}

export function PhoneField<T extends FieldValues>({
  control,
  name,
  label,
  help,
  className,
  disabled,
}: BaseFieldProps<T>) {
  const { id, field, error, invalid } = useRhf({ control, name, disabled });
  return (
    <FieldFrame id={id} label={label} help={help} error={error} className={className}>
      <PhoneInput
        id={id}
        value={typeof field.value === 'string' ? field.value : '+234'}
        onChange={field.onChange}
        disabled={field.disabled}
        aria-invalid={invalid || undefined}
      />
    </FieldFrame>
  );
}
