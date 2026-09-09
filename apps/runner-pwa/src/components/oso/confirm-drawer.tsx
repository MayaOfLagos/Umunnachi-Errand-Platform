'use client';

import * as React from 'react';
import { TriangleAlertIcon } from 'lucide-react';
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Field, FieldError, Label, Textarea } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { PrimaryAction } from '@/components/oso/primary-action';
import { toast } from '@/components/oso/toast';
import type { ActionResult } from '@/lib/actions-types';
import { cn } from '@/lib/utils';

export interface ConfirmDrawerProps<T = unknown> {
  /** Uncontrolled: the element that opens it, rendered with `asChild`. */
  trigger?: React.ReactNode;
  /** Controlled — use this when a menu item or a swipe opens the drawer. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;

  title: React.ReactNode;
  /** Spell out the consequence. This is the whole point of the drawer. */
  description?: React.ReactNode;
  /**
   * The named action, in the rider's words: "Yes, cancel this delivery".
   * Never "OK", never "Confirm" on its own — a rider tapping at a traffic stop
   * reads the button, not the title.
   */
  confirmLabel: string;
  cancelLabel?: string;
  /** `destructive` is the default, because that is what this component is for. */
  variant?: 'destructive' | 'default';
  icon?: React.ReactNode;
  /** Ask for a reason and hand it to `onConfirm`. */
  requireReason?: boolean | { label?: string; placeholder?: string; minLength?: number };
  /** Extra content between the description and the buttons — a summary, a warning. */
  children?: React.ReactNode;

  /**
   * Runs on confirm. Return a `runnerAction` result and the drawer toasts the
   * outcome, closes on success, and stays open showing the message on failure —
   * which is what you want, because the rider can then fix it and retry without
   * finding their way back.
   */
  onConfirm: (
    reason: string | undefined,
  ) => Promise<ActionResult<T> | void> | ActionResult<T> | void;
  onSuccess?: (data: T) => void;
  /** Success toast: a title, `{ title, description }`, or `false` for none. */
  successToast?: false | string | { title: string; description?: string };
}

/**
 * The destructive confirmation, and the **only** one: `window.confirm` is banned
 * outright (`00-BRIEF.md` non-negotiable 4, `01-DESIGN.md` §11).
 *
 * That is not a style preference. A browser dialog on Android renders in the
 * system font at the top of the screen, cannot be styled, cannot be read at a
 * glance in sunlight, and puts "OK" — a word that means nothing — where the
 * rider's thumb is not. This drawer slides up from the bottom, is thumb
 * reachable, and names the action it is about to take.
 *
 * The two buttons are stacked, never side by side, and the destructive one is
 * on top with Cancel below it: on a phone the bottom button is the easy one to
 * hit, so the easy one is the safe one.
 */
export function ConfirmDrawer<T = unknown>({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Keep it as it is',
  variant = 'destructive',
  icon,
  requireReason,
  children,
  onConfirm,
  onSuccess,
  successToast,
}: ConfirmDrawerProps<T>) {
  const id = React.useId();
  const [uncontrolled, setUncontrolled] = React.useState(false);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolled;

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolled(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  // Fresh fields every time it opens; a stale reason from last time is a bug
  // waiting to be filed against someone's audit log.
  React.useEffect(() => {
    if (!isOpen) {
      setReason('');
      setError(null);
    }
  }, [isOpen]);

  const reasonField = normaliseReason(requireReason);
  const reasonOk = !reasonField || reason.trim().length >= reasonField.minLength;
  const canConfirm = reasonOk && !pending;

  function handleConfirm() {
    if (!canConfirm) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await onConfirm(reasonField ? reason.trim() : undefined);
        if (result && !result.ok) {
          setError(result.error);
          toast.error('That did not go through', { description: result.error });
          return;
        }
        const data = (result ? result.data : undefined) as T;
        if (successToast !== false) {
          const t =
            typeof successToast === 'string'
              ? { title: successToast }
              : (successToast ?? { title: 'Done' });
          toast.success(t.title, { description: t.description });
        }
        onSuccess?.(data);
        setOpen(false);
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Something went wrong.';
        setError(message);
        toast.error('That did not go through', { description: message });
      }
    });
  }

  return (
    <Drawer
      open={isOpen}
      onOpenChange={(next) => {
        // Mid-flight is not a moment to close: the write is already on its way
        // and the rider needs to see how it ended.
        if (!pending) setOpen(next);
      }}
    >
      {trigger && <DrawerTrigger asChild>{trigger}</DrawerTrigger>}

      <DrawerContent>
        <DrawerHeader>
          <span
            aria-hidden
            className={cn(
              'rounded-control mb-1 grid size-11 place-items-center [&>svg]:size-[22px]',
              variant === 'destructive' ? 'bg-stop-wash text-stop-ink' : 'bg-panel-2 text-ink-2',
            )}
          >
            {icon ?? <TriangleAlertIcon strokeWidth={2} />}
          </span>
          <DrawerTitle>{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </DrawerHeader>

        {(children || reasonField || error) && (
          <DrawerBody className="flex flex-col gap-4">
            {children}

            {reasonField && (
              <Field>
                <Label htmlFor={`${id}-reason`}>{reasonField.label}</Label>
                <Textarea
                  id={`${id}-reason`}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={reasonField.placeholder}
                  disabled={pending}
                  rows={3}
                  aria-invalid={reason.length > 0 && !reasonOk ? true : undefined}
                />
              </Field>
            )}

            {error && <FieldError>{error}</FieldError>}
          </DrawerBody>
        )}

        <DrawerFooter>
          {/* Destructive on top, Cancel below: the bottom of a phone screen is
              the easiest place to hit, so it holds the harmless option. */}
          <PrimaryAction
            tone={variant === 'destructive' ? 'danger' : 'signal'}
            onClick={handleConfirm}
            disabled={!canConfirm}
            pending={pending}
            pendingLabel="Working…"
          >
            {confirmLabel}
          </PrimaryAction>
          <DrawerClose asChild>
            <Button variant="ghost" size="lg" block disabled={pending}>
              {cancelLabel}
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

function normaliseReason(
  v: ConfirmDrawerProps['requireReason'],
): { label: string; placeholder: string; minLength: number } | null {
  if (!v) return null;
  const o = typeof v === 'object' ? v : {};
  return {
    label: o.label ?? 'Why?',
    placeholder: o.placeholder ?? 'Errand keeps this with the delivery.',
    minLength: o.minLength ?? 3,
  };
}
