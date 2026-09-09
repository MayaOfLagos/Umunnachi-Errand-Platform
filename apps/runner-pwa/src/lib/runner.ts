import 'server-only';

import { cache } from 'react';
import { createServerClient, getUser } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';

export type RunnerClient = Awaited<ReturnType<typeof createServerClient>>;
export type RunnerRow = Database['public']['Tables']['runners']['Row'];

export interface RunnerSummary {
  /** The runner *is* the user: `runners.user_id` is the primary key. */
  id: string;
  vehicleType: RunnerRow['vehicle_type'];
  plateNumber: string | null;
  ratingAvg: number;
  ratingsCount: number;
  tripsCount: number;
  isVerified: boolean;
  isSuspended: boolean;
  suspendedReason: string | null;
}

export interface RunnerContext {
  user: NonNullable<Awaited<ReturnType<typeof getUser>>>;
  /** Null when the account is signed in but has no `runners` row yet. */
  runner: RunnerSummary | null;
}

/**
 * The signed-in rider, resolved once per request.
 *
 * `cache` matters here: the layout asks, the page asks, and every action asks,
 * and without it each one is a separate round trip to Supabase on a connection
 * the rider is paying for. The cache lives for one request, so there is nothing
 * to invalidate.
 *
 * Returns `null` when there is no session at all. A session with no `runners`
 * row returns a context with `runner: null` — that is a real state (an account
 * created but not yet onboarded) and the caller decides what to do about it,
 * usually a redirect to `/unauthorized`.
 */
export const getRunnerContext = cache(
  async function getRunnerContext(): Promise<RunnerContext | null> {
    const user = await getUser();
    if (!user) return null;

    const sb = await createServerClient();
    const { data, error } = await sb
      .from('runners')
      .select(
        'user_id, vehicle_type, plate_number, rating_avg, ratings_count, trips_count, verified_at, suspended_at, suspended_reason',
      )
      .eq('user_id', user.id)
      .maybeSingle();

    // A read failure is not the same as "no runner", but at this layer there is
    // nothing useful to say about it — the caller sends them to onboarding either
    // way, and the action layer reports the real error when they try to write.
    if (error || !data) return { user, runner: null };

    return {
      user,
      runner: {
        id: data.user_id,
        vehicleType: data.vehicle_type,
        plateNumber: data.plate_number,
        ratingAvg: data.rating_avg,
        ratingsCount: data.ratings_count,
        tripsCount: data.trips_count,
        isVerified: data.verified_at != null,
        isSuspended: data.suspended_at != null,
        suspendedReason: data.suspended_reason,
      },
    };
  },
);
