import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';

export type RefundRow = Database['public']['Views']['admin_refunds']['Row'];
type TxStatus = Database['public']['Enums']['tx_status'];

export interface LoadRefundsResult {
  rows: RefundRow[];
  total: number;
  error: string | null;
}

export interface RefundSummary {
  count: number;
  totalKobo: number;
  /** Issued by an admin from this console rather than automatically by a cancellation. */
  manual: number;
  truncated: boolean;
}

const SUMMARY_CAP = 2000;
const EXPORT_CAP = 5000;

export const REFUND_SORTABLE = ['created_at', 'amount_kobo'] as const;
const SORTABLE_COLUMNS = new Set<string>(REFUND_SORTABLE);

interface FilterableQuery {
  or(filter: string): this;
  in(column: 'status', values: TxStatus[]): this;
  gte(column: 'created_at', value: string): this;
  lte(column: 'created_at', value: string): this;
  not(column: 'issued_by_id', operator: 'is', value: null): this;
  is(column: 'issued_by_id', value: null): this;
}

function applyRefundFilters<T extends FilterableQuery>(query: T, params: TableSearchParams): T {
  let q = query;

  const search = params.q
    .trim()
    .replace(/[%,().]/g, ' ')
    .trim();
  if (search) {
    q = q.or(
      `order_ref.ilike.%${search}%,user_name.ilike.%${search}%,user_phone.ilike.%${search}%,reason.ilike.%${search}%`,
    );
  }

  const statuses = facet(params, 'status') as TxStatus[];
  if (statuses.length) q = q.in('status', statuses);

  const source = facetOne(params, 'source');
  if (source === 'admin') q = q.not('issued_by_id', 'is', null);
  if (source === 'system') q = q.is('issued_by_id', null);

  const from = facetOne(params, 'from');
  if (from) q = q.gte('created_at', `${from}T00:00:00+01:00`);
  const to = facetOne(params, 'to');
  if (to) q = q.lte('created_at', `${to}T23:59:59.999+01:00`);

  return q;
}

export async function loadRefunds(params: TableSearchParams): Promise<LoadRefundsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'created_at';
    const { data, count, error } = await applyRefundFilters(
      sb.from('admin_refunds').select('*', { count: 'exact' }),
      params,
    )
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    if (error) throw error;
    return { rows: (data ?? []) as RefundRow[], total: count ?? 0, error: null };
  } catch (e) {
    return { rows: [], total: 0, error: e instanceof Error ? e.message : "Couldn't load refunds." };
  }
}

export async function loadRefundSummary(params: TableSearchParams): Promise<RefundSummary> {
  const empty: RefundSummary = { count: 0, totalKobo: 0, manual: 0, truncated: false };
  try {
    const sb = await createServerClient();
    const { data, count, error } = await applyRefundFilters(
      sb.from('admin_refunds').select('amount_kobo, status, issued_by_id', { count: 'exact' }),
      params,
    ).range(0, SUMMARY_CAP - 1);
    if (error) throw error;

    const rows = data ?? [];
    const summary: RefundSummary = { ...empty };
    for (const row of rows) {
      // Only completed refunds have actually moved money.
      if (row.status === 'completed') summary.totalKobo += row.amount_kobo ?? 0;
      if (row.issued_by_id) summary.manual += 1;
    }
    summary.count = count ?? rows.length;
    summary.truncated = (count ?? 0) > rows.length;
    return summary;
  } catch {
    return empty;
  }
}

export async function loadRefundsForExport(params: TableSearchParams): Promise<RefundRow[]> {
  const sb = await createServerClient();
  const { data, error } = await applyRefundFilters(sb.from('admin_refunds').select('*'), params)
    .order('created_at', { ascending: false })
    .range(0, EXPORT_CAP - 1);
  if (error) throw error;
  return (data ?? []) as RefundRow[];
}
