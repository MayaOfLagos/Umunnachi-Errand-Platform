/**
 * The parts of the payouts page both halves need: the tab vocabulary, the row type, and the
 * phrase written to `payouts.failure_reason` when no provider key is set.
 *
 * They live here rather than in `queries.ts` (which is `server-only`) or `actions.ts` (a
 * `'use server'` module, which may only export async functions) so the client table can
 * import them without dragging the Supabase server client into the browser bundle.
 */
import type { Database } from '@errand/db-types';

export type PayoutRow = Database['public']['Views']['admin_payouts']['Row'];
export type PayoutStatus = Database['public']['Enums']['payout_status'];

/** The exact phrase written to `payouts.failure_reason` when `PAYSTACK_SECRET_KEY` is absent. */
export const NOT_CONFIGURED_REASON = 'provider not configured';

/** The four tabs. "Completed" is the UI word for the database's `paid`. */
export const PAYOUT_TABS = [
  { key: 'pending', label: 'Pending', statuses: ['pending'] as PayoutStatus[] },
  { key: 'processing', label: 'Processing', statuses: ['processing'] as PayoutStatus[] },
  { key: 'completed', label: 'Completed', statuses: ['paid'] as PayoutStatus[] },
  { key: 'failed', label: 'Failed', statuses: ['failed', 'cancelled'] as PayoutStatus[] },
] as const;

export type PayoutTabKey = (typeof PAYOUT_TABS)[number]['key'];
export type PayoutTabCounts = Record<PayoutTabKey, number>;

export function tabForKey(key: string | null): (typeof PAYOUT_TABS)[number] {
  return PAYOUT_TABS.find((t) => t.key === key) ?? PAYOUT_TABS[0];
}
