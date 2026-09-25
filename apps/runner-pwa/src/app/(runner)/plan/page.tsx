import type { Metadata } from 'next';
import { CircleCheckIcon, InfoIcon, PercentIcon, TriangleAlertIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { HeroCard } from '@/components/oso/hero-card';
import { Card, SectionLabel } from '@/components/oso/surface';
import { ErrorState } from '@/components/oso/states';
import { Medallion } from '@/components/oso/list-card';
import { formatNaira, formatPercent } from '@/lib/format';
import { isMissingRelation } from '@/lib/actions';
import { payoutSpeedLabel, readBreakeven, readPlanState, readSurgeAccess } from '@/lib/money';
import { getRunnerContext } from '@/lib/runner';
import { BreakevenCard } from './_components/breakeven-card';
import { PlanTiers } from './_components/plan-tiers';

export const metadata: Metadata = { title: 'Plan and rate' };

/**
 * What Errand takes, what each plan changes, and what the rider's own trips say
 * about which one is worth it.
 *
 * Everything on this screen except the break-even comes from one call to
 * `runner_plan_state()` (Amaka, `20260911000004`) — the resolved rate and cap,
 * the held plan, the three tiers with their features, and the `notice`.
 *
 * **The notice is rendered as written, and the date comes from `period_kind` /
 * `period_at`, never `current_period_end`.** That is not deference: the vendor
 * app shipped a release telling a cancelled vendor their features continued
 * until a date that had stopped meaning anything, and the fix was to stop
 * reading a stored period end for a status that no longer has one. `period_at`
 * is null for exactly those statuses.
 *
 * Every state change is a drawer (`PlanTiers`). Never a centred dialog, never a
 * browser confirm.
 */
export default async function PlanPage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) {
    return (
      <>
        <PageHeader title="Plan and rate" />
        <ErrorState
          title="No runner account"
          message="This sign-in is not set up as a runner yet."
        />
      </>
    );
  }

  const sb = await createServerClient();
  const [
    { data: planJson, error: planError },
    { data: breakevenJson, error: breakevenError },
    { data: surgeJson },
  ] = await Promise.all([
    sb.rpc('runner_plan_state'),
    sb.rpc('runner_plan_breakeven'),
    sb.rpc('runner_surge_access'),
  ]);

  const plan = readPlanState(planJson);
  const breakeven = readBreakeven(breakevenJson);
  const surgeAccess = readSurgeAccess(surgeJson);

  if (!plan) {
    return (
      <>
        <PageHeader title="Plan and rate" backHref="/account" backLabel="Account" />
        {isMissingRelation(planError) ? (
          <ErrorState
            title="Not switched on yet"
            message="Plans are not live on this app yet. Your rate, your wallet and your payouts are all working normally."
          />
        ) : (
          <ErrorState message="Could not load your plan. Refresh to try again." />
        )}
      </>
    );
  }

  const charges = plan.ratePct != null && plan.ratePct > 0;
  const capped = plan.capKobo != null && plan.capKobo > 0;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Plan and rate"
        backHref="/account"
        backLabel="Account"
        description="What Errand takes, and what you can change about it."
        info="A plan changes two things: what Errand keeps from each delivery fee, and how fast you can move money to your bank. It does not decide who gets a job — that is your grade, and grade is earned. A paying rider never beats a better rider to an order. Your wallet, your payouts, your ratings and your trip history are on every plan including the free one, and cannot be taken away."
      />

      <HeroCard
        label={charges ? "Errand's share of each fee" : 'You keep the whole fee'}
        value={charges ? formatPercent(plan.ratePct) : '100%'}
        icon={PercentIcon}
        // The cap is stated as part of the terms, not sold as a saving: it has
        // never actually bound on this platform (it bites above a ₦2,000 fee and
        // the biggest fee ever paid was ₦1,300), so "never more than ₦200" would
        // be a promise about trips that do not exist yet. The offer card still
        // says what the cap saved on the trip where it saves something.
        sub={
          charges
            ? capped
              ? `Of the delivery fee only — never a tip — and capped at ${formatNaira(plan.capKobo)} a trip`
              : 'Taken from the delivery fee only — never from a tip'
            : 'Nothing is taken from your fees, and nothing is ever taken from a tip'
        }
      />

      {plan.notice && (
        <Card className="flex items-start gap-3">
          <Medallion
            icon={
              plan.notice.tone === 'warn'
                ? TriangleAlertIcon
                : plan.notice.tone === 'good'
                  ? CircleCheckIcon
                  : InfoIcon
            }
            tone={
              plan.notice.tone === 'warn' ? 'stop' : plan.notice.tone === 'good' ? 'go' : 'neutral'
            }
          />
          <div className="min-w-0 flex-1">
            {/* Amaka's sentence, as written. */}
            <p className="text-ink text-[15px] font-semibold">{plan.notice.headline}</p>
            {/* No date of our own underneath. Every status that still has one
                already says it inside `body` — "Renews on 07 Oct 2026." — and
                printing it twice in two formats is how a screen starts reading
                like two people wrote it. `period_at` is still what the drawers
                use, where there is no notice to carry it. */}
            <p className="text-ink-2 mt-1 text-[14.5px] leading-relaxed">{plan.notice.body}</p>
          </div>
        </Card>
      )}

      <Card className="flex flex-col gap-1.5 text-[14.5px]">
        <Line label="Your payouts" value={payoutSpeedLabel(plan.payoutSpeed)} />
        {plan.payoutFeeKobo > 0 && (
          <Line label="Instant payout fee" value={formatNaira(plan.payoutFeeKobo)} />
        )}
        <Line label="Tips" value="100% yours, always" />
      </Card>

      {breakeven ? (
        <BreakevenCard breakeven={breakeven} />
      ) : isMissingRelation(breakevenError) ? (
        <Card className="text-ink-2 text-[14.5px] leading-relaxed">
          Working out which plan would have paid you most on your own trips is not switched on yet.
          Everything above is your real rate and your real plan.
        </Card>
      ) : null}

      <section className="flex flex-col gap-3">
        <SectionLabel>The plans</SectionLabel>
        <PlanTiers
          tiers={plan.tiers}
          currentPlanId={plan.planId}
          cancelAtPeriodEnd={plan.cancelAtPeriodEnd}
          periodAt={plan.periodAt}
          resolvedRatePct={plan.ratePct}
          resolvedCapKobo={plan.capKobo}
          surgeAccess={surgeAccess}
        />
      </section>

      <p className="text-ink-3 px-1 text-[13px] leading-relaxed">
        Money buys your rate and how fast you are paid. It does not buy jobs — a better rider is
        always offered an order first, whatever either of you pays.
      </p>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-ink-2">{label}</span>
      <span className="text-ink shrink-0 font-semibold">{value}</span>
    </div>
  );
}
