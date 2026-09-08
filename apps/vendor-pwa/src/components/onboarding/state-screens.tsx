import type { Route } from 'next';
import Link from 'next/link';
import { CheckCircle2Icon, ClockIcon, MessageCircleWarningIcon, XCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ahia/surface';
import { formatDateTime } from '@/lib/format';

/** After submit — waiting for an admin to look at it. No editing while `submitted`. */
export function WaitingState({ submittedAt }: { submittedAt: string | null }) {
  return (
    <Surface className="flex flex-col items-center gap-4 py-12 text-center">
      <span className="rounded-card bg-accent-soft text-accent grid size-14 place-items-center">
        <ClockIcon className="size-6" />
      </span>
      <div className="max-w-md">
        <p className="text-[19px] font-semibold">Your stall is under review</p>
        <p className="text-body text-text-muted mt-2">
          We&apos;re checking what you sent
          {submittedAt ? ` on ${formatDateTime(submittedAt)}` : ''}. Reviews usually take a day.
          We&apos;ll let you know the moment it&apos;s done — nothing else to do here for now.
        </p>
      </div>
    </Surface>
  );
}

/** Approved — the celebration screen. */
export function ApprovedState({ vendorName }: { vendorName: string }) {
  return (
    <Surface className="flex flex-col items-center gap-4 py-12 text-center">
      <span className="rounded-card bg-good-soft text-good-ink grid size-14 place-items-center">
        <CheckCircle2Icon className="size-6" />
      </span>
      <div className="max-w-md">
        <p className="text-[19px] font-semibold">{vendorName} is verified</p>
        <p className="text-body text-text-muted mt-2">
          Everything on Errand is unlocked — orders, menu, wallet, payouts and more. Customers can
          find and order from your stall once it&apos;s open.
        </p>
      </div>
      <Button asChild size="lg">
        <Link href={'/' as Route}>Open your stall</Link>
      </Button>
    </Surface>
  );
}

/** Shown at the top of the wizard for `changes_requested` — the admin's note, editing reopened. */
export function ChangesRequestedBanner({
  note,
  reviewedAt,
}: {
  note: string | null;
  reviewedAt: string | null;
}) {
  return (
    <div className="rounded-control bg-warn-soft text-warn-ink flex items-start gap-3 p-4">
      <MessageCircleWarningIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">Errand asked for a few changes</p>
        <p className="mt-0.5 text-[13.5px] opacity-90">
          {note ?? 'Check your answers and resubmit — no note was left.'}
        </p>
        {reviewedAt && (
          <p className="mt-1 text-[12px] opacity-75">Reviewed {formatDateTime(reviewedAt)}</p>
        )}
      </div>
    </div>
  );
}

/** Shown at the top of the wizard for `rejected`. */
export function RejectedBanner({ note }: { note: string | null }) {
  return (
    <div className="rounded-control bg-danger-soft text-danger-ink flex items-start gap-3 p-4">
      <XCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">Your application was rejected</p>
        <p className="mt-0.5 text-[13.5px] opacity-90">
          {note ?? "We couldn't verify your stall from what was sent."} You can update your answers
          and try again, or contact support if you think this is a mistake.
        </p>
        <a href="mailto:support@errand.ng" className="mt-1 inline-block text-[12.5px] underline">
          Contact support
        </a>
      </div>
    </div>
  );
}

/** Shown at the top of the wizard for `not_started` / `in_progress`. */
export function IntroBanner() {
  return (
    <div className="rounded-control bg-accent-soft text-text flex items-start gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">Let&apos;s get your stall verified</p>
        <p className="text-text-muted mt-0.5 text-[13.5px]">
          A few details about your business, so customers can trust you and Errand knows who to pay.
          We save each answer as you go — come back any time.
        </p>
      </div>
    </div>
  );
}
