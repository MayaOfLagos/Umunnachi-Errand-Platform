import { z } from 'zod';

/** Matches the generated `app_role` enum (`packages/db-types`). */
export const APP_ROLE_VALUES = ['customer', 'runner', 'vendor_owner', 'admin'] as const;

export const grantRoleSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(APP_ROLE_VALUES),
});
export type GrantRoleInput = z.infer<typeof grantRoleSchema>;

export const revokeRoleSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(APP_ROLE_VALUES),
});
export type RevokeRoleInput = z.infer<typeof revokeRoleSchema>;
