'use client';

import * as React from 'react';
import { HandCoinsIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { Money } from '@/components/ahia/display';
import { MoneyInput } from '@/components/ahia/fields';
import { formatBankAccount } from '@/lib/providers/paystack';
import { formatNaira } from '@/lib/format';
import { requestPayout } from '../_lib/actions';
import type { BankAccountRow } from './bank-accounts-card';

export function RequestPayoutDialog({
  balanceKobo,
  minPayoutKobo,
  canRequest,
  disabledReason,
  verifiedAccounts,
}: {
  balanceKobo: number;
  minPayoutKobo: number;
  canRequest: boolean;
  disabledReason?: string;
  verifiedAccounts: BankAccountRow[];
}) {
  const [open, setOpen] = React.useState(false);
  const [amount, setAmount] = React.useState<number | null>(null);
  const [accountId, setAccountId] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    setAmount(balanceKobo > 0 ? balanceKobo : null);
    setAccountId(verifiedAccounts.find((a) => a.is_default)?.id ?? verifiedAccounts[0]?.id ?? '');
  }, [open, balanceKobo, verifiedAccounts]);

  const canRequestAtAll = canRequest && verifiedAccounts.length > 0;

  return (
    <div className="flex flex-col items-start gap-1.5">
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button disabled={!canRequestAtAll}>
            <HandCoinsIcon /> Request payout
          </Button>
        }
        title="Request a payout?"
        description="We reserve the amount from your balance right away and send it to the account below."
        confirmLabel="Request payout"
        onConfirm={async () => {
          if (amount == null || amount < minPayoutKobo) {
            return {
              ok: false as const,
              error: `Enter at least ${formatNaira(minPayoutKobo)}.`,
              code: 'invalid_input' as const,
            };
          }
          if (amount > balanceKobo) {
            return {
              ok: false as const,
              error: `You only have ${formatNaira(balanceKobo)} available.`,
              code: 'invalid_input' as const,
            };
          }
          if (!accountId) {
            return {
              ok: false as const,
              error: 'Pick a bank account.',
              code: 'invalid_input' as const,
            };
          }
          return requestPayout({ amount_kobo: amount, bank_account_id: accountId });
        }}
        successToast={{
          title: 'Payout requested',
          description: 'The amount is reserved from your balance until it is paid.',
        }}
      >
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="payout-amount">Amount</FieldLabel>
            <MoneyInput id="payout-amount" value={amount} onChange={setAmount} />
            <FieldDescription>
              Available <Money kobo={balanceKobo} /> · Minimum <Money kobo={minPayoutKobo} />
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="payout-account">Send to</FieldLabel>
            <NativeSelect
              id="payout-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="rounded-control bg-surface h-11 w-full px-3.5 text-base md:h-10 md:text-sm"
            >
              {verifiedAccounts.map((a) => (
                <NativeSelectOption key={a.id} value={a.id}>
                  {formatBankAccount(a.bank_name, a.account_last4)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </div>
      </ConfirmDialog>
      {!canRequestAtAll && disabledReason && (
        <p className="text-text-muted max-w-xs text-[12.5px]">{disabledReason}</p>
      )}
    </div>
  );
}
