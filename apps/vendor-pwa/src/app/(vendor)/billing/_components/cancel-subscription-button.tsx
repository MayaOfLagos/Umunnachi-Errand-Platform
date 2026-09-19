'use client';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { featureListSentence } from '@/lib/entitlements';
import { cancelSubscription } from '../_lib/actions';

/**
 * WHAT LOCKS IS THE ADMIN'S LIST (W4). This dialog carried "branding, charts,
 * priority dispatch and the featured listing" twice, so an admin editing
 * `billing.locked_features_on_platform_pct` changed what the database withholds
 * and not one word of what a stall is warned about before it cancels. An empty
 * list drops the clause rather than naming four things nothing locks.
 */
export function CancelSubscriptionButton({
  periodEndLabel,
  lockedOnPlatformPct,
}: {
  periodEndLabel: string | null;
  /** `billing.locked_features_on_platform_pct`, from the shell's settings. */
  lockedOnPlatformPct: readonly string[];
}) {
  const locked = featureListSentence(lockedOnPlatformPct);
  const after = locked ? `${locked} lock, and your stall` : 'Your stall';
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm">
          Cancel subscription
        </Button>
      }
      variant="destructive"
      title="Cancel your subscription?"
      description={
        periodEndLabel
          ? `You keep every feature until ${periodEndLabel}. After that, ${
              locked ? `${locked.toLowerCase()} lock, and your stall` : 'your stall'
            } moves to the platform percentage.`
          : `${after} moves to the platform percentage at the end of the current period.`
      }
      confirmLabel="Cancel subscription"
      onConfirm={() => cancelSubscription({ at_period_end: true })}
      successToast={{
        title: 'Subscription set to cancel',
        description: 'It stays active until the end of the current period.',
      }}
    />
  );
}
