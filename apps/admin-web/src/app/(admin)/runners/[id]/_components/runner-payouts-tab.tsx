'use client';

/**
 * The same approve / mark-paid machinery as `/payouts`, scoped to this one runner — reusing
 * `approvePayout` / `markPayout` and `MarkPayoutDialog` rather than a parallel copy, since
 * `admin_approve_payout` / `admin_mark_payout` already operate generically on `payouts.user_id`
 * regardless of whether the payee is a runner or a vendor.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { BanknoteIcon, CheckIcon, EllipsisIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatNaira } from '@/lib/format';
import { approvePayout, type PayoutOutcome } from '../../../payouts/_lib/actions';
import { NOT_CONFIGURED_REASON } from '../../../payouts/_lib/constants';
import { MarkPayoutDialog, type MarkStatus } from '../../../payouts/_components/mark-payout-dialog';
import type { RunnerPayoutRow } from '../_lib/queries';

export function RunnerPayoutsTab({
  payouts,
  providerConfigured,
}: {
  payouts: RunnerPayoutRow[];
  providerConfigured: boolean;
}) {
  const router = useRouter();
  const [approving, setApproving] = React.useState<RunnerPayoutRow | null>(null);
  const [marking, setMarking] = React.useState<{ row: RunnerPayoutRow; status: MarkStatus } | null>(
    null,
  );
  const isRetry = approving?.status === 'failed';

  // `approvePayout` / `markPayout` revalidate `/payouts`, not this runner's own detail page
  // (they are the shared /payouts actions) — refresh on close so the row reflects the new
  // status without a manual reload.
  const refresh = React.useCallback(() => router.refresh(), [router]);

  if (payouts.length === 0) {
    return (
      <EmptyState
        icon={BanknoteIcon}
        title="No payouts yet"
        description="Withdrawals requested by this runner appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="bg-muted/40">Status</TableHead>
              <TableHead className="bg-muted/40 text-right">Amount</TableHead>
              <TableHead className="bg-muted/40">Destination</TableHead>
              <TableHead className="bg-muted/40">Requested</TableHead>
              <TableHead className="bg-muted/40">Paid</TableHead>
              <TableHead className="bg-muted/40">Reason</TableHead>
              <TableHead className="bg-muted/40 w-8" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {payouts.map((p) => {
              const terminal = p.status === 'paid' || p.status === 'cancelled';
              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <StatusBadge kind="payout" value={p.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={p.amount_kobo} mono />
                  </TableCell>
                  <TableCell className="text-xs">
                    <div>{p.destination_bank ?? '—'}</div>
                    <div className="text-muted-foreground">
                      {p.destination_account_masked ?? '—'}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    <RelativeTime value={p.requested_at} />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    <RelativeTime value={p.paid_at} fallback="Not yet" />
                  </TableCell>
                  <TableCell
                    className="text-muted-foreground max-w-40 truncate text-xs"
                    title={p.failure_reason ?? undefined}
                  >
                    {p.failure_reason
                      ? p.failure_reason === NOT_CONFIGURED_REASON
                        ? 'Paystack not configured'
                        : p.failure_reason
                      : '—'}
                  </TableCell>
                  <TableCell>
                    {terminal ? null : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label="Payout actions">
                            <EllipsisIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {(p.status === 'pending' || p.status === 'failed') && (
                            <DropdownMenuItem onSelect={() => setApproving(p)}>
                              {p.status === 'failed' ? <RefreshCwIcon /> : <CheckIcon />}
                              {p.status === 'failed' ? 'Retry payout' : 'Approve payout'}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => setMarking({ row: p, status: 'paid' })}>
                            <BanknoteIcon />
                            Mark paid manually
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setMarking({ row: p, status: 'failed' })}
                          >
                            Mark failed
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(open) => {
          if (!open) {
            setApproving(null);
            refresh();
          }
        }}
        title={
          isRetry ? 'Retry this payout?' : `Approve ${formatNaira(approving?.amount_kobo ?? 0)}?`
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
          <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
            <span className="truncate">
              {approving.destination_bank ?? 'Bank'} ·{' '}
              <span className="font-mono text-xs">{approving.destination_account_masked}</span>
            </span>
            <Money kobo={approving.amount_kobo} className="font-medium" />
          </div>
        )}
      </ConfirmDialog>

      <MarkPayoutDialog
        payout={marking?.row ?? null}
        initialStatus={marking?.status ?? 'paid'}
        open={marking !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMarking(null);
            refresh();
          }
        }}
      />
    </div>
  );
}
