import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, toRange, type TableSearchParams } from '@/lib/table-search-params';

export type AnnouncementRow = Database['public']['Views']['admin_announcements']['Row'];
type AppRole = Database['public']['Enums']['app_role'];

export interface LoadAnnouncementsResult {
  rows: AnnouncementRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set(['title', 'starts_at', 'ends_at', 'updated_at', 'state']);

export async function loadAnnouncements(
  params: TableSearchParams,
): Promise<LoadAnnouncementsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_announcements').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe) query = query.ilike('title', `%${safe}%`);
    }

    const audiences = facet(params, 'audience');
    if (audiences.length) query = query.overlaps('audience', audiences as AppRole[]);

    const states = facet(params, 'state');
    if (states.length) query = query.in('state', states);

    const sortColumn = params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'starts_at';
    query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as AnnouncementRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load announcements.",
    };
  }
}
