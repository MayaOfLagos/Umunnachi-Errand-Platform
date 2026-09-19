/**
 * A persistent, honest notice on wallet/payouts/billing when the subscription has
 * lapsed. Server-safe — reads `entitlements` the page already fetched, no client
 * subscription needed. `lapsed` never locks wallet or payouts (only branding,
 * analytics, priority dispatch, featured listing — see 08-FINDINGS), so this is
 * informational with a way back, not a gate.
 *
 * Rendered once by the shell (`app/(vendor)/layout.tsx`) so it follows the vendor
 * across every page, not only the money ones. Built by Femi; lifted into the kit
 * by main when his slice merged (R-2).
 *
 * WHAT IS PAUSED IS `billing.locked_features_when_lapsed` (W4). It used to be
 * the four words "Branding, charts, priority dispatch and the featured
 * listing" typed here, in the billing copy and in the audit's finding, so an
 * admin editing the lock list changed what the database withheld and not one
 * word of what a stall was told. An empty list drops the sentence.
 */
import Link from 'next/link';
import type { Route } from 'next';
import { TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { featureListSentence, type Entitlements } from '@/lib/entitlements';
import { cn } from '@/lib/utils';

export function LapseBanner({
  entitlements,
  lockedFeatures,
  className,
}: {
  entitlements: Entitlements | null | undefined;
  /** `billing.locked_features_when_lapsed`, straight from the settings. */
  lockedFeatures: readonly string[];
  className?: string;
}) {
  if (!entitlements?.lapsed) return null;
  const paused = featureListSentence(lockedFeatures);
  return (
    <div
      role="alert"
      data-slot="lapse-banner"
      // Below `sm` the button goes under the text, lined up with it. Side by side
      // at 360px the text column was about 110px wide and eleven lines tall.
      className={cn(
        'rounded-control bg-danger-soft text-danger-ink flex flex-col gap-3 p-4 sm:flex-row sm:items-center',
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
        <TriangleAlertIcon className="mt-0.5 size-5 shrink-0 sm:mt-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">Your subscription has lapsed</p>
          <p className="text-[13px] opacity-90">
            {paused ? `${paused} are paused until you renew. ` : ''}
            Nothing has been deleted, and orders, wallet and payouts keep working.
          </p>
        </div>
      </div>
      <Button
        asChild
        variant="destructive"
        size="sm"
        className="ml-8 shrink-0 self-start sm:ml-0 sm:self-auto"
      >
        <Link href={'/billing' as Route}>Renew subscription</Link>
      </Button>
    </div>
  );
}
