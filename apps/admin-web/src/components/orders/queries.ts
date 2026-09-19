import 'server-only';

/**
 * Reads shared by `/orders` (live) and `/orders-all` (historical) — the same view, the
 * same filters, one default apart. Route-specific reads stay in each route's `_lib`.
 */
import { createServerClient } from '@errand/api-client/server';
import { readSettings, settingNumber } from '@/lib/admin-settings';
import type { OrderThresholds } from './order-thresholds';
import type { FacetOption } from '@/components/admin/data-table';
import { ORDER_STATUS, ORDER_TYPE, type OrderStatus, type OrderType } from '@/lib/status';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';
import { normalisePolicy, type OrderRow, type RefundPolicy } from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isOrderStatus = (v: string): v is OrderStatus => Object.hasOwn(ORDER_STATUS, v);
const isOrderType = (v: string): v is OrderType => Object.hasOwn(ORDER_TYPE, v);

/** Column ids `?sort=` accepts. Anything else falls back to `placed_at`. */
export const ORDER_SORTABLE = [
  'ref',
  'placed_at',
  'total_kobo',
  'status',
  'last_event_at',
  'updated_at',
] as const;

export const ORDER_FACET_KEYS = [
  'status',
  'type',
  'village',
  'issue',
  'from',
  'to',
  'customer',
  'vendor',
  'runner',
] as const;

export interface LoadOrdersOptions {
  /** `/orders` shows only orders still in flight; `/orders-all` shows everything. */
  activeOnly?: boolean;
  /** Rows to fetch, ignoring `params.page` — used by the "export everything" path. */
  limit?: number;
}

export interface LoadOrdersResult {
  rows: OrderRow[];
  total: number;
  error: string | null;
}

/**
 * The two order lists differ only in their default filter, so both go through here — which
 * also means the CSV "export everything matching" runs exactly the query on screen.
 */
export async function loadOrders(
  params: TableSearchParams,
  options: LoadOrdersOptions = {},
): Promise<LoadOrdersResult> {
  try {
    const sb = await createServerClient();
    let query = sb.from('admin_orders').select('*', { count: 'exact' });

    if (options.activeOnly) query = query.eq('is_active', true);

    const search = params.q.trim();
    if (search) {
      // `.or()` takes a filter *string*: strip the characters that would change its grammar.
      const safe = search.replace(/[,().%]/g, ' ').trim();
      if (safe) {
        query = query.or(
          `ref.ilike.%${safe}%,customer_name.ilike.%${safe}%,customer_phone.ilike.%${safe}%`,
        );
      }
    }

    // Facet values come from the URL: keep only real enum members before they reach PostgREST.
    const statuses = facet(params, 'status').filter(isOrderStatus);
    if (statuses.length) query = query.in('status', statuses);

    const types = facet(params, 'type').filter(isOrderType);
    if (types.length) query = query.in('type', types);

    const villages = facet(params, 'village');
    if (villages.length) query = query.in('village_id', villages);

    const issues = facet(params, 'issue');
    if (issues.length) {
      if (issues.includes('any')) query = query.eq('has_issue', true);
      else query = query.in('issue', issues);
    }

    const customer = facetOne(params, 'customer');
    if (customer) query = query.eq('customer_id', customer);
    const vendor = facetOne(params, 'vendor');
    if (vendor) query = query.eq('vendor_id', vendor);
    const runner = facetOne(params, 'runner');
    if (runner) query = query.eq('runner_id', runner);

    // Local dates from the picker; Lagos is UTC+1 all year, so no DST edge to handle.
    const from = facetOne(params, 'from');
    if (from) query = query.gte('placed_at', `${from}T00:00:00+01:00`);
    const to = facetOne(params, 'to');
    if (to) query = query.lte('placed_at', `${to}T23:59:59.999+01:00`);

    const sort =
      params.sort && (ORDER_SORTABLE as readonly string[]).includes(params.sort)
        ? params.sort
        : 'placed_at';
    query = query.order(sort, { ascending: params.dir === 'asc', nullsFirst: false });

    if (options.limit != null) {
      query = query.range(0, Math.max(0, options.limit - 1));
    } else {
      const { from, to } = toRange(params.page, params.size);
      query = query.range(from, to);
    }

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as OrderRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load orders. Refresh to try again.",
    };
  }
}

/** Counts for the live-orders header strip — cheap head-only queries. */
export interface LiveOrderCounts {
  active: number;
  needsAttention: number;
  awaitingRunner: number;
  disputed: number;
}

export async function loadLiveCounts(): Promise<LiveOrderCounts> {
  const empty: LiveOrderCounts = {
    active: 0,
    needsAttention: 0,
    awaitingRunner: 0,
    disputed: 0,
  };
  try {
    const sb = await createServerClient();
    const base = () => sb.from('admin_orders').select('id', { count: 'exact', head: true });
    const [active, attention, awaiting, disputed] = await Promise.all([
      base().eq('is_active', true),
      base().eq('is_active', true).eq('has_issue', true),
      base().in('status', ['ready_for_pickup', 'runner_offered']),
      base().eq('status', 'disputed'),
    ]);
    return {
      active: active.count ?? 0,
      needsAttention: attention.count ?? 0,
      awaitingRunner: awaiting.count ?? 0,
      disputed: disputed.count ?? 0,
    };
  } catch {
    return empty;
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

/** `admin_settings.cancellation.refund_pct`, for the cancel dialog's refund preview. */
export async function loadRefundPolicy(): Promise<RefundPolicy> {
  const rows = await readSettings(['cancellation.refund_pct']);
  return normalisePolicy(rows['cancellation.refund_pct']);
}

/**
 * The three thresholds `admin_orders` flags an order against. They are settings
 * since DB-2's `20260918000032`, so the copy beside a flag reads them rather
 * than repeating the numbers the view used to hard-code.
 */
export async function loadOrderThresholds(): Promise<OrderThresholds> {
  const rows = await readSettings([
    'orders.ready_pickup_timeout_minutes',
    'orders.stale_hours',
    'orders.vendor_accept_timeout_minutes',
  ]);
  return {
    readyPickupMinutes: settingNumber(rows['orders.ready_pickup_timeout_minutes']),
    staleHours: settingNumber(rows['orders.stale_hours']),
    vendorAcceptMinutes: settingNumber(rows['orders.vendor_accept_timeout_minutes']),
  };
}

/**
 * One order for a detail page or a header. `null` means "no such order" and nothing else —
 * a read that fails throws, so the route's `error.tsx` says what went wrong instead of the
 * page claiming a 404 for what is really a permission or connection problem.
 */
export async function loadOrder(id: string): Promise<OrderRow | null> {
  // A path segment that is not a uuid is a bad link, not a database problem: Postgres would
  // raise 22P02 for it, which would surface as an error page instead of a 404.
  if (!UUID_RE.test(id)) return null;
  const sb = await createServerClient();
  const { data, error } = await sb.from('admin_orders').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as OrderRow | null) ?? null;
}
