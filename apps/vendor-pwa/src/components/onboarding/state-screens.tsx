import type { Route } from 'next';
import Link from 'next/link';
import { CheckCircle2Icon, ClockIcon, MessageCircleWarningIcon, XCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ahia/surface';
import { SupportChannels } from '@/components/ahia/support-channels';
import { formatDateTime } from '@/lib/format';
import { hasSupportLinks, type SupportLinks } from '@/lib/support';

/**
 * After submit — waiting for an admin to look at it. No editing while
 * `submitted`.
 *
 * The turnaround is `kyc.review_turnaround_text` (W6), not "a day" typed
 * here: ops who are three days behind change the setting and every one of
 * the seven KYC screens says so. Cleared, the promise is not made at all.
 */
export function WaitingState({
  submittedAt,
  turnaround,
}: {
  submittedAt: string | null;
  turnaround: string | null;
}) {
  return (
    <Surface className="flex flex-col items-center gap-4 py-12 text-center">
      <span className="rounded-card bg-accent-soft text-accent grid size-14 place-items-center">
        <ClockIcon className="size-6" />
      </span>
      <div className="max-w-md">
        <p className="text-[19px] font-semibold">Your stall is under review</p>
        <p className="text-body text-text-muted mt-2">
          We&apos;re checking what you sent
          {submittedAt ? ` on ${formatDateTime(submittedAt)}` : ''}.
          {turnaround ? ` Reviews usually take ${turnaround}.` : ''} We&apos;ll let you know the
          moment it&apos;s done — nothing else to do here for now.
        </p>
      </div>
    </Surface>
  );
}

/**
 * Approved. What happens next depends on the stall, not on the KYC row, so the
 * screen reads the stall's real status (F2): approval moves a hidden stall to
 * `closed` and its owner does the opening, unless an admin approved it and kept
 * it hidden. Saying "everything is unlocked, open your stall" to an owner whose
 * stall `vendor_set_open` will refuse is the sentence this replaces.
 */
export function ApprovedState({
  vendorName,
  stallStatus,
}: {
  vendorName: string;
  stallStatus: 'open' | 'closed' | 'suspended' | 'pending_review';
}) {
  const copy = {
    open: {
      body: 'Everything on Errand is unlocked — orders, menu, wallet, payouts and more. Your stall is open, and customers can order from it now.',
      action: { href: '/' as Route, label: 'Go to today' },
    },
    closed: {
      body: 'Everything on Errand is unlocked — orders, menu, wallet, payouts and more. Your stall is listed but closed. Open it when you are ready to take orders.',
      action: { href: '/' as Route, label: 'Open your stall' },
    },
    pending_review: {
      body: 'Everything on Errand is unlocked — orders, menu, wallet, payouts and more. Errand has not made your stall visible to customers yet; you can open it as soon as they do.',
      action: null,
    },
    suspended: {
      body: 'Your details are verified, but your stall is suspended, so customers cannot see or order from it. Errand support can tell you why and reinstate it.',
      action: { href: '/support' as Route, label: 'Talk to support' },
    },
  }[stallStatus];

  return (
    <Surface className="flex flex-col items-center gap-4 py-12 text-center">
      <span
        className={
          stallStatus === 'suspended'
            ? 'rounded-card bg-warn-soft text-warn-ink grid size-14 place-items-center'
            : 'rounded-card bg-good-soft text-good-ink grid size-14 place-items-center'
        }
      >
        {stallStatus === 'suspended' ? (
          <MessageCircleWarningIcon className="size-6" />
        ) : (
          <CheckCircle2Icon className="size-6" />
        )}
      </span>
      <div className="max-w-md">
        <p className="text-[19px] font-semibold">{vendorName} is verified</p>
        <p className="text-body text-text-muted mt-2">{copy.body}</p>
      </div>
      {copy.action && (
        <Button asChild size="lg">
          <Link href={copy.action.href}>{copy.action.label}</Link>
        </Button>
      )}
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
export function RejectedBanner({ note, support }: { note: string | null; support: SupportLinks }) {
  return (
    <div className="rounded-control bg-danger-soft text-danger-ink flex items-start gap-3 p-4">
      <XCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">Your application was rejected</p>
        <p className="mt-0.5 text-[13.5px] opacity-90">
          {note ?? "We couldn't verify your stall from what was sent."} You can update your answers
          and try again, or contact support if you think this is a mistake.
        </p>
        {hasSupportLinks(support) && (
          <p className="mt-1 text-[12.5px]">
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
    <div className="rounded-control bg-accent-soft text-text flex items-start gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">Let&apos;s get your stall verified</p>
        <p className="text-text-muted mt-0.5 text-[13.5px]">
          Listing your stall is free (₦0 activation fee). A few details about your business, so
          customers can trust you and Errand knows who to pay. We save each answer as you go — come
          back any time.
        </p>
      </div>
    </div>
  );
}
