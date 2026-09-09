import { WalletIcon } from 'lucide-react';
import { Money } from '@/components/oso/display';
import { InfoHint } from '@/components/oso/info-hint';
import { Card } from '@/components/oso/surface';
import { formatNaira } from '@/lib/format';

/**
 * The hero: balance and what is available to withdraw, both Barlow Condensed
 * `tabular-nums` (`04-TASKS/Ifeanyi.md`). They read as the same number today —
 * `runner_wallet_summary.balance_kobo` is already net of anything reserved for
 * an open payout (Obiora's finding, batch 3), so there is nothing left over to
 * subtract. The `InfoHint` is where that gets explained, which is the single
 * most common support question this screen exists to head off.
 */
export function WalletHero({
  balanceKobo,
  availableKobo,
  pendingPayoutsKobo,
  pendingPayoutsCount,
}: {
  balanceKobo: number;
  availableKobo: number;
  pendingPayoutsKobo: number;
  pendingPayoutsCount: number;
}) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-label">Balance</p>
          <Money kobo={balanceKobo} size="figure" className="text-ink mt-1 block" />
        </div>
        <span
          aria-hidden
          className="rounded-control bg-go-wash text-go-ink grid size-11 shrink-0 place-items-center"
        >
          <WalletIcon className="size-5" strokeWidth={2} />
        </span>
      </div>

      <div className="border-edge flex items-center justify-between gap-3 border-t pt-3.5">
        <span className="text-ink-2 inline-flex min-w-0 items-center gap-1 text-[15px]">
          Available to withdraw
          <InfoHint label="About your balance and what is available">
            Your balance already excludes anything reserved for a payout that is on its way — the
            moment you request one, that amount leaves right away rather than sitting here twice. So
            what you see here is always yours to withdraw right now.
            {pendingPayoutsCount > 0 && (
              <>
                {' '}
                Right now {formatNaira(pendingPayoutsKobo)} is already moving to your bank in{' '}
                {pendingPayoutsCount === 1 ? 'a payout' : `${pendingPayoutsCount} payouts`}.
              </>
            )}
          </InfoHint>
        </span>
        <Money kobo={availableKobo} size="value" className="shrink-0 font-semibold" />
      </div>
    </Card>
  );
}
