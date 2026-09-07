'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { ErrorState } from '@/components/admin/error-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { MonoRef } from '@/components/money/mono-ref';
import { ProviderBadge } from '@/components/money/provider-badge';
import { humanize } from '@/lib/status';
import { loadPayoutLedger, type PayoutLedgerEntry } from '../_lib/actions';
import type { PayoutRow } from '../_lib/constants';
import { formatPeriod, kindLabel } from './payout-format';

export interface PayoutSheetProps {
  row: PayoutRow;
  close: () => void;
  onApprove: (row: PayoutRow) => void;
  onMark: (row: PayoutRow) => void;
}

export function PayoutSheet({ row, close, onApprove, onMark }: PayoutSheetProps) {
  const [entries, setEntries] = React.useState<PayoutLedgerEntry[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setEntries(null);
    loadPayoutLedger({ id: row.id ?? '' }).then((result) => {
      if (cancelled) return;
      if (!result.ok) setError(result.error);
      else setEntries(result.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [row.id]);

  const reversed = (entries ?? []).some(
    (e) => e.direction === '+' && e.status === 'completed' && e.type === 'payout',
  );
  const terminal = row.status === 'paid' || row.status === 'cancelled';
  const canApprove = row.status === 'pending' || row.status === 'failed';

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <Money kobo={row.amount_kobo} className="text-lg font-semibold" />
            <StatusBadge kind="payout" value={row.status} />
          </SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2">
            <UserChip name={row.user_name} phone={row.user_phone} />
            <StatusBadge tone="secondary">{kindLabel(row.kind)}</StatusBadge>
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
          {row.failure_reason && (
            <ErrorState
              variant="inline"
              title={
                row.status === 'processing' ? 'Waiting — nothing was sent' : 'This payout failed'
              }
              message={row.failure_reason}
            />
          )}

          <DetailList columns={2}>
            <DetailItem label="Amount">
              <Money kobo={row.amount_kobo} />
            </DetailItem>
            <DetailItem label="Payee wallet now">
              <Money kobo={row.wallet_balance_kobo} />
            </DetailItem>
            <DetailItem label="Period" span>
              {formatPeriod(row.period_start, row.period_end)}
            </DetailItem>
            <DetailItem label="Bank">{row.destination_bank ?? '—'}</DetailItem>
            <DetailItem label="Account name">{row.destination_account_name ?? '—'}</DetailItem>
            <DetailItem
              label="Account number"
              hint="Only the last four digits ever leave the database"
              span
            >
              <span className="font-mono text-xs">{row.destination_account_masked ?? '—'}</span>
            </DetailItem>
            <DetailItem label="Provider">
              <ProviderBadge provider={row.provider} />
            </DetailItem>
            <DetailItem label="Provider reference">
              <MonoRef value={row.external_ref} label="Provider reference" truncate={false} />
            </DetailItem>
            <DetailItem label="Requested">
              <RelativeTime value={row.requested_at} />
            </DetailItem>
            <DetailItem label="Processed">
              {row.processed_at ? <RelativeTime value={row.processed_at} /> : '—'}
            </DetailItem>
            <DetailItem label="Paid">
              {row.paid_at ? <RelativeTime value={row.paid_at} /> : '—'}
            </DetailItem>
            <DetailItem label="Payout ID" span>
              <MonoRef value={row.id} label="Payout ID" truncate={false} />
            </DetailItem>
          </DetailList>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Money movements for this payout
            </h3>
            {loading ? (
              <p className="text-muted-foreground text-sm">Loading the ledger…</p>
            ) : error ? (
              <ErrorState variant="inline" message={error} />
            ) : entries && entries.length > 0 ? (
              <>
                <ul className="flex flex-col gap-1.5">
                  {entries.map((entry) => (
                    <li key={entry.id} className="flex items-center gap-2 text-sm">
                      <Money kobo={entry.signed_kobo} tone="auto" />
                      <StatusBadge kind="transaction" value={entry.status} />
                      <span className="text-muted-foreground truncate text-xs">
                        {entry.note ?? humanize(entry.type)}
                      </span>
                      <RelativeTime
                        value={entry.created_at}
                        className="text-muted-foreground ml-auto shrink-0 text-xs"
                      />
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground text-xs">
                  {reversed
                    ? 'The money reserved when this payout was requested has been released as a separate credit. The original debit stays on the ledger — nothing is ever edited or deleted.'
                    : 'The debit was taken when the payout was requested, so the money is already reserved.'}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground text-sm">
                No wallet movement is recorded against this payout.
              </p>
            )}
          </section>
        </div>

        <SheetFooter className="flex-row flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link
              href={`/wallet-recon?q=${encodeURIComponent(row.user_name ?? '')}` as Route}
              onClick={close}
            >
              Payee wallet
            </Link>
          </Button>
          {canApprove && (
            <Button
              onClick={() => {
                close();
                onApprove(row);
              }}
            >
              {row.status === 'failed' ? 'Retry payout' : 'Approve payout'}
            </Button>
          )}
          {!terminal && (
            <Button
              variant="outline"
              onClick={() => {
                close();
                onMark(row);
              }}
            >
              Record outcome
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
