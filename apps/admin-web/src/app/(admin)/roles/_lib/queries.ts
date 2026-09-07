import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, toRange, type TableSearchParams } from '@/lib/table-search-params';
import type { UserOption } from '@/components/people/user-combobox';

export type UserRoleRow = Database['public']['Views']['admin_users_roles']['Row'];
type AppRole = Database['public']['Enums']['app_role'];

export interface LoadUsersRolesResult {
  rows: UserRoleRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set(['joined_at', 'last_sign_in_at', 'name']);

export async function loadUsersRoles(params: TableSearchParams): Promise<LoadUsersRolesResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_users_roles').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe) {
        query = query.or(`name.ilike.%${safe}%,phone.ilike.%${safe}%,email.ilike.%${safe}%`);
      }
    }

    const roles = facet(params, 'role');
    if (roles.length) query = query.overlaps('roles', roles as AppRole[]);

    const sortColumn = params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'joined_at';
    query = query
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as UserRoleRow[], total: count ?? 0, error: null };
  } catch (e) {
    return { rows: [], total: 0, error: e instanceof Error ? e.message : "Couldn't load users." };
  }
}

/**
 * Every person, for the "Grant role" combobox. `admin_users_roles` has one row per
 * profile (role or none), so this doubles as the full user directory.
 */
export async function loadUserOptions(): Promise<UserOption[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_users_roles')
      .select('user_id, name, phone, email')
      .order('name', { ascending: true, nullsFirst: false })
      .limit(500);
    if (error) throw error;
    return (data ?? [])
      .filter((r): r is typeof r & { user_id: string } => Boolean(r.user_id))
      .map((r) => ({ value: r.user_id, name: r.name, phone: r.phone, email: r.email }));
  } catch {
    return [];
  }
}
