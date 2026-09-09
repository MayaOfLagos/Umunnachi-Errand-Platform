'use server';

import type { Database } from '@errand/db-types';
import { adminAction, unwrap } from '@/lib/actions';
import {
  adjustWalletSchema,
  forceOfflineSchema,
  setRunnerStatusSchema,
  type AdjustWalletInput,
  type ForceOfflineInput,
  type SetRunnerStatusInput,
} from './schemas';
import type { RunnerDirectoryRow } from './queries';

const REVALIDATE = (input: { runner_id: string }) => [
  '/runners',
  `/runners/${input.runner_id}`,
  '/kyc',
];

/**
 * Expires pending offers and takes the runner offline immediately. Audits
 * `runner_forced_offline`. The RPC still reads from the older, narrower `admin_runner_fleet`
 * shape — fine here, the callers only need the toast, not the extra KYC/money columns.
 */
export const forceRunnerOffline = adminAction(
  'runner.force_offline',
  async (sb, input: ForceOfflineInput) =>
    unwrap(
      await sb.rpc('admin_force_runner_offline', { _user_id: input.runner_id }),
    ) as Database['public']['Views']['admin_runner_fleet']['Row'],
  { schema: forceOfflineSchema, revalidate: REVALIDATE },
);

export interface SetRunnerStatusResult extends RunnerDirectoryRow {
  had_active_order: string | null;
}

/**
 * Suspend or reinstate a runner. Mirrors `admin_review_kyc`'s shape: suspending needs a
 * reason, expires any pending offer, and does NOT reassign a live delivery — the returned
 * `had_active_order` (the order ref) is the operator's cue to go and reassign it on `/orders`.
 */
export const setRunnerStatus = adminAction(
  'runner.set_status',
  async (sb, input: SetRunnerStatusInput) =>
    unwrap(
      await sb.rpc('admin_set_runner_status', {
        _runner_id: input.runner_id,
        _status: input.status,
        _note: input.note || undefined,
      }),
    ) as unknown as SetRunnerStatusResult,
  { schema: setRunnerStatusSchema, revalidate: REVALIDATE },
);

/** Positive = credit, negative = debit. Writes a `wallet_transactions` row of type `adjustment`. Audits `wallet_adjusted`. */
export const adjustRunnerWallet = adminAction(
  'runner.adjust_wallet',
  async (sb, input: AdjustWalletInput) =>
    unwrap(
      await sb.rpc('admin_adjust_wallet', {
        _user_id: input.runner_id,
        _amount_kobo: input.amount_kobo,
        _reason: input.reason,
      }),
    ),
  { schema: adjustWalletSchema, revalidate: REVALIDATE },
);
