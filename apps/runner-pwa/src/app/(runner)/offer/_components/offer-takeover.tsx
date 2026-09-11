'use client';

/**
 * The offer takeover (`01-DESIGN.md` §9). A full-screen sheet that interrupts —
 * the footer nav is already gone here, for free, from `FooterNav`'s own
 * takeover-route list — and cannot be dismissed by tapping outside: there is
 * no overlay to tap, just the ring counting down and two honest ways to answer.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRightIcon, ClockIcon } from 'lucide-react';
import type { Database } from '@errand/db-types';
import { Button } from '@/components/ui/button';
import { PrimaryAction } from '@/components/oso/primary-action';
import { Money } from '@/components/oso/display';
import { EmptyState } from '@/components/oso/states';
import { CommissionBreakdown } from '@/components/money/commission-breakdown';
import { formatDistance } from '@/lib/format';
import type { CommissionColumns } from '@/lib/money';
import { respondToOffer } from '../../_lib/actions';
import { CountdownRing } from './countdown-ring';
import { DeclineDrawer, type DeclineReason } from './decline-drawer';

/** The generated row plus the ten columns `20260911000003` appended to it. */
type PendingOffer = Database['public']['Views']['runner_pending_offers']['Row'] &
  Partial<CommissionColumns>;

export function OfferTakeover({
  offer,
  uncappedKobo,
}: {
  offer: PendingOffer;
  uncappedKobo?: number | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [gone, setGone] = React.useState<string | null>(null);
  const [askingWhy, setAskingWhy] = React.useState(false);

  if (!offer.id || !offer.expires_at) return null;
  const offerId = offer.id;
  const expiresAt = offer.expires_at;

  function handleExpire() {
    setGone(
      (current) => current ?? 'That job timed out before you answered. Another one will come.',
    );
  }

  /**
   * Decline opens the reason picker rather than sending straight away. That
   * costs a tap, and it is worth it: a reason given inside five seconds does
   * not count against the rider's acceptance rate, which is 25 of the 100
   * points that decide how early jobs reach them (design §5.4). The drawer is
   * two taps and no confirm step precisely so that five seconds is reachable.
   */
  function handleDecline(reason: DeclineReason | null) {
    if (pending) return;
    startTransition(async () => {
      const result = await respondToOffer({ offerId, action: 'decline', reason });
      setAskingWhy(false);
      if (!result.ok) {
        // A decline losing the race to expiry is not a failure worth alarming
        // over — the job is gone either way, which is exactly the "gone" state.
        setGone(result.error);
        return;
      }
      // Another pending offer (the seed can arm two) or back to waiting —
      // either way the server component decides, so just ask it again.
      router.refresh();
    });
  }

  function handleAccept() {
    if (pending) return;
    startTransition(async () => {
      const result = await respondToOffer({ offerId, action: 'accept' });
      if (!result.ok) {
        setGone(result.error);
        return;
      }
      router.push('/delivery');
    });
  }

  if (gone) {
    return (
      <div className="flex min-h-[calc(100svh-104px)] flex-col justify-center">
        <EmptyState
          variant="inline"
          icon={ClockIcon}
          title="This job is no longer available"
          description={gone}
          action={
            <PrimaryAction tone="outline" onClick={() => router.push('/')}>
              Back to Today
            </PrimaryAction>
          }
        />
      </div>
    );
  }

  const route = [offer.pickup_name, offer.dropoff_label ?? offer.village_name]
    .filter(Boolean)
    .join(' → ');

  return (
    <div className="flex min-h-[calc(100svh-104px)] flex-col gap-8 py-2">
      {/* The actions stay pinned low where the thumb is; the offer itself
          centres in whatever space is left, rather than stranding the fee at
          the top of a tall screen with 300px of nothing under it. */}
      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        <p className="text-label">New job — answer now</p>
        <CountdownRing expiresAt={expiresAt} onExpire={handleExpire} />

        <div className="w-full space-y-3 text-left">
          {route && (
            <p className="text-ink flex items-center gap-2 text-[17px] font-semibold leading-snug">
              <span className="min-w-0 truncate">{offer.pickup_name}</span>
              <ArrowRightIcon className="text-ink-3 size-4 shrink-0" strokeWidth={2} aria-hidden />
              <span className="min-w-0 truncate">
                {offer.dropoff_label ?? offer.village_name ?? 'the customer'}
              </span>
            </p>
          )}
          <p className="text-ink-2 text-[15px]">
            {formatDistance(offer.trip_distance_meters)}
            {offer.items_summary ? ` · ${offer.items_summary}` : ''}
          </p>
          {/* The figure is `payout_kobo` — the net fee plus the whole tip, which
              is what will actually reach the wallet. `earnings_kobo` is still
              on the view and is still the gross; rendering it here would show a
              rider ₦900 and credit them ₦810 twenty minutes later, which is the
              arithmetic-discovery problem pre-mortem 5.6 exists to prevent. */}
          <div>
            <p className="text-label">You&rsquo;ll earn</p>
            <Money
              kobo={offer.payout_kobo ?? offer.earnings_kobo}
              size="figure"
              tone="credit"
              // No leading "+": the label above already says this is what they
              // earn, and a signed figure under "You'll earn" reads as a change
              // to something rather than the thing itself.
              sign={false}
              className="mt-0.5"
            />
          </div>

          <CommissionBreakdown
            feeKobo={offer.runner_fee_kobo ?? offer.delivery_fee_kobo}
            commissionKobo={offer.commission_kobo}
            payoutKobo={offer.payout_kobo}
            ratePct={offer.commission_rate_pct}
            show={offer.show_commission}
            capKobo={offer.commission_cap_kobo}
            capped={offer.commission_capped}
            uncappedKobo={uncappedKobo}
            tipKobo={offer.tip_kobo}
            showTotal={false}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {/* size="default" is deliberate, not an oversight: size="lg" carries
            the named `text-button` utility, which `tailwind-merge` treats as
            the same conflict group as any custom text-color token and — being
            last in cva's output order — silently deletes it (08-FINDINGS.md).
            48px still clears the tap-target floor (§8); Decline is meant to
            read quieter than Accept regardless. */}
        <Button
          type="button"
          variant="destructive-ghost"
          block
          onClick={() => setAskingWhy(true)}
          disabled={pending}
        >
          Decline
        </Button>
        <PrimaryAction onClick={handleAccept} pending={pending} pendingLabel="Accepting…">
          Accept
        </PrimaryAction>
      </div>

      <DeclineDrawer
        open={askingWhy}
        onOpenChange={setAskingWhy}
        onDecline={handleDecline}
        pending={pending}
      />
    </div>
  );
}
