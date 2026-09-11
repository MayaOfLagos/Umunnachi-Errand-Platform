import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';

export type PlanRow = Database['public']['Views']['admin_subscription_plans']['Row'];

export interface LoadPlansResult {
  rows: PlanRow[];
  error: string | null;
}

export async function loadPlans(): Promise<LoadPlansResult> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_subscription_plans')
      .select('*')
      // Both audiences live in this table now. Vendor plans first, then runner
      // plans, so the two groups do not interleave by sort order.
      .order('audience', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('price_kobo', { ascending: true });
    if (error) throw error;
    return { rows: (data ?? []) as PlanRow[], error: null };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : "Couldn't load plans." };
  }
}
