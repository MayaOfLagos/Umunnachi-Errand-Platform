'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { adminAction, unwrap } from '@/lib/actions';
import type { TableSearchParams } from '@/lib/table-search-params';
import { loadReconForExport, type ReconRow } from './queries';

export type LedgerRow = Database['public']['Views']['admin_wallet_ledger']['Row'];

export interface RunSummary {
  run_id: string | null;
  ran_at: string | null;
  wallets_checked: number;
  wallets_with_drift: number;
  total_abs_drift_kobo: number;
}

/**
 * Recheck every wallet: recompute each balance from its completed transactions and record the
 * result as a run. It never *changes* a balance — a reconciliation that quietly fixed its own
 * findings would destroy the evidence of what went wrong.
 */
export const runReconciliation = adminAction(
  'wallet_recon.run',
  async (sb): Promise<RunSummary> => {
    const result = unwrap(await sb.rpc('admin_wallet_recon_run')) as Partial<RunSummary> | null;
    return {
      run_id: result?.run_id ?? null,
      ran_at: result?.ran_at ?? null,
      wallets_checked: result?.wallets_checked ?? 0,
      wallets_with_drift: result?.wallets_with_drift ?? 0,
      total_abs_drift_kobo: result?.total_abs_drift_kobo ?? 0,
    };
  },
  { revalidate: ['/wallet-recon'] },
);

const walletSchema = z.object({ wallet_id: z.string().uuid() });

export interface WalletCheck {
  wallet_id: string;
  balance_kobo: number;
  computed_kobo: number;
  drift_kobo: number;
  checked_at: string | null;
}

/** Recheck one wallet. Same rule: it reports, it does not correct. */
export const reconcileWallet = adminAction(
  'wallet_recon.wallet',
  async (sb, input: z.infer<typeof walletSchema>): Promise<WalletCheck> => {
    const result = unwrap(
      await sb.rpc('admin_reconcile_wallet', { _wallet_id: input.wallet_id }),
    ) as Partial<WalletCheck> | null;
    return {
      wallet_id: result?.wallet_id ?? input.wallet_id,
      balance_kobo: result?.balance_kobo ?? 0,
      computed_kobo: result?.computed_kobo ?? 0,
      drift_kobo: result?.drift_kobo ?? 0,
      checked_at: result?.checked_at ?? null,
    };
  },
  { schema: walletSchema, revalidate: ['/wallet-recon'] },
);

export interface WalletLedger {
  /** Most recent 50 movements, oldest first so the running balance reads downwards. */
  entries: LedgerRow[];
  /**
   * The earliest transaction whose running total disagrees with the balance stamped on it.
   * Null when every row agrees — which means the wallet's stored balance was changed outside
   * the ledger rather than any single movement being wrong.
   */
  firstMismatch: LedgerRow | null;
}

/**
 * The wallet's own ledger, which is where a drift is actually found: `running_kobo` is the sum
 * of every completed movement up to that row, `balance_after` is what was stamped at the time.
 * Where they part company is where the wallet went wrong.
 */
export const loadWalletLedger = adminAction(
  'wallet_recon.ledger',
  async (sb, input: z.infer<typeof walletSchema>): Promise<WalletLedger> => {
    const [recent, mismatch] = await Promise.all([
      sb
        .from('admin_wallet_ledger')
        .select('*')
        .eq('wallet_id', input.wallet_id)
        .order('created_at', { ascending: false })
        .limit(50),
      sb
        .from('admin_wallet_ledger')
        .select('*')
        .eq('wallet_id', input.wallet_id)
        .eq('mismatch', true)
        .order('created_at', { ascending: true })
        .limit(1),
    ]);

    if (recent.error) throw recent.error;
    if (mismatch.error) throw mismatch.error;

    return {
      entries: ((recent.data ?? []) as LedgerRow[]).slice().reverse(),
      firstMismatch: (mismatch.data?.[0] as LedgerRow | undefined) ?? null,
    };
  },
  { schema: walletSchema },
);

const exportSchema = z.object({
  q: z.string().default(''),
  facets: z.record(z.string(), z.array(z.string())).default({}),
});

export const exportRecon = adminAction(
  'wallet_recon.export',
  async (_sb, input: z.infer<typeof exportSchema>): Promise<ReconRow[]> =>
    loadReconForExport({
      page: 1,
      size: 20,
      sort: null,
      dir: 'desc',
      q: input.q,
      facets: input.facets,
    } satisfies TableSearchParams),
  { schema: exportSchema },
);
