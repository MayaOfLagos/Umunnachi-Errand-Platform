import 'server-only';

import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';

/**
 * Reading `admin_settings` from anywhere that is not the settings page.
 *
 * Every business value in this app comes from a row, never from a literal, so
 * several surfaces need one or two keys: the sidebar's two contact links, the
 * fleet table's staleness window, the orders list's flag copy. `cache()` means
 * one request reads them once however many components ask.
 *
 * Nothing here invents a fallback. A key that is missing, empty or the wrong
 * shape comes back as `null` and the surface decides what to draw — which is
 * usually nothing at all, because a value the admin has not set is not a value
 * somebody else should guess.
 */
export const readSettings = cache(
  async (keys: readonly string[]): Promise<Record<string, unknown>> => {
    if (keys.length === 0) return {};
    try {
      const sb = await createServerClient();
      const { data, error } = await sb
        .from('admin_settings')
        .select('key, value')
        .in('key', keys as string[]);
      if (error) return {};
      const out: Record<string, unknown> = {};
      for (const row of data ?? []) {
        if (row.key) out[row.key] = row.value;
      }
      return out;
    } catch {
      return {};
    }
  },
);

/**
 * A setting that holds text, or `null`. An empty string is `null` here: that is
 * how an admin clears a key (`admin_update_setting` refuses a SQL NULL, so the
 * editor sends `""`), and every caller treats the two the same way.
 */
export function settingText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** A setting that holds a number, or `null`. Never a fallback. */
export function settingNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
