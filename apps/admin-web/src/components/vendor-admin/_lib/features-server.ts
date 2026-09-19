import 'server-only';

import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';

/**
 * The feature universe, live from the database.
 *
 * `labels.ts` used to carry a hand-written copy of both feature lists, which
 * meant the plan editor could offer a key nothing enforces and could miss one a
 * migration had added. Owner decision 4 (2026-09-18) is that plans are
 * admin-defined, and a plan can only be defined out of what really exists — so
 * the ticks come from `admin_billing_features`, and the plan boost's ceiling
 * from `admin_dispatch_boost_ceiling()`, which derives it from
 * `dispatch.grade_points` rather than a literal.
 *
 * `billing__feature_keys` itself is not callable by a signed-in user; these two
 * admin-gated RPCs exist for exactly this (DB-2, migration `20260918000031`).
 */
export interface BillingFeature {
  key: string;
  /** False when nothing in the platform reads this key: it cannot be sold or granted. */
  in_use: boolean;
  /** True when the audience keeps it at every tier, whatever a plan says. */
  never_gated: boolean;
  /** Plan codes that list it today. */
  plans: string[];
}

export type FeatureAudience = 'vendor' | 'runner';

function parse(raw: unknown): BillingFeature[] {
  if (!Array.isArray(raw)) return [];
  const out: BillingFeature[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.key !== 'string') continue;
    out.push({
      key: r.key,
      in_use: r.in_use === true,
      never_gated: r.never_gated === true,
      plans: Array.isArray(r.plans)
        ? r.plans.filter((p): p is string => typeof p === 'string')
        : [],
    });
  }
  return out;
}

/**
 * One audience's feature keys. An empty array means the read failed; every
 * caller falls back to showing nothing rather than to a list written in code,
 * because a list written in code is the thing this replaces.
 */
export const loadBillingFeatures = cache(
  async (audience: FeatureAudience): Promise<BillingFeature[]> => {
    try {
      const sb = await createServerClient();
      const { data, error } = await sb.rpc('admin_billing_features', { _audience: audience });
      if (error) return [];
      return parse(data);
    } catch {
      return [];
    }
  },
);

/**
 * The largest dispatch boost a plan may carry: one less than the smallest gap
 * between two grades in `dispatch.grade_points`, capped at 999. `null` when the
 * read failed — the plan editor then leaves the field alone rather than
 * inventing a ceiling of its own.
 */
export const loadDispatchBoostCeiling = cache(async (): Promise<number | null> => {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb.rpc('admin_dispatch_boost_ceiling');
    if (error) return null;
    return typeof data === 'number' && Number.isFinite(data) ? data : null;
  } catch {
    return null;
  }
});
