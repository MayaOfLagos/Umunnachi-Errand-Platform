'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CheckIcon, CircleSlashIcon, XIcon } from 'lucide-react';
import { Card } from '@/components/oso/surface';
import { Button } from '@/components/ui/button';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { toast } from '@/components/oso/toast';
import { formatDate, formatNaira, formatPercent } from '@/lib/format';
import { featureLabel, payoutSpeedLabel, type PlanTier, type RunnerSurgeAccess } from '@/lib/money';
import { cn } from '@/lib/utils';
import { cancelPlan, changePlan, startPlanCheckout, type CheckoutResult } from '../_lib/actions';

/**
 * The three tiers, and the two drawers that move between them.
 *
 * **Every feature line comes off `subscription_plans.features`** — the row, via
 * `runner_plan_state().plans[]`. There is no list typed into this component, and
 * that is not tidiness: Amaka found the admin plan dialog holding a hardcoded
 * *vendor* feature list, which on save would have silently stripped
 * `instant_payout` and `surge_access` from Runner Pro. A hardcoded list on the
 * rider's side fails the same way in reverse — it quietly stops showing
 * something a rider is paying for, with no error anywhere.
 *
 * Every confirmation is a drawer. Never a centred dialog, never `window.confirm`
 * (`00-BRIEF.md` non-negotiables 4 and 5).
 */
