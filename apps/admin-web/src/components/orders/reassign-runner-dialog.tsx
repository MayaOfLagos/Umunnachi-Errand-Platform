'use client';

/**
 * Hand an order to a named runner, skipping dispatch. Used when dispatch has failed or an
 * operator is on the phone to a runner who can take it. The fleet loads when the dialog
 * opens rather than with every row of the list behind it.
 */

import * as React from 'react';
import { BikeIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { ErrorState } from '@/components/admin/error-state';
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
import { loadRunnerOptions, reassignRunner, type RunnerOption } from './order-actions';
import { RunnerCombobox } from './runner-combobox';
import type { OrderRow } from './types';

export interface ReassignRunnerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderRow | null;
  onDone?: () => void;
}

export function ReassignRunnerDialog({
  open,
  onOpenChange,
  order,
  onDone,
}: ReassignRunnerDialogProps) {
  const fieldId = React.useId();
  const [runners, setRunners] = React.useState<RunnerOption[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<RunnerOption | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPicked(null);
    setError(null);
    setLoadError(null);
    setLoading(true);
    loadRunnerOptions().then((result) => {
      if (cancelled) return;
      if (result.ok) setRunners(result.data);
      else setLoadError(result.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const ref = order?.ref ? `#${order.ref}` : 'this order';
  const currentRunner = order?.runner_name ?? null;
  const busyElsewhere = picked?.activeOrderRef && picked.activeOrderRef !== order?.ref;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!picked || isPending || !order?.id) return;
    setError(null);
    startTransition(async () => {
      const result = await reassignRunner({
        order_id: order.id as string,
        runner_id: picked.value,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Runner not assigned', description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: 'Runner assigned',
        description: `${picked.name ?? 'The runner'} is now carrying ${ref}.`,
        type: 'success',
      });
      onOpenChange(false);
      onDone?.();
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="contents">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>
              {currentRunner ? `Reassign ${ref}` : `Assign a runner to ${ref}`}
            </ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              {currentRunner
                ? `${currentRunner} is on this order now. The new runner takes it over immediately and any pending offers expire.`
                : 'The runner you pick takes the order straight away — no dispatch offer, no waiting.'}
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            <Field>
              <FieldLabel htmlFor={`${fieldId}-runner`}>Runner</FieldLabel>
              {loadError ? (
                <ErrorState
                  variant="inline"
                  title="Couldn't load the fleet"
                  message={loadError}
                />
              ) : (
                <RunnerCombobox
                  id={`${fieldId}-runner`}
                  items={runners}
                  value={picked}
                  onChange={setPicked}
                  disabled={isPending || loading}
                  placeholder={loading ? 'Loading runners…' : 'Search a runner by name or phone…'}
                />
              )}
              <FieldDescription>
                {loading
                  ? 'Loading the fleet…'
                  : `${runners.length} runner${runners.length === 1 ? '' : 's'} available. Suspended runners are not listed — the database refuses them.`}
              </FieldDescription>
            </Field>

            {busyElsewhere && (
              <Alert>
                <BikeIcon />
                <AlertDescription>
                  {picked?.name ?? 'This runner'} is already carrying #{picked?.activeOrderRef}.
                  Assigning them here does not cancel that order — check with them first.
                </AlertDescription>
              </Alert>
            )}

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
            <Button type="submit" disabled={isPending || !picked}>
              {isPending ? <Spinner /> : <BikeIcon />}
              {currentRunner ? 'Reassign runner' : 'Assign runner'}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
