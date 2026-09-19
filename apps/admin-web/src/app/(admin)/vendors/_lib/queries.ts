import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';
import type { VendorCategory, VendorRow, VendorStatus } from '@/components/commerce/types';

export interface LoadVendorsResult {
  rows: VendorRow[];
  total: number;
  /**
   * `vendor_kyc.status` for the rows on this page. `admin_vendors` does not carry
   * it, and the row menu needs it: "Make visible" is offered only for an approved
   * stall at `pending_review`, and Reinstate brings an unapproved stall back to
   * review rather than in front of customers (fix-second build A1).
   */
  kycStatusById: Record<string, string>;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set([
  'name',
  'category',
  'market_name',
  'village_name',
  'rating_avg',
  'orders_7d',
  'revenue_7d_kobo',
  'status',
  'created_at',
]);

export async function loadVendors(params: TableSearchParams): Promise<LoadVendorsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_vendors').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe) {
        query = query.or(
          `name.ilike.%${safe}%,owner_name.ilike.%${safe}%,owner_phone.ilike.%${safe}%,phone.ilike.%${safe}%`,
        );
      }
    }

    const categories = facet(params, 'category');
    if (categories.length) query = query.in('category', categories as VendorCategory[]);

    const markets = facet(params, 'market');
    if (markets.length) query = query.in('market_id', markets);

    const villages = facet(params, 'village');
    if (villages.length) query = query.in('village_id', villages);

    const statuses = facet(params, 'status');
    if (statuses.length) query = query.in('status', statuses as VendorStatus[]);

    const verified = facetOne(params, 'verified');
    if (verified === 'yes') query = query.eq('is_verified', true);
    else if (verified === 'no') query = query.eq('is_verified', false);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'created_at';
    query = query
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as VendorRow[];

    const ids = rows.map((r) => r.id).filter((id): id is string => Boolean(id));
    const kycStatusById: Record<string, string> = {};
    if (ids.length) {
      const kyc = await sb.from('admin_kyc_queue').select('vendor_id, status').in('vendor_id', ids);
      if (kyc.error) throw kyc.error;
      for (const k of kyc.data ?? [])
        if (k.vendor_id && k.status) kycStatusById[k.vendor_id] = k.status;
    }

    return { rows, total: count ?? 0, kycStatusById, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      kycStatusById: {},
      error: e instanceof Error ? e.message : "Couldn't load vendors.",
    };
  }
}

export interface MarketOption {
  id: string;
  name: string;
}

export interface VillageOption {
  id: string;
  name: string;
}

export interface OwnerOption {
  id: string;
  name: string;
  phone: string | null;
}

export interface VendorFormLookups {
  markets: MarketOption[];
  villages: VillageOption[];
  owners: OwnerOption[];
  /** Average lat/lng of existing vendors per market — stands in for a market centroid
   * (markets store a PostGIS `geography` the client can't parse without a new view). */
  marketCoordinates: Record<string, { lat: number; lng: number }>;
  /**
   * `pricing.vendor_commission_pct`, or `null` when the row could not be read.
   *
   * It used to fall back to a literal 10, through a `??`/`||` pair that also
   * turned an admin's deliberate **0%** into 10 — the one value where getting it
   * wrong means telling an operator that stalls pay commission when they do not
   * (S2, fallback drift). Nothing here invents a percentage: with no row the
   * dialog says the default could not be read.
   */
  platformCommissionPct: number | null;
}

export async function loadVendorFormLookups(): Promise<VendorFormLookups> {
  const sb = await createServerClient();
  const [marketsRes, villagesRes, ownersRes, coordsRes, settingRes] = await Promise.all([
    sb.from('markets').select('id, name').order('name'),
    sb.from('villages').select('id, name').eq('active', true).order('name'),
    sb.from('profiles').select('id, display_name, phone').order('display_name').limit(300),
    sb.from('admin_vendors').select('market_id, lat, lng').not('market_id', 'is', null),
    sb
      .from('admin_settings')
      .select('value')
      .eq('key', 'pricing.vendor_commission_pct')
      .maybeSingle(),
  ]);

  const marketCoordinates: Record<string, { lat: number; lng: number }> = {};
  const sums = new Map<string, { lat: number; lng: number; n: number }>();
  for (const row of coordsRes.data ?? []) {
    if (!row.market_id || row.lat == null || row.lng == null) continue;
    const cur = sums.get(row.market_id) ?? { lat: 0, lng: 0, n: 0 };
    cur.lat += row.lat;
    cur.lng += row.lng;
    cur.n += 1;
    sums.set(row.market_id, cur);
  }
  for (const [marketId, sum] of sums) {
    marketCoordinates[marketId] = { lat: sum.lat / sum.n, lng: sum.lng / sum.n };
  }

  const rawValue = settingRes.data?.value;
  const platformCommissionPct =
    typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null;

  return {
    markets: (marketsRes.data ?? []) as MarketOption[],
    villages: (villagesRes.data ?? []) as VillageOption[],
    owners: (ownersRes.data ?? []).map((p) => ({ id: p.id, name: p.display_name, phone: p.phone })),
    marketCoordinates,
    platformCommissionPct,
  };
}
