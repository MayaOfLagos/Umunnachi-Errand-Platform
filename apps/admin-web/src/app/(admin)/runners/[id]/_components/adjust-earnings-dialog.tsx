'use client';

import * as React from 'react';
import { MinusIcon, PlusIcon, WalletIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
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
import { formatNaira } from '@/lib/format';
import { adjustRunnerWallet } from '../../_lib/actions';

export interface AdjustEarningsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runnerId: string;
  runnerName: string | null;
}

/**
 * `admin_adjust_wallet` takes a single signed `_amount_kobo` — the Credit/Debit
 * toggle just controls the sign of the naira amount the operator types.
 */
export function AdjustEarningsDialog({
  open,
  onOpenChange,
  runnerId,
  runnerName,
}: AdjustEarningsDialogProps) {
  const fieldId = React.useId();
  const [direction, setDirection] = React.useState<'credit' | 'debit'>('credit');
  const [nairaText, setNairaText] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setDirection('credit');
      setNairaText('');
      setReason('');
      setError(null);
    }
  }, [open]);

  const naira = Number(nairaText);
  const amountValid = nairaText.trim() !== '' && Number.isFinite(naira) && naira > 0;
  const reasonValid = reason.trim().length >= 3;
  const amountKobo = amountValid ? Math.round(naira * 100) * (direction === 'debit' ? -1 : 1) : 0;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!amountValid || !reasonValid || isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await adjustRunnerWallet({
        runner_id: runnerId,
        amount_kobo: amountKobo,
        reason: reason.trim(),
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Adjustment not saved', description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: direction === 'credit' ? 'Earnings credited' : 'Earnings debited',
        description: `${formatNaira(Math.abs(amountKobo))} ${direction === 'credit' ? 'added to' : 'removed from'} ${runnerName ?? "the runner's"} wallet.`,
        type: 'success',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Adjust earnings</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Manually credits or debits {runnerName ?? "this runner's"} wallet. This is separate
              from trip earnings and shows up as an adjustment in their ledger.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            <Field>
              <FieldLabel>Direction</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                value={direction}
                onValueChange={(v) => v && setDirection(v as 'credit' | 'debit')}
                disabled={isPending}
                className="w-full"
              >
                <ToggleGroupItem value="credit" className="flex-1 gap-1.5">
                  <PlusIcon className="size-3.5" />
                  Credit
                </ToggleGroupItem>
                <ToggleGroupItem value="debit" className="flex-1 gap-1.5">
                  <MinusIcon className="size-3.5" />
                  Debit
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-amount`}>Amount</FieldLabel>
              <InputGroup>
                <InputGroupAddon>₦</InputGroupAddon>
                <InputGroupInput
                  id={`${fieldId}-amount`}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={nairaText}
                  disabled={isPending}
                  aria-invalid={nairaText.length > 0 && !amountValid ? true : undefined}
                  onChange={(e) => setNairaText(e.target.value)}
                />
              </InputGroup>
              <FieldDescription>
                Saved as {formatNaira(Math.abs(amountKobo) || 0)}{' '}
                {direction === 'debit' ? 'debit' : 'credit'}.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-reason`}>Reason</FieldLabel>
              <Textarea
                id={`${fieldId}-reason`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Fuel reimbursement for a redispatched delivery"
                rows={2}
                maxLength={500}
                disabled={isPending}
                aria-invalid={reason.length > 0 && !reasonValid ? true : undefined}
              />
              <FieldDescription>
                Shown in the audit log and the runner&apos;s wallet history.
              </FieldDescription>
            </Field>

            {direction === 'debit' && (
              <Alert variant="destructive">
                <AlertDescription>
                  A debit that would take the wallet below ₦0 is refused by the database.
                </AlertDescription>
              </Alert>
            )}

            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </ResponsiveDialogBody>

          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </ResponsiveDialogClose>
            <Button type="submit" disabled={isPending || !amountValid || !reasonValid}>
              {isPending && <Spinner />}
              <WalletIcon />
              {direction === 'credit' ? 'Credit wallet' : 'Debit wallet'}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
