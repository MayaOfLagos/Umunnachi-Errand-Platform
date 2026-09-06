/**
 * Deterministic in-memory dataset for the /kit page so the DataTable demo exercises the
 * real URL contract (search, facets, sort, page) with a server round trip and no database.
 */
import { toRange, type TableSearchParams } from '@/lib/table-search-params';
import type { OrderStatus, OrderType } from '@/lib/status';

export interface DemoOrder {
  id: string;
  ref: string;
  type: OrderType;
  status: OrderStatus;
  customer_name: string;
  vendor_name: string | null;
  village_name: string;
  total_kobo: number;
  placed_at: string;
}

export const DEMO_SORTABLE = [
  'ref',
  'customer_name',
  'vendor_name',
  'total_kobo',
  'placed_at',
] as const;
export const DEMO_FACETS = ['status', 'type', 'village', 'from', 'to'] as const;

const CUSTOMERS = [
  'Ngozi Okafor',
  'Chukwuemeka Eze',
  'Adaeze Nwosu',
  'Ifeoma Obi',
  'Obinna Okeke',
  'Chidinma Uche',
  'Kelechi Nnamdi',
  'Amarachi Igwe',
  'Ebuka Anyanwu',
  'Uchenna Madu',
  'Nneka Chukwu',
  'Tobenna Agu',
];
const VENDORS = [
  'Eke Kitchen',
  'Mama Nkechi Grill',
  'Afor Market Grocers',
  'Umunnachi Pharmacy',
  'Nkwo Fresh Yams',
  null,
];
const VILLAGES = ['Umuofor', 'Umuezeala', 'Amaokwe', 'Umuchima'];
const STATUSES: OrderStatus[] = [
  'delivered',
  'delivered',
  'delivered',
  'delivered',
  'delivered',
  'delivered',
  'delivered',
  'en_route',
  'picked_up',
  'preparing',
  'ready_for_pickup',
  'vendor_pending',
  'runner_offered',
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'cancelled_by_admin',
  'failed_no_runner',
  'disputed',
];
const TYPES: OrderType[] = [
  'vendor_order',
  'vendor_order',
  'vendor_order',
  'custom_errand',
  'diaspora',
];

/** mulberry32 — tiny seeded PRNG so the dataset is identical on every render. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(list: readonly T[], r: number): T {
  return list[Math.floor(r * list.length)] as T;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function build(count: number): DemoOrder[] {
  const rand = rng(20260906);
  const now = Date.parse('2026-09-06T09:00:00Z');
  const rows: DemoOrder[] = [];
  for (let i = 0; i < count; i++) {
    const ref = Array.from({ length: 6 }, () => pick(ALPHABET.split(''), rand())).join('');
    const type = pick(TYPES, rand());
    const vendor = type === 'custom_errand' ? null : (pick(VENDORS.slice(0, 5), rand()) ?? null);
    const status = pick(STATUSES, rand());
    const minutesAgo = Math.floor(rand() * 14 * 24 * 60);
    rows.push({
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      ref,
      type,
      status,
      customer_name: pick(CUSTOMERS, rand()),
      vendor_name: vendor,
      village_name: pick(VILLAGES, rand()),
      total_kobo: (Math.floor(rand() * 180) + 12) * 5000,
      placed_at: new Date(now - minutesAgo * 60_000).toISOString(),
    });
  }
  return rows;
}

export const DEMO_ORDERS: readonly DemoOrder[] = build(57);

export const DEMO_VILLAGES = VILLAGES.map((v) => ({ value: v, label: v }));

/** Apply q / facets / sort / page exactly like a server query would. */
export function queryDemoOrders(params: TableSearchParams): { rows: DemoOrder[]; total: number } {
  const q = params.q.toLowerCase();
  const statuses = new Set(params.facets.status ?? []);
  const types = new Set(params.facets.type ?? []);
  const villages = new Set(params.facets.village ?? []);
  // `?from=YYYY-MM-DD&to=YYYY-MM-DD` — inclusive day bounds, like a real query would use.
  const fromMs = params.facets.from?.[0] ? Date.parse(`${params.facets.from[0]}T00:00:00`) : NaN;
  const toMs = params.facets.to?.[0] ? Date.parse(`${params.facets.to[0]}T23:59:59.999`) : NaN;

  let rows = DEMO_ORDERS.filter((o) => {
    if (statuses.size && !statuses.has(o.status)) return false;
    if (types.size && !types.has(o.type)) return false;
    if (villages.size && !villages.has(o.village_name)) return false;
    const placed = Date.parse(o.placed_at);
    if (!Number.isNaN(fromMs) && placed < fromMs) return false;
    if (!Number.isNaN(toMs) && placed > toMs) return false;
    if (!q) return true;
    return (
      o.ref.toLowerCase().includes(q) ||
      o.customer_name.toLowerCase().includes(q) ||
      (o.vendor_name ?? '').toLowerCase().includes(q)
    );
  });

  const sort = (params.sort ?? 'placed_at') as (typeof DEMO_SORTABLE)[number];
  const dirMul = params.dir === 'asc' ? 1 : -1;
  rows = [...rows].sort((a, b) => {
    const av = a[sort] ?? '';
    const bv = b[sort] ?? '';
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dirMul;
    return String(av).localeCompare(String(bv)) * dirMul;
  });

  const { from, to } = toRange(params.page, params.size);
  return { rows: rows.slice(from, to + 1), total: rows.length };
}