export function PlanTiers({
  tiers,
  currentPlanId,
  cancelAtPeriodEnd,
  periodAt,
  resolvedRatePct,
  resolvedCapKobo,
  surgeAccess,
}: {
  tiers: PlanTier[];
  currentPlanId: string | null;
  cancelAtPeriodEnd: boolean;
  periodAt: string | null;
  /** The rate the rider actually pays, from `runner_plan_state().fee_pct`. */
  resolvedRatePct: number | null;
  resolvedCapKobo: number | null;
  surgeAccess?: RunnerSurgeAccess | null;
}) {
  const router = useRouter();
  const [chosen, setChosen] = React.useState<PlanTier | null>(null);
  const [cancelling, setCancelling] = React.useState(false);

  const current = tiers.find((t) => t.isCurrent || t.id === currentPlanId) ?? null;
  const onPaidPlan = (current?.priceKobo ?? 0) > 0;

  /**
   * A rider with no subscription row is on the platform's default rate, which
   * today is the free plan's rate — but only *today*. Offering them "Move to
   * Runner" when they are already on exactly those terms is noise; claiming
   * they are on the Runner plan when the default has been set to something else
   * would be a lie. So the comparison is made against the rate they actually
   * pay, and the tier is marked as theirs only when the two genuinely match.
   */
  function isEffectivelyCurrent(tier: PlanTier): boolean {
    if (tier.isCurrent || tier.id === currentPlanId) return true;
    if (currentPlanId !== null || tier.priceKobo !== 0) return false;
    return (
      resolvedRatePct != null &&
      tier.ratePct != null &&
      Number(resolvedRatePct) === Number(tier.ratePct) &&
      (resolvedCapKobo ?? null) === (tier.capKobo ?? null)
    );
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        {tiers.map((tier) => (
          <TierCard
            key={tier.id ?? tier.code}
            tier={tier}
            isCurrent={isEffectivelyCurrent(tier)}
            endingSoon={cancelAtPeriodEnd && (tier.isCurrent || tier.id === currentPlanId)}
            surgeAccess={surgeAccess}
            onChoose={() => setChosen(tier)}
          />
        ))}
      </div>

      {onPaidPlan && !cancelAtPeriodEnd && (
        <Button variant="ghost" size="lg" block onClick={() => setCancelling(true)}>
          <XIcon /> Cancel {current?.name ?? 'this plan'}
        </Button>
      )}

      {/* --- Move to a plan ------------------------------------------------ */}
      <ConfirmDrawer
        open={chosen !== null}
        onOpenChange={(open) => !open && setChosen(null)}
        variant="default"
        icon={<CheckIcon strokeWidth={2} />}
        title={chosen ? `Move to ${chosen.name}?` : 'Move plan?'}
        description={
          chosen
            ? chosen.priceKobo > 0
              ? `${formatNaira(chosen.priceKobo)} a month. You will be taken to pay for it.`
              : 'This is the free plan. Nothing is charged, and it never expires.'
            : undefined
        }
        confirmLabel={
          chosen && chosen.priceKobo > 0 ? 'Yes, take me to pay' : 'Yes, move me to this plan'
        }
        cancelLabel="Not now"
        successToast={false}
        onConfirm={async () => {
          if (!chosen?.id) {
            return { ok: false as const, error: 'Pick a plan.', code: 'invalid_input' as const };
          }
          const result = await changePlan({ plan_id: chosen.id });
          if (!result.ok) return result;

          const data = result.data as {
            requires_payment?: boolean;
            applied?: boolean;
            scheduled?: boolean;
            effective_at?: string;
          } | null;

          // A downgrade to free while a paid period is still running is
          // scheduled, not applied. Saying "done" here would be a lie the rider
          // finds out about at the end of the month.
          if (data?.scheduled) {
            toast.success('Scheduled', {
              description: `You keep what you are paying for until ${formatDay(data.effective_at)}, then you move.`,
            });
            router.refresh();
            return;
          }

          if (data?.requires_payment) {
            const checkout = await startPlanCheckout({ plan_id: chosen.id });
            if (!checkout.ok) return checkout;
            const c = checkout.data as CheckoutResult;
            if (c.configured === false) {
              return {
                ok: false as const,
                error:
                  'Card payments are not switched on for this project yet, so this plan cannot be paid for. Nothing was charged.',
                code: 'rejected' as const,
              };
            }
            if (c.authorization_url) {
              window.location.href = c.authorization_url;
              return;
            }
            toast.success(`You are on ${chosen.name}`);
            router.refresh();
            return;
          }

          toast.success(`You are on ${chosen.name}`, {
            description:
              chosen.ratePct != null && chosen.ratePct > 0
                ? `Errand now takes ${formatPercent(chosen.ratePct)} of each fee.`
                : 'Errand takes nothing from your fees on this plan.',
          });
          router.refresh();
        }}
      >
        {chosen && (
          <div className="bg-panel-2 rounded-control flex flex-col gap-1.5 p-3.5 text-[14.5px]">
            <DrawerLine
              label="Errand's share"
              value={
                chosen.ratePct != null && chosen.ratePct > 0
                  ? `${formatPercent(chosen.ratePct)}${
                      chosen.capKobo != null && chosen.capKobo > 0
                        ? `, capped at ${formatNaira(chosen.capKobo)}`
                        : ''
                    }`
                  : 'Nothing'
              }
            />
            <DrawerLine label="Payouts" value={payoutSpeedLabel(chosen.payoutSpeed)} />
            <DrawerLine label="Tips" value="100% yours, on every plan" />
          </div>
        )}
      </ConfirmDrawer>

      {/* --- Cancel -------------------------------------------------------- */}
      <ConfirmDrawer
        open={cancelling}
        onOpenChange={setCancelling}
        icon={<CircleSlashIcon strokeWidth={2} />}
        title={`Cancel ${current?.name ?? 'your plan'}?`}
        description={
          periodAt
            ? `You keep this plan's rate and everything it gives you until ${formatDay(periodAt)}. After that you go back to the standard rate.`
            : 'You go back to the standard rate. Your wallet, payouts, ratings and trip history are not affected.'
        }
        confirmLabel="Yes, cancel it"
        cancelLabel="Keep my plan"
        successToast={false}
        onConfirm={async () => {
          const result = await cancelPlan({ at_period_end: true });
          if (!result.ok) return result;
          toast.success('Plan cancelled', {
            description: periodAt
              ? `It will not renew. Nothing changes until ${formatDay(periodAt)}.`
              : 'You are on the standard rate from now.',
          });
          router.refresh();
        }}
      >
        <p className="text-ink-2 text-[14.5px] leading-relaxed">
          Your wallet, your payouts, your ratings and your trip history are never part of a plan and
          are not affected by this.
        </p>
      </ConfirmDrawer>
    </>
  );
}

