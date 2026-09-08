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
import { toast } from '@/components/ahia/toast';
import type { ActionResult } from '@/lib/actions-types';
import { cn } from '@/lib/utils';

export interface ReasonFieldOptions {
  label?: string;
  placeholder?: string;
  description?: string;
  /** Minimum characters before Confirm enables (default 3). Ignored when `optional`. */
  minLength?: number;
  /** The field is shown but Confirm does not wait for it ("Note (optional)"). */
  optional?: boolean;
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
  /** Spell out the consequence: "Customers will stop seeing you until you open again." */
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  /** Icon in the header medallion; defaults to a warning triangle for `destructive`. */
  icon?: React.ReactNode;
  /** Ask for a reason/note and pass it to `onConfirm`. */
  requireReason?: boolean | ReasonFieldOptions;
  /** Ask the vendor to type this word (e.g. `DELETE`) before Confirm enables. */
  typedConfirmation?: string;
  /** Extra content between the description and the fields — a summary, a list of effects. */
  children?: React.ReactNode;
  /**
   * Runs on Confirm. Return an `ActionResult` (from `vendorAction`) and the dialog toasts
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
    placeholder: o.placeholder ?? 'Why? This is kept in your activity log.',
    description: o.description ?? '',
    minLength: o.minLength ?? 3,
    optional: o.optional ?? false,
  };
}

/**
 * Destructive / consequential confirmation on `AlertDialog`. Never `window.confirm`, never a
 * plain `Dialog` for this.
 *
 *   <ConfirmDialog
 *     trigger={<Button variant="destructive">Close stall</Button>}
 *     variant="destructive" title="Close the stall?"
 *     description="Customers will stop seeing you until you open again."
 *     confirmLabel="Close stall" requireReason={{ optional: true, label: 'Note (optional)' }}
 *     onConfirm={(note) => setStallOpen({ open: false, note: note || null })}
 *     successToast={{ title: 'Stall closed' }}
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
  const reasonOk =
    !reasonField || reasonField.optional || reason.trim().length >= reasonField.minLength;
  const typedOk = !typedConfirmation || typed.trim() === typedConfirmation;
  const canConfirm = reasonOk && typedOk && !isPending;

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
          if (errorToast) toast.error('That did not go through', { description: result.error });
          return;
        }
        const data = (result ? result.data : undefined) as T;
        if (successToast !== false) {
          const t = resolveToast(successToast, data, typeof title === 'string' ? title : 'Done');
          toast.success(t.title, { description: t.description });
        }
        onSuccess?.(data);
        setOpen(false);
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Something went wrong.';
        setError(message);
        if (errorToast) toast.error('That did not go through', { description: message });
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
                'rounded-control',
                variant === 'destructive'
                  ? 'bg-danger-soft text-danger'
                  : 'bg-accent-soft text-accent',
              )}
            >
              {icon ?? <TriangleAlertIcon />}
            </AlertDialogMedia>
          )}
          <AlertDialogTitle className="text-[17px] font-semibold">{title}</AlertDialogTitle>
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
                  required={!reasonField.optional}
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
          <p role="alert" className="text-danger-ink text-sm">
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
