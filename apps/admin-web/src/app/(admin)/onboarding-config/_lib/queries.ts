import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';

export type KycRequirementRow = Database['public']['Tables']['kyc_requirements']['Row'];

export interface LoadRequirementsResult {
  rows: KycRequirementRow[];
  /** Requirement keys with at least one vendor answer — the delete guard. */
  answeredKeys: Set<string>;
  error: string | null;
}

export async function loadRequirements(): Promise<LoadRequirementsResult> {
  try {
    const sb = await createServerClient();
    const [reqRes, answersRes] = await Promise.all([
      sb
        .from('kyc_requirements')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('label', { ascending: true }),
      sb.from('vendor_kyc_answers').select('requirement_key'),
    ]);
    if (reqRes.error) throw reqRes.error;
    const answeredKeys = new Set(
      (answersRes.data ?? []).map((a) => a.requirement_key).filter((k): k is string => Boolean(k)),
    );
    return { rows: (reqRes.data ?? []) as KycRequirementRow[], answeredKeys, error: null };
  } catch (e) {
    return {
      rows: [],
      answeredKeys: new Set(),
      error: e instanceof Error ? e.message : "Couldn't load requirements.",
    };
  }
}
