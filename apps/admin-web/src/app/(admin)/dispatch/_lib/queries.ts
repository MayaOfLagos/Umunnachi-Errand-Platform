import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { DispatchAttemptRow, DispatchOfferRow, OrderRow } from '@/components/orders/types';
import { facet, type TableSearchParams } from '@/lib/table-search-params';

/** The monitor is a tail, not an archive — this many attempts is a long evening's work. */
export const ATTEMPT_LIMIT = 80;

export interface AttemptsResult {
  attempts: DispatchAttemptRow[];
  error: string | null;
}

export async function loadAttempts(params: TableSearchParams): Promise<AttemptsResult> {
  try {
    const sb = await createServerClient();
    let query = sb.from('admin_dispatch_attempts').select('*');

    const search = params.q
      .trim()
      .replace(/[,().%]/g, ' ')
      .trim();
    if (search) query = query.ilike('order_ref', `%${search}%`);

    const outcomes = facet(params, 'outcome');
    if (outcomes.length) query = query.in('outcome', outcomes);

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(ATTEMPT_LIMIT);
    if (error) throw error;
    return { attempts: (data ?? []) as DispatchAttemptRow[], error: null };
  } catch (e) {
    return {
      attempts: [],
      error: e instanceof Error ? e.message : "Couldn't load dispatch attempts.",
    };
  }
}

/**
 * Offers belonging to one attempt, keyed by `admin_dispatch_offers.attempt_id` — the
 * `dispatch_events` row that actually produced the offer (migration 0004). Matching on
 * `(order_id, attempt_number)` instead would show a re-dispatched order's earlier run's
 * offers under the new run's attempt 1.
 */
export async function loadOffersForAttempt(
  attemptId: string,
): Promise<{ offers: DispatchOfferRow[]; error: string | null }> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_dispatch_offers')
      .select('*')
      .eq('attempt_id', attemptId)
      .order('offered_at', { ascending: true });
    if (error) throw error;
    return { offers: (data ?? []) as DispatchOfferRow[], error: null };
  } catch (e) {
    return { offers: [], error: e instanceof Error ? e.message : "Couldn't load the offers." };
  }
}

/**
 * Orders sitting where dispatch should have moved them on: waiting for pickup, out on an
 * offer, or already given up on. These are what the "Re-dispatch" action is for.
 */
export async function loadStuckOrders(): Promise<OrderRow[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_orders')
      .select('*')
      .in('status', ['ready_for_pickup', 'runner_offered', 'failed_no_runner'])
      .order('placed_at', { ascending: true })
      .limit(10);
    if (error) throw error;
    return (data ?? []) as OrderRow[];
  } catch {
    return [];
  }
}
