import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';
import type { FacetOption } from '@/components/admin/data-table';

export type CustomerRow = Database['public']['Views']['admin_customers']['Row'];

export interface LoadCustomersResult {
  rows: CustomerRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set([
  'joined_at',
  'orders_count',
  'ltv_kobo',
  'last_order_at',
  'wallet_balance_kobo',
]);

export async function loadCustomers(params: TableSearchParams): Promise<LoadCustomersResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_customers').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe)
        query = query.or(`name.ilike.%${safe}%,phone.ilike.%${safe}%,email.ilike.%${safe}%`);
    }

    const villages = facet(params, 'village');
    if (villages.length) query = query.in('village_id', villages);

    const banned = facetOne(params, 'banned');
    if (banned) query = query.eq('is_banned', banned === 'banned');

    if (facetOne(params, 'has_orders')) query = query.gt('orders_count', 0);

    const joinedFrom = facetOne(params, 'from');
    if (joinedFrom) query = query.gte('joined_at', `${joinedFrom}T00:00:00.000Z`);
    const joinedTo = facetOne(params, 'to');
    if (joinedTo) query = query.lte('joined_at', `${joinedTo}T23:59:59.999Z`);

    const sortColumn = params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'joined_at';
    query = query
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as CustomerRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load customers.",
    };
  }
}

export async function loadVillageOptions(): Promise<FacetOption[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb.from('villages').select('id, name').order('name');
    if (error) throw error;
    return (data ?? []).map((v) => ({ value: v.id, label: v.name }));
  } catch {
    return [];
  }
}
