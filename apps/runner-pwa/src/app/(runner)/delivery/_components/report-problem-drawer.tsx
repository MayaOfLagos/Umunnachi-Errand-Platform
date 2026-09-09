'use client';

/**
 * The step machine's escape hatch. A rider who cannot find the compound, or
 * whose bike has died halfway, otherwise has an order stuck on them forever
 * with no button but "Confirm delivery" — `runner_report_problem` exists for
 * exactly this (Obiora, `06-LOG.md` 12:11). Drawer, not `window.confirm`
 * (`00-BRIEF.md` non-negotiable 4): this is destructive (it hands the order to
 * a dispute and frees the rider from it), so it gets the named-action
 * confirmation, not a bare tap.
 *
 * A quiet text trigger, never a button competing with the one `<PrimaryAction>`
 * on screen (§2, the one-loud-thing rule).
 */
import { useRouter } from 'next/navigation';
import { CircleAlertIcon } from 'lucide-react';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { reportProblem } from '../../_lib/actions';

export function ReportProblemDrawer({ orderId }: { orderId: string }) {
  const router = useRouter();

  return (
    <ConfirmDrawer
      trigger={
        <button
          type="button"
          className="text-ink-2 -my-2 mx-auto flex min-h-11 items-center gap-1.5 text-[14px] font-semibold underline underline-offset-4"
        >
          Having a problem with this delivery?
        </button>
      }
      icon={<CircleAlertIcon />}
      title="Report a problem?"
      description="Errand support is told straight away and this order goes to them to sort out. You will be free to take another job."
      confirmLabel="Yes, report this problem"
      cancelLabel="No, keep going"
      requireReason={{
        label: 'What is going on?',
        placeholder: "Can't find the compound, bike broke down, wrong address…",
        minLength: 3,
      }}
      onConfirm={(reason) => reportProblem({ orderId, note: reason ?? '' })}
      successToast={{
        title: 'Reported to Errand support',
        description: 'This order is no longer yours to carry.',
      }}
      onSuccess={() => router.push('/')}
    />
  );
}
