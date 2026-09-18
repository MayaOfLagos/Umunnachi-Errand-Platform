import { ArrowUpRightIcon, RouteIcon, WalletIcon } from 'lucide-react';
import type { Route } from 'next';
import { HeroAction, HeroCard } from '@/components/oso/hero-card';
import { InfoHint } from '@/components/oso/info-hint';
import { Money } from '@/components/oso/display';
import { formatNaira } from '@/lib/format';

/**
 * The balance, as the one premium object on the wallet page.
 *
 * Available-to-withdraw is the figure that matters and the figure riders ask
 * support about most, so it is the headline; the running balance and anything
 * reserved against an open payout sit under it with the explanation one tap
 * away. The two actions are the two things a rider comes here to do.
 */
export function WalletHero({
  balanceKobo,
  availableKobo,
  debtKobo = 0,
  pendingPayoutsKobo,
  pendingPayoutsCount,
}: {
  balanceKobo: number;
  /** `runner_wallet_summary.available_kobo`: the wallet less what is owed (P1). */
  availableKobo: number;
  /** `runner_wallet_summary.debt_kobo`: owed to Errand from cash orders. */
  debtKobo?: number;
  pendingPayoutsKobo: number;
  pendingPayoutsCount: number;
}) {
  const reserved = pendingPayoutsCount > 0;
  const owes = debtKobo > 0;
  return (
    <HeroCard
      label={
        <span className="inline-flex items-center gap-1.5">
          Available to withdraw
          <InfoHint
            label="About your balance and what is available"
            className="text-hero-ink-2 hover:text-hero-ink normal-case"
          >
            Your available figure already excludes anything reserved for a payout that is on its way
            — the moment you request one, that amount leaves right away rather than sitting here
            twice.
            {owes && (
              <>
                {' '}
                It also leaves out the {formatNaira(debtKobo)} you owe Errand from cash orders,
                which is not yours to withdraw.
              </>
            )}{' '}
            So what you see is always yours to withdraw right now.
            {reserved && (
              <>
                {' '}
                Right now {formatNaira(pendingPayoutsKobo)} is moving to your bank in{' '}
                {pendingPayoutsCount === 1 ? 'a payout' : `${pendingPayoutsCount} payouts`}.
              </>
            )}
          </InfoHint>
        </span>
      }
      value={<Money kobo={availableKobo} size="figure" className="text-hero-ink" />}
      icon={WalletIcon}
      sub={
        <span className="inline-flex flex-wrap items-center gap-x-1.5">
          Balance {formatNaira(balanceKobo)}
          {owes && (
            <>
              <span aria-hidden>·</span>
              {formatNaira(debtKobo)} owed to Errand
            </>
          )}
          {reserved && (
            <>
              <span aria-hidden>·</span>
              {formatNaira(pendingPayoutsKobo)} on its way
            </>
          )}
        </span>
      }
      actions={
        <>
          <HeroAction href={'/payouts' as Route} icon={ArrowUpRightIcon}>
            Withdraw
          </HeroAction>
          <HeroAction href={'/trips' as Route} icon={RouteIcon}>
            Trips
          </HeroAction>
        </>
      }
    />
  );
}
