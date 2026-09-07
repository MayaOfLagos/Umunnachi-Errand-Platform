import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';

export type ReconRow = Database['public']['Views']['admin_wallet_recon']['Row'];
export type ReconSummaryRow = Database['public']['Views']['admin_wallet_recon_summary']['Row'];

export interface LoadReconResult {
  rows: ReconRow[];
  total: number;
  error: string | null;
}

export const RECON_SORTABLE = [
  'drift_kobo',
  'balance_kobo',
  'computed_kobo',
  'tx_count',
  'last_tx_at',
  'last_checked_at',
] as const;

const SORTABLE_COLUMNS = new Set<string>(RECON_SORTABLE);
const EXPORT_CAP = 5000;

interface FilterableQuery {
  or(filter: string): this;
  in(column: 'role', values: string[]): this;
  eq(column: 'has_drift', value: boolean): this;
}

function applyReconFilters<T extends FilterableQuery>(query: T, params: TableSearchParams): T {
  let q = query;

  const search = params.q
    .trim()
    .replace(/[%,().]/g, ' ')
    .trim();
  if (search) q = q.or(`user_name.ilike.%${search}%,user_phone.ilike.%${search}%`);

  const roles = facet(params, 'role');
  if (roles.length) q = q.in('role', roles);

  const drift = facetOne(params, 'drift');
  if (drift === 'yes') q = q.eq('has_drift', true);
  if (drift === 'no') q = q.eq('has_drift', false);

  return q;
}

export async function loadWalletRecon(params: TableSearchParams): Promise<LoadReconResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    // Default order puts the wallets that need a human first: drifting, biggest drift on top.
    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'drift_kobo';
    const ascending = params.sort ? params.dir === 'asc' : false;

    const { data, count, error } = await applyReconFilters(
      sb.from('admin_wallet_recon').select('*', { count: 'exact' }),
      params,
    )
      .order('has_drift', { ascending: false, nullsFirst: false })
      .order(sortColumn, { ascending, nullsFirst: false })
      .range(from, to);

    if (error) throw error;
    return { rows: (data ?? []) as ReconRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load the wallet reconciliation.",
    };
  }
}

const EMPTY_SUMMARY: ReconSummaryRow = {
  wallets_total: 0,
  wallets_with_drift: 0,
  total_abs_drift_kobo: 0,
  last_run_at: null,
  last_run_by_name: null,
  last_run_wallets_checked: null,
  last_run_wallets_with_drift: null,
};

export async function loadReconSummary(): Promise<ReconSummaryRow> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb.from('admin_wallet_recon_summary').select('*').limit(1);
    if (error) throw error;
    return (data?.[0] as ReconSummaryRow | undefined) ?? EMPTY_SUMMARY;
  } catch {
    return EMPTY_SUMMARY;
  }
}

/** Roles actually present on wallets, so the facet lists only what can be filtered to. */
export async function loadRoleOptions(): Promise<string[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_wallet_recon')
      .select('role')
      .not('role', 'is', null)
      .limit(1000);
    if (error) throw error;
    return [...new Set((data ?? []).map((r) => r.role).filter((r): r is string => !!r))].sort();
  } catch {
    return [];
  }
}

export async function loadReconForExport(params: TableSearchParams): Promise<ReconRow[]> {
  const sb = await createServerClient();
  const { data, error } = await applyReconFilters(sb.from('admin_wallet_recon').select('*'), params)
    .order('has_drift', { ascending: false, nullsFirst: false })
    .order('drift_kobo', { ascending: false, nullsFirst: false })
    .range(0, EXPORT_CAP - 1);
  if (error) throw error;
  return (data ?? []) as ReconRow[];
}
