'use client';

/**
 * "This was paid outside the platform" — the bank-portal case.
 *
 * Nothing here talks to Paystack; it records what a human did, with the bank's own reference
 * so the row can be matched against a statement later. Marking failed or cancelled releases
 * the reserved money back to the payee's wallet (the RPC writes the compensating credit), and
 * the dialog says so before the operator commits.
 */

import * as React from 'react';
import { BanknoteIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { Money } from '@/components/admin/money';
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
import { markPayout } from '../_lib/actions';
import type { PayoutRow } from '../_lib/constants';

export type MarkStatus = 'paid' | 'failed' | 'cancelled';

const STATUS_LABEL: Record<MarkStatus, string> = {
  paid: 'Paid',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

const CONSEQUENCE: Record<MarkStatus, string> = {
  paid: 'The payout becomes final. It cannot be changed afterwards, and the money already left the payee’s wallet when the payout was requested.',
  failed:
    'The money reserved for this payout is released back to the payee’s wallet as a separate credit — the original debit stays on the ledger, because the ledger is append-only.',
  cancelled:
    'The payout is closed and the reserved money is released back to the payee’s wallet as a separate credit. This is final.',
};

export interface MarkPayoutDialogProps {
  payout: PayoutRow | null;
  initialStatus: MarkStatus;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MarkPayoutDialog({
  payout,
  initialStatus,
  open,
  onOpenChange,
}: MarkPayoutDialogProps) {
  const fieldId = React.useId();
  const [status, setStatus] = React.useState<MarkStatus>(initialStatus);
  const [externalRef, setExternalRef] = React.useState('');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setStatus(initialStatus);
      setExternalRef(payout?.external_ref ?? '');
      setNote('');
      setError(null);
    }
  }, [open, initialStatus, payout?.external_ref]);

  const noteRequired = status !== 'paid';
  const canSubmit = !noteRequired || note.trim().length >= 3;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!payout?.id || !canSubmit || isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await markPayout({
        id: payout.id ?? '',
        status,
        external_ref: externalRef.trim() || null,
        note: note.trim() || null,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Payout not changed', description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: `Payout marked ${STATUS_LABEL[status].toLowerCase()}`,
        description:
          status === 'paid'
            ? `${payout.user_name ?? 'The payee'} is recorded as paid${externalRef.trim() ? ` (${externalRef.trim()})` : ''}.`
            : `The reserved money has been released back to ${payout.user_name ?? 'the payee'}’s wallet.`,
        type: status === 'paid' ? 'success' : 'warning',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Record a payout outcome</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              For transfers made outside the platform — from the bank portal, or one the bank
              bounced. Nothing is sent to a provider from here.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            {payout && (
              <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                <span className="truncate">{payout.user_name ?? 'Payee'}</span>
                <Money kobo={payout.amount_kobo} className="font-medium" />
              </div>
            )}

            <Field>
              <FieldLabel htmlFor={`${fieldId}-status`}>Outcome</FieldLabel>
              <NativeSelect
                id={`${fieldId}-status`}
                className="w-full"
                value={status}
                disabled={isPending}
                onChange={(e) => setStatus(e.target.value as MarkStatus)}
              >
                <NativeSelectOption value="paid">
                  Paid — the money reached the payee
                </NativeSelectOption>
                <NativeSelectOption value="failed">
                  Failed — the transfer did not go through
                </NativeSelectOption>
                <NativeSelectOption value="cancelled">
                  Cancelled — this payout will not be sent
                </NativeSelectOption>
              </NativeSelect>
            </Field>

            <Alert variant={status === 'paid' ? 'default' : 'destructive'}>
              <BanknoteIcon />
              <AlertDescription>{CONSEQUENCE[status]}</AlertDescription>
            </Alert>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-ref`}>Provider or bank reference</FieldLabel>
              <Input
                id={`${fieldId}-ref`}
                value={externalRef}
                disabled={isPending}
                placeholder="e.g. FT26090712345"
                maxLength={120}
                onChange={(e) => setExternalRef(e.target.value)}
              />
              <FieldDescription>
                Optional, but it is what lets someone match this row to a bank statement.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-note`}>
                Note{noteRequired ? '' : ' (optional)'}
              </FieldLabel>
              <Textarea
                id={`${fieldId}-note`}
                value={note}
                disabled={isPending}
                rows={2}
                maxLength={500}
                placeholder={
                  status === 'paid'
                    ? 'e.g. Paid from the GTBank portal'
                    : 'e.g. Account number rejected by the bank'
                }
                aria-invalid={noteRequired && note.length > 0 && !canSubmit ? true : undefined}
                onChange={(e) => setNote(e.target.value)}
              />
              <FieldDescription>
                {noteRequired
                  ? 'Required — it is stored as the failure reason and in the audit log.'
                  : 'Stored in the audit log.'}
              </FieldDescription>
            </Field>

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
              variant={status === 'paid' ? 'default' : 'destructive'}
              disabled={isPending || !canSubmit}
            >
              {isPending && <Spinner />}
              Mark {STATUS_LABEL[status].toLowerCase()}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
