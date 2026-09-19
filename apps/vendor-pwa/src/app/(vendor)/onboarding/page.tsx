import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/ahia/display';
import {
  ApprovedState,
  ChangesRequestedBanner,
  IntroBanner,
  RejectedBanner,
  WaitingState,
} from '@/components/onboarding/state-screens';
import { KycWizard } from '@/components/onboarding/wizard';
import { getPlatformSettings, getSupportLinks } from '@/lib/settings';
import { getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Know Your Vendor' };

// Never a cached render: the wizard fetches its signed file URLs in the browser, and
// this page must stay a per-request read of the owner's own answers.
export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const ctx = await getVendorContext();
  if (!ctx?.vendor) redirect('/unauthorized');

  const sb = await createServerClient();
  const [{ data: rows }, support, platform] = await Promise.all([
    sb
      .from('vendor_kyc_progress')
      .select('*')
      .eq('vendor_id', ctx.vendor.id)
      .order('sort_order', { ascending: true }),
    // Only the rejected banner offers support's channels. The settings read is `cache()`d,
    // so it is the same one the (vendor) layout already made for this request.
    getSupportLinks(`Hello Errand, this is ${ctx.vendor.displayName}. `),
    getPlatformSettings(),
  ]);

  const first = rows?.[0];
  const status = first?.kyc_status ?? 'not_started';

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Know Your Vendor"
        description="Verification steps."
        info="Errand checks who you are before your stall goes live. Finish every required step and send it in — once an admin approves, the rest of the app unlocks."
      />

      {status === 'approved' && (
        <ApprovedState vendorName={ctx.vendor.name} stallStatus={ctx.vendor.status} />
      )}

      {status === 'submitted' && (
        <WaitingState
          submittedAt={first?.submitted_at ?? null}
          turnaround={platform.kycTurnaround}
        />
      )}

      {(status === 'not_started' || status === 'in_progress') && (
        <KycWizard
          vendorId={ctx.vendor.id}
          rows={rows ?? []}
          banner={<IntroBanner />}
          turnaround={platform.kycTurnaround}
        />
      )}

      {status === 'changes_requested' && (
        <KycWizard
          vendorId={ctx.vendor.id}
          rows={rows ?? []}
          startAtReview
          turnaround={platform.kycTurnaround}
          banner={
            <ChangesRequestedBanner
              note={first?.review_note ?? null}
              reviewedAt={first?.reviewed_at ?? null}
            />
          }
        />
      )}

      {status === 'rejected' && (
        <KycWizard
          vendorId={ctx.vendor.id}
          rows={rows ?? []}
          startAtReview
          turnaround={platform.kycTurnaround}
          banner={<RejectedBanner note={first?.review_note ?? null} support={support} />}
        />
      )}
    </div>
  );
}
