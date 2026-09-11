'use client';

import * as React from 'react';
import { HandCoinsIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldHint, Input, Label } from '@/components/ui/input';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { Money } from '@/components/oso/display';
import { formatNaira } from '@/lib/format';
import { repayDebt } from '../_lib/actions';

/**
 * Paying Errand back, in a drawer — never a centred dialog and never
 * `window.confirm` (`00-BRIEF.md` non-negotiable 4 and 5).
 *
 * `maxRepayableKobo` is `least(debt, wallet balance)`, already computed by
 * `runner_debt_summary`, so "Pay all of it" is one number with no arithmetic in
 * the client. `blockedReason` is the view's own sentence-picker: a rider with an
 * empty wallet is told that, rather than being shown a button that fails.
 */
export function RepayDrawer({
  debtKobo,
  balanceKobo,
  maxRepayableKobo,
  canRepay,
  blockedReason,
}: {
  debtKobo: number;
  balanceKobo: number;
  maxRepayableKobo: number;
  canRepay: boolean;
  blockedReason: string | null;
}) {
  const [open, setOpen] = React.useState(false);
  const [amountNaira, setAmountNaira] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    setAmountNaira(maxRepayableKobo > 0 ? String(Math.floor(maxRepayableKobo / 100)) : '');
  }, [open, maxRepayableKobo]);

  const amountKobo = amountNaira.trim() === '' ? null : Number(amountNaira) * 100;

  const blocked =
    blockedReason === 'no_balance'
      ? 'There is nothing in your wallet to pay with yet. Your next delivery goes towards this on its own.'
      : blockedReason === 'no_debt'
        ? 'You do not owe Errand anything.'
        : undefined;

  return (
    <div className="flex flex-col items-stretch gap-1.5">
      <ConfirmDrawer
        open={open}
        onOpenChange={setOpen}
        // `variant="default"` spends the amber deliberately: it is the one loud
        // thing on this screen and the only action on it (01-DESIGN.md §2).
        trigger={
          <Button variant="default" size="lg" block disabled={!canRepay}>
            <HandCoinsIcon /> Pay some of it back
          </Button>
        }
        variant="default"
        icon={<HandCoinsIcon strokeWidth={2} />}
        title="Pay Errand back?"
        description="This moves money from your wallet to what you owe. It does not touch your bank."
        confirmLabel="Yes, pay this in"
        cancelLabel="Not now"
        onConfirm={async () => {
          if (amountKobo == null || !Number.isFinite(amountKobo) || amountKobo <= 0) {
            return {
              ok: false as const,
              error: 'Enter an amount.',
              code: 'invalid_input' as const,
            };
          }
          if (amountKobo > debtKobo) {
            return {
              ok: false as const,
              error: `You only owe ${formatNaira(debtKobo)}.`,
              code: 'invalid_input' as const,
            };
          }
          if (amountKobo > balanceKobo) {
            return {
              ok: false as const,
              error: `You only have ${formatNaira(balanceKobo)} in your wallet.`,
              code: 'invalid_input' as const,
            };
          }
          return repayDebt({ amount_kobo: amountKobo });
        }}
        successToast={{
          title: 'Paid in',
          description: 'That came out of your wallet and off what you owe.',
        }}
      >
        <div className="flex flex-col gap-4">
          <Field>
            <Label htmlFor="repay-amount">How much</Label>
            <div className="relative">
              <span
                aria-hidden
                className="text-ink-2 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[16px] font-semibold"
              >
                ₦
              </span>
              <Input
                id="repay-amount"
                inputMode="numeric"
                autoComplete="off"
                value={amountNaira}
                onChange={(e) => setAmountNaira(e.target.value.replace(/\D/g, '').slice(0, 9))}
                className="pl-8 tabular-nums"
                placeholder="0"
              />
            </div>
            <FieldHint>
              You owe <Money kobo={debtKobo} /> · Wallet <Money kobo={balanceKobo} />
            </FieldHint>
          </Field>

          {maxRepayableKobo > 0 && (
            <Button
              type="button"
              variant="secondary"
              block
              onClick={() => setAmountNaira(String(Math.floor(maxRepayableKobo / 100)))}
            >
              Pay {formatNaira(maxRepayableKobo)} — all you can right now
            </Button>
          )}
        </div>
      </ConfirmDrawer>

      {!canRepay && blocked && <p className="text-ink-3 text-center text-[13px]">{blocked}</p>}
    </div>
  );
}
