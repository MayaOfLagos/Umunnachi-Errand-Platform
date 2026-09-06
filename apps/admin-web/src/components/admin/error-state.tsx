import type { ReactNode } from 'react';
import { TriangleAlertIcon } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

export interface ErrorStateProps {
  title?: ReactNode;
  /** The error text — say what happened and what to do next. */
  message?: ReactNode;
  /** A retry `Button`/`Link`, or nothing. */
  action?: ReactNode;
  /** `block` fills a card/table area; `inline` is a compact banner above content. */
  variant?: 'block' | 'inline';
  className?: string;
}

/**
 * The designed error surface every list/detail page needs. Server-safe.
 *
 *   {error ? <ErrorState variant="inline" message={error} /> : <DataTable … />}
 */
export function ErrorState({
  title = "Couldn't load this",
  message = 'Something went wrong on our side. Refresh to try again.',
  action,
  variant = 'block',
  className,
}: ErrorStateProps) {
  if (variant === 'inline') {
    return (
      <Alert variant="destructive" className={className}>
        <TriangleAlertIcon aria-hidden />
        <AlertTitle>{title}</AlertTitle>
        {message && <AlertDescription>{message}</AlertDescription>}
        {action && <AlertAction>{action}</AlertAction>}
      </Alert>
    );
  }

  return (
    <Empty className={cn('border p-8 md:p-12', className)}>
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="bg-destructive/10 text-destructive dark:bg-destructive/20"
        >
          <TriangleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {message && <EmptyDescription>{message}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
