'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { runnerAction, type RunnerClient } from '@/lib/actions';

// `Database` has no exported `Json` alias, so it is pulled off a real jsonb
// column instead of duplicating the recursive type by hand.
type Json = Database['public']['Tables']['runners']['Row']['preferences'];

/**
 * Writes one whitelisted event to `runner_audit_log`. Soft-fails — an audit
 * hiccup must never block a rider signing out or changing their number, the
 * same rule `updateContactEmail` follows on the vendor side.
 */
async function logEvent(
  sb: RunnerClient,
  action: string,
  meta: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await sb.rpc('runner_log_event', {
    _action: action,
    _meta: meta as unknown as Json,
  });
  if (error) console.warn(`[security] could not audit ${action}:`, error.message);
}

const phoneSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{10,15}$/, 'Enter a full phone number, digits only.'),
});

/**
 * Step 1 of the phone-change flow: GoTrue sends a 6-digit SMS code to the new
 * number. The number on file does not change until `confirmPhoneChange`
 * verifies that code — this call only starts it.
 *
 * `allowSuspended: true` — a suspended account can still fix its own contact
 * details; suspension only blocks going online and taking jobs.
 */
export const requestPhoneChange = runnerAction(
  'security.phone_change_requested',
  async (sb, input: z.infer<typeof phoneSchema>) => {
    const { error } = await sb.auth.updateUser({ phone: input.phone });
    if (error) throw error;
    await logEvent(sb, 'security.phone_change_requested', { phone_last4: input.phone.slice(-4) });
    return null;
  },
  { schema: phoneSchema, allowSuspended: true },
);

const confirmSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{10,15}$/),
  token: z
    .string()
    .trim()
    .regex(/^[0-9]{4,8}$/, 'Enter the code exactly as it arrived.'),
});

/** Step 2: verify the code and the new number takes effect immediately. */
export const confirmPhoneChange = runnerAction(
  'security.phone_changed',
  async (sb, input: z.infer<typeof confirmSchema>) => {
    const { error } = await sb.auth.verifyOtp({
      phone: input.phone,
      token: input.token,
      type: 'phone_change',
    });
    if (error) throw error;
    await logEvent(sb, 'security.phone_changed', { phone_last4: input.phone.slice(-4) });
    return null;
  },
  {
    schema: confirmSchema,
    allowSuspended: true,
    revalidate: ['/security', '/profile', '/account'],
  },
);

/**
 * Signs out of every device, not just this one — the one control available
 * without a session-list API, and the right one for a rider whose phone might
 * be lost or borrowed. Mirrors the vendor app's `signOutEverywhere`.
 */
export const signOutEverywhere = runnerAction(
  'security.sessions_revoked',
  async (sb) => {
    await logEvent(sb, 'security.sessions_revoked');
    const { error } = await sb.auth.signOut({ scope: 'global' });
    if (error) throw error;
    return null;
  },
  { allowSuspended: true },
);
