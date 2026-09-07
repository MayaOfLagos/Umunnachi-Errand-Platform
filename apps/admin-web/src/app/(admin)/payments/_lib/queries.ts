import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';

export type PaymentRow = Database['public']['Views']['admin_payments']['Row'];
type PaymentStatus = Database['public']['Enums']['payment_intent_status'];
type PaymentProvider = Database['public']['Enums']['payment_provider'];
type Currency = Database['public']['Enums']['currency'];

export interface LoadPaymentsResult {
  rows: PaymentRow[];
  total: number;
  error: string | null;
}

export interface PaymentSummary {
  /** Rows matching the current filter. */
  count: number;
  /**
   * Kobo we actually took on **NGN** intents: captured, settled or (partially) refunded.
   * Diaspora orders are charged in GBP/USD and their minor units are pence and cents — adding
   * them to a naira figure would be a plain lie, so they are counted separately instead.
   */
  grossKobo: number;
  /** Intents in the filter that are not in naira, and so are excluded from `grossKobo`. */
  otherCurrencyCount: number;
  settled: number;
  failed: number;
  refundedKobo: number;
  /** The filter matched more rows than the summary could read — totals are a floor. */
  truncated: boolean;
}

/** Rows the summary reads before it stops being able to claim a complete total. */
const SUMMARY_CAP = 2000;
/** Rows the CSV export pulls for "everything matching the filter". */
const EXPORT_CAP = 5000;

export const PAYMENT_SORTABLE = [
  'created_at',
  'amount_minor',
  'settled_at',
  'status',
  'provider',
] as const;

const SORTABLE_COLUMNS = new Set<string>(PAYMENT_SORTABLE);

/** Statuses where the money reached us (and so counts towards gross). */
const HELD_STATUSES: PaymentStatus[] = ['captured', 'settled', 'partially_refunded', 'refunded'];

/**
 * The PostgREST builder methods the filters need. Declaring them as a `this`-returning
 * interface lets one filter function serve the table, the summary and the export without
 * casting the builder away.
 */
interface FilterableQuery {
  or(filter: string): this;
  in(column: 'provider', values: PaymentProvider[]): this;
  in(column: 'status', values: PaymentStatus[]): this;
  in(column: 'currency', values: Currency[]): this;
  gte(column: 'created_at', value: string): this;
  lte(column: 'created_at', value: string): this;
}

function applyPaymentFilters<T extends FilterableQuery>(query: T, params: TableSearchParams): T {
  let q = query;

  const search = params.q
    .trim()
    .replace(/[%,().]/g, ' ')
    .trim();
  if (search) {
    q = q.or(
      `external_ref.ilike.%${search}%,user_name.ilike.%${search}%,order_ref.ilike.%${search}%,user_phone.ilike.%${search}%`,
    );
  }

  const providers = facet(params, 'provider') as PaymentProvider[];
  if (providers.length) q = q.in('provider', providers);

  const statuses = facet(params, 'status') as PaymentStatus[];
  if (statuses.length) q = q.in('status', statuses);

  const currencies = facet(params, 'currency') as Currency[];
  if (currencies.length) q = q.in('currency', currencies);

  const from = facetOne(params, 'from');
  if (from) q = q.gte('created_at', `${from}T00:00:00+01:00`);
  const to = facetOne(params, 'to');
  if (to) q = q.lte('created_at', `${to}T23:59:59.999+01:00`);

  return q;
}

export async function loadPayments(params: TableSearchParams): Promise<LoadPaymentsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    const filtered = applyPaymentFilters(
      sb.from('admin_payments').select('*', { count: 'exact' }),
      params,
    );

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'created_at';
    const { data, count, error } = await filtered
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    if (error) throw error;
    return { rows: (data ?? []) as PaymentRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load payments.",
    };
  }
}

/**
 * The strip above the table. Summed over the filtered set (capped), not the visible page —
 * "gross for this filter" is the number a finance person came for, and a per-page total
 * would quietly lie.
 */
export async function loadPaymentSummary(params: TableSearchParams): Promise<PaymentSummary> {
  const empty: PaymentSummary = {
    count: 0,
    grossKobo: 0,
    otherCurrencyCount: 0,
    settled: 0,
    failed: 0,
    refundedKobo: 0,
    truncated: false,
  };
  try {
    const sb = await createServerClient();
    const { data, count, error } = await applyPaymentFilters(
      sb
        .from('admin_payments')
        .select('amount_minor, status, refunded_kobo, currency', { count: 'exact' }),
      params,
    ).range(0, SUMMARY_CAP - 1);
    if (error) throw error;

    const rows = data ?? [];
    const summary: PaymentSummary = { ...empty };
    for (const row of rows) {
      const status = row.status;
      const isNaira = row.currency === 'NGN' || row.currency == null;
      if (!isNaira) summary.otherCurrencyCount += 1;
      if (isNaira && status && HELD_STATUSES.includes(status)) {
        summary.grossKobo += row.amount_minor ?? 0;
      }
      if (status === 'settled') summary.settled += 1;
      if (status === 'failed') summary.failed += 1;
      summary.refundedKobo += row.refunded_kobo ?? 0;
    }
    summary.count = count ?? rows.length;
    summary.truncated = (count ?? 0) > rows.length;
    return summary;
  } catch {
    return empty;
  }
}

/** Currencies actually present, so the facet never offers a filter that matches nothing. */
export async function loadCurrencyOptions(): Promise<string[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_payments')
      .select('currency')
      .not('currency', 'is', null)
      .limit(1000);
    if (error) throw error;
    return [
      ...new Set((data ?? []).map((r) => r.currency).filter((c): c is Currency => !!c)),
    ].sort();
  } catch {
    return [];
  }
}

/** Every row matching the current filter, for the CSV export. */
export async function loadPaymentsForExport(params: TableSearchParams): Promise<PaymentRow[]> {
  const sb = await createServerClient();
  const { data, error } = await applyPaymentFilters(sb.from('admin_payments').select('*'), params)
    .order('created_at', { ascending: false })
    .range(0, EXPORT_CAP - 1);
  if (error) throw error;
  return (data ?? []) as PaymentRow[];
}
