'use client';

/**
 * Renders the right control for one `kyc_requirements.type`. Plain controlled
 * components (no react-hook-form) — the wizard owns one answer per requirement
 * key and autosaves through `runner_save_kyc_answer`, which validates by type
 * itself.
 */
import * as React from 'react';
import { CheckCircle2Icon, FileTextIcon, ImageIcon, UploadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldHint, Input, Label, Textarea } from '@/components/ui/input';
import { toast } from '@/components/oso/toast';
import { cn } from '@/lib/utils';
import {
  formatFileSize,
  parseKycOptions,
  type KycFieldType,
  type KycFileMeta,
} from '@/components/onboarding/types';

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
    const checked = answer.value === true;
    return (
      <Field data-invalid={error ? true : undefined}>
        <label
          htmlFor={id}
          className={cn(
            'rounded-control bg-panel-2 flex items-start justify-between gap-4 px-4 py-3.5',
            disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          )}
        >
          <span className="min-w-0">
            <span className="text-ink block text-[15px] font-semibold">
              {label}
              {required && <span className="text-stop ml-1">*</span>}
            </span>
            {help && (
              <span className="text-ink-2 mt-0.5 block text-[13px] leading-relaxed">{help}</span>
            )}
          </span>
          <span className="has-[:checked]:bg-ink bg-edge relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors">
            <input
              id={id}
              type="checkbox"
              className="peer sr-only"
              checked={checked}
              onChange={(e) => onChange(e.target.checked ? true : null)}
              disabled={disabled}
              aria-invalid={error ? true : undefined}
            />
            <span
              aria-hidden
              className="bg-panel shadow-pop pointer-events-none absolute left-0.5 size-5 rounded-full transition-transform peer-checked:translate-x-5"
            />
          </span>
        </label>
        {error && <FieldError>{error}</FieldError>}
      </Field>
    );
  }

  if (type === 'file') {
    const meta = answer.fileMeta;
    const hasFile = Boolean(answer.filePath);
    const isImage = meta?.mime?.startsWith('image/');
    const inputId = `${id}-file`;
    return (
      <Field data-invalid={error ? true : undefined}>
        <Label htmlFor={inputId}>
          {label}
          {required && <span className="text-stop ml-1">*</span>}
        </Label>
        <div
          className={cn(
            'border-edge rounded-control flex items-center gap-3 border border-dashed p-3.5',
            hasFile && 'border-solid',
          )}
        >
          <span
            className={cn(
              'rounded-control grid size-11 shrink-0 place-items-center',
              uploading
                ? 'animate-shimmer bg-panel-2 text-ink-3'
                : hasFile
                  ? 'bg-go-wash text-go-ink'
                  : 'bg-panel-2 text-ink-3',
            )}
          >
            {uploading ? (
              <UploadIcon className="size-[18px]" />
            ) : hasFile ? (
              <CheckCircle2Icon className="size-[18px]" />
            ) : isImage === false ? (
              <FileTextIcon className="size-[18px]" />
            ) : (
              <ImageIcon className="size-[18px]" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            {hasFile ? (
              <>
                <p className="text-ink truncate text-[14px] font-semibold">
                  {meta?.name ?? 'Uploaded'}
                </p>
                <p className="text-ink-3 text-[12.5px]">
                  {formatFileSize(meta?.size) ?? 'Uploaded'}
                </p>
              </>
            ) : (
              <p className="text-ink-3 text-[13.5px]">
                {uploading ? 'Uploading…' : 'JPEG, PNG or PDF, up to 10 MB'}
              </p>
            )}
          </div>
          {hasFile && onViewFile && (
            <Button type="button" variant="ghost" onClick={onViewFile} disabled={uploading}>
              View
            </Button>
          )}
          <Button type="button" variant="outline" asChild disabled={disabled || uploading}>
            <label htmlFor={inputId} className="cursor-pointer">
              <UploadIcon className="size-[16px]" />
              {hasFile ? 'Replace' : 'Choose'}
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
        {help && !error && <FieldHint>{help}</FieldHint>}
        {error && <FieldError>{error}</FieldError>}
      </Field>
    );
  }

  const frame = (children: React.ReactNode) => (
    <Field data-invalid={error ? true : undefined}>
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-stop ml-1">*</span>}
      </Label>
      {children}
      {help && !error && <FieldHint>{help}</FieldHint>}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );

  if (type === 'textarea') {
    return frame(
      <Textarea
        id={id}
        value={typeof answer.value === 'string' ? answer.value : ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        rows={4}
      />,
    );
  }

  if (type === 'select') {
    const opts = parseKycOptions(options);
    return frame(
      <select
        id={id}
        value={typeof answer.value === 'string' ? answer.value : ''}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        className="border-edge bg-panel text-ink rounded-control aria-[invalid=true]:border-stop focus-visible:border-signal disabled:bg-panel-2 h-[52px] w-full border px-3.5 text-[16px] outline-none disabled:opacity-60"
      >
        <option value="" disabled>
          Pick one
        </option>
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>,
    );
  }

  if (type === 'phone') {
    return frame(
      <Input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={typeof answer.value === 'string' && answer.value ? answer.value : '+234'}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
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
        aria-invalid={error ? true : undefined}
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
        aria-invalid={error ? true : undefined}
        className="tabular-nums"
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
      aria-invalid={error ? true : undefined}
    />,
  );
}
