'use client';

import * as React from 'react';
import { HandCoinsIcon, ZapIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldHint, Input, Label } from '@/components/ui/input';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { Money } from '@/components/oso/display';
import { formatBankAccount } from '@/lib/providers/paystack';
import { formatNaira } from '@/lib/format';
import { payoutSpeedLabel, type PayoutOptions } from '@/lib/money';
import { cn } from '@/lib/utils';
import { requestPayout } from '../_lib/actions';
import type { BankAccountRow } from './bank-accounts-card';
import { NativeSelect } from './native-select';

/**
 * Everything here validates client-side before the RPC is ever called
 * (`04-TASKS/Ifeanyi.md`: "so the rider gets a real sentence rather than a raw
 * error code") — same shape as `apps/vendor-pwa/.../request-payout-dialog.tsx`.
 * `<ConfirmDrawer>` shows whatever `onConfirm` returns as a toast and keeps
 * the drawer open on failure, so a rejected payout never reads as a success.
 *
 * **The fee is on screen before the rider can confirm, and so is the total
 * leaving their wallet.** Instant payout is the one charge in this build a rider
 * chooses rather than has applied, which makes showing it before the tap the
 * whole of its honesty: the drawer says what arrives, what it costs and what
 * comes out, and the RPC resolves the same fee again from the plan so the
 * client is never part of the arithmetic.
 *
 * **The ceiling is what is free, not the wallet** (fix-second build P1).
 * `availableKobo` is `runner_wallet_summary.available_kobo`: the wallet less
 * what the rider owes Errand from cash orders, the same number
 * `runner_request_payout` enforces with `payout_exceeds_free_balance`. It is
 * passed in from the server and compared against, never derived here.
 */
