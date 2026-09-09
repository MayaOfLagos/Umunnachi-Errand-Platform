'use client';

import * as React from 'react';
import { HandCoinsIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldHint, Input, Label } from '@/components/ui/input';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { Money } from '@/components/oso/display';
import { formatBankAccount } from '@/lib/providers/paystack';
import { formatNaira } from '@/lib/format';
import { requestPayout } from '../_lib/actions';
import type { BankAccountRow } from './bank-accounts-card';
import { NativeSelect } from './native-select';

/**
 * Everything here validates client-side before the RPC is ever called
 * (`04-TASKS/Ifeanyi.md`: "so the rider gets a real sentence rather than a raw
 * error code") — same shape as `apps/vendor-pwa/.../request-payout-dialog.tsx`.
 * `<ConfirmDrawer>` shows whatever `onConfirm` returns as a toast and keeps
 * the drawer open on failure, so a rejected payout never reads as a success.
 */
export function RequestPayoutDrawer({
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
  const [amountNaira, setAmountNaira] = React.useState('');
  const [accountId, setAccountId] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    setAmountNaira(balanceKobo > 0 ? String(Math.floor(balanceKobo / 100)) : '');
    setAccountId(verifiedAccounts.find((a) => a.is_default)?.id ?? verifiedAccounts[0]?.id ?? '');
  }, [open, balanceKobo, verifiedAccounts]);

  const canRequestAtAll = canRequest && verifiedAccounts.length > 0;
  // Kobo, always an integer — the input only ever accepts whole naira digits.
  const amountKobo = amountNaira.trim() === '' ? null : Number(amountNaira) * 100;

  return (
    <div className="flex flex-col items-stretch gap-1.5">
      <ConfirmDrawer
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button size="lg" block disabled={!canRequestAtAll}>
            <HandCoinsIcon /> Request a payout
          </Button>
        }
        variant="default"
        icon={<HandCoinsIcon strokeWidth={2} />}
        title="Request a payout?"
        description="We reserve the amount from your balance right away and send it to the account below."
        confirmLabel="Yes, request this payout"
        cancelLabel="Not now"
        onConfirm={async () => {
          if (amountKobo == null || !Number.isFinite(amountKobo) || amountKobo <= 0) {
            return {
              ok: false as const,
              error: 'Enter an amount.',
              code: 'invalid_input' as const,
            };
          }
          if (amountKobo < minPayoutKobo) {
            return {
              ok: false as const,
              error: `Enter at least ${formatNaira(minPayoutKobo)}.`,
              code: 'invalid_input' as const,
            };
          }
          if (amountKobo > balanceKobo) {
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
          return requestPayout({ amount_kobo: amountKobo, bank_account_id: accountId });
        }}
        successToast={{
          title: 'Payout requested',
          description: 'The amount is reserved from your balance until it is paid.',
        }}
      >
        <div className="flex flex-col gap-4">
          <Field>
            <Label htmlFor="payout-amount">Amount</Label>
            <div className="relative">
              <span
                aria-hidden
                className="text-ink-2 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[16px] font-semibold"
              >
                ₦
              </span>
              <Input
                id="payout-amount"
                inputMode="numeric"
                autoComplete="off"
                value={amountNaira}
                onChange={(e) => setAmountNaira(e.target.value.replace(/\D/g, '').slice(0, 9))}
                className="pl-8 tabular-nums"
                placeholder="0"
              />
            </div>
            <FieldHint>
              Available <Money kobo={balanceKobo} /> · Minimum <Money kobo={minPayoutKobo} />
            </FieldHint>
          </Field>

          <Field>
            <Label htmlFor="payout-account">Send to</Label>
            <NativeSelect
              id="payout-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              {verifiedAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {formatBankAccount(a.bank_name, a.account_last4)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      </ConfirmDrawer>

      {!canRequestAtAll && disabledReason && (
        <p className="text-ink-3 text-center text-[13px]">{disabledReason}</p>
      )}
    </div>
  );
}
