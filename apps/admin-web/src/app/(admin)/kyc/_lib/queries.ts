import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';

export type KycQueueRow = Database['public']['Views']['admin_runner_kyc_queue']['Row'];

export interface LoadKycQueueResult {
  rows: KycQueueRow[];
  error: string | null;
}

/**
 * One queue for both Know-Your-Vendor and Know-Your-Runner, from `admin_runner_kyc_queue`
 * (the name is Obiora's — it unions `admin_kyc_queue` with the runner side rather than
 * replacing it). Waiting (submitted) first, longest-waiting first; then everything else by
 * recency.
 */
export async function loadKycQueue(): Promise<LoadKycQueueResult> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb.from('admin_runner_kyc_queue').select('*');
    if (error) throw error;
    const rows = (data ?? []) as KycQueueRow[];
    rows.sort((a, b) => {
      const aWaiting = a.status === 'submitted';
      const bWaiting = b.status === 'submitted';
      if (aWaiting !== bWaiting) return aWaiting ? -1 : 1;
      if (aWaiting && bWaiting) return (b.waiting_hours ?? 0) - (a.waiting_hours ?? 0);
      const aTime = a.updated_at ?? a.joined_at ?? '';
      const bTime = b.updated_at ?? b.joined_at ?? '';
      return bTime.localeCompare(aTime);
    });
    return { rows, error: null };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : "Couldn't load the KYC queue." };
  }
}
