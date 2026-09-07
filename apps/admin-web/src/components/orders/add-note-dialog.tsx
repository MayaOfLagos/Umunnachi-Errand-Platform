'use client';

/**
 * Add an internal note to an order's timeline. Reachable from the list row menu and the
 * order Sheet; the detail page has the same thing inline under the notes thread.
 */

import * as React from 'react';
import { MessageSquarePlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { addOrderNote } from './order-actions';
import type { OrderRow } from './types';

export interface AddNoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderRow | null;
  onDone?: () => void;
}

export function AddNoteDialog({ open, onOpenChange, order, onDone }: AddNoteDialogProps) {
  const fieldId = React.useId();
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setNote('');
      setError(null);
    }
  }, [open]);

  const valid = note.trim().length > 0;
  const ref = order?.ref ? `#${order.ref}` : 'this order';

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || isPending || !order?.id) return;
    setError(null);
    startTransition(async () => {
      const result = await addOrderNote({ order_id: order.id as string, note: note.trim() });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Note not saved', description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: 'Note added',
        description: `Your note is on ${ref}'s timeline.`,
        type: 'success',
      });
      onOpenChange(false);
      onDone?.();
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Add a note to {ref}</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Internal only — customers, vendors and runners never see it.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            <Field>
              <FieldLabel htmlFor={`${fieldId}-note`}>Note</FieldLabel>
              <Textarea
                id={`${fieldId}-note`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Called the customer, they are happy to wait another 15 minutes."
                rows={4}
                maxLength={1000}
                disabled={isPending}
                autoFocus
              />
              <FieldDescription>
                Appears on the timeline with your name and the time.
              </FieldDescription>
            </Field>

            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </ResponsiveDialogBody>

          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </ResponsiveDialogClose>
            <Button type="submit" disabled={isPending || !valid}>
              {isPending ? <Spinner /> : <MessageSquarePlusIcon />}
              Add note
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
