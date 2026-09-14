'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  children: ReactNode;
  /** Custom max width for desktop dialog (default: md). */
  desktopMaxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  /** Hide the drag handle bar on mobile. */
  hideHandle?: boolean;
  /** Hide the X close button. */
  hideClose?: boolean;
  /** Full-height mobile drawer (no snap point). */
  fullHeight?: boolean;
}

const desktopMax = {
  sm: 'md:max-w-sm',
  md: 'md:max-w-md',
  lg: 'md:max-w-lg',
  xl: 'md:max-w-xl',
};

/**
 * Reusable modal.
 * - Mobile (< md): bottom-sheet drawer, slides up, rounded top, drag handle.
 * - Desktop (>= md): centered dialog with scale-in.
 * - Radix Dialog under the hood: focus trap, Esc/outside dismiss, ARIA.
 */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  desktopMaxWidth = 'md',
  hideHandle,
  hideClose,
  fullHeight,
}: DrawerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className={cn(
            'bg-ink/40 fixed inset-0 z-50 backdrop-blur-sm',
            'data-[state=open]:animate-fade-in',
          )}
        />
        <Dialog.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            'shadow-float fixed z-50 bg-white',
            // Mobile: bottom sheet
            'safe-bottom inset-x-0 bottom-0 rounded-t-3xl',
            fullHeight ? 'top-8' : 'max-h-[92vh]',
            'flex flex-col overflow-hidden',
            'data-[state=open]:animate-slide-up',
            // Desktop: centered dialog
            'md:inset-auto md:bottom-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2',
            'md:max-h-[86vh] md:w-[92vw] md:rounded-2xl',
            'md:data-[state=open]:animate-scale-in',
            desktopMax[desktopMaxWidth],
          )}
        >
          {!hideHandle && (
            <div className="pt-3 md:hidden">
              <div className="bg-ink-faint/40 mx-auto h-1.5 w-10 rounded-full" />
            </div>
          )}
          {(title || !hideClose) && (
            <div className="flex items-start justify-between gap-4 px-6 pb-3 pt-4 md:pt-6">
              <div className="min-w-0 flex-1">
                {title && (
                  <Dialog.Title className="font-display text-ink text-display-lg font-bold">
                    {title}
                  </Dialog.Title>
                )}
                {description && (
                  <Dialog.Description className="text-ink-muted text-body-sm mt-1">
                    {description}
                  </Dialog.Description>
                )}
              </div>
              {!hideClose && (
                <Dialog.Close asChild>
                  <button
                    aria-label="Close"
                    className="bg-cream-200 text-ink-soft hover:bg-cream-100 grid h-9 w-9 place-items-center rounded-full transition active:scale-95"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </Dialog.Close>
              )}
            </div>
          )}
          <div className="flex-1 overflow-y-auto px-6 pb-6 pt-1">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const DrawerTrigger = Dialog.Trigger;
export const DrawerClose = Dialog.Close;
