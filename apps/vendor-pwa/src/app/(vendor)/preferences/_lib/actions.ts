'use server';

import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
import { ACCENTS } from '@/lib/preferences';
import type { Json } from '@/lib/rpc';

const brandingSchema = z
  .object({
    accent: z.enum(ACCENTS).optional(),
    logoPath: z.string().min(1).nullable().optional(),
    shopDisplayName: z.string().trim().min(1).max(40).nullable().optional(),
    compactTables: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to save' });

/**
 * Everything except `theme` — gated by `branding` (the RPC checks this too). Partial:
 * only the keys passed are merged into `vendors.preferences`, so the accent swatches
 * can save on click without touching the rest of the form.
 */
export const updateBranding = vendorAction(
  'preferences.branding',
  async (sb, input: z.infer<typeof brandingSchema>) => {
    const prefs: Record<string, Json> = {};
    if (input.accent !== undefined) prefs.accent = input.accent;
    if (input.logoPath !== undefined) prefs.logo_path = input.logoPath;
    if (input.shopDisplayName !== undefined) prefs.shop_display_name = input.shopDisplayName;
    if (input.compactTables !== undefined) prefs.compact_tables = input.compactTables;
    return unwrap(await sb.rpc('vendor_update_preferences', { _prefs: prefs }));
  },
  { schema: brandingSchema, feature: 'branding', revalidate: ['/preferences', '/'] },
);
