'use server';

import { adminAction, unwrap } from '@/lib/actions';
import {
  adjustWalletSchema,
  forceOfflineSchema,
  runnerRoleSchema,
  setSuspendedSchema,
  type AdjustWalletInput,
  type ForceOfflineInput,
  type RunnerRoleInput,
  type SetSuspendedInput,
} from './schemas';
import type { RunnerFleetRow } from './queries';

const REVALIDATE = (input: { user_id: string }) => ['/runners', `/runners/${input.user_id}`];

/** Expires pending offers and takes the runner offline immediately. Audits `runner_forced_offline`. */
export const forceRunnerOffline = adminAction(
  'runner.force_offline',
  async (sb, input: ForceOfflineInput) =>
    unwrap(
      await sb.rpc('admin_force_runner_offline', { _user_id: input.user_id }),
    ) as RunnerFleetRow,
  { schema: forceOfflineSchema, revalidate: REVALIDATE },
);

/** Suspending forces the runner offline and expires pending offers. Audits `runner_suspended` / `runner_unsuspended`. */
export const setRunnerSuspended = adminAction(
  'runner.set_suspended',
  async (sb, input: SetSuspendedInput) =>
    unwrap(
      await sb.rpc('admin_set_runner_suspended', {
        _user_id: input.user_id,
        _suspended: input.suspended,
        _reason: input.reason,
      }),
    ) as RunnerFleetRow,
  { schema: setSuspendedSchema, revalidate: REVALIDATE },
);

/** Positive = credit, negative = debit. Writes a `wallet_transactions` row of type `adjustment`. Audits `wallet_adjusted`. */
export const adjustRunnerWallet = adminAction(
  'runner.adjust_wallet',
  async (sb, input: AdjustWalletInput) =>
    unwrap(
      await sb.rpc('admin_adjust_wallet', {
        _user_id: input.user_id,
        _amount_kobo: input.amount_kobo,
        _reason: input.reason,
      }),
    ),
  { schema: adjustWalletSchema, revalidate: REVALIDATE },
);

/** Idempotent — a no-op if the person already has the runner role. Audits `role_granted`. */
export const grantRunnerRole = adminAction(
  'runner.grant_role',
  async (sb, input: RunnerRoleInput) => {
    unwrap(await sb.rpc('admin_grant_role', { _user_id: input.user_id, _role: 'runner' }));
    return input;
  },
  { schema: runnerRoleSchema, revalidate: REVALIDATE },
);

/** Audits `role_revoked`. The fleet listing is driven by the `runners` table, not the role, so a revoked runner can still be seen and re-granted here. */
export const revokeRunnerRole = adminAction(
  'runner.revoke_role',
  async (sb, input: RunnerRoleInput) => {
    unwrap(await sb.rpc('admin_revoke_role', { _user_id: input.user_id, _role: 'runner' }));
    return input;
  },
  { schema: runnerRoleSchema, revalidate: () => ['/runners', '/roles'] },
);
