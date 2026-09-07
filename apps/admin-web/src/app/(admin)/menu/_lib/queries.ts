import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';
import type { MenuItemRow } from '@/components/commerce/types';
import type { MenuItemVendorOption } from '@/components/commerce/menu-item-dialog';

export interface LoadMenuItemsResult {
  rows: MenuItemRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set([
  'name',
  'vendor_name',
  'section',
  'price_kobo',
  'is_available',
  'stock_qty',
  'updated_at',
]);

export async function loadMenuItems(params: TableSearchParams): Promise<LoadMenuItemsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_menu_items').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe) query = query.or(`name.ilike.%${safe}%,vendor_name.ilike.%${safe}%`);
    }

    const vendors = facet(params, 'vendor');
    if (vendors.length) query = query.in('vendor_id', vendors);

    const sections = facet(params, 'section');
    if (sections.length) query = query.in('section', sections);

    const availability = facetOne(params, 'availability');
    if (availability === 'available') query = query.eq('is_available', true);
    else if (availability === 'unavailable') query = query.eq('is_available', false);

    const lowStock = facetOne(params, 'low_stock');
    if (lowStock === 'yes') query = query.eq('is_low_stock', true);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'updated_at';
    query = query
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as MenuItemRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load menu items.",
    };
  }
}

export interface MenuLookups {
  vendors: MenuItemVendorOption[];
  sections: string[];
}

export async function loadMenuLookups(): Promise<MenuLookups> {
  const sb = await createServerClient();
  const [vendorsRes, sectionsRes] = await Promise.all([
    sb.from('admin_vendors').select('id, name, category').order('name'),
    sb.from('admin_menu_items').select('section').not('section', 'is', null),
  ]);

  const sections = Array.from(
    new Set((sectionsRes.data ?? []).map((r) => r.section).filter((s): s is string => Boolean(s))),
  ).sort();

  return {
    vendors: (vendorsRes.data ?? []) as MenuItemVendorOption[],
    sections,
  };
}
