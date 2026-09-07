'use server';

import { adminAction, unwrap } from '@/lib/actions';
import {
  grantRoleSchema,
  revokeRoleSchema,
  type GrantRoleInput,
  type RevokeRoleInput,
} from './schemas';

/**
 * `admin_grant_role` is idempotent (granting a role the person already has is a
 * no-op) and writes its own `role_granted` audit row.
 */
export const grantRole = adminAction(
  'role.grant',
  async (sb, input: GrantRoleInput) => {
    unwrap(await sb.rpc('admin_grant_role', { _user_id: input.user_id, _role: input.role }));
    return input;
  },
  { schema: grantRoleSchema, revalidate: () => ['/roles', '/customers', '/runners'] },
);

/**
 * `admin_revoke_role` raises `cannot_revoke_own_admin` if the caller targets their
 * own admin role — the UI also refuses to offer that option (see `roles-table.tsx`),
 * this is belt and braces. Audits `role_revoked`.
 */
export const revokeRole = adminAction(
  'role.revoke',
  async (sb, input: RevokeRoleInput) => {
    unwrap(await sb.rpc('admin_revoke_role', { _user_id: input.user_id, _role: input.role }));
    return input;
  },
  { schema: revokeRoleSchema, revalidate: () => ['/roles', '/customers', '/runners'] },
);
