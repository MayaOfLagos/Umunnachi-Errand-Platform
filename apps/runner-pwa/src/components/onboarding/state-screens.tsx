import type { Route } from 'next';
import Link from 'next/link';
import { CheckCircle2Icon, ClockIcon, MessageCircleWarningIcon, XCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/oso/surface';
import { SupportChannels } from '@/components/oso/support-channels';
import { formatDateTime } from '@/lib/format';
import { hasSupportLinks, type SupportLinks } from '@/lib/support';

/** After submit — waiting for an admin to look at it. No editing while `submitted`. */
export function WaitingState({
  submittedAt,
  turnaround,
}: {
  submittedAt: string | null;
  /** `kyc.review_turnaround_text` (W6). Null leaves the promise unsaid. */
  turnaround: string | null;
}) {
  return (
    <Card className="flex flex-col items-start gap-4 py-8">
      <span className="rounded-card bg-panel-2 text-ink-2 grid size-14 place-items-center">
        <ClockIcon className="size-6" strokeWidth={2} />
      </span>
      <div>
        <p className="text-ink text-[18px] font-semibold">Your documents are with Errand</p>
        <p className="text-ink-2 mt-2 text-[15px] leading-relaxed">
          We&apos;re checking what you sent
          {submittedAt ? ` on ${formatDateTime(submittedAt)}` : ''}.
          {turnaround ? ` Riders usually hear back within ${turnaround}.` : ''} We&apos;ll message
          you here the moment it&apos;s done — nothing else to do for now.
        </p>
      </div>
    </Card>
  );
}

/** Approved — the calm, locked explanation. Not an error: the gate is doing its job. */
export function ApprovedState({ runnerName }: { runnerName: string }) {
  return (
    <Card className="flex flex-col items-start gap-4 py-8">
      <span className="rounded-card bg-go-wash text-go-ink grid size-14 place-items-center">
        <CheckCircle2Icon className="size-6" strokeWidth={2} />
      </span>
      <div>
        <p className="text-ink text-[18px] font-semibold">{runnerName} is verified</p>
        <p className="text-ink-2 mt-2 text-[15px] leading-relaxed">
          You can go online and start taking jobs. These answers are locked now that you&apos;re
          approved — if anything here changes (a new plate, a new licence), talk to Errand support
          and they&apos;ll reopen it for you.
        </p>
      </div>
      <Button asChild size="lg">
        <Link href={'/' as Route}>Go to Today</Link>
      </Button>
    </Card>
  );
}

/** Shown at the top of the wizard for `changes_requested` — the admin's note, front and centre. */
export function ChangesRequestedBanner({
  note,
  reviewedAt,
}: {
  note: string | null;
  reviewedAt: string | null;
}) {
  return (
    <div className="bg-stop-wash text-stop-ink rounded-control flex items-start gap-3 p-4">
      <MessageCircleWarningIcon
        className="mt-0.5 size-[18px] shrink-0"
        strokeWidth={2}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">Errand asked for a few changes</p>
        <p className="mt-0.5 text-[14px] leading-relaxed opacity-90">
          {note ?? 'Check your answers and send them again — no note was left.'}
        </p>
        {reviewedAt && (
          <p className="mt-1.5 text-[13px] opacity-75">Reviewed {formatDateTime(reviewedAt)}</p>
        )}
      </div>
    </div>
  );
}

/** Shown at the top of the wizard for `rejected`. */
export function RejectedBanner({ note, support }: { note: string | null; support: SupportLinks }) {
  return (
    <div className="bg-stop-wash text-stop-ink rounded-control flex items-start gap-3 p-4">
      <XCircleIcon className="mt-0.5 size-[18px] shrink-0" strokeWidth={2} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">Your application was not approved</p>
        <p className="mt-0.5 text-[14px] leading-relaxed opacity-90">
          {note ?? 'We could not verify you from what was sent.'} You can update your answers and
          send them again, or call support if you think this is a mistake.
        </p>
        {hasSupportLinks(support) && (
          <p className="mt-1.5 text-[13px]">
            <SupportChannels support={support} linkClassName="underline" />
          </p>
        )}
      </div>
    </div>
  );
}

/** Shown at the top of the wizard for `not_started` / `in_progress`. */
export function IntroBanner() {
  return (
    <div className="bg-panel-2 text-ink rounded-control flex items-start gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">Let&apos;s get you verified to ride</p>
        <p className="text-ink-2 mt-0.5 text-[14px] leading-relaxed">
          Your documents, your bike and someone who can vouch for you. We save each answer as you
          go, so a dropped connection never costs you progress — come back any time.
        </p>
      </div>
    </div>
  );
}
