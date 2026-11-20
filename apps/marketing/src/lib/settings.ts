import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';

/**
 * The `is_public` half of `admin_settings`, as ops set it. Every number on
 * the public site comes from here — a fee, reward, hour or contact that is
 * not in this map is not stated on any page. A missing key hides its action
 * rather than rendering a dead link.
 */
export const getPublicSettings = cache(async function getPublicSettings(): Promise<
  Record<string, unknown>
> {
  const sb = await createServerClient();
  const { data } = await sb.from('admin_settings_public').select('key, value');
  const out: Record<string, unknown> = {};
  for (const row of data ?? []) if (row.key) out[row.key] = row.value;
  return out;
});

/** True unless ops explicitly switched the flag off. A missing flag is "on". */
export function featureOn(settings: Record<string, unknown>, key: string): boolean {
  return settings[key] !== false;
}

export function str(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

/** Naira from kobo, with the narrow no-break space (U+202F) the customer app uses. */
export function formatNaira(kobo: number | null | undefined): string {
  const naira = (kobo ?? 0) / 100;
  return `₦ ${naira.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
}
