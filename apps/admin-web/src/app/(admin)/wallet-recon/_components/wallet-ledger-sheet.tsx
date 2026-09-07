'use client';

import * as React from 'react';
import { RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { ErrorState } from '@/components/admin/error-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { formatNaira, formatNumber } from '@/lib/format';
import { humanize } from '@/lib/status';
import { cn } from '@/lib/utils';
import { loadWalletLedger, reconcileWallet, type WalletLedger } from '../_lib/actions';
import type { ReconRow } from '../_lib/queries';
import { roleLabel } from './recon-format';

export interface WalletLedgerSheetProps {
  row: ReconRow;
  close: () => void;
}

/**
 * One wallet's ledger, for finding where a drift came from.
 *
 * Each row shows the movement, the running total of every completed movement up to it, and
 * the balance that was stamped on the wallet at the time. Where those two part company is the
 * transaction that broke it. When they never part company, the stored balance itself was
 * edited outside the ledger — a different problem, and the sheet says so rather than leaving
 * an operator hunting through fifty correct rows.
 */
export function WalletLedgerSheet({ row, close }: WalletLedgerSheetProps) {
  const [ledger, setLedger] = React.useState<WalletLedger | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [isPending, startTransition] = React.useTransition();

  const walletId = row.wallet_id ?? '';

  const load = React.useCallback(
    async (isCancelled: () => boolean = () => false) => {
      setLoading(true);
      setError(null);
      const result = await loadWalletLedger({ wallet_id: walletId });
      if (isCancelled()) return;
      if (!result.ok) setError(result.error);
      else setLedger(result.data);
      setLoading(false);
    },
    [walletId],
  );

  React.useEffect(() => {
    let cancelled = false;
    setLedger(null);
    void load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [load]);

  const recheck = () => {
    startTransition(async () => {
      const result = await reconcileWallet({ wallet_id: walletId });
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
            : `Stored balance ${formatNaira(result.data.balance_kobo)} against ${formatNaira(result.data.computed_kobo)} of transactions. The balance was not changed.`,
        type: drift === 0 ? 'success' : 'warning',
      });
      await load();
    });
  };

  const drift = row.drift_kobo ?? 0;

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      {/* The default sheet width is `data-[side=right]:sm:max-w-sm`, and that data-qualified
          class beats a plain `sm:max-w-*`. Match its shape so the ledger's Running and
          Stamped columns — the two the whole sheet exists to compare — fit side by side. */}
      <SheetContent className="w-full data-[side=right]:sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <UserChip name={row.user_name} phone={row.user_phone} />
            <StatusBadge tone="secondary">{roleLabel(row.role)}</StatusBadge>
          </SheetTitle>
          <SheetDescription>
            {drift === 0
              ? 'This wallet matches its transactions exactly.'
              : `This wallet is out by ${formatNaira(Math.abs(drift))} — the stored balance is ${
                  drift > 0 ? 'higher' : 'lower'
                } than the sum of its completed transactions.`}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
          <DetailList columns={2}>
            <DetailItem label="Stored balance">
              <Money kobo={row.balance_kobo} />
            </DetailItem>
            <DetailItem label="Computed from transactions">
              <Money kobo={row.computed_kobo} />
            </DetailItem>
            <DetailItem label="Drift">
              {/* Never coloured by sign: money the ledger cannot explain is a problem
                  whichever way it points, and green would read as good news. */}
              <Money
                kobo={drift}
                sign
                className={drift !== 0 ? 'text-destructive font-medium' : undefined}
              />
            </DetailItem>
            <DetailItem label="Transactions">{formatNumber(row.tx_count)}</DetailItem>
            <DetailItem label="Last transaction">
              {row.last_tx_at ? <RelativeTime value={row.last_tx_at} /> : 'Never'}
            </DetailItem>
            <DetailItem label="Last checked">
              {row.last_checked_at ? <RelativeTime value={row.last_checked_at} /> : 'Never'}
            </DetailItem>
          </DetailList>

          {!loading && !error && drift !== 0 && (
            <div className="rounded-lg border px-3 py-2 text-sm">
              {ledger?.firstMismatch ? (
                <>
                  <strong>Where it went wrong.</strong> The running total first disagrees with the
                  stamped balance on the {humanize(ledger.firstMismatch.type)} of{' '}
                  <Money kobo={ledger.firstMismatch.signed_kobo} tone="auto" /> on{' '}
                  <RelativeTime value={ledger.firstMismatch.created_at} />. Everything before it
                  adds up.
                </>
              ) : (
                <>
                  <strong>No transaction is wrong.</strong> Every movement below agrees with the
                  balance stamped on it, so the drift is not in the ledger — the wallet&rsquo;s
                  stored balance was changed outside it. Fixing it means an audited wallet
                  adjustment, not an edit.
                </>
              )}
            </div>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Last {Math.min(50, row.tx_count ?? 50)} transactions, oldest first
            </h3>

            {loading ? (
              <p className="text-muted-foreground text-sm">Loading the ledger…</p>
            ) : error ? (
              <ErrorState variant="inline" message={error} />
            ) : ledger && ledger.entries.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <caption className="sr-only">
                    Wallet transactions with their running total and stamped balance
                  </caption>
                  <thead className="bg-muted/40 text-muted-foreground text-xs">
                    <tr>
                      <th scope="col" className="px-2 py-1.5 text-left font-medium">
                        When
                      </th>
                      <th scope="col" className="px-2 py-1.5 text-left font-medium">
                        Movement
                      </th>
                      <th scope="col" className="px-2 py-1.5 text-right font-medium">
                        Amount
                      </th>
                      <th scope="col" className="px-2 py-1.5 text-right font-medium">
                        Running
                      </th>
                      <th scope="col" className="px-2 py-1.5 text-right font-medium">
                        Stamped
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.entries.map((entry) => (
                      <tr
                        key={entry.id}
                        className={cn(
                          'border-t',
                          entry.mismatch && 'bg-destructive/10 dark:bg-destructive/20',
                        )}
                      >
                        <td className="text-muted-foreground whitespace-nowrap px-2 py-1.5">
                          <RelativeTime value={entry.created_at} className="text-xs" />
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="flex flex-col">
                            <span className="flex items-center gap-1.5">
                              <span className="text-xs">{humanize(entry.type)}</span>
                              {entry.status !== 'completed' && (
                                <StatusBadge kind="transaction" value={entry.status} />
                              )}
                            </span>
                            {entry.note && (
                              <span
                                className="text-muted-foreground max-w-[28ch] truncate text-[10px]"
                                title={entry.note}
                              >
                                {entry.note}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <Money kobo={entry.signed_kobo} tone="auto" mono />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <Money kobo={entry.running_kobo} mono />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <Money
                            kobo={entry.balance_after}
                            mono
                            className={entry.mismatch ? 'text-destructive font-medium' : undefined}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                This wallet has no transactions at all — its balance should be ₦0.
              </p>
            )}
            <p className="text-muted-foreground text-xs">
              &ldquo;Running&rdquo; adds up every completed movement to that point.
              &ldquo;Stamped&rdquo; is the balance recorded on the wallet when the movement was
              written. Pending and failed rows count for nothing.
            </p>
          </section>
        </div>

        <SheetFooter className="flex-row flex-wrap gap-2">
          <Button variant="outline" onClick={recheck} disabled={isPending}>
            {isPending ? <Spinner /> : <RefreshCwIcon />}
            Recheck this wallet
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
