import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';

export type AuditLogRow = Database['public']['Views']['admin_audit_log']['Row'];

export interface LoadAuditLogResult {
  rows: AuditLogRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set(['created_at', 'action', 'entity_type', 'actor_name']);

export async function loadAuditLog(params: TableSearchParams): Promise<LoadAuditLogResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_audit_log').select('*', { count: 'exact' });

    const q = params.q.trim();
    if (q) {
      const safe = q.replace(/[%,()]/g, ' ').trim();
      if (safe) {
        query = query.or(
          `action.ilike.%${safe}%,entity_type.ilike.%${safe}%,actor_name.ilike.%${safe}%,actor_phone.ilike.%${safe}%`,
        );
      }
    }

    const actors = facet(params, 'actor');
    if (actors.length) query = query.in('actor_id', actors);

    const actions = facet(params, 'action');
    if (actions.length) query = query.in('action', actions);

    const entityTypes = facet(params, 'entity_type');
    if (entityTypes.length) query = query.in('entity_type', entityTypes);

    const dateFrom = facetOne(params, 'from');
    if (dateFrom) query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`);
    const dateTo = facetOne(params, 'to');
    if (dateTo) query = query.lte('created_at', `${dateTo}T23:59:59.999Z`);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'created_at';
    query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as AuditLogRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load the audit log.",
    };
  }
}

export interface AuditFacets {
  actors: { value: string; label: string; count: number }[];
  actions: { value: string; label: string; count: number }[];
  entityTypes: { value: string; label: string; count: number }[];
}

/**
 * `admin_audit_actors` / `admin_audit_actions` exist because PostgREST cannot
 * `group by`/`distinct` — they keep the facet dropdowns exact without an extra RPC.
 */
export async function loadAuditFacets(): Promise<AuditFacets> {
  try {
    const sb = await createServerClient();
    const [actorsRes, actionsRes] = await Promise.all([
      sb.from('admin_audit_actors').select('*').order('entries', { ascending: false }).limit(100),
      sb.from('admin_audit_actions').select('*').order('entries', { ascending: false }).limit(200),
    ]);

    const actors = (actorsRes.data ?? [])
      .filter((a): a is typeof a & { actor_id: string } => Boolean(a.actor_id))
      .map((a) => ({
        value: a.actor_id,
        label: a.actor_name ?? 'Unknown admin',
        count: a.entries ?? 0,
      }));

    const actionRows = actionsRes.data ?? [];
    const actions = actionRows
      .filter((a): a is typeof a & { action: string } => Boolean(a.action))
      .map((a) => ({ value: a.action, label: a.action, count: a.entries ?? 0 }));

    const entityTypeTotals = new Map<string, number>();
    for (const row of actionRows) {
      if (!row.entity_type) continue;
      entityTypeTotals.set(
        row.entity_type,
        (entityTypeTotals.get(row.entity_type) ?? 0) + (row.entries ?? 0),
      );
    }
    const entityTypes = Array.from(entityTypeTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, label: value, count }));

    return { actors, actions, entityTypes };
  } catch {
    return { actors: [], actions: [], entityTypes: [] };
  }
}
