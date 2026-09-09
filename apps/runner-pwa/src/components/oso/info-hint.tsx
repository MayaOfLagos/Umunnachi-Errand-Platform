'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { InfoIcon } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useHasHover } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

export interface InfoHintProps {
  /** A sentence or two. This is an explanation, not documentation. */
  children: ReactNode;
  /** Announced to screen readers, e.g. "About your wallet balance". */
  label?: string;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
}

/**
 * The "what does this actually mean" explainer, tucked behind an icon — the same
 * rule the admin console and the vendor app follow: a page description says what
 * the page *is* in a few words, and anything that needs explaining once lives in
 * here. Otherwise every screen reads like a manual, which on a phone in the sun
 * is worse than no help at all.
 *
 * Opens on hover for a mouse and on tap for a thumb. A hover-only tooltip is
 * simply unreachable on the device this app is actually used on, so both are
 * wired; keyboard users get it on focus through the trigger.
 *
 * The trigger's hit area is the full 48px minimum (§8) even though the icon
 * drawn inside it is 18px — the padding is transparent, so it looks small and
 * behaves large.
 */
export function InfoHint({
  children,
  label = 'More information',
  align = 'start',
  side = 'bottom',
  className,
}: InfoHintProps) {
  const [open, setOpen] = useState(false);
  const hoverable = useHasHover();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  // A grace period so a pointer can travel from the icon into the panel.
  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(false), 140);
  }, [cancelClose]);

  useEffect(() => cancelClose, [cancelClose]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        onPointerEnter={() => hoverable && setOpen(true)}
        onPointerLeave={() => hoverable && scheduleClose()}
        className={cn(
          'text-ink-3 hover:text-ink-2 -m-3 inline-flex size-12 shrink-0 items-center justify-center rounded-full align-middle transition-colors',
          className,
        )}
      >
        <InfoIcon className="size-[18px]" strokeWidth={2} aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align={align}
        side={side}
        onPointerEnter={cancelClose}
        onPointerLeave={() => hoverable && scheduleClose()}
        className="text-ink-2 text-[14px] leading-relaxed"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
