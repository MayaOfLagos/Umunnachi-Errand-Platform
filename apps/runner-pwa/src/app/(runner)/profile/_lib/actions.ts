'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { runnerAction, unwrap } from '@/lib/actions';

// `Database` has no exported `Json` alias, so it is pulled off a real jsonb
// column instead of duplicating the recursive type by hand.
type Json = Database['public']['Tables']['runners']['Row']['preferences'];

const payloadSchema = z
  .object({
    displayName: z.string().trim().min(2).max(60).optional(),
    vehicleType: z.enum(['motorcycle', 'bicycle', 'car', 'foot']).optional(),
    plateNumber: z.string().trim().max(20).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update.' });

/**
 * Display name, vehicle type and plate number all go through
 * `runner_update_profile`, which self-audits as `profile.updated`. A `phone`
 * key is deliberately never sent from here — the RPC raises
 * `phone_change_unsupported` because `profiles.phone` mirrors the sign-in
 * identity in `auth.users`, and only the phone-change flow in Security may
 * move it.
 */
export const updateProfile = runnerAction(
  'profile.update',
  async (sb, input: z.infer<typeof payloadSchema>) => {
    const payload: Record<string, unknown> = {};
    if (input.displayName !== undefined) payload.display_name = input.displayName;
    if (input.vehicleType !== undefined) payload.vehicle_type = input.vehicleType;
    if (input.plateNumber !== undefined) payload.plate_number = input.plateNumber || null;
    return unwrap(await sb.rpc('runner_update_profile', { _payload: payload as unknown as Json }));
  },
  { schema: payloadSchema, revalidate: ['/profile', '/account'], allowSuspended: true },
);