function TierCard({
  tier,
  isCurrent,
  endingSoon,
  surgeAccess,
  onChoose,
}: {
  tier: PlanTier;
  isCurrent: boolean;
  endingSoon: boolean;
  surgeAccess?: RunnerSurgeAccess | null;
  onChoose: () => void;
}) {
  const free = tier.priceKobo === 0;
  const charges = tier.ratePct != null && tier.ratePct > 0;

  return (
    <Card
      as="article"
      // The plan you are on is marked by a stronger hairline and a pill, not by
      // amber: `--signal` marks the online state, the primary action and the
      // active nav tab, and is "never a card border" (01-DESIGN.md §4).
      className={cn('flex flex-col gap-3', isCurrent && 'ring-ink/15 ring-2 ring-inset')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ink text-[17px] font-semibold">{tier.name}</p>
          <p className="text-ink-2 mt-0.5 text-[14px]">
            {free ? 'Free, for as long as you like' : `${formatNaira(tier.priceKobo)} a month`}
          </p>
        </div>
        {isCurrent && (
          <span className="bg-ink text-panel rounded-pill shrink-0 px-2.5 py-1 text-[12.5px] font-semibold">
            {endingSoon ? 'Ending' : 'Your plan'}
          </span>
        )}
      </div>

      {tier.description && (
        <p className="text-ink-2 text-[14.5px] leading-relaxed">{tier.description}</p>
      )}

      <div className="bg-panel-2 rounded-control flex flex-col gap-1.5 p-3.5 text-[14.5px]">
        <DrawerLine
          label="Errand's share"
          value={
            charges
              ? `${formatPercent(tier.ratePct)}${
                  tier.capKobo != null && tier.capKobo > 0
                    ? `, max ${formatNaira(tier.capKobo)} a trip`
                    : ''
                }`
              : 'Nothing at all'
          }
        />
        <DrawerLine label="Payouts" value={payoutSpeedLabel(tier.payoutSpeed)} />
        {tier.payoutFeeKobo > 0 && (
          <DrawerLine label="Instant payout" value={`${formatNaira(tier.payoutFeeKobo)} a time`} />
        )}
      </div>

      {/* Straight off the plan row — never a list typed in here. */}
      <ul className="flex flex-col gap-1.5">
        {tier.features.map((key) => {
          const isSurge = key === 'surge_access';
          return (
            <li key={key} className="text-ink-2 flex flex-col gap-0.5 text-[14.5px]">
              <div className="flex items-start gap-2">
                <CheckIcon
                  className="text-go-ink mt-0.5 size-4 shrink-0"
                  strokeWidth={2.5}
                  aria-hidden
                />
                <span className="text-ink font-medium">{featureLabel(key)}</span>
              </div>
              {isSurge && (
                <p className="text-ink-3 pl-6 text-[12px] leading-relaxed">
                  First sight of surge and market-day trips
                  {surgeAccess && surgeAccess.headStartSeconds > 0
                    ? ` (${surgeAccess.headStartSeconds}s head start)`
                    : ''}
                  .{' '}
                  {!surgeAccess || !surgeAccess.surgeConfigured
                    ? 'Surge pricing is not currently running on the platform.'
                    : 'Performance still decides ranking (ADR-004).'}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {/* Every tier button is quiet. This is a comparison screen with three
          equal choices on it, and two amber buttons would be two loud things
          fighting each other and the hero (§2). */}
      {!isCurrent && (
        <Button variant="outline" size="lg" block onClick={onChoose}>
          {free ? `Move to ${tier.name}` : `Get ${tier.name}`}
        </Button>
      )}
    </Card>
  );
}

function DrawerLine({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-ink-2">{label}</span>
      <span className="text-ink shrink-0 text-right font-semibold">{value}</span>
    </div>
  );
}

/**
 * "20 Sep 2026", or a phrase when there is no date. A drawer is read once at a
 * traffic stop, so a missing date must still read as a sentence.
 */
function formatDay(value: string | null | undefined): string {
  if (!value) return 'the end of your period';
  const day = formatDate(value);
  return day === '—' ? 'the end of your period' : day;
}
