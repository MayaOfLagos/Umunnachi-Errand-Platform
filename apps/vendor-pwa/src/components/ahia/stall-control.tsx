'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDownIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { toast } from '@/components/ahia/toast';
import { useVendorShell } from '@/components/ahia/vendor-provider';
import { setStallOpen } from '@/lib/shell-actions';
import { formatClock } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface StallControlProps {
  /** `full` stretches to the container (phone, under the hero). */
  size?: 'default' | 'full';
  className?: string;
}

/**
 * The stall control: a tactile pill reading "Stall open" / "Stall closed". Opening is
 * immediate; closing asks first. Both go through `vendor_set_open`, which writes the
 * attendance record and the audit row. It is a real `switch` for assistive tech.
 */
export function StallControl({ size = 'default', className }: StallControlProps) {
  const router = useRouter();
  const { vendor, user, lastAttendance, setIsOpen, setLastAttendance, mock } = useVendorShell();
  const [confirmClose, setConfirmClose] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const blocked =
    vendor.status === 'suspended'
      ? 'Your stall is suspended. Talk to Errand support.'
      : vendor.status === 'pending_review'
        ? 'Your stall is under review. You can open it once Errand approves it.'
        : null;

  const isOpen = vendor.isOpen;

  const recordLocal = (action: 'open' | 'close') =>
    setLastAttendance({ action, at: new Date().toISOString(), actorName: user.name });

  const openStall = () => {
    if (blocked || isPending) return;
    setIsOpen(true);
    if (mock) {
      recordLocal('open');
      toast.success('Stall open', { description: 'Customers can see you now.' });
      return;
    }
    startTransition(async () => {
      const r = await setStallOpen({ open: true, note: null });
      if (!r.ok) {
        setIsOpen(false);
        toast.error('Could not open the stall', { description: r.error });
        return;
      }
      recordLocal('open');
      toast.success('Stall open', { description: 'Customers can see you now.' });
      router.refresh();
    });
  };

  const closeStall = async (note: string | undefined) => {
    if (mock) {
      setIsOpen(false);
      recordLocal('close');
      return;
    }
    const r = await setStallOpen({ open: false, note: note?.trim() ? note.trim() : null });
    if (r.ok) {
      setIsOpen(false);
      recordLocal('close');
      router.refresh();
    }
    return r;
  };

  const tooltip = blocked
    ? blocked
    : lastAttendance
      ? `${lastAttendance.action === 'open' ? 'Opened' : 'Closed'} ${formatClock(lastAttendance.at)}${
          lastAttendance.actorName ? ` by ${lastAttendance.actorName}` : ''
        }`
      : isOpen
        ? 'Your stall is open to customers'
        : 'Open the stall to start taking orders';

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            role="switch"
            aria-checked={isOpen}
            aria-label={isOpen ? 'Stall open. Close the stall' : 'Stall closed. Open the stall'}
            aria-busy={isPending || undefined}
            disabled={Boolean(blocked)}
            onClick={isOpen ? () => setConfirmClose(true) : openStall}
            data-state={isOpen ? 'open' : 'closed'}
            className={cn(
              'group/stall inline-flex h-11 items-center gap-2.5 rounded-pill pr-3.5 pl-4 text-[15px] font-semibold shadow-card transition-[background-color,color,transform,box-shadow] duration-150 select-none',
              'active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60',
              isOpen ? 'bg-good-soft text-good-ink' : 'bg-surface text-text-muted hover:text-text',
              size === 'full' && 'h-13 w-full justify-center text-[16px]',
              isPending && 'opacity-80',
              className,
            )}
          >
            <span
              aria-hidden
              className={cn(
                'relative size-2.5 rounded-full transition-colors',
                isOpen ? 'bg-good' : 'bg-text-faint',
              )}
            >
              {isOpen && (
                <span className="absolute inset-0 animate-ping rounded-full bg-good opacity-40 motion-reduce:hidden" />
              )}
            </span>
            {isOpen ? 'Stall open' : 'Stall closed'}
            <ChevronDownIcon
              className={cn('size-4 opacity-60 transition-transform', isOpen ? '' : '-rotate-90')}
              aria-hidden
            />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{tooltip}</TooltipContent>
      </Tooltip>

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        variant="destructive"
        title="Close the stall?"
        description="Customers will stop seeing you until you open again. Orders you have already accepted still need to go out."
        confirmLabel="Close stall"
        requireReason={{
          optional: true,
          label: 'Note (optional)',
          placeholder: 'e.g. Back after lunch',
          description: 'Kept in your activity log.',
        }}
        onConfirm={closeStall}
        successToast={{ title: 'Stall closed', description: 'Customers no longer see your stall.' }}
      />
    </>
  );
}
