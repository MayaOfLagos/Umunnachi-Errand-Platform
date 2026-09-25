'use client';

import * as React from 'react';
import type { Database } from '@errand/db-types';
import { CheckIcon, SparklesIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/ahia/surface';
import { SupportChannels } from '@/components/ahia/support-channels';
import { toast } from '@/components/ahia/toast';
import { featureDescription, featureLabel } from '@/lib/entitlements';
import { formatNaira } from '@/lib/format';
import { isFreePlan, planIntervalLabel } from '@/lib/providers/paystack';
import { hasSupportLinks, type SupportLinks } from '@/lib/support';
import { cn } from '@/lib/utils';
import { startCheckout } from '../_lib/actions';

export type PlanRow = Database['public']['Tables']['subscription_plans']['Row'];

export function PlanCards({
  plans,
  currentPlanId,
  isSubscriptionMode,
  paystackConfigured,
  support,
}: {
  plans: PlanRow[];
  currentPlanId: string | null;
  /** The stall is actually billed by a plan right now (not platform_pct/custom/exempt). */
  isSubscriptionMode: boolean;
  /** Whether `billing-checkout` can hand back a real Paystack redirect for a paid plan. */
  paystackConfigured: boolean;
  /** Errand support's channels, from the `support.*` settings; a null channel is not drawn. */
  support: SupportLinks;
}) {
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  async function subscribe(plan: PlanRow) {
    setPendingId(plan.id);
    const r = await startCheckout({ plan_id: plan.id });
    if (!r.ok) {
      setPendingId(null);
      toast.error('Could not start checkout', { description: r.error });
      return;
    }
    if (r.data.free) {
      setPendingId(null);
      toast.success(`You're on the ${plan.name} plan now`, {
        description: 'No charge — this plan is ₦0.',
      });
      return;
    }
    if (r.data.configured === false) {
      setPendingId(null);
      toast.error("Payments aren't set up yet", {
        description:
          'Errand hasn’t connected Paystack on this project, so this plan cannot be bought in the app yet.',
      });
      return;
    }
    if (r.data.authorization_url) {
      window.location.href = r.data.authorization_url;
      return;
    }
    setPendingId(null);
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {plans.map((p) => {
        const free = isFreePlan(p.price_kobo);
        const isCurrent = isSubscriptionMode && p.id === currentPlanId;
        const blocked = !free && !paystackConfigured;
        return (
          <Card key={p.id} className={cn('flex flex-col gap-4', isCurrent && 'ring-accent ring-2')}>
            <CardHeader className="mb-0">
              <div>
                <CardTitle className="flex items-center gap-1.5">
                  {p.name}
                  {p.code === 'pro' && <SparklesIcon className="text-accent size-4" aria-hidden />}
                </CardTitle>
                {p.description && <CardMeta>{p.description}</CardMeta>}
              </div>
            </CardHeader>
            <p className="flex items-baseline gap-1">
              <span className="text-[26px] font-bold tabular-nums tracking-[-0.02em]">
                {free ? 'Free' : formatNaira(p.price_kobo)}
              </span>
              {!free && <span className="text-meta">{planIntervalLabel(p.interval)}</span>}
            </p>
            {p.trial_days > 0 && !free && (
              <p className="text-meta -mt-2">{p.trial_days}-day free trial</p>
            )}
            <ul className="flex flex-1 flex-col gap-1.5">
              {p.features.map((f) => {
                const desc = featureDescription(f);
                return (
                  <li key={f} className="flex flex-col gap-0.5 text-[13px]">
                    <span className="flex items-start gap-2">
                      <CheckIcon className="text-good mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span className="font-medium">{featureLabel(f)}</span>
                    </span>
                    {desc && (
                      <span className="text-meta pl-5 text-[11px] leading-tight text-neutral-500">
                        {desc}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {isCurrent ? (
              <Button variant="outline" disabled>
                Current plan
              </Button>
            ) : (
              <Button disabled={pendingId === p.id || blocked} onClick={() => subscribe(p)}>
                {pendingId === p.id && <Spinner />}
                {free ? 'Switch to Free' : 'Subscribe'}
              </Button>
            )}
            {blocked && !isCurrent && (
              <p className="text-meta">
                {hasSupportLinks(support) ? (
                  <>
                    Payments aren&apos;t set up yet —{' '}
                    <SupportChannels
                      support={support}
                      capitalize={false}
                      linkClassName="text-accent font-semibold hover:underline"
                    />{' '}
                    to arrange this plan.
                  </>
                ) : (
                  'Payments aren’t set up yet, so this plan cannot be bought in the app.'
                )}
              </p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
