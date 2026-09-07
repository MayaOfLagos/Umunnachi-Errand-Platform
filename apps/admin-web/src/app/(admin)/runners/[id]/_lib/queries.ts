import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { toRange, type TableSearchParams } from '@/lib/table-search-params';

export type RunnerFleetRow = Database['public']['Views']['admin_runner_fleet']['Row'];
export type RunnerTripRow = Database['public']['Views']['admin_runner_trips']['Row'];

export interface LoadRunnerResult {
  row: RunnerFleetRow | null;
  error: string | null;
}

export async function loadRunner(id: string): Promise<LoadRunnerResult> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_runner_fleet')
      .select('*')
      .eq('user_id', id)
      .maybeSingle();
    if (error) throw error;
    return { row: (data as RunnerFleetRow | null) ?? null, error: null };
  } catch (e) {
    return { row: null, error: e instanceof Error ? e.message : "Couldn't load this runner." };
  }
}

export interface LoadRunnerTripsResult {
  rows: RunnerTripRow[];
  total: number;
  error: string | null;
}

const TRIP_SORTABLE = new Set(['placed_at', 'delivered_at', 'earnings_kobo']);

export async function loadRunnerTrips(
  id: string,
  params: TableSearchParams,
): Promise<LoadRunnerTripsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);
    let query = sb.from('admin_runner_trips').select('*', { count: 'exact' }).eq('runner_id', id);

    const sortColumn = params.sort && TRIP_SORTABLE.has(params.sort) ? params.sort : 'placed_at';
    query = query
      .order(sortColumn, { ascending: params.dir === 'asc', nullsFirst: false })
      .range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as RunnerTripRow[], total: count ?? 0, error: null };
  } catch (e) {
    return { rows: [], total: 0, error: e instanceof Error ? e.message : "Couldn't load trips." };
  }
}

export interface EarningsSummary {
  todayKobo: number;
  weekKobo: number;
  allTimeKobo: number;
}

/**
 * `admin_runner_fleet.earnings_today_kobo` already computes "today" server-side, so
 * only the week/all-time buckets are summed here, from `wallet_transactions`
 * directly (the contract's own note: no extra view needed for this).
 */
export async function loadEarningsSummary(id: string, todayKobo: number): Promise<EarningsSummary> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('wallet_transactions')
      .select('amount_kobo, created_at')
      .eq('wallet_id', id)
      .eq('type', 'earning')
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(2000);
    if (error) throw error;

    const weekCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let weekKobo = 0;
    let allTimeKobo = 0;
    for (const row of data ?? []) {
      allTimeKobo += row.amount_kobo;
      if (new Date(row.created_at).getTime() >= weekCutoff) weekKobo += row.amount_kobo;
    }
    return { todayKobo, weekKobo, allTimeKobo };
  } catch {
    return { todayKobo, weekKobo: 0, allTimeKobo: 0 };
  }
}

export interface RunnerRatingRow {
  id: string;
  stars: number;
  comment: string | null;
  tags: string[];
  createdAt: string;
  raterName: string | null;
}

/** Last 20 ratings left for this runner, joined to the rater's name (vendor detail's note: `ratings ⋈ profiles` via PostgREST embed — same pattern here). */
export async function loadRunnerRatings(id: string): Promise<RunnerRatingRow[]> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('ratings')
      .select(
        'id, stars, comment, tags, created_at, rater:profiles!ratings_rater_id_fkey(display_name)',
      )
      .eq('rated_user_id', id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      stars: r.stars,
      comment: r.comment,
      tags: r.tags ?? [],
      createdAt: r.created_at,
      raterName: (r.rater as { display_name: string } | null)?.display_name ?? null,
    }));
  } catch {
    return [];
  }
}

export interface RunnerDocuments {
  licensePhotoUrl: string | null;
  vehiclePhotoUrl: string | null;
  bankName: string | null;
  bankAccountName: string | null;
  /** Last 4 digits only — the account number itself never leaves the table. */
  bankAccountLast4: string | null;
  verifiedAt: string | null;
}

/**
 * Own-shape read from `runners` (no view needed). Bank details are masked here —
 * only the last 4 digits reach the client — and there is no upload/decrypt flow
 * yet, so this renders "not uploaded"/"not provided" rather than inventing one.
 */
export async function loadRunnerDocuments(id: string): Promise<RunnerDocuments | null> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('runners')
      .select(
        'license_photo_url, vehicle_photo_url, bank_name, bank_account_name, bank_account_number, verified_at',
      )
      .eq('user_id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      licensePhotoUrl: data.license_photo_url,
      vehiclePhotoUrl: data.vehicle_photo_url,
      bankName: data.bank_name,
      bankAccountName: data.bank_account_name,
      bankAccountLast4: data.bank_account_number ? data.bank_account_number.slice(-4) : null,
      verifiedAt: data.verified_at,
    };
  } catch {
    return null;
  }
}
