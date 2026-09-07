'use client';

import * as React from 'react';
import { BanknoteIcon, CheckIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { CsvExportButton } from '@/components/admin/csv-export-button';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
  type FacetOption,
} from '@/components/admin/data-table';
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { MonoRef } from '@/components/money/mono-ref';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { formatNaira, formatNumber } from '@/lib/format';
import type { SortDir } from '@/lib/table-search-params';
import { approvePayout, approvePayouts, exportPayouts } from '../_lib/actions';
import type { BulkPayoutOutcome, PayoutOutcome } from '../_lib/actions';
import {
  NOT_CONFIGURED_REASON,
  PAYOUT_TABS,
  type PayoutRow,
  type PayoutTabCounts,
  type PayoutTabKey,
} from '../_lib/constants';
import { PAYOUT_CSV_COLUMNS } from '../_lib/csv';
import { MarkPayoutDialog, type MarkStatus } from './mark-payout-dialog';
import { PayoutSheet } from './payout-sheet';
import { formatPeriod, kindLabel } from './payout-format';

const KIND_OPTIONS: FacetOption[] = [
  { value: 'runner', label: 'Runner' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'customer', label: 'Customer' },
];

const col = createAdminColumnHelper<PayoutRow>();

export interface PayoutsTableProps {
  rows: PayoutRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  tab: PayoutTabKey;
  counts: PayoutTabCounts;
  /** Null when there are too many pending payouts to total honestly. */
  pendingTotalKobo: number | null;
  providerConfigured: boolean;
}

