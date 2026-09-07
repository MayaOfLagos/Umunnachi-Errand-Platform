import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';
import {
  PAYOUT_TABS,
  tabForKey,
  type PayoutRow,
  type PayoutStatus,
  type PayoutTabCounts,
} from './constants';

export interface LoadPayoutsResult {
  rows: PayoutRow[];
  total: number;
  error: string | null;
}

export const PAYOUT_SORTABLE = ['requested_at', 'amount_kobo', 'processed_at', 'paid_at'] as const;
const SORTABLE_COLUMNS = new Set<string>(PAYOUT_SORTABLE);

const EXPORT_CAP = 5000;

interface FilterableQuery {
  or(filter: string): this;
  in(column: 'status', values: PayoutStatus[]): this;
  in(column: 'kind', values: string[]): this;
  gte(column: 'requested_at', value: string): this;
  lte(column: 'requested_at', value: string): this;
}

function applyPayoutFilters<T extends FilterableQuery>(query: T, params: TableSearchParams): T {
  let q = query;

  const tab = tabForKey(facetOne(params, 'tab'));
  q = q.in('status', [...tab.statuses]);

  const search = params.q
    .trim()
    .replace(/[%,().]/g, ' ')
    .trim();
  if (search) {
    q = q.or(
      `user_name.ilike.%${search}%,user_phone.ilike.%${search}%,external_ref.ilike.%${search}%,destination_bank.ilike.%${search}%,destination_account_name.ilike.%${search}%`,
    );
  }

  const kinds = facet(params, 'kind');
  if (kinds.length) q = q.in('kind', kinds);

  const from = facetOne(params, 'from');
  if (from) q = q.gte('requested_at', `${from}T00:00:00+01:00`);
  const to = facetOne(params, 'to');
  if (to) q = q.lte('requested_at', `${to}T23:59:59.999+01:00`);

  return q;
}

export async function loadPayouts(params: TableSearchParams): Promise<LoadPayoutsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'requested_at';

    const { data, count, error } = await applyPayoutFilters(
      sb.from('admin_payouts').select('*', { count: 'exact' }),
      params,
    )
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    if (error) throw error;
    return { rows: (data ?? []) as PayoutRow[], total: count ?? 0, error: null };
  } catch (e) {
    return { rows: [], total: 0, error: e instanceof Error ? e.message : "Couldn't load payouts." };
  }
}

/** Counts for the tab strip — always the whole book, never the current tab's filter. */
export async function loadPayoutTabCounts(): Promise<PayoutTabCounts> {
  const empty: PayoutTabCounts = { pending: 0, processing: 0, completed: 0, failed: 0 };
  try {
    const sb = await createServerClient();
    const results = await Promise.all(
      PAYOUT_TABS.map(async (tab) => {
        const { count, error } = await sb
          .from('admin_payouts')
          .select('*', { count: 'exact', head: true })
          .in('status', [...tab.statuses]);
        if (error) throw error;
        return [tab.key, count ?? 0] as const;
      }),
    );
    return Object.fromEntries(results) as PayoutTabCounts;
  } catch {
    return empty;
  }
}

/** How many pending payouts the total below is allowed to cover before it would understate. */
const PENDING_TOTAL_CAP = 5000;

/**
 * Total kobo waiting for approval — the figure in the page header.
 *
 * Returns null rather than a truncated sum if there are somehow more pending payouts than the
 * cap: a money total that is quietly short is worse than no total at all.
 */
export async function loadPendingTotalKobo(): Promise<number | null> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_payouts')
      .select('amount_kobo')
      .eq('status', 'pending')
      .limit(PENDING_TOTAL_CAP + 1);
    if (error) throw error;
    const rows = data ?? [];
    if (rows.length > PENDING_TOTAL_CAP) return null;
    return rows.reduce((sum, r) => sum + (r.amount_kobo ?? 0), 0);
  } catch {
    return null;
  }
}

export async function loadPayoutsForExport(params: TableSearchParams): Promise<PayoutRow[]> {
  const sb = await createServerClient();
  const { data, error } = await applyPayoutFilters(sb.from('admin_payouts').select('*'), params)
    .order('requested_at', { ascending: false })
    .range(0, EXPORT_CAP - 1);
  if (error) throw error;
  return (data ?? []) as PayoutRow[];
}
