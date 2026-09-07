'use client';

/**
 * "Credit wallet" from the row menu — positive amounts only, per the task spec.
 * A debit is the same RPC with a negative amount, reached only via the "Switch to
 * a debit instead" toggle, which then requires an extra checkbox before Save
 * enables — the "extra confirm" the spec asks for, without a second modal.
 */

import * as React from 'react';
import { AlertTriangleIcon, MinusIcon, WalletIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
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
import { adjustCustomerWallet } from '../_lib/actions';

export interface CreditWalletDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  customerName: string | null;
}

export function CreditWalletDialog({
  open,
  onOpenChange,
  customerId,
  customerName,
}: CreditWalletDialogProps) {
  const fieldId = React.useId();
  const [isDebit, setIsDebit] = React.useState(false);
  const [nairaText, setNairaText] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [debitAcknowledged, setDebitAcknowledged] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setIsDebit(false);
      setNairaText('');
      setReason('');
      setDebitAcknowledged(false);
      setError(null);
    }
  }, [open]);

  const naira = Number(nairaText);
  const amountValid = nairaText.trim() !== '' && Number.isFinite(naira) && naira > 0;
  const reasonValid = reason.trim().length >= 3;
  const amountKobo = amountValid ? Math.round(naira * 100) * (isDebit ? -1 : 1) : 0;
  const canSubmit = amountValid && reasonValid && (!isDebit || debitAcknowledged);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await adjustCustomerWallet({
        user_id: customerId,
        amount_kobo: amountKobo,
        reason: reason.trim(),
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Wallet not changed', description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: isDebit ? 'Wallet debited' : 'Wallet credited',
        description: `${formatNaira(Math.abs(amountKobo))} ${isDebit ? 'removed from' : 'added to'} ${customerName ?? "the customer's"} wallet.`,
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
            <ResponsiveDialogTitle>
              {isDebit ? 'Debit wallet' : 'Credit wallet'}
            </ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              {isDebit
                ? `Removes money from ${customerName ?? "the customer's"} wallet.`
                : `Adds money to ${customerName ?? "the customer's"} wallet — a goodwill credit, a refund outside an order, or a correction.`}
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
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
                Saved as {formatNaira(Math.abs(amountKobo) || 0)} {isDebit ? 'debit' : 'credit'}.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-reason`}>Reason</FieldLabel>
              <Textarea
                id={`${fieldId}-reason`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Goodwill credit for a late delivery"
                rows={2}
                maxLength={500}
                disabled={isPending}
                aria-invalid={reason.length > 0 && !reasonValid ? true : undefined}
              />
              <FieldDescription>
                Shown in the audit log and the customer&apos;s wallet history.
              </FieldDescription>
            </Field>

            {!isDebit ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="text-muted-foreground h-auto justify-start p-0"
                onClick={() => setIsDebit(true)}
                disabled={isPending}
              >
                <MinusIcon className="size-3.5" />
                Switch to a debit instead
              </Button>
            ) : (
              <Alert variant="destructive">
                <AlertTriangleIcon />
                <AlertDescription>
                  This removes real money from the customer&apos;s balance. A debit that would take
                  the wallet below ₦0 is refused by the database.
                  <label className="mt-2 flex items-start gap-2 text-sm font-normal">
                    <Checkbox
                      checked={debitAcknowledged}
                      onCheckedChange={(c) => setDebitAcknowledged(c === true)}
                      disabled={isPending}
                    />
                    I understand this deducts money from the customer&apos;s wallet.
                  </label>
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
            <Button
              type="submit"
              variant={isDebit ? 'destructive' : 'default'}
              disabled={isPending || !canSubmit}
            >
              {isPending && <Spinner />}
              <WalletIcon />
              {isDebit ? 'Debit wallet' : 'Credit wallet'}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
