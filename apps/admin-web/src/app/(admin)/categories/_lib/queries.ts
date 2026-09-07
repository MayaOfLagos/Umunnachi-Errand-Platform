import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { CategoryRow } from '@/components/commerce/types';

export interface LoadCategoriesResult {
  rows: CategoryRow[];
  error: string | null;
}

/** Small, manually-ordered list (a handful of rows) — no pagination needed. */
export async function loadCategories(): Promise<LoadCategoriesResult> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_categories')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw error;
    return { rows: (data ?? []) as CategoryRow[], error: null };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : "Couldn't load categories." };
  }
}
