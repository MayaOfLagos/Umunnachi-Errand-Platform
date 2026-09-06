import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';

export type NotificationRow = Database['public']['Views']['admin_notifications']['Row'];
type NotificationStatus = Database['public']['Enums']['notification_status'];
type NotificationChannel = Database['public']['Enums']['notification_channel'];

export interface LoadNotificationsResult {
  rows: NotificationRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set(['created_at', 'sent_at', 'channel', 'status', 'template_key']);

export async function loadNotifications(
  params: TableSearchParams,
): Promise<LoadNotificationsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_notifications').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe) {
        query = query.or(
          `user_name.ilike.%${safe}%,user_phone.ilike.%${safe}%,destination.ilike.%${safe}%`,
        );
      }
    }

    const channels = facet(params, 'channel');
    if (channels.length) query = query.in('channel', channels as NotificationChannel[]);

    const templates = facet(params, 'template');
    if (templates.length) query = query.in('template_key', templates);

    const statuses = facet(params, 'status');
    if (statuses.length) query = query.in('status', statuses as NotificationStatus[]);

    const dateFrom = facetOne(params, 'from');
    if (dateFrom) query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`);
    const dateTo = facetOne(params, 'to');
    if (dateTo) query = query.lte('created_at', `${dateTo}T23:59:59.999Z`);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'created_at';
    query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as NotificationRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load notifications.",
    };
  }
}

export interface NotificationSummary {
  sent: number;
  delivered: number;
  failed: number;
  pending: number;
  bounced: number;
  total: number;
}

const EMPTY_SUMMARY: NotificationSummary = {
  sent: 0,
  delivered: 0,
  failed: 0,
  pending: 0,
  bounced: 0,
  total: 0,
};

/** Status breakdown for the current channel/template/date/search filters (status facet excluded). */
export async function loadNotificationSummary(
  params: TableSearchParams,
): Promise<NotificationSummary> {
  try {
    const sb = await createServerClient();

    const countFor = async (status: NotificationStatus): Promise<number> => {
      let query = sb
        .from('admin_notifications')
        .select('*', { count: 'exact', head: true })
        .eq('status', status);

      const search = params.q.trim();
      if (search) {
        const safe = search.replace(/[%,()]/g, ' ').trim();
        if (safe) {
          query = query.or(
            `user_name.ilike.%${safe}%,user_phone.ilike.%${safe}%,destination.ilike.%${safe}%`,
          );
        }
      }
      const channels = facet(params, 'channel');
      if (channels.length) query = query.in('channel', channels as NotificationChannel[]);
      const templates = facet(params, 'template');
      if (templates.length) query = query.in('template_key', templates);
      const dateFrom = facetOne(params, 'from');
      if (dateFrom) query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`);
      const dateTo = facetOne(params, 'to');
      if (dateTo) query = query.lte('created_at', `${dateTo}T23:59:59.999Z`);

      const { count, error } = await query;
      if (error) throw error;
      return count ?? 0;
    };

    const [sent, delivered, failed, pending, bounced] = await Promise.all([
      countFor('sent'),
      countFor('delivered'),
      countFor('failed'),
      countFor('pending'),
      countFor('bounced'),
    ]);

    return {
      sent,
      delivered,
      failed,
      pending,
      bounced,
      total: sent + delivered + failed + pending + bounced,
    };
  } catch {
    return EMPTY_SUMMARY;
  }
}

export interface TemplateFacetOption {
  value: string;
  label: string;
  count: number;
}

/**
 * `admin_notification_templates` exists because PostgREST cannot `group by` — one row per
 * `(template_key, channel)`. Collapse to a distinct template list for the facet dropdown.
 */
export async function loadTemplateOptions(): Promise<TemplateFacetOption[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_notification_templates')
      .select('*')
      .order('sent_count', { ascending: false });
    if (error) throw error;

    const totals = new Map<string, number>();
    for (const row of data ?? []) {
      if (!row.template_key) continue;
      totals.set(row.template_key, (totals.get(row.template_key) ?? 0) + (row.sent_count ?? 0));
    }
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, label: value, count }));
  } catch {
    return [];
  }
}
