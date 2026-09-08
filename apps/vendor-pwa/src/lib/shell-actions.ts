'use server';

/**
 * Server actions the shell itself needs. Page agents write their own in
 * `src/app/(vendor)/<route>/_lib/actions.ts` on the same `vendorAction` pattern.
 */
import { z } from 'zod';
import { createServerClient } from '@errand/api-client/server';
import { requestMeta, unwrap, vendorAction, type ActionResult } from '@/lib/actions';
import { THEMES } from '@/lib/preferences';
import { isMissingRelation, parseSetOpenResult, type Json, type SetOpenResult } from '@/lib/rpc';

const stallSchema = z.object({
  open: z.boolean(),
  note: z.string().trim().max(200).nullable(),
});

/** Open or close the stall — `vendor_set_open` writes attendance + audit itself. */
export const setStallOpen = vendorAction(
  'stall.set_open',
  async (sb, input: z.infer<typeof stallSchema>, ctx): Promise<SetOpenResult> =>
    parseSetOpenResult(
      unwrap(
        await sb.rpc('vendor_set_open', {
          _vendor_id: ctx.vendorId,
          _open: input.open,
          ...(input.note ? { _note: input.note } : {}),
        }),
      ),
    ),
  { schema: stallSchema, revalidate: ['/'] },
);

const themeSchema = z.object({ theme: z.enum(THEMES) });

/** The user-menu theme segment persists to `vendors.preferences.theme` (never gated). */
export const setThemePreference = vendorAction(
  'preferences.theme',
  async (sb, input: z.infer<typeof themeSchema>) => {
    unwrap(await sb.rpc('vendor_update_preferences', { _prefs: { theme: input.theme } }));
    return null;
  },
  { schema: themeSchema },
);

const readSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) });

/** Returns how many rows were marked. */
export const markNotificationsRead = vendorAction(
  'notifications.read',
  async (sb, input: z.infer<typeof readSchema>) =>
    unwrap(await sb.rpc('vendor_mark_notifications_read', { _ids: input.ids })),
  { schema: readSchema },
);

/**
 * Log out: audit `auth.logout` (best effort), then end the session. The client
 * navigates to `/login` afterwards; the middleware would send it there anyway.
 */
export async function logout(): Promise<ActionResult<null>> {
  const sb = await createServerClient();
  const { error: auditError } = await sb.rpc('vendor_log_event', {
    _action: 'auth.logout',
    _meta: (await requestMeta()) as unknown as Json,
  });
  if (auditError && !isMissingRelation(auditError)) {
    console.warn('[logout] could not audit auth.logout:', auditError.message);
  }
  const { error } = await sb.auth.signOut();
  if (error) return { ok: false, error: error.message, code: 'unknown' };
  return { ok: true, data: null };
}
