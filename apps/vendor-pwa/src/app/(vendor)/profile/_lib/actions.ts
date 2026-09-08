'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@errand/api-client/server';
import { requestMeta, unwrap, vendorAction, type ActionResult } from '@/lib/actions';
import { isMissingRelation, type Json } from '@/lib/rpc';

const nameSchema = z.object({ displayName: z.string().trim().min(2).max(60) });

/**
 * `profiles.display_name` is a direct table write (no dedicated RPC), so this
 * action audits it itself via the whitelisted `profile.updated` action.
 */
export const updateDisplayName = vendorAction(
  'profile.display_name',
  async (sb, input: z.infer<typeof nameSchema>, ctx) =>
    unwrap(
      await sb
        .from('profiles')
        .update({ display_name: input.displayName })
        .eq('id', ctx.userId)
        .select('id, display_name')
        .single(),
    ),
  {
    schema: nameSchema,
    audit: { meta: (input) => ({ display_name: input.displayName }) },
    revalidate: ['/profile', '/'],
  },
);

const emailSchema = z.object({ email: z.string().trim().email() });

/**
 * Contact email lives on `auth.users`, not `profiles` — there is no vendor RPC for
 * it. Supabase requires confirming the change from the new address before it takes
 * effect (`double_confirm_changes`), so this never silently swaps the sign-in email.
 */
export async function updateContactEmail(input: { email: string }): Promise<ActionResult<null>> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Enter a valid email address.', code: 'invalid_input' };
  }
  const sb = await createServerClient();
  const { error } = await sb.auth.updateUser({ email: parsed.data.email });
  if (error) return { ok: false, error: error.message, code: 'unknown' };

  const { error: auditError } = await sb.rpc('vendor_log_event', {
    _action: 'profile.updated',
    _meta: { field: 'email', ...(await requestMeta()) } as unknown as Json,
  });
  if (auditError && !isMissingRelation(auditError)) {
    console.warn('[updateContactEmail] could not audit:', auditError.message);
  }
  revalidatePath('/profile');
  return { ok: true, data: null };
}
