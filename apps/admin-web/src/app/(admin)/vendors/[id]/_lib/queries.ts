import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import type { MenuItemRow, VendorRow } from '@/components/commerce/types';

export async function loadVendor(id: string): Promise<VendorRow | null> {
  const sb = await createServerClient();
  const { data } = await sb.from('admin_vendors').select('*').eq('id', id).maybeSingle();
  return (data as VendorRow | null) ?? null;
}

export async function loadVendorMenuItems(vendorId: string): Promise<MenuItemRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_menu_items')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('kind', { ascending: true })
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) return [];
  return (data ?? []) as MenuItemRow[];
}

export type VendorOrderRow = Database['public']['Views']['admin_orders']['Row'];

export async function loadVendorOrders(vendorId: string): Promise<VendorOrderRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_orders')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('placed_at', { ascending: false })
    .limit(30);
  if (error) return [];
  return (data ?? []) as VendorOrderRow[];
}

export interface VendorRatingRow {
  id: string;
  stars: number;
  comment: string | null;
  tags: string[];
  created_at: string;
  order_id: string;
  rater_name: string | null;
}

export async function loadVendorRatings(vendorId: string): Promise<VendorRatingRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('ratings')
    .select(
      'id, stars, comment, tags, created_at, order_id, rater:profiles!ratings_rater_id_fkey(display_name)',
    )
    .eq('rated_vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: r.id,
    stars: r.stars,
    comment: r.comment,
    tags: r.tags ?? [],
    created_at: r.created_at,
    order_id: r.order_id,
    rater_name: (r.rater as { display_name: string } | null)?.display_name ?? null,
  }));
}

export type VendorPayoutRow = Database['public']['Views']['admin_payouts']['Row'];

export async function loadVendorPayouts(ownerId: string): Promise<VendorPayoutRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_payouts')
    .select('*')
    .eq('user_id', ownerId)
    .order('requested_at', { ascending: false })
    .limit(30);
  if (error) return [];
  return (data ?? []) as VendorPayoutRow[];
}

export interface RevenueDay {
  day: string;
  revenue_kobo: number;
  orders: number;
}

/** 30-day daily revenue for this vendor, computed from `orders` directly — no extra view
 * needed (delivered orders, grouped by delivery date in Africa/Lagos). */
export async function loadVendorRevenueSeries(vendorId: string): Promise<RevenueDay[]> {
  const sb = await createServerClient();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await sb
    .from('orders')
    .select('delivered_at, total_kobo')
    .eq('vendor_id', vendorId)
    .eq('status', 'delivered')
    .gte('delivered_at', since);
  if (error || !data) return [];

  const byDay = new Map<string, { revenue: number; orders: number }>();
  for (const row of data) {
    if (!row.delivered_at) continue;
    const day = row.delivered_at.slice(0, 10);
    const cur = byDay.get(day) ?? { revenue: 0, orders: 0 };
    cur.revenue += row.total_kobo ?? 0;
    cur.orders += 1;
    byDay.set(day, cur);
  }

  const days: RevenueDay[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const entry = byDay.get(key);
    days.push({ day: key, revenue_kobo: entry?.revenue ?? 0, orders: entry?.orders ?? 0 });
  }
  return days;
}
