'use client';

import { ScaleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { formatNaira, formatNumber } from '@/lib/format';
import { runReconciliation, type RunSummary } from '../_lib/actions';

export interface RunReconButtonProps {
  walletCount: number;
}

/**
 * Run a full reconciliation. It is a read across every wallet, so the confirm explains that
 * nothing will be corrected — the run records what it found and leaves the fixing to a human.
 */
export function RunReconButton({ walletCount }: RunReconButtonProps) {
  return (
    <ConfirmDialog
      trigger={
        <Button>
          <ScaleIcon />
          Run reconciliation
        </Button>
      }
      title={`Recheck all ${formatNumber(walletCount)} wallets?`}
      description="Every wallet's balance is recomputed from its completed transactions and the result is recorded as a run. No balance is changed — this tells you what is wrong, it does not decide what to do about it."
      confirmLabel="Run reconciliation"
      onConfirm={() => runReconciliation()}
      successToast={(data) => {
        const run = data as RunSummary;
        return {
          title:
            run.wallets_with_drift === 0
              ? 'Every wallet balances'
              : `${formatNumber(run.wallets_with_drift)} wallet${run.wallets_with_drift === 1 ? '' : 's'} drifting`,
          description:
            run.wallets_with_drift === 0
              ? `${formatNumber(run.wallets_checked)} wallets checked, nothing out of place.`
              : `${formatNumber(run.wallets_checked)} wallets checked · ${formatNaira(run.total_abs_drift_kobo)} unaccounted for in total.`,
        };
      }}
    />
  );
}
