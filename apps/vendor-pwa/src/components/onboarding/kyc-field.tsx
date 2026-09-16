'use client';

/**
 * Renders the right control for one `kyc_requirements.type`. Plain controlled
 * components (no react-hook-form) — the wizard owns one answer per requirement key
 * and autosaves through `vendor_save_kyc_answer`, which validates by type itself.
 */
import * as React from 'react';
import { CheckCircle2Icon, FileTextIcon, ImageIcon, Loader2Icon, UploadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { PhoneInput } from '@/components/ahia/fields';
import { toast } from '@/components/ahia/toast';
import { cn } from '@/lib/utils';
import { KycImagePreview } from '@/components/onboarding/kyc-file-preview';
import {
  formatFileSize,
  kycFileKind,
  parseKycOptions,
  type KycFieldType,
  type KycFileMeta,
} from '@/components/onboarding/types';

const CONTROL = 'h-11 rounded-control bg-surface px-3.5 text-base md:h-10 md:text-sm';

export interface KycFieldValue {
  value: string | number | boolean | null;
  filePath: string | null;
  fileMeta: KycFileMeta | null;
}

export interface KycFieldProps {
  id: string;
  type: KycFieldType;
  label: string;
  help: string | null;
  required: boolean;
  options: unknown;
  answer: KycFieldValue;
  error?: string | null;
  disabled?: boolean;
  onChange: (value: string | number | boolean | null) => void;
  /** File type only — parent uploads to storage then calls `onChange`-equivalent via `onFile`. */
  onFile?: (file: File) => void;
  /** File type only, for a file that is not drawn inline (a PDF): open it in a tab. */
  onViewFile?: () => void;
  uploading?: boolean;
}

export function KycField({
  id,
  type,
  label,
  help,
  required,
  options,
  answer,
  error,
  disabled,
  onChange,
  onFile,
  onViewFile,
  uploading,
}: KycFieldProps) {
  if (type === 'checkbox') {
    return (
      <Field
        orientation="horizontal"
        data-invalid={error ? true : undefined}
        className="rounded-control bg-surface-2 items-start justify-between gap-4 px-4 py-3.5"
      >
        <div className="min-w-0">
          <FieldLabel htmlFor={id} className="text-[14px] font-medium">
            {label}
            {required && <span className="text-danger ml-1">*</span>}
          </FieldLabel>
          {help && <FieldDescription className="text-[12.5px]">{help}</FieldDescription>}
          {error && <FieldError className="text-[12.5px]">{error}</FieldError>}
        </div>
        <Switch
          id={id}
          checked={answer.value === true}
          onCheckedChange={(checked) => onChange(checked ? true : null)}
          disabled={disabled}
        />
      </Field>
    );
  }

  if (type === 'file') {
    const meta = answer.fileMeta;
    const hasFile = Boolean(answer.filePath);
    const fileKind = hasFile ? kycFileKind(meta?.mime, answer.filePath) : null;
    const isImage = meta?.mime?.startsWith('image/');
    const inputId = `${id}-file`;
    return (
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={inputId} className="text-[13.5px] font-medium">
          {label}
          {required && <span className="text-danger ml-1">*</span>}
        </FieldLabel>
        <div
          className={cn(
            'rounded-control border-hairline flex items-center gap-3 border border-dashed p-3.5',
            hasFile && 'border-solid',
          )}
        >
          <span
            className={cn(
              'rounded-control grid size-10 shrink-0 place-items-center',
              hasFile ? 'bg-good-soft text-good-ink' : 'bg-surface-2 text-text-muted',
            )}
          >
            {uploading ? (
              <Loader2Icon className="size-4 animate-spin" />
            ) : hasFile ? (
              <CheckCircle2Icon className="size-4" />
            ) : isImage === false ? (
              <FileTextIcon className="size-4" />
            ) : (
              <ImageIcon className="size-4" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            {hasFile ? (
              <>
                <p className="truncate text-[13.5px] font-medium">{meta?.name ?? 'Uploaded'}</p>
                <p className="text-text-muted text-[12px]">
                  {formatFileSize(meta?.size) ?? 'Uploaded'}
                </p>
              </>
            ) : (
              <p className="text-text-muted text-[13px]">
                {uploading ? 'Uploading…' : 'JPEG, PNG or PDF, up to 10 MB'}
              </p>
            )}
          </div>
          {hasFile && onViewFile && fileKind !== 'image' && (
            <Button type="button" variant="ghost" size="sm" onClick={onViewFile}>
              View
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            disabled={disabled || uploading}
          >
            <label htmlFor={inputId} className="cursor-pointer">
              <UploadIcon className="size-3.5" />
              {hasFile ? 'Replace' : 'Choose file'}
            </label>
          </Button>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            disabled={disabled || uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              if (file.size > 10 * 1024 * 1024) {
                toast.error('That file is too big', { description: 'Up to 10 MB.' });
                return;
              }
              onFile?.(file);
            }}
          />
        </div>
        {answer.filePath && fileKind === 'image' && !uploading && (
          <KycImagePreview
            key={answer.filePath}
            path={answer.filePath}
            name={meta?.name ?? 'your file'}
          />
        )}
        {help && !error && <FieldDescription className="text-[12.5px]">{help}</FieldDescription>}
        {error && <FieldError className="text-[12.5px]">{error}</FieldError>}
      </Field>
    );
  }

  const frame = (children: React.ReactNode) => (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id} className="text-[13.5px] font-medium">
        {label}
        {required && <span className="text-danger ml-1">*</span>}
      </FieldLabel>
      {children}
      {help && !error && <FieldDescription className="text-[12.5px]">{help}</FieldDescription>}
      {error && <FieldError className="text-[12.5px]">{error}</FieldError>}
    </Field>
  );

  if (type === 'textarea') {
    return frame(
      <Textarea
        id={id}
        value={typeof answer.value === 'string' ? answer.value : ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className="rounded-control bg-surface min-h-28 px-3.5 py-2.5 text-base md:text-sm"
      />,
    );
  }

  if (type === 'select') {
    const opts = parseKycOptions(options);
    return frame(
      <NativeSelect
        id={id}
        value={typeof answer.value === 'string' ? answer.value : ''}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={cn(CONTROL, 'w-full')}
      >
        <NativeSelectOption value="" disabled>
          Pick one
        </NativeSelectOption>
        {opts.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>,
    );
  }

  if (type === 'phone') {
    return frame(
      <PhoneInput
        id={id}
        value={typeof answer.value === 'string' && answer.value ? answer.value : '+234'}
        onChange={(v) => onChange(v)}
        disabled={disabled}
        aria-invalid={Boolean(error)}
      />,
    );
  }

  if (type === 'date') {
    return frame(
      <Input
        id={id}
        type="date"
        value={typeof answer.value === 'string' ? answer.value : ''}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={CONTROL}
      />,
    );
  }

  if (type === 'number') {
    return frame(
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        value={typeof answer.value === 'number' ? String(answer.value) : ''}
        onChange={(e) => {
          const raw = e.target.value;
          onChange(raw === '' ? null : Number(raw));
        }}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={cn(CONTROL, 'tabular-nums')}
      />,
    );
  }

  // 'text'
  return frame(
    <Input
      id={id}
      type="text"
      value={typeof answer.value === 'string' ? answer.value : ''}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      aria-invalid={Boolean(error)}
      className={CONTROL}
    />,
  );
}
