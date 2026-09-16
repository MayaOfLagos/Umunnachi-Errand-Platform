import type { Database } from '@errand/db-types';

/** One row of `vendor_kyc_progress` — one requirement, cross-joined with the vendor's answer. */
export type KycProgressRow = Database['public']['Views']['vendor_kyc_progress']['Row'];

export type KycStatus = Database['public']['Enums']['kyc_status'];

export type KycFieldType =
  'text' | 'textarea' | 'number' | 'phone' | 'date' | 'select' | 'file' | 'checkbox';

export interface KycSelectOption {
  value: string;
  label: string;
}

/** File answers store `{ name, size, mime }` as `value` alongside `file_path` (seed convention). */
export interface KycFileMeta {
  name: string;
  size?: number;
  mime?: string;
}

export function isKycFieldType(type: string | null): type is KycFieldType {
  return (
    type === 'text' ||
    type === 'textarea' ||
    type === 'number' ||
    type === 'phone' ||
    type === 'date' ||
    type === 'select' ||
    type === 'file' ||
    type === 'checkbox'
  );
}

export function parseKycOptions(options: unknown): KycSelectOption[] {
  if (!Array.isArray(options)) return [];
  return options
    .filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null)
    .map((o) => ({ value: String(o.value ?? ''), label: String(o.label ?? o.value ?? '') }))
    .filter((o) => o.value);
}

export function parseKycFileMeta(value: unknown): KycFileMeta | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== 'string' || !v.name) return null;
  return {
    name: v.name,
    size: typeof v.size === 'number' ? v.size : undefined,
    mime: typeof v.mime === 'string' ? v.mime : undefined,
  };
}

export type KycFileKind = 'image' | 'pdf' | 'other';

/**
 * How to show an uploaded file back: an image inline, a PDF in a tab. The saved `mime`
 * wins; a seeded or older answer without one falls back to the path's extension.
 */
export function kycFileKind(mime: string | undefined, path: string | null): KycFileKind {
  const m = mime?.toLowerCase();
  if (m?.startsWith('image/')) return 'image';
  if (m === 'application/pdf') return 'pdf';
  const ext = path?.split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp') return 'image';
  if (ext === 'pdf') return 'pdf';
  return 'other';
}

/** Best-effort file name when `value` did not carry one — the last path segment. */
export function fileNameFromPath(path: string | null): string | null {
  if (!path) return null;
  const last = path.split('/').pop();
  return last || null;
}

export function formatFileSize(bytes: number | undefined): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
