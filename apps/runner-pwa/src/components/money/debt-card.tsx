import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRightIcon } from 'lucide-react';
import { Card } from '@/components/oso/surface';
import { Money } from '@/components/oso/display';
import { Medallion } from '@/components/oso/list-card';
import { HandCoinsIcon } from 'lucide-react';
import { formatNaira } from '@/lib/format';

export interface DebtSummaryLike {
  debt_kobo: number | null;
  max_debt_kobo: number | null;
  over_ceiling: boolean | null;
  headline: string | null;
}

/**
 * What the rider owes Errand, on the wallet.
 *
 * **Renders nothing at all when the balance is zero.** Not a card saying "no
 * debt", not a greyed row — nothing. Most riders will never take a cash order,
 * and a permanent reminder of a ledger they have never used is a warning about
 * a thing that has not happened.
 *
 * The tone is Emeka's and it is deliberate: this is Errand's cash the rider is
 * holding after a cash delivery, not a fine. `headline` is his sentence,
 * rendered as written. The only red on the card is `over_ceiling`, where it is
 * load-bearing — that rider cannot go online until they pay some of it back.
 *
 * Server-safe.
 */
export function DebtCard({ debt }: { debt: DebtSummaryLike | null | undefined }) {
  const owed = debt?.debt_kobo ?? 0;
  if (!debt || owed <= 0) return null;

  const blocked = debt.over_ceiling === true;

  return (
    <Card as="section" className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <Medallion icon={HandCoinsIcon} tone={blocked ? 'stop' : 'neutral'} />
        <div className="min-w-0 flex-1">
          <p className="text-label">You owe Errand</p>
          <Money kobo={owed} size="value" className="mt-1 block" />
        </div>
      </div>

      <p className="text-ink-2 text-[14.5px] leading-relaxed">
        {debt.headline ??
          'This is money you collected on Errand’s behalf on a cash delivery. Your earnings clear it as you ride.'}
      </p>

      {blocked && (
        <p className="bg-stop-wash text-stop-ink rounded-control p-3 text-[14px] leading-snug">
          You are at the {formatNaira(debt.max_debt_kobo)} limit, so you cannot go online until some
          of this is cleared.
        </p>
      )}

      <Link
        href={'/debt' as Route}
        className="border-edge text-ink rounded-control flex min-h-12 items-center justify-between gap-3 border px-3.5 text-[15px] font-semibold transition-colors active:scale-[0.99]"
      >
        See it and pay it back
        <ChevronRightIcon className="text-ink-3 size-5 shrink-0" strokeWidth={2} aria-hidden />
      </Link>
    </Card>
  );
}
