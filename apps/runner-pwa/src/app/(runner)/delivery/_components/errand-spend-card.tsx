'use client';

/**
 * What the rider paid at the shop.
 *
 * An errand has no stall and no menu: the rider buys the goods with their own
 * money and is paid back when they deliver. This is where that amount is
 * recorded, with the receipt, and it has to happen before the delivery button
 * will do anything — `runner_confirm_delivery` reimburses whatever is recorded
 * here, so an unrecorded errand is a rider who does not get their money back.
 *
 * Its own step rather than a field on the delivery sheet, because it happens at
 * a different place and time: at the counter, not at the customer's door.
 *
 * The amount is entered in whole naira and sent in kobo. It is checked again
 * server-side against the customer's budget — the cap the customer authorised
 * is the entire point of the cap, and an overspend needs them to agree rather
 * than being charged quietly.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ReceiptText, CheckCircle2 } from 'lucide-react';
import { toast } from '@/components/oso/toast';
import { Card } from '@/components/oso/surface';
import { Money } from '@/components/oso/display';
import { PhotoCapture } from './photo-capture';
import { recordErrandSpend } from '@/app/(runner)/_lib/actions';
import { cn } from '@/lib/utils';

export function ErrandSpendCard({
  orderId,
  runnerId,
  budgetKobo,
  spentKobo,
  description,
  className,
}: {
  orderId: string;
  runnerId: string;
  budgetKobo: number;
  spentKobo: number | null;
  description: string | null;
  className?: string;
}) {
  const router = useRouter();
  const [naira, setNaira] = React.useState('');
  const [receiptPath, setReceiptPath] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const recorded = spentKobo !== null;
  const entered = Math.round(Number(naira.replace(/[^\d.]/g, '')) * 100);
  const overBudget = Number.isFinite(entered) && entered > budgetKobo;

  // Already recorded: show it and stop. Re-recording is refused by the RPC
  // anyway, and a form that looks editable but is not is worse than no form.
  if (recorded) {
    return (
      <Card className={cn('border-go/30', className)}>
        <div className="flex items-start gap-3">
          <span className="bg-go-wash text-go-ink grid size-10 shrink-0 place-items-center rounded-[11px]">
            <CheckCircle2 className="size-5" strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-ink text-[15px] font-semibold">What you spent</p>
            <p className="text-ink-2 mt-0.5 text-[13px]">
              Recorded. You get this back when you deliver.
            </p>
          </div>
          <Money kobo={spentKobo} className="text-[15.5px] font-bold" />
        </div>
      </Card>
    );
  }

  function submit() {
    setError(null);
    if (!naira.trim()) {
      setError('Enter what you paid.');
      return;
    }
    if (!Number.isFinite(entered) || entered <= 0) {
      setError('Enter what you paid, in naira.');
      return;
    }
    if (overBudget) {
      setError(
        'That is more than the customer approved. Ask them before you buy above the budget.',
      );
      return;
    }
    if (!receiptPath) {
      setError('Add a photo of the receipt.');
      return;
    }
    startTransition(async () => {
      const result = await recordErrandSpend({ orderId, spentKobo: entered, receiptPath });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success('Spend recorded', { description: 'You get this back when you deliver.' });
      router.refresh();
    });
  }

  return (
    <Card className={className}>
      <div className="flex items-start gap-3">
        <span className="bg-signal-wash text-signal-ink grid size-10 shrink-0 place-items-center rounded-[11px]">
          <ReceiptText className="size-5" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-ink text-[15px] font-semibold">What did you spend?</p>
          <p className="text-ink-2 mt-0.5 text-[13px]">
            {description ? `For: ${description}` : 'Record it before you deliver.'}
          </p>
        </div>
      </div>

      <div className="bg-panel-2 mt-3 flex items-center justify-between rounded-[11px] px-3 py-2">
        <span className="text-ink-2 text-[13px]">Customer approved up to</span>
        <Money kobo={budgetKobo} className="text-[14px] font-semibold" />
      </div>

      <label className="text-ink-2 mt-4 block text-[13px] font-medium" htmlFor="errand-spend">
        Amount you paid
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <span className="text-ink-3 text-[17px] font-semibold">₦</span>
        <input
          id="errand-spend"
          inputMode="decimal"
          value={naira}
          onChange={(e) => {
            setNaira(e.target.value);
            setError(null);
          }}
          disabled={pending}
          placeholder="0"
          className={cn(
            'bg-panel text-ink h-[52px] w-full rounded-[11px] px-3 text-[17px] font-semibold tabular-nums',
            'shadow-[var(--ring-card)] outline-none focus:shadow-[inset_0_0_0_2px_var(--signal)]',
            overBudget && 'shadow-[inset_0_0_0_2px_var(--stop)]',
          )}
        />
      </div>
      {overBudget && (
        <p className="text-stop mt-1.5 text-[13px] font-medium">
          Over the approved budget by <Money kobo={entered - budgetKobo} />
        </p>
      )}

      <p className="text-ink-2 mt-4 text-[13px] font-medium">Receipt</p>
      <PhotoCapture
        runnerId={runnerId}
        orderId={orderId}
        path={receiptPath}
        onChange={setReceiptPath}
        className="mt-1.5"
      />

      {error && (
        <p
          role="alert"
          className="bg-stop-wash text-stop mt-3 rounded-[10px] px-3 py-2 text-[13px] font-medium"
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={pending}
        className={cn(
          'bg-signal text-signal-ink mt-4 h-[var(--tap-primary)] w-full rounded-[12px] text-[17px] font-semibold',
          'transition-transform active:scale-[0.99] disabled:opacity-60',
        )}
      >
        {pending ? 'Saving…' : 'Record what I spent'}
      </button>
    </Card>
  );
}
