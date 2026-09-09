import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatStrip, StatTile } from '@/components/growth/stat-strip';
import { formatNaira, formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { ReconTable } from './_components/recon-table';
import { roleLabel } from './_components/recon-format';
import { RunReconButton } from './_components/run-recon-button';
import {
  RECON_SORTABLE,
  loadReconSummary,
  loadRoleOptions,
  loadWalletRecon,
  type ReconSummaryRow,
} from './_lib/queries';

export const metadata: Metadata = { title: 'Wallet reconciliation' };

const FACET_KEYS = ['role', 'drift'] as const;

export default async function WalletReconPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: null,
    defaultDir: 'desc',
    sortable: RECON_SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const [{ rows, total, error }, summary, roles] = await Promise.all([
    loadWalletRecon(params),
    loadReconSummary(),
    loadRoleOptions(),
  ]);

  const withDrift = summary.wallets_with_drift ?? 0;
  const walletsTotal = summary.wallets_total ?? 0;

  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Wallet reconciliation' }]}>
      <PageHeader
        title="Wallet reconciliation"
        description="Balances that disagree with their transactions."
        info="Drift is the gap between what a wallet says it holds and what its transactions add up to — money the ledger cannot explain, or a transaction the balance never received. Anything other than zero is worth opening."
        actions={<RunReconButton walletCount={walletsTotal} />}
      />

      <StatStrip>
        <StatTile label="Wallets" value={formatNumber(walletsTotal)} />
        <StatTile
          label="Drifting"
          value={formatNumber(withDrift)}
          tone={withDrift > 0 ? 'destructive' : 'success'}
          hint={withDrift === 0 ? 'Everything adds up' : 'Each one needs a human'}
        />
        <StatTile
          label="Total drift"
          value={formatNaira(summary.total_abs_drift_kobo ?? 0)}
          tone={withDrift > 0 ? 'destructive' : 'default'}
          hint="Added up without regard to sign"
        />
        <StatTile
          label="Last run"
          value={
            summary.last_run_at ? (
              <RelativeTime value={summary.last_run_at} className="text-2xl font-semibold" />
            ) : (
              'Never'
            )
          }
          hint={lastRunHint(summary, walletsTotal)}
        />
      </StatStrip>

      {error ? (
        <ErrorState title="Couldn't load the reconciliation" message={error} />
      ) : (
        <ReconTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          roleOptions={roles.map((role) => ({ value: role, label: roleLabel(role) }))}
          everythingBalances={withDrift === 0 && walletsTotal > 0}
        />
      )}
    </PageShell>
  );
}

/**
 * "Last run" covers both kinds of check, because `admin_wallet_recon_summary` reports the
 * most recent run of either scope: a full sweep, or one wallet rechecked from its row. Saying
 * "1 checked" after a single-wallet recheck would read as though the whole book is one wallet,
 * so the two cases get different words.
 */
function lastRunHint(summary: ReconSummaryRow, walletsTotal: number): string {
  if (!summary.last_run_at) return 'Run one to record a baseline';
  const checked = summary.last_run_wallets_checked ?? 0;
  const who = summary.last_run_by_name ?? 'an admin';
  if (checked === 1 && walletsTotal > 1) return `One wallet rechecked by ${who}`;
  return `${formatNumber(checked)} wallets checked by ${who}`;
}
