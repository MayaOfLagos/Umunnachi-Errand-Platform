'use client';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { cancelSubscription } from '../_lib/actions';

export function CancelSubscriptionButton({ periodEndLabel }: { periodEndLabel: string | null }) {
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
          ? `You keep every feature until ${periodEndLabel}. After that, branding, charts, priority dispatch and the featured listing lock, and your stall moves to the platform percentage.`
          : 'Branding, charts, priority dispatch and the featured listing lock at the end of the current period, and your stall moves to the platform percentage.'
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
