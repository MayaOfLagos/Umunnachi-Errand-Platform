/**
 * Typed reads for /settings. One function per query; each returns its rows plus
 * an `error` string instead of throwing, so the page can render an ErrorState
 * for the part that failed and still show the parts that worked.
 */

import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { isSecretShapedKey } from '@/components/settings/key-meta';

type Views = Database['public']['Views'];

// The row shape lives in `components/settings/types.ts` — two screens edit
// settings now. Re-exported so the reads and the row keep one name.
export type { SettingRow } from '@/components/settings/types';
import type { SettingRow } from '@/components/settings/types';
export type HistoryRow = Views['admin_settings_history_view']['Row'];
export type PendingRow = Views['admin_settings_pending_view']['Row'];
export type FeatureFlagRow = Views['admin_feature_flags']['Row'] & { key: string };

export interface SettingsPayload {
  rows: SettingRow[];
  /** Keys hidden because their name matches the secret guard. Names only, never values. */
  secretShapedKeys: string[];
  error: string | null;
}

export interface Result<T> {
  rows: T[];
  error: string | null;
}

function message(e: unknown): string {
  if (typeof e === 'object' && e !== null && 'message' in e) {
    return String((e as { message: unknown }).message);
  }
  return 'Could not reach the database.';
}

/**
 * Every settings row with its open proposal (if any). Secret-shaped keys are
 * dropped here — before any value reaches a React tree — and reported by name
 * so an operator can go and delete them.
 */
export async function loadSettings(): Promise<SettingsPayload> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_settings_with_pending')
      .select('*')
      .order('key', { ascending: true });
    if (error) return { rows: [], secretShapedKeys: [], error: error.message };

    const rows: SettingRow[] = [];
    const secretShapedKeys: string[] = [];
    for (const row of data ?? []) {
      if (!row.key) continue;
      if (isSecretShapedKey(row.key)) {
        secretShapedKeys.push(row.key);
        continue;
      }
      rows.push(row as SettingRow);
    }
    return { rows, secretShapedKeys, error: null };
  } catch (e) {
    return { rows: [], secretShapedKeys: [], error: message(e) };
  }
}

/** The last `limit` changes, newest first, for the Recent changes rail. */
export async function loadHistory(limit = 20): Promise<Result<HistoryRow>> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_settings_history_view')
      .select('*')
      .order('changed_at', { ascending: false })
      .limit(limit);
    if (error) return { rows: [], error: error.message };
    return { rows: (data ?? []).filter((r) => r.key && !isSecretShapedKey(r.key)), error: null };
  } catch (e) {
    return { rows: [], error: message(e) };
  }
}

/** Open proposals waiting on a second admin. */
export async function loadOpenProposals(): Promise<Result<PendingRow>> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_settings_pending_view')
      .select('*')
      .eq('status', 'pending')
      .order('proposed_at', { ascending: false });
    if (error) return { rows: [], error: error.message };
    return { rows: data ?? [], error: null };
  } catch (e) {
    return { rows: [], error: message(e) };
  }
}

/** The last few approved/rejected proposals, so a decision leaves a visible trace. */
export async function loadResolvedProposals(limit = 5): Promise<Result<PendingRow>> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_settings_pending_view')
      .select('*')
      .neq('status', 'pending')
      .order('resolved_at', { ascending: false })
      .limit(limit);
    if (error) return { rows: [], error: error.message };
    return { rows: data ?? [], error: null };
  } catch (e) {
    return { rows: [], error: message(e) };
  }
}

/**
 * `admin_billing_features(_audience)` — the feature keys each audience's plans
 * may list, with whether anything enforces them. The lock-list editors and the
 * plan editor tick out of this, so the admin is never offered a feature the
 * platform does not have (`billing__feature_keys` itself is not callable by a
 * signed-in user, which is why this RPC exists).
 */
export interface BillingFeature {
  key: string;
  in_use: boolean;
  never_gated: boolean;
  plans: string[];
}

export interface FeatureUniverses {
  vendor: BillingFeature[];
  runner: BillingFeature[];
  error: string | null;
}

function parseFeatures(raw: unknown): BillingFeature[] {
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

export async function loadFeatureUniverses(): Promise<FeatureUniverses> {
  try {
    const sb = await createServerClient();
    const [vendorRes, runnerRes] = await Promise.all([
      sb.rpc('admin_billing_features', { _audience: 'vendor' }),
      sb.rpc('admin_billing_features', { _audience: 'runner' }),
    ]);
    const error = vendorRes.error?.message ?? runnerRes.error?.message ?? null;
    return {
      vendor: parseFeatures(vendorRes.data),
      runner: parseFeatures(runnerRes.data),
      error,
    };
  } catch (e) {
    return { vendor: [], runner: [], error: message(e) };
  }
}

/** Village names for the per-village surge editor. */
export async function loadVillageNames(): Promise<string[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('villages')
      .select('name, active')
      .eq('active', true)
      .order('name', { ascending: true });
    if (error) return [];
    return (data ?? []).map((v) => v.name);
  } catch {
    return [];
  }
}

/**
 * The public snapshot the client apps read (`admin_settings_public`), used by
 * the Export JSON button so a fixture can be dropped straight into the PWAs.
 */
export async function loadPublicSnapshot(): Promise<Record<string, unknown>> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb.from('admin_settings_public').select('key, value');
    if (error) return {};
    const out: Record<string, unknown> = {};
    for (const row of data ?? []) {
      if (!row.key || isSecretShapedKey(row.key)) continue;
      out[row.key] = row.value;
    }
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  } catch {
    return {};
  }
}

/** Feature flags: the `features.*` settings joined to their rollout row. */
export async function loadFeatureFlags(): Promise<Result<FeatureFlagRow>> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_feature_flags')
      .select('*')
      .order('key', { ascending: true });
    if (error) return { rows: [], error: error.message };
    return {
      rows: (data ?? []).filter(
        (r): r is FeatureFlagRow => Boolean(r.key) && !isSecretShapedKey(r.key ?? ''),
      ),
      error: null,
    };
  } catch (e) {
    return { rows: [], error: message(e) };
  }
}
