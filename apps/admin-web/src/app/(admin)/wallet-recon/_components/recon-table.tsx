'use client';

import * as React from 'react';
import { RefreshCwIcon, ScaleIcon } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toast';
import { CsvExportButton } from '@/components/admin/csv-export-button';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
  type FacetOption,
} from '@/components/admin/data-table';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { formatNaira, formatNumber } from '@/lib/format';
import type { SortDir } from '@/lib/table-search-params';
import { exportRecon, reconcileWallet } from '../_lib/actions';
import { RECON_CSV_COLUMNS } from '../_lib/csv';
import type { ReconRow } from '../_lib/queries';
import { roleLabel } from './recon-format';
import { WalletLedgerSheet } from './wallet-ledger-sheet';

const DRIFT_OPTIONS: FacetOption[] = [
  { value: 'yes', label: 'Drifting' },
  { value: 'no', label: 'Balanced' },
];

const col = createAdminColumnHelper<ReconRow>();

export interface ReconTableProps {
  rows: ReconRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  roleOptions: FacetOption[];
  /** True when the whole book balances — changes the empty state's meaning. */
  everythingBalances: boolean;
}

export function ReconTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  roleOptions,
  everythingBalances,
}: ReconTableProps) {
  const { params } = useTableSearchParams();
  // `isPending` disables the row action while a recheck runs: without it a double
  // click writes two runs and two audit rows for the same wallet.
  const [isRechecking, startTransition] = React.useTransition();

  const recheck = React.useCallback((row: ReconRow) => {
    startTransition(async () => {
      const result = await reconcileWallet({ wallet_id: row.wallet_id ?? '' });
      if (!result.ok) {
        toast.add({ title: 'Could not recheck', description: result.error, type: 'error' });
        return;
      }
      const drift = result.data.drift_kobo;
      toast.add({
        title:
          drift === 0 ? 'Wallet reconciles' : `Still drifting by ${formatNaira(Math.abs(drift))}`,
        description:
          drift === 0
            ? `${row.user_name ?? 'This wallet'} matches its transactions exactly.`
            : `Stored ${formatNaira(result.data.balance_kobo)} against ${formatNaira(result.data.computed_kobo)} of transactions. Nothing was changed.`,
        type: drift === 0 ? 'success' : 'warning',
      });
    });
  }, []);

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor('user_name', {
          id: 'user_name',
          header: 'Wallet owner',
          enableSorting: false,
          enableHiding: false,
          cell: ({ row }) => (
            <div className="flex flex-col gap-1">
              <UserChip name={row.original.user_name} phone={row.original.user_phone} />
              <StatusBadge tone="secondary" className="w-fit">
                {roleLabel(row.original.role)}
              </StatusBadge>
            </div>
          ),
        }),
        col.accessor('balance_kobo', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Stored balance" />,
          cell: ({ getValue }) => <Money kobo={getValue()} mono />,
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('computed_kobo', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Computed" />,
          cell: ({ getValue }) => <Money kobo={getValue()} mono />,
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('drift_kobo', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Drift" />,
          cell: ({ getValue }) => {
            const drift = getValue() ?? 0;
            if (drift === 0) {
              return <span className="text-muted-foreground text-xs">balanced</span>;
            }
            return (
              <span className="bg-destructive/10 text-destructive dark:bg-destructive/20 inline-flex rounded px-1.5 py-0.5 font-medium">
                <Money kobo={drift} sign mono className="text-destructive" />
              </span>
            );
          },
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('tx_count', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Transactions" />,
          cell: ({ getValue }) => (
            <span className="font-mono text-xs tabular-nums">{formatNumber(getValue())}</span>
          ),
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('last_tx_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Last movement" />,
          cell: ({ getValue }) =>
            getValue() ? (
              <RelativeTime value={getValue()} />
            ) : (
              <span className="text-muted-foreground text-xs">Never</span>
            ),
          meta: { sortDescFirst: true },
        }),
        col.accessor('last_checked_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Last checked" />,
          cell: ({ getValue }) =>
            getValue() ? (
              <RelativeTime value={getValue()} />
            ) : (
              <span className="text-muted-foreground text-xs">Never</span>
            ),
          meta: { sortDescFirst: true },
        }),
      ]),
    [],
  );

  const fetchAllRows = React.useCallback(async () => {
    const result = await exportRecon({ q: params.q, facets: params.facets });
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }, [params.q, params.facets]);

  return (
    <DataTable
      columns={columns}
      data={rows}
      total={total}
      page={page}
      size={size}
      sort={sort}
      dir={dir}
      caption="Wallet reconciliation"
      getRowId={(row) => row.wallet_id ?? ''}
      rowClassName={(row) =>
        row.has_drift ? 'bg-destructive/5 dark:bg-destructive/10' : undefined
      }
      emptyState={
        <EmptyState
          icon={ScaleIcon}
          title={everythingBalances ? 'Every wallet balances' : 'No wallets match this view'}
          description={
            everythingBalances
              ? 'Drift is the gap between the balance stored on a wallet and the sum of its completed transactions. Right now there is no gap anywhere — every naira on every wallet is explained by a transaction.'
              : 'Clear the filters to see the rest of the wallets.'
          }
        />
      }
      rowActionsLabel={(row) => `Actions for ${row.user_name ?? 'this wallet'}`}
      rowActions={(row) => (
        <DropdownMenuItem disabled={isRechecking} onSelect={() => recheck(row)}>
          <RefreshCwIcon />
          {isRechecking ? 'Rechecking…' : 'Recheck this wallet'}
        </DropdownMenuItem>
      )}
      renderRowDetail={(row, close) => <WalletLedgerSheet row={row} close={close} />}
    >
      <DataTableToolbar
        searchPlaceholder="Search wallet owner or phone…"
        actions={
          <CsvExportButton
            getRows={fetchAllRows}
            columns={RECON_CSV_COLUMNS}
            filename="wallet-reconciliation"
          />
        }
      >
        <DataTableFacetedFilter paramKey="drift" title="Drift" options={DRIFT_OPTIONS} single />
        <DataTableFacetedFilter paramKey="role" title="Role" options={roleOptions} />
      </DataTableToolbar>
    </DataTable>
  );
}
