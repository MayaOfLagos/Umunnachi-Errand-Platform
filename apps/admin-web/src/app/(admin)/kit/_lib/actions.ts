'use server';

import { z } from 'zod';
import { ActionError, adminAction } from '@/lib/actions';

/**
 * A real `adminAction` for the kit: proves the auth gate, validation, error mapping and
 * result shape end to end without writing anything. `outcome` picks the path.
 */
const pingSchema = z.object({
  label: z.string().trim().min(1, 'Say something').max(60),
  outcome: z.enum(['ok', 'reject', 'forbidden']).default('ok'),
  reason: z.string().trim().max(500).optional(),
});

export type KitPingInput = z.infer<typeof pingSchema>;

export interface KitPingOutput {
  label: string;
  reason: string | null;
  auditRows: number;
  at: string;
}

export const kitPing = adminAction<KitPingInput, KitPingOutput>(
  'kit.ping',
  async (sb, input) => {
    await new Promise((resolve) => setTimeout(resolve, 700));

    if (input.outcome === 'reject') {
      throw new ActionError(`Rejected on purpose — "${input.label}" was not applied.`);
    }
    if (input.outcome === 'forbidden') {
      // What an admin_* RPC raises when has_role fails; adminAction turns it into plain English.
      throw Object.assign(new Error('forbidden'), { code: '42501' });
    }

    const { count, error } = await sb
      .from('audit_log')
      .select('id', { count: 'exact', head: true });
    if (error) throw error;

    return {
      label: input.label,
      reason: input.reason ?? null,
      auditRows: count ?? 0,
      at: new Date().toISOString(),
    };
  },
  { schema: pingSchema },
);
