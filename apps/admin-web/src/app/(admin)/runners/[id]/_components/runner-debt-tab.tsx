'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { BanknoteIcon, EraserIcon, WalletIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { InfoHint } from '@/components/admin/info-hint';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatNaira, formatNumber } from '@/lib/format';
import { setRunnerCashEligible, writeOffRunnerDebt } from '../_lib/money-actions';
import type { RunnerDebtEntry, RunnerDebtRow, RunnerMoneyRow } from '../_lib/queries';

const REASON_LABELS: Record<string, string> = {
  cash_collected: 'Cash collected at the door',
  earnings_applied: 'Their share of that cash',
  repayment: 'Repaid',
  write_off: 'Written off',
  adjustment: 'Adjustment',
};

export interface RunnerDebtTabProps {
  runnerId: string;
  runnerName: string;
  money: RunnerMoneyRow | null;
  debt: RunnerDebtRow | null;
  ledger: RunnerDebtEntry[];
}

export function RunnerDebtTab({ runnerId, runnerName, money, debt, ledger }: RunnerDebtTabProps) {
  const [writeOffOpen, setWriteOffOpen] = React.useState(false);

  const owed = debt?.debt_kobo ?? money?.debt_kobo ?? 0;
  const cashEligible = debt?.cash_eligible ?? money?.cash_eligible ?? false;
  const blockedAt = debt?.debt_blocked_at ?? money?.debt_blocked_at ?? null;
  const blockedDays = blockedAt
    ? Math.floor((Date.now() - new Date(blockedAt).getTime()) / 86_400_000)
    : null;

  return (
    <div className="flex flex-col gap-6">
      {blockedAt && (
        <Alert variant="destructive">
          <AlertTitle>
            Blocked from going online since <RelativeTime value={blockedAt} />
          </AlertTitle>
          <AlertDescription>
            {runnerName} is over the debt ceiling and cannot go online or take another cash order.
            {blockedDays != null && blockedDays >= 7 && (
              <>
                {' '}
                It has been {blockedDays} days — a rider blocked this long is usually a rider who is
                not coming back, and this debt is the one most likely to be uncollectable.
              </>
            )}
          </AlertDescription>
        </Alert>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-medium">What this rider owes Errand</h3>
            <InfoHint label="About runner debt">
              Under cash on delivery a rider collects the customer&rsquo;s whole payment at the
              door, so they owe Errand the vendor&rsquo;s share and the platform&rsquo;s. Their own
              earnings are applied against it automatically before reaching their wallet. Debt is
              its own ledger, not a negative wallet balance — a wallet can never go below zero.
            </InfoHint>
          </div>
          {owed > 0 && (
            <Button size="sm" variant="outline" onClick={() => setWriteOffOpen(true)}>
              <EraserIcon /> Write off
            </Button>
          )}
        </div>

        <DetailList columns={3}>
          <DetailItem label="Owed now">
            <span className="text-base font-semibold">
              <Money kobo={owed} />
            </span>
          </DetailItem>
          <DetailItem label="Wallet balance">
            <Money kobo={debt?.wallet_balance_kobo ?? money?.wallet_balance_kobo} />
          </DetailItem>
          <DetailItem
            label="Recoverable now"
            hint="What a repayment could take from their wallet today"
          >
            <Money kobo={debt?.recoverable_now_kobo ?? 0} />
          </DetailItem>
          <DetailItem label="Collected in cash">
            <Money kobo={debt?.incurred_kobo} />
          </DetailItem>
          <DetailItem label="Applied from earnings">
            <Money kobo={debt?.applied_kobo} />
          </DetailItem>
          <DetailItem label="Repaid">
            <Money kobo={debt?.repaid_kobo} />
          </DetailItem>
          <DetailItem label="Written off">
            <Money kobo={debt?.written_off_kobo} />
          </DetailItem>
          <DetailItem label="Cash orders">{formatNumber(debt?.cash_orders_count ?? 0)}</DetailItem>
          <DetailItem label="Blocked since">
            {blockedAt ? <RelativeTime value={blockedAt} /> : 'Not blocked'}
          </DetailItem>
        </DetailList>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-medium">Cash on delivery</h3>
          <InfoHint label="About cash eligibility">
            Cash is off platform-wide until{' '}
            <code className="font-mono text-xs">runner.cash_enabled</code> is switched on, which
            needs two admins. This switch is the per-rider half: even with cash on, only riders in
            good standing are offered a cash order.
          </InfoHint>
        </div>
        <div className="bg-card flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {cashEligible ? 'May take cash orders' : 'Digital orders only'}
            </p>
            <p className="text-muted-foreground text-xs">
              {cashEligible
                ? 'When a customer pays cash, this rider collects the whole amount and Errand’s share comes out of their next earnings.'
                : 'This rider is only offered orders that are already paid for.'}
            </p>
          </div>
          <CashEligibleSwitch runnerId={runnerId} runnerName={runnerName} checked={cashEligible} />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Debt ledger</h3>
        {ledger.length === 0 ? (
          <EmptyState
            icon={WalletIcon}
            title="Nothing owed, ever"
            description="This rider has never carried debt. Cash orders are the only thing that creates it."
          />
        ) : (
          <div className="bg-card overflow-hidden rounded-xl border">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="bg-muted/40">When</TableHead>
                    <TableHead className="bg-muted/40">Reason</TableHead>
                    <TableHead className="bg-muted/40">Order</TableHead>
                    <TableHead className="bg-muted/40 text-right">Amount</TableHead>
                    <TableHead className="bg-muted/40 text-right">Owed after</TableHead>
                    <TableHead className="bg-muted/40">Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ledger.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="text-muted-foreground text-xs">
                        <RelativeTime value={r.created_at} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          tone={
                            r.reason === 'cash_collected'
                              ? 'warning'
                              : r.reason === 'write_off'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {REASON_LABELS[r.reason] ?? r.reason}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {r.related_order_id ? (
                          <Link
                            href={`/orders/${r.related_order_id}/money` as Route}
                            className="hover:underline"
                          >
                            #{r.order_ref ?? r.related_order_id.slice(0, 8)}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money kobo={r.signed_kobo} tone="auto" sign mono />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money kobo={r.balance_after} mono />
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-56 truncate text-xs">
                        {r.note ?? '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </section>

      <WriteOffDialog
        runnerId={runnerId}
        runnerName={runnerName}
        owed={owed}
        open={writeOffOpen}
        onOpenChange={setWriteOffOpen}
      />
    </div>
  );
}

function CashEligibleSwitch({
  runnerId,
  runnerName,
  checked,
}: {
  runnerId: string;
  runnerName: string;
  checked: boolean;
}) {
  const [pending, startTransition] = React.useTransition();
  const [on, setOn] = React.useState(checked);
  React.useEffect(() => setOn(checked), [checked]);

  return (
    <Switch
      checked={on}
      disabled={pending}
      aria-label={
        on
          ? `Stop offering cash orders to ${runnerName}`
          : `Allow ${runnerName} to take cash orders`
      }
      onCheckedChange={(next) => {
        setOn(next);
        startTransition(async () => {
          const r = await setRunnerCashEligible({ runnerId, eligible: next });
          if (!r.ok) {
            setOn(!next);
            toast.add({ title: "Couldn't change that", description: r.error, type: 'error' });
            return;
          }
          toast.add({
            title: next ? 'Cash orders allowed' : 'Cash orders stopped',
            description: runnerName,
            type: 'success',
          });
        });
      }}
    />
  );
}

function WriteOffDialog({
  runnerId,
  runnerName,
  owed,
  open,
  onOpenChange,
}: {
  runnerId: string;
  runnerName: string;
  owed: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [amount, setAmount] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setAmount(String(owed / 100));
      setReason('');
      setError(null);
    }
  }, [open, owed]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const kobo = Math.round(Number(amount) * 100);
    if (!Number.isFinite(kobo) || kobo <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (kobo > owed) {
      setError(`That is more than the ${formatNaira(owed)} owed.`);
      return;
    }
    if (reason.trim().length < 3) {
      setError('A write-off is money Errand will never collect. Say why.');
      return;
    }
    startTransition(async () => {
      const r = await writeOffRunnerDebt({ runnerId, amountKobo: kobo, reason: reason.trim() });
      if (!r.ok) {
        setError(r.error);
        toast.add({ title: "Couldn't write it off", description: r.error, type: 'error' });
        return;
      }
      toast.add({
        title: 'Debt written off',
        description: `${formatNaira(kobo)} · ${runnerName}`,
        type: 'success',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Write off what {runnerName} owes</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            This is money Errand will never collect, so it is recorded as a cost against the
            platform&rsquo;s income — not quietly deleted. {formatNaira(owed)} is outstanding.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="runner-writeoff-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="writeoff-amount">Amount ₦</FieldLabel>
                <Input
                  id="writeoff-amount"
                  type="number"
                  min={0}
                  step="1"
                  inputMode="decimal"
                  value={amount}
                  disabled={isSubmitting}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <FieldDescription>Cannot exceed {formatNaira(owed)}.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="writeoff-reason">Reason</FieldLabel>
                <Textarea
                  id="writeoff-reason"
                  rows={3}
                  placeholder="Rider left the platform; debt agreed uncollectable"
                  value={reason}
                  disabled={isSubmitting}
                  onChange={(e) => setReason(e.target.value)}
                />
                <FieldDescription>
                  Required. Shown to the rider and stored in the audit log with your name.
                </FieldDescription>
              </Field>
              {error && <FieldError errors={[{ message: error }]} />}
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button
            type="submit"
            form="runner-writeoff-form"
            variant="destructive"
            disabled={isSubmitting}
          >
            {isSubmitting ? <Spinner /> : <BanknoteIcon />}
            Write it off
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