export function RequestPayoutDrawer({
  availableKobo,
  debtKobo,
  minPayoutKobo,
  canRequest,
  disabledReason,
  verifiedAccounts,
  options,
}: {
  /** Free to withdraw: wallet less debt, from the server. */
  availableKobo: number;
  /** Owed to Errand from cash orders, from the server. Only used to say why. */
  debtKobo: number;
  minPayoutKobo: number;
  canRequest: boolean;
  disabledReason?: string;
  verifiedAccounts: BankAccountRow[];
  options: PayoutOptions | null;
}) {
  const [open, setOpen] = React.useState(false);
  const [amountNaira, setAmountNaira] = React.useState('');
  const [accountId, setAccountId] = React.useState('');
  const [speed, setSpeed] = React.useState<'standard' | 'instant'>('standard');

  React.useEffect(() => {
    if (!open) return;
    setAmountNaira(availableKobo > 0 ? String(Math.floor(availableKobo / 100)) : '');
    setAccountId(verifiedAccounts.find((a) => a.is_default)?.id ?? verifiedAccounts[0]?.id ?? '');
    // Never default to the one that costs money.
    setSpeed('standard');
  }, [open, availableKobo, verifiedAccounts]);

  const canRequestAtAll = canRequest && verifiedAccounts.length > 0;
  // Kobo, always an integer — the input only ever accepts whole naira digits.
  const amountKobo = amountNaira.trim() === '' ? null : Number(amountNaira) * 100;

  const instantAvailable = options?.instant.available === true;
  const instantFee = options?.instant.feeKobo ?? 0;
  const feeKobo = speed === 'instant' ? instantFee : 0;
  const totalKobo = (amountKobo ?? 0) + feeKobo;
  const standardLabel = payoutSpeedLabel(options?.standardSpeed);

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
        // The arithmetic goes on the button, not only in the summary below it:
        // the drawer body scrolls on a 360x900 screen and the total is the one
        // line that must never be below the fold. "Never charge a fee the rider
        // has not seen" is not satisfied by a figure they have to scroll to.
        confirmLabel={
          amountKobo && amountKobo > 0
            ? feeKobo > 0
              ? `Yes — send ${formatNaira(amountKobo)}, pay the ${formatNaira(feeKobo)} fee`
              : `Yes, send ${formatNaira(amountKobo)}`
            : 'Yes, request this payout'
        }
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
          if (amountKobo + feeKobo > availableKobo) {
            const why =
              debtKobo > 0
                ? `you can withdraw up to ${formatNaira(availableKobo)} after the ${formatNaira(debtKobo)} you owe Errand`
                : `you only have ${formatNaira(availableKobo)}`;
            return {
              ok: false as const,
              error:
                feeKobo > 0
                  ? `That plus the ${formatNaira(feeKobo)} fee is ${formatNaira(amountKobo + feeKobo)}, and ${why}.`
                  : debtKobo > 0
                    ? `You can withdraw up to ${formatNaira(availableKobo)} after the ${formatNaira(debtKobo)} you owe Errand.`
                    : `You only have ${formatNaira(availableKobo)} available.`,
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
          return requestPayout({ amount_kobo: amountKobo, bank_account_id: accountId, speed });
        }}
        successToast={{
          title: 'Payout requested',
          description:
            speed === 'instant'
              ? 'It should land within a few minutes.'
              : 'The amount is reserved from your balance until it is paid.',
        }}
      >
        <div className="flex flex-col gap-3.5">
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
              Available <Money kobo={availableKobo} /> · Minimum <Money kobo={minPayoutKobo} />
            </FieldHint>
            {debtKobo > 0 && (
              <FieldHint>
                That is your wallet less the <Money kobo={debtKobo} /> you owe Errand from cash
                orders.
              </FieldHint>
            )}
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

          {/* Only shown when there is a real choice. A rider who cannot use
              instant payout is not offered a locked row — see the note under
              the button instead, which says what it would take. */}
          {instantAvailable && (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-ink mb-2 text-[15px] font-semibold">How fast</legend>
              <SpeedOption
                checked={speed === 'standard'}
                onSelect={() => setSpeed('standard')}
                title={standardLabel}
                note="Free"
              />
              <SpeedOption
                checked={speed === 'instant'}
                onSelect={() => setSpeed('instant')}
                title="Instant"
                note={instantFee > 0 ? `${formatNaira(instantFee)} fee` : 'Free on your plan'}
                icon
              />
            </fieldset>
          )}

          <div className="bg-panel-2 rounded-control flex flex-col gap-1.5 p-3.5 text-[14.5px]">
            <SummaryLine label="Goes to your bank" value={<Money kobo={amountKobo ?? 0} />} />
            {feeKobo > 0 && (
              <SummaryLine
                label="Instant payout fee"
                value={<Money kobo={feeKobo} tone="debit" sign />}
                muted
              />
            )}
            <div className="border-edge mt-1 flex items-baseline justify-between gap-4 border-t pt-2">
              <span className="text-ink font-semibold">Comes out of your wallet</span>
              <Money kobo={totalKobo} className="text-[15.5px] font-bold" />
            </div>
          </div>
        </div>
      </ConfirmDrawer>

      {canRequestAtAll && !instantAvailable && options && (
        <p className="text-ink-3 text-center text-[13px]">
          {options.instant.reason === 'needs_plan'
            ? `Payouts land ${standardLabel.toLowerCase()} and cost nothing. Instant payout comes with Runner Plus and Runner Pro.`
            : `Payouts land ${standardLabel.toLowerCase()} and cost nothing.`}
        </p>
      )}

      {!canRequestAtAll && disabledReason && (
        <p className="text-ink-3 text-center text-[13px]">{disabledReason}</p>
      )}
    </div>
  );
}

function SpeedOption({
  checked,
  onSelect,
  title,
  note,
  icon = false,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  note: string;
  icon?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        'rounded-control flex min-h-14 w-full items-center gap-3 border px-3.5 text-left transition-colors',
        checked ? 'border-signal bg-signal-wash' : 'border-edge bg-panel',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-5 shrink-0 place-items-center rounded-full border-2',
          checked ? 'border-signal' : 'border-edge',
        )}
      >
        {checked && <span className="bg-signal size-2.5 rounded-full" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-ink flex items-center gap-1.5 text-[15px] font-semibold">
          {icon && <ZapIcon className="size-4" strokeWidth={2.25} aria-hidden />}
          {title}
        </span>
        <span className="text-ink-2 block text-[13px]">{note}</span>
      </span>
    </button>
  );
}

function SummaryLine({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className={muted ? 'text-ink-2' : 'text-ink-2'}>{label}</span>
      <span className={cn('shrink-0 font-semibold tabular-nums', muted && 'text-ink-2')}>
        {value}
      </span>
    </div>
  );
}
