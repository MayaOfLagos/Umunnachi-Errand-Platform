import 'server-only';

import type { RunnerClient } from '@/lib/runner';
import type { Json } from '@/lib/money';

/**
 * The functions `20260911000008` adds or reshapes, called before `pnpm db:types`
 * has seen them.
 *
 * `packages/db-types` is generated from the live database, so a function that
 * has not been pushed yet is not in the generated `Functions` union and
 * `sb.rpc('runner_score_state')` does not type-check. The alternative to this
 * wrapper is hand-editing the generated file, which contract §8 forbids and
 * which the next regeneration would silently undo.
 *
 * **This is a typing shim, not a stub.** The call is real, it goes to the real
 * database as the real rider, and when the function is not deployed yet
 * PostgREST answers `PGRST202`, which `isMoneyRpcMissing` turns into a screen
 * that says so in words. Nothing here ever invents a figure.
 *
 * Delete it after the migration is pushed and the types are regenerated; every
 * call site keeps working, because the return type is the same `Json` the
 * generated signature gives back.
 */
export type MoneyRpc =
  | 'runner_earnings_summary'
  | 'runner_plan_breakeven'
  | 'runner_score_state'
  | 'runner_payout_options'
  // A write, and the one place this shim is not only about reads:
  // `runner_request_payout` gains a third `_speed` argument in `000008`, so the
  // generated two-argument signature no longer matches the call.
  | 'runner_request_payout';

export interface MoneyRpcError {
  message: string;
  code?: string;
}

interface UntypedRpcClient {
  rpc(
    name: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: MoneyRpcError | null }>;
}

export async function moneyRpc(
  sb: RunnerClient,
  name: MoneyRpc,
  args: Record<string, unknown> = {},
): Promise<{ data: Json; error: MoneyRpcError | null }> {
  const client = sb as unknown as UntypedRpcClient;
  const { data, error } = await client.rpc(name, args);
  return { data: data as Json, error };
}

/**
 * True when the failure is "this is not deployed yet" rather than "you may not
 * see this". The distinction matters: one is a screen that says the feature is
 * still landing, the other is a bug.
 */
export function isMoneyRpcMissing(error: MoneyRpcError | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  return (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === '42P01' ||
    /does not exist|Could not find the function/i.test(error.message ?? '')
  );
}
