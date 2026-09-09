import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';
import type { FacetOption } from '@/components/admin/data-table';

export type RunnerDirectoryRow = Database['public']['Views']['admin_runner_directory']['Row'];
type RunnerAvailability = Database['public']['Enums']['runner_availability'];
type KycStatus = Database['public']['Enums']['kyc_status'];

export interface LoadRunnerFleetResult {
  rows: RunnerDirectoryRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set([
  'name',
  'rating_avg',
  'trips_count',
  'last_seen_at',
  'joined_at',
  'earnings_today_kobo',
]);

export async function loadRunnerFleet(params: TableSearchParams): Promise<LoadRunnerFleetResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_runner_directory').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe)
        query = query.or(`name.ilike.%${safe}%,phone.ilike.%${safe}%,email.ilike.%${safe}%`);
    }

    const statuses = facet(params, 'status');
    if (statuses.length) query = query.in('status', statuses as RunnerAvailability[]);

    const villages = facet(params, 'village');
    if (villages.length) query = query.in('village_id', villages);

    const minRating = facetOne(params, 'min_rating');
    if (minRating) query = query.gte('rating_avg', Number(minRating));

    if (facetOne(params, 'has_active_order')) query = query.not('active_order_id', 'is', null);
    if (facetOne(params, 'suspended')) query = query.eq('is_suspended', true);

    const kycStatuses = facet(params, 'kyc_status');
    if (kycStatuses.length) query = query.in('kyc_status', kycStatuses as KycStatus[]);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'last_seen_at';
    query = query
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as RunnerDirectoryRow[], total: count ?? 0, error: null };
  } catch (e) {
    return { rows: [], total: 0, error: e instanceof Error ? e.message : "Couldn't load runners." };
  }
}

/** Online runners with a recorded position, for the Map tab. */
export async function loadOnlineRunnersWithCoords(): Promise<RunnerDirectoryRow[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_runner_directory')
      .select('*')
      .in('status', ['online', 'on_delivery'] satisfies RunnerAvailability[])
      .not('last_lat', 'is', null)
      .not('last_lng', 'is', null)
      .order('last_seen_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data ?? []) as RunnerDirectoryRow[];
  } catch {
    return [];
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
