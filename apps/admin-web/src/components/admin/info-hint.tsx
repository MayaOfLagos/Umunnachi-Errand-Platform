'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { InfoIcon } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface InfoHintProps {
  /** The explanation. Keep it to a sentence or two — this is not documentation. */
  children: ReactNode;
  /** Announced to screen readers, e.g. "About the audit log". */
  label?: string;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
}

/**
 * The "why does this page exist" explainer, tucked behind an icon.
 *
 * Page descriptions used to carry this text, which made every screen read like
 * a manual. The rule now: the description says what the page *is* in a few
 * words, and anything a new admin needs explained once lives in here.
 *
 * Opens on hover for a mouse and on tap for a phone — a hover-only tooltip is
 * unreachable on touch, so both are wired. Keyboard users get it on focus
 * through the trigger button.
 */
export function InfoHint({
  children,
  label = 'More information',
  align = 'start',
  side = 'bottom',
  className,
}: InfoHintProps) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  // A small grace period so the pointer can travel from the icon into the panel.
  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(false), 120);
  }, [cancelClose]);

  useEffect(() => cancelClose, [cancelClose]);

  const hoverable =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover)').matches;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        onPointerEnter={() => hoverable && setOpen(true)}
        onPointerLeave={() => hoverable && scheduleClose()}
        className={cn(
          'text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle transition-colors focus-visible:outline-none focus-visible:ring-[3px]',
          className,
        )}
      >
        <InfoIcon className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align={align}
        side={side}
        onPointerEnter={cancelClose}
        onPointerLeave={() => hoverable && scheduleClose()}
        className="text-muted-foreground w-72 text-sm leading-relaxed"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
