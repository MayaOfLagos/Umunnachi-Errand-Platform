import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { ErrorState } from '@/components/oso/states';
import {
  ApprovedState,
  ChangesRequestedBanner,
  IntroBanner,
  RejectedBanner,
  WaitingState,
} from '@/components/onboarding/state-screens';
import { KycWizard } from '@/components/onboarding/wizard';
import { getRunnerContext } from '@/lib/runner';
import { getPlatformSettings, getSupportLinks } from '@/lib/settings';
import { NO_SUPPORT_LINKS } from '@/lib/support';

export const metadata: Metadata = { title: 'Know Your Rider' };

export default async function OnboardingPage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) redirect('/unauthorized');

  const sb = await createServerClient();
  const [{ data: rows }, { data: profile }, platform] = await Promise.all([
    sb
      .from('runner_kyc_progress')
      .select('*')
      .eq('runner_id', ctx.runner.id)
      .order('sort_order', { ascending: true }),
    sb.from('profiles').select('display_name').eq('id', ctx.runner.id).maybeSingle(),
    // `kyc.review_turnaround_text` — the promise the waiting screen and the
    // wizard's toast repeat (W6).
    getPlatformSettings(),
  ]);

  const first = rows?.[0];
  const status = first?.kyc_status ?? 'not_started';
  const runnerName = profile?.display_name?.trim() || 'You';
  // Only the rejected banner offers support's channels; the settings read is `cache()`d.
  const support =
    status === 'rejected'
      ? await getSupportLinks(
          runnerName === 'You'
            ? 'Hello Errand, I am a rider. '
            : `Hello Errand, this is ${runnerName}, a rider. `,
        )
      : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Know Your Rider"
        description="Verification steps."
        info="Errand checks who you are before you can go online — your ID, your bike, your licence and someone who can vouch for you. Finish every required step and send it in; once an admin approves it, you can start receiving jobs."
      />

      {!rows || rows.length === 0 ? (
        <ErrorState
          title="Could not load your documents"
          message="Check your connection and reload the page."
        />
      ) : (
        <>
          {status === 'approved' && <ApprovedState runnerName={runnerName} />}

          {status === 'submitted' && (
            <WaitingState
              submittedAt={first?.submitted_at ?? null}
              turnaround={platform.kycTurnaround}
            />
          )}

          {(status === 'not_started' || status === 'in_progress') && (
            <KycWizard
              runnerId={ctx.runner.id}
              rows={rows}
              banner={<IntroBanner />}
              turnaround={platform.kycTurnaround}
            />
          )}

          {status === 'changes_requested' && (
            <KycWizard
              runnerId={ctx.runner.id}
              rows={rows}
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
              runnerId={ctx.runner.id}
              rows={rows}
              startAtReview
              turnaround={platform.kycTurnaround}
              banner={
                <RejectedBanner
                  note={first?.review_note ?? null}
                  support={support ?? NO_SUPPORT_LINKS}
                />
              }
            />
          )}
        </>
      )}
    </div>
  );
}