export function PayoutsTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  tab,
  counts,
  pendingTotalKobo,
  providerConfigured,
}: PayoutsTableProps) {
  const { params, setParams } = useTableSearchParams();
  const [approving, setApproving] = React.useState<PayoutRow | null>(null);
  const [marking, setMarking] = React.useState<{ row: PayoutRow; status: MarkStatus } | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());

  const selectable = tab === 'pending';
  const pageIds = React.useMemo(
    () => rows.map((r) => r.id).filter((id): id is string => !!id),
    [rows],
  );

  // Anything that changes which rows are on screen must drop the selection: a row the
  // operator can no longer see must never be part of the batch they are about to approve.
  // Facets count too — filtering to "Vendor" after selecting three payouts would otherwise
  // leave hidden rows selected.
  const facetKey = JSON.stringify(params.facets);
  React.useEffect(() => {
    setSelected(new Set());
  }, [tab, page, size, params.q, facetKey]);

  const toggleRow = React.useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const someOnPageSelected = pageIds.some((id) => selected.has(id));

  const toggleAll = React.useCallback(() => {
    setSelected((prev) => {
      const next = new Set(prev);
      const everySelected = pageIds.length > 0 && pageIds.every((id) => next.has(id));
      for (const id of pageIds) {
        if (everySelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, [pageIds]);

  const selectedRows = React.useMemo(
    () => rows.filter((r) => r.id && selected.has(r.id)),
    [rows, selected],
  );
  const selectedTotalKobo = selectedRows.reduce((sum, r) => sum + (r.amount_kobo ?? 0), 0);
  // Count what will actually be sent, not what is ticked: the two can only ever differ if a
  // row went out of view, and a confirm that overstates the batch is worse than no confirm.
  const selectedCount = selectedRows.length;

  const columns = React.useMemo(() => {
    const base = [
      col.accessor('user_name', {
        id: 'user_name',
        header: 'Payee',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-col gap-1">
            <UserChip name={row.original.user_name} phone={row.original.user_phone} />
            <StatusBadge tone="secondary" className="w-fit">
              {kindLabel(row.original.kind)}
            </StatusBadge>
          </div>
        ),
        enableHiding: false,
      }),
      col.accessor('amount_kobo', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Amount" />,
        cell: ({ getValue }) => <Money kobo={getValue()} mono />,
        meta: { align: 'right', sortDescFirst: true },
      }),
      col.accessor('period_start', {
        id: 'period_start',
        header: 'Period',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-muted-foreground whitespace-nowrap text-xs">
            {formatPeriod(row.original.period_start, row.original.period_end)}
          </span>
        ),
      }),
      col.accessor('status', {
        id: 'status',
        header: 'Status',
        enableSorting: false,
        cell: ({ getValue }) => <StatusBadge kind="payout" value={getValue()} />,
      }),
      col.accessor('requested_at', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Requested" />,
        cell: ({ getValue }) => <RelativeTime value={getValue()} />,
        meta: { sortDescFirst: true },
      }),
      col.accessor('processed_at', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Processed" />,
        cell: ({ getValue }) =>
          getValue() ? (
            <RelativeTime value={getValue()} />
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          ),
        meta: { sortDescFirst: true },
      }),
      col.accessor('external_ref', {
        id: 'external_ref',
        header: 'Provider ref',
        enableSorting: false,
        cell: ({ row }) => <MonoRef value={row.original.external_ref} label="Provider reference" />,
      }),
      col.accessor('failure_reason', {
        id: 'failure_reason',
        header: 'Reason',
        enableSorting: false,
        cell: ({ getValue }) => {
          const reason = getValue();
          if (!reason) return <span className="text-muted-foreground text-xs">—</span>;
          const notConfigured = reason === NOT_CONFIGURED_REASON;
          return (
            <span
              title={reason}
              className={
                notConfigured
                  ? 'text-muted-foreground block max-w-[24ch] truncate text-xs'
                  : 'text-destructive block max-w-[24ch] truncate text-xs'
              }
            >
              {notConfigured ? 'Paystack not configured' : reason}
            </span>
          );
        },
      }),
    ];

    if (!selectable) return col.columns(base);

    return col.columns([
      col.display({
        id: 'select',
        enableHiding: false,
        meta: { className: 'w-8', headerClassName: 'w-8' },
        header: () => (
          <Checkbox
            checked={allOnPageSelected ? true : someOnPageSelected ? 'indeterminate' : false}
            onCheckedChange={toggleAll}
            aria-label="Select every payout on this page"
          />
        ),
        cell: ({ row }) => (
          <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Checkbox
              checked={row.original.id ? selected.has(row.original.id) : false}
              onCheckedChange={() => row.original.id && toggleRow(row.original.id)}
              aria-label={`Select the payout for ${row.original.user_name ?? 'this payee'}`}
            />
          </span>
        ),
      }),
      ...base,
    ]);
  }, [selectable, allOnPageSelected, someOnPageSelected, selected, toggleAll, toggleRow]);

  const fetchAllRows = React.useCallback(async () => {
    const result = await exportPayouts({ q: params.q, facets: params.facets });
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }, [params.q, params.facets]);

  const isRetry = approving?.status === 'failed';

  return (
    <Tabs value={tab} onValueChange={(value) => setParams({ tab: value })} className="gap-4">
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <TabsList variant="line" className="w-max">
          {PAYOUT_TABS.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>
              {t.label}
              <span className="text-muted-foreground ml-1 text-xs tabular-nums">
                {formatNumber(counts[t.key])}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsContent value={tab} className="flex flex-col gap-3">
        {selectable && selectedCount > 0 && (
          <div className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2">
            <span className="text-sm">
              <strong className="tabular-nums">{selectedCount}</strong> selected ·{' '}
              <strong className="tabular-nums">{formatNaira(selectedTotalKobo)}</strong>
            </span>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button size="sm" className="ml-auto" onClick={() => setBulkOpen(true)}>
              <CheckIcon />
              Approve {selectedCount} payout{selectedCount === 1 ? '' : 's'}
            </Button>
          </div>
        )}

        <DataTable
          columns={columns}
          data={rows}
          total={total}
          page={page}
          size={size}
          sort={sort}
          dir={dir}
          caption={`${PAYOUT_TABS.find((t) => t.key === tab)?.label ?? ''} payouts`}
          getRowId={(row) => row.id ?? ''}
          emptyState={
            <EmptyState icon={BanknoteIcon} title={emptyTitle(tab)} description={emptyBody(tab)} />
          }
          rowActionsLabel={(row) => `Actions for the payout to ${row.user_name ?? 'this payee'}`}
          rowActions={(row) => {
            const terminal = row.status === 'paid' || row.status === 'cancelled';
            if (terminal) {
              return (
                <DropdownMenuItem disabled>
                  {row.status === 'paid' ? 'Paid — nothing left to do' : 'Cancelled'}
                </DropdownMenuItem>
              );
            }
            return (
              <>
                {(row.status === 'pending' || row.status === 'failed') && (
                  <DropdownMenuItem onSelect={() => setApproving(row)}>
                    {row.status === 'failed' ? <RefreshCwIcon /> : <CheckIcon />}
                    {row.status === 'failed' ? 'Retry payout' : 'Approve payout'}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setMarking({ row, status: 'paid' })}>
                  <BanknoteIcon />
                  Mark paid manually
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setMarking({ row, status: 'failed' })}
                >
                  Mark failed
                </DropdownMenuItem>
              </>
            );
          }}
          renderRowDetail={(row, close) => (
            <PayoutSheet
              row={row}
              close={close}
              onApprove={(r) => setApproving(r)}
              onMark={(r) => setMarking({ row: r, status: 'paid' })}
            />
          )}
        >
          <DataTableToolbar
            searchPlaceholder="Search payee, bank, reference…"
            actions={
              <CsvExportButton
                getRows={fetchAllRows}
                columns={PAYOUT_CSV_COLUMNS}
                filename={`payouts-${tab}`}
              />
            }
          >
            <DataTableFacetedFilter paramKey="kind" title="Payee type" options={KIND_OPTIONS} />
            <DateRangePicker title="Requested" />
          </DataTableToolbar>
        </DataTable>
      </TabsContent>

      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(open) => !open && setApproving(null)}
        title={
          isRetry
            ? `Retry the payout to ${approving?.user_name ?? 'this payee'}?`
            : `Approve ${formatNaira(approving?.amount_kobo ?? 0)} to ${approving?.user_name ?? 'this payee'}?`
        }
        description={
          providerConfigured
            ? 'The payout moves to Processing and a transfer is sent to Paystack. Whatever Paystack replies is written to the row.'
            : `No Paystack key is set, so no transfer will be sent. The payout moves to Processing with “${NOT_CONFIGURED_REASON}” recorded, ready for you to pay from the bank portal and mark paid.`
        }
        confirmLabel={isRetry ? 'Retry payout' : 'Approve payout'}
        onConfirm={() => approvePayout({ id: approving?.id ?? '' })}
        successToast={(data) => {
          const outcome = data as PayoutOutcome;
          return {
            title:
              outcome.status === 'paid'
                ? 'Payout sent'
                : outcome.status === 'failed'
                  ? 'The transfer did not go through'
                  : 'Payout is now processing',
            description: outcome.message,
          };
        }}
      >
        {approving && (
          <div className="flex flex-col gap-2 text-sm">
            <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <span className="truncate">
                {approving.destination_bank ?? 'Bank'} ·{' '}
                <span className="font-mono text-xs">{approving.destination_account_masked}</span>
              </span>
              <Money kobo={approving.amount_kobo} className="font-medium" />
            </div>
            {isRetry && (
              <p className="text-muted-foreground">
                This payout failed before, so the money it had reserved was released back to the
                payee&rsquo;s wallet as a separate credit. Retrying does <strong>not</strong>{' '}
                reserve it again — their balance is <Money kobo={approving.wallet_balance_kobo} />.
                If that is not enough, ask them to request a new payout instead.
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={bulkOpen}
        onOpenChange={(open) => {
          setBulkOpen(open);
          if (!open) setSelected(new Set());
        }}
        title={`Approve ${selectedCount} payout${selectedCount === 1 ? '' : 's'} totalling ${formatNaira(selectedTotalKobo)}?`}
        description={
          providerConfigured
            ? 'Each payout moves to Processing and a transfer is sent to Paystack, one at a time. Whatever Paystack replies is written to each row.'
            : `No Paystack key is set, so no transfers will be sent. Each payout moves to Processing with “${NOT_CONFIGURED_REASON}” recorded.`
        }
        confirmLabel={`Approve ${selectedCount}`}
        onConfirm={async () => {
          const result = await approvePayouts({
            ids: selectedRows.map((r) => r.id).filter((id): id is string => !!id),
          });
          if (result.ok) setSelected(new Set());
          return result;
        }}
        successToast={(data) => {
          const outcome = data as BulkPayoutOutcome;
          return {
            title: `${outcome.approved} payout${outcome.approved === 1 ? '' : 's'} approved`,
            description: `${
              outcome.providerConfigured
                ? `${outcome.paid} paid, ${outcome.processing} still processing, ${outcome.failed} failed.`
                : `No transfers were sent: ${NOT_CONFIGURED_REASON}. ${outcome.processing} are waiting in Processing.`
            }${outcome.skipped ? ` ${outcome.skipped} skipped.` : ''}${
              outcome.errored ? ` ${outcome.errored} could not be attempted — check them.` : ''
            }`,
          };
        }}
      >
        <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm">
          {selectedRows.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{row.user_name ?? 'Payee'}</span>
              <Money kobo={row.amount_kobo} />
            </li>
          ))}
        </ul>
      </ConfirmDialog>

      <MarkPayoutDialog
        payout={marking?.row ?? null}
        initialStatus={marking?.status ?? 'paid'}
        open={marking !== null}
        onOpenChange={(open) => !open && setMarking(null)}
      />

      {tab === 'pending' && counts.pending > 0 && (
        <p className="text-muted-foreground text-xs">
          {formatNumber(counts.pending)} payout{counts.pending === 1 ? '' : 's'} waiting
          {pendingTotalKobo !== null ? `, worth ${formatNaira(pendingTotalKobo)} in total` : ''}.
        </p>
      )}
    </Tabs>
  );
}

function emptyTitle(tab: PayoutTabKey): string {
  switch (tab) {
    case 'pending':
      return 'Nothing waiting for approval';
    case 'processing':
      return 'Nothing in flight';
    case 'completed':
      return 'No completed payouts yet';
    default:
      return 'No failed payouts';
  }
}

function emptyBody(tab: PayoutTabKey): string {
  switch (tab) {
    case 'pending':
      return 'Runners and vendors request payouts from their own apps; approved ones appear here first.';
    case 'processing':
      return 'Payouts sit here between approval and the provider confirming the transfer.';
    case 'completed':
      return 'Payouts that reached the payee show up here with their provider reference.';
    default:
      return 'Good news — nothing bounced. Failed payouts release their reserved money back to the payee’s wallet.';
  }
}
