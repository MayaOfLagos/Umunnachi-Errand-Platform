'use server';

import { createServerClient } from '@errand/api-client/server';
import { requestMeta, type ActionResult } from '@/lib/actions';
import { isMissingRelation, type Json } from '@/lib/rpc';

/**
 * Revokes every refresh token for this user (`scope: 'global'`) — the real "sign out
 * everywhere" Supabase Auth supports; there is no session-list API available without
 * the service role, so this is the one control the security page offers (per the task
 * brief: "a server helper Obi provides or `auth.getUser` only — do not invent"). Not
 * built on `vendorAction` because it must still run when the caller has no vendor row.
 */
export async function signOutEverywhere(): Promise<ActionResult<null>> {
  const sb = await createServerClient();
  const { error: auditError } = await sb.rpc('vendor_log_event', {
    _action: 'security.sessions_revoked',
    _meta: (await requestMeta()) as unknown as Json,
  });
  if (auditError && !isMissingRelation(auditError)) {
    console.warn('[signOutEverywhere] could not audit:', auditError.message);
  }
  const { error } = await sb.auth.signOut({ scope: 'global' });
  if (error) return { ok: false, error: error.message, code: 'unknown' };
  return { ok: true, data: null };
}
