'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import {
  BadgeCheckIcon,
  BanknoteIcon,
  ScaleIcon,
  TriangleAlertIcon,
  WalletIcon,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatStrip, StatTile } from '@/components/growth/stat-strip';
import { formatNumber } from '@/lib/format';
import { AdjustEarningsDialog } from './adjust-earnings-dialog';
import type {
  RunnerBankAccountRow,
  RunnerWalletLedgerRow,
  RunnerWalletReconRow,
  RunnerWalletSummaryRow,
} from '../_lib/queries';

export interface RunnerWalletTabProps {
  runnerId: string;
  runnerName: string | null;
  summary: RunnerWalletSummaryRow | null;
  ledger: RunnerWalletLedgerRow[];
  recon: RunnerWalletReconRow | null;
  bankAccounts: RunnerBankAccountRow[];
}

export function RunnerWalletTab({
  runnerId,
  runnerName,
  summary,
  ledger,
  recon,
  bankAccounts,
}: RunnerWalletTabProps) {
  const [adjustOpen, setAdjustOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatStrip>
          <StatTile label="Balance" value={<Money kobo={summary?.balance_kobo ?? 0} />} />
          <StatTile
            label="Earned today"
            value={<Money kobo={summary?.earnings_today_kobo ?? 0} />}
          />
          <StatTile
            label="Earned this week"
            value={<Money kobo={summary?.earnings_this_week_kobo ?? 0} />}
          />
          <StatTile
            label="Earned all time"
            value={<Money kobo={summary?.earnings_all_time_kobo ?? 0} />}
          />
          <StatTile
            label="Pending payouts"
            value={formatNumber(summary?.pending_payouts_count ?? 0)}
            hint={<Money kobo={summary?.pending_payouts_kobo ?? 0} />}
            tone={(summary?.pending_payouts_count ?? 0) > 0 ? 'warning' : 'default'}
          />
        </StatStrip>
        <Button size="sm" variant="outline" onClick={() => setAdjustOpen(true)}>
          <WalletIcon />
          Adjust earnings
        </Button>
      </div>

      {recon?.has_drift ? (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>Balance does not match the ledger</AlertTitle>
          <AlertDescription>
            The wallet says <Money kobo={recon.balance_kobo} className="font-medium" />, but the
            transactions add up to <Money kobo={recon.computed_kobo} className="font-medium" /> — a
            drift of <Money kobo={recon.drift_kobo} className="font-medium" />.{' '}
            <Link href={'/wallet-recon' as Route} className="underline underline-offset-2">
              Investigate in Wallet reconciliation
            </Link>
            .
          </AlertDescription>
        </Alert>
      ) : recon ? (
        <Alert>
          <ScaleIcon />
          <AlertDescription>
            The wallet balance matches its transactions — no drift as of{' '}
            <RelativeTime value={recon.last_checked_at} />.
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Bank accounts</CardTitle>
        </CardHeader>
        <CardContent>
          {bankAccounts.length === 0 ? (
            <EmptyState
              bordered={false}
              size="sm"
              icon={BanknoteIcon}
              title="No bank account on file"
              description="A payout cannot be requested until the runner adds and verifies one from their own app."
            />
          ) : (
            <ul className="flex flex-col gap-2">
              {bankAccounts.map((b) => (
                <li
                  key={b.id}
                  className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <span className="flex items-center gap-2">
                    <span>{b.bank_name ?? 'Bank'}</span>
                    <span className="text-muted-foreground font-mono text-xs">
                      ···· {b.account_last4 ?? '····'}
                    </span>
                    {b.account_name && (
                      <span className="text-muted-foreground text-xs">{b.account_name}</span>
                    )}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs">
                    {b.is_default && <span className="text-muted-foreground">Default ·</span>}
                    {b.verified ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <BadgeCheckIcon className="size-3.5" />
                        Verified
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Unverified</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          {ledger.length === 0 ? (
            <EmptyState
              bordered={false}
              size="sm"
              icon={WalletIcon}
              title="No wallet activity yet"
              description="Deliveries, tips, payouts and adjustments appear here."
            />
          ) : (
            <div className="bg-card overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="bg-muted/40">When</TableHead>
                    <TableHead className="bg-muted/40">Type</TableHead>
                    <TableHead className="bg-muted/40">Order</TableHead>
                    <TableHead className="bg-muted/40 text-right">Amount</TableHead>
                    <TableHead className="bg-muted/40 text-right">Balance after</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ledger.map((tx) => (
                    <TableRow key={tx.id}>
                      <TableCell className="text-muted-foreground text-xs">
                        <RelativeTime value={tx.created_at} />
                      </TableCell>
                      <TableCell>
                        <div>{tx.label}</div>
                        {tx.status !== 'completed' && (
                          <div className="text-muted-foreground text-xs">{tx.status}</div>
                        )}
                        {tx.note && <div className="text-muted-foreground text-xs">{tx.note}</div>}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {tx.order_ref ? `#${tx.order_ref}` : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money kobo={tx.signed_kobo} tone="auto" sign mono />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money kobo={tx.balance_after} mono />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AdjustEarningsDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        runnerId={runnerId}
        runnerName={runnerName}
      />
    </div>
  );
}
