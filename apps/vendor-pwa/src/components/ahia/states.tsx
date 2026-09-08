import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { InboxIcon, TriangleAlertIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Surface } from '@/components/ahia/surface';
import { cn } from '@/lib/utils';

function renderIcon(icon: LucideIcon | ReactElement | undefined, fallback: LucideIcon): ReactNode {
  if (!icon) {
    const Fallback = fallback;
    return <Fallback />;
  }
  if (isValidElement(icon)) return icon;
  const Icon = icon;
  return <Icon />;
}

// ---------------------------------------------------------------------------
// Empty
// ---------------------------------------------------------------------------

export interface EmptyStateProps {
  icon?: LucideIcon | ReactElement;
  title: ReactNode;
  /** One sentence — an invitation to act, not a mood. */
  description?: ReactNode;
  /** Usually a `Button` or a `Link` styled as one. */
  action?: ReactNode;
  /** `surface` floats on the canvas; `inline` sits inside a card or table cell. */
  variant?: 'surface' | 'inline';
  size?: 'default' | 'sm';
  className?: string;
}

/** A sentence and a button. Server-safe. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = 'surface',
  size = 'default',
  className,
}: EmptyStateProps) {
  const body = (
    <div
      data-slot="empty-state"
      className={cn(
        'flex flex-col items-center gap-3 text-center',
        size === 'sm' ? 'py-6' : 'py-10',
      )}
    >
      <span
        className={cn(
          'rounded-card bg-surface-2 text-text-muted grid place-items-center [&>svg]:size-5',
          size === 'sm' ? 'size-10' : 'size-12',
        )}
      >
        {renderIcon(icon, InboxIcon)}
      </span>
      <div className="max-w-sm">
        <p className={cn('font-semibold', size === 'sm' ? 'text-[15px]' : 'text-[17px]')}>
          {title}
        </p>
        {description && <p className="text-body text-text-muted mt-1">{description}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
  if (variant === 'inline') return <div className={className}>{body}</div>;
  return <Surface className={className}>{body}</Surface>;
}

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

export interface ErrorStateProps {
  title?: ReactNode;
  /** What happened and what to do next. */
  message?: ReactNode;
  action?: ReactNode;
  /** `surface` fills a card/table area; `inline` is a compact banner above content. */
  variant?: 'surface' | 'inline';
  className?: string;
}

/** Says what went wrong and what to do. Server-safe. */
export function ErrorState({
  title = "Couldn't load this",
  message = 'Something went wrong on our side. Refresh to try again.',
  action,
  variant = 'surface',
  className,
}: ErrorStateProps) {
  if (variant === 'inline') {
    return (
      <div
        role="alert"
        data-slot="error-state"
        className={cn(
          'rounded-control bg-danger-soft text-danger-ink flex items-start gap-3 p-3.5',
          className,
        )}
      >
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1 text-[13.5px]">
          <p className="font-semibold">{title}</p>
          {message && <p className="mt-0.5 opacity-90">{message}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    );
  }
  return (
    <Surface
      role="alert"
      data-slot="error-state"
      className={cn('flex flex-col items-center gap-3 py-10 text-center', className)}
    >
      <span className="rounded-card bg-danger-soft text-danger grid size-12 place-items-center">
        <TriangleAlertIcon className="size-5" />
      </span>
      <div className="max-w-sm">
        <p className="text-[17px] font-semibold">{title}</p>
        {message && <p className="text-body text-text-muted mt-1">{message}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </Surface>
  );
}

// ---------------------------------------------------------------------------
// Skeletons — in the shape of the content
// ---------------------------------------------------------------------------

export function HeroSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)} aria-busy>
      <Skeleton className="h-3.5 w-40" />
      <Skeleton className="h-9 w-3/4 max-w-md" />
      <Skeleton className="h-4 w-56" />
    </div>
  );
}

export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <Surface className={cn('flex flex-col gap-3', className)} aria-busy>
      <div className="flex justify-between">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="rounded-control size-9" />
      </div>
      <Skeleton className="h-7 w-24" />
      <Skeleton className="h-3 w-32" />
    </Surface>
  );
}

export function CardSkeleton({ lines = 4, className }: { lines?: number; className?: string }) {
  const widths = ['w-3/4', 'w-1/2', 'w-5/6', 'w-2/3', 'w-1/3'];
  return (
    <Surface className={cn('flex flex-col gap-3', className)} aria-busy>
      <Skeleton className="h-4 w-36" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-3.5', widths[i % widths.length])} />
      ))}
    </Surface>
  );
}

export function ListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <Surface padded={false} className={cn('divide-hairline divide-y', className)} aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-5 py-3.5">
          <Skeleton className="rounded-pill size-9" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-3.5 w-14" />
        </div>
      ))}
    </Surface>
  );
}

/** A whole dashboard-shaped page: hero, four stats, two cards. */
export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <HeroSkeleton />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <CardSkeleton lines={6} className="lg:col-span-2" />
        <ListSkeleton rows={4} />
      </div>
    </div>
  );
}
