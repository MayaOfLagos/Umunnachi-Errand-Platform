'use client';

import * as React from 'react';
import { TriangleAlertIcon } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import type { ActionResult } from '@/lib/actions';
import { cn } from '@/lib/utils';

export interface ReasonFieldOptions {
  label?: string;
  placeholder?: string;
  description?: string;
  /** Minimum characters before Confirm enables (default 3). */
  minLength?: number;
}

export type ConfirmToast =
  | false
  | string
  | { title: string; description?: string }
  | ((data: unknown) => { title: string; description?: string });

export interface ConfirmDialogProps<T = unknown> {
  /** Uncontrolled: the element that opens the dialog (rendered with `asChild`). */
  trigger?: React.ReactNode;
  /** Controlled mode — use this from a `DropdownMenuItem`'s `onSelect`. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: React.ReactNode;
  /** Spell out the consequence: "Eke Kitchen is hidden from customers until reinstated." */
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  /** Icon in the header medallion; defaults to a warning triangle for `destructive`. */
  icon?: React.ReactNode;
  /** Ask for a reason and pass it to `onConfirm`. */
  requireReason?: boolean | ReasonFieldOptions;
  /** Ask the operator to type this word (e.g. `SUSPEND`) before Confirm enables. */
  typedConfirmation?: string;
  /** Extra content between the description and the fields — a summary, a list of effects. */
  children?: React.ReactNode;
  /**
   * Hold Confirm off whatever is typed: the caller already knows the action would be
   * refused (a preview said so), or is still finding out.
   */
  confirmDisabled?: boolean;
  /**
   * Runs on Confirm. Return an `ActionResult` (from `adminAction`) and the dialog toasts
   * the outcome, closes on success and stays open with the message on failure.
   * Returning nothing counts as success.
   */
  onConfirm: (
    reason: string | undefined,
  ) => Promise<ActionResult<T> | void> | ActionResult<T> | void;
  onSuccess?: (data: T) => void;
  /** Success toast: a title, `{ title, description }`, a function of the data, or `false`. */
  successToast?: ConfirmToast;
  /** Error toast on failure (default true; the message also shows inline). */
  errorToast?: boolean;
}

function reasonOptions(
  v: boolean | ReasonFieldOptions | undefined,
): Required<ReasonFieldOptions> | null {
  if (!v) return null;
  const o = typeof v === 'object' ? v : {};
  return {
    label: o.label ?? 'Reason',
    placeholder: o.placeholder ?? 'Why are you doing this? Shown in the audit log.',
    description: o.description ?? '',
    minLength: o.minLength ?? 3,
  };
}

/**
 * Destructive/consequential confirmation on `AlertDialog`. Never use a plain `Dialog` for this.
 *
 *   <ConfirmDialog
 *     trigger={<Button variant="destructive">Suspend</Button>}
 *     title="Suspend Eke Kitchen?"
 *     description="The vendor disappears from customers until reinstated. Open orders continue."
 *     variant="destructive" confirmLabel="Suspend vendor" requireReason
 *     onConfirm={(reason) => suspendVendor({ id, reason: reason! })}
 *     successToast={{ title: 'Vendor suspended', description: 'Eke Kitchen is hidden from customers.' }}
 *   />
 */
export function ConfirmDialog<T = unknown>({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  icon,
  requireReason,
  typedConfirmation,
  children,
  confirmDisabled = false,
  onConfirm,
  onSuccess,
  successToast,
  errorToast = true,
}: ConfirmDialogProps<T>) {
  const id = React.useId();
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolledOpen;
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const [reason, setReason] = React.useState('');
  const [typed, setTyped] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  // Fresh fields every time the dialog opens.
  React.useEffect(() => {
    if (!isOpen) {
      setReason('');
      setTyped('');
      setError(null);
    }
  }, [isOpen]);

  const reasonField = reasonOptions(requireReason);
  const reasonOk = !reasonField || reason.trim().length >= reasonField.minLength;
  const typedOk = !typedConfirmation || typed.trim() === typedConfirmation;
  const canConfirm = reasonOk && typedOk && !isPending && !confirmDisabled;

  const handleConfirm = (event: React.MouseEvent<HTMLButtonElement>) => {
    // AlertDialogAction closes on click by default; we close ourselves after the result.
    event.preventDefault();
    if (!canConfirm) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await onConfirm(reasonField ? reason.trim() : undefined);
        if (result && !result.ok) {
          setError(result.error);
          if (errorToast)
            toast.add({ title: 'Action failed', description: result.error, type: 'error' });
          return;
        }
        const data = (result ? result.data : undefined) as T;
        if (successToast !== false) {
          const t = resolveToast(successToast, data, typeof title === 'string' ? title : 'Done');
          toast.add({ ...t, type: 'success' });
        }
        onSuccess?.(data);
        setOpen(false);
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Something went wrong.';
        setError(message);
        if (errorToast) toast.add({ title: 'Action failed', description: message, type: 'error' });
      }
    });
  };

  const showMedia = icon !== null && (icon || variant === 'destructive');

  return (
    <AlertDialog open={isOpen} onOpenChange={(next) => !isPending && setOpen(next)}>
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent>
        <AlertDialogHeader>
          {showMedia && (
            <AlertDialogMedia
              className={cn(
                variant === 'destructive' &&
                  'bg-destructive/10 text-destructive dark:bg-destructive/20',
              )}
            >
              {icon ?? <TriangleAlertIcon />}
            </AlertDialogMedia>
          )}
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>

        {children}

        {(reasonField || typedConfirmation) && (
          <div className="flex flex-col gap-4">
            {reasonField && (
              <Field>
                <FieldLabel htmlFor={`${id}-reason`}>{reasonField.label}</FieldLabel>
                <Textarea
                  id={`${id}-reason`}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={reasonField.placeholder}
                  disabled={isPending}
                  rows={3}
                  required
                  aria-invalid={reason.length > 0 && !reasonOk ? true : undefined}
                />
                {reasonField.description && (
                  <FieldDescription>{reasonField.description}</FieldDescription>
                )}
              </Field>
            )}
            {typedConfirmation && (
              <Field>
                <FieldLabel htmlFor={`${id}-typed`}>
                  Type <Kbd>{typedConfirmation}</Kbd> to confirm
                </FieldLabel>
                <Input
                  id={`${id}-typed`}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  disabled={isPending}
                  aria-invalid={typed.length > 0 && !typedOk ? true : undefined}
                />
              </Field>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            onClick={handleConfirm}
            disabled={!canConfirm}
            aria-busy={isPending || undefined}
          >
            {isPending && <Spinner />}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function resolveToast(
  t: ConfirmToast | undefined,
  data: unknown,
  fallbackTitle: string,
): { title: string; description?: string } {
  if (typeof t === 'function') return t(data);
  if (typeof t === 'string') return { title: t };
  if (t && typeof t === 'object') return t;
  return { title: fallbackTitle };
}
