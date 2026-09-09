import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { InboxIcon, TriangleAlertIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Card } from '@/components/oso/surface';
import { cn } from '@/lib/utils';

function renderIcon(icon: LucideIcon | ReactElement | undefined, fallback: LucideIcon): ReactNode {
  if (!icon) {
    const Fallback = fallback;
    return <Fallback strokeWidth={2} />;
  }
  if (isValidElement(icon)) return icon;
  const Icon = icon;
  return <Icon strokeWidth={2} />;
}

// ---------------------------------------------------------------------------
// Empty
// ---------------------------------------------------------------------------

export interface EmptyStateProps {
  /** A real lucide icon. Never an emoji — not here, not anywhere (§13). */
  icon?: LucideIcon | ReactElement;
  /** What the empty means: "No trips yet", not "Nothing here". */
  title: ReactNode;
  /** One line of what to do about it. */
  description?: ReactNode;
  action?: ReactNode;
  /** `card` floats on the ground; `inline` sits inside a card that already exists. */
  variant?: 'card' | 'inline';
  className?: string;
}

/**
 * Designed, not an afterthought (§11): an icon, one line of what it means, one
 * line of what to do. A rider staring at an empty Trips list should learn
 * something from it, and "No data" teaches nothing.
 *
 * Server-safe.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = 'card',
  className,
}: EmptyStateProps) {
  const body = (
    // Left-aligned, not centred: §13 bans centre-aligned body text, and rightly
    // — three ragged lines on a 360px screen are measurably harder to scan than
    // three with a straight left edge to come back to.
    <div data-slot="empty-state" className="flex flex-col items-start gap-3 py-6">
      <span className="rounded-card bg-panel-2 text-ink-3 grid size-14 place-items-center [&>svg]:size-6">
        {renderIcon(icon, InboxIcon)}
      </span>
      <div className="max-w-[38ch]">
        <p className="text-ink text-[17px] font-semibold">{title}</p>
        {description && (
          <p className="text-ink-2 mt-1 text-[15px] leading-relaxed">{description}</p>
        )}
      </div>
      {action && <div className="mt-1 w-full">{action}</div>}
    </div>
  );

  if (variant === 'inline') return <div className={className}>{body}</div>;
  return <Card className={className}>{body}</Card>;
}

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

export interface ErrorStateProps {
  title?: ReactNode;
  /** What happened *and* what to do next. Never just "Error". */
  message?: ReactNode;
  action?: ReactNode;
  /** `card` fills the area the content would have taken; `inline` is a banner. */
  variant?: 'card' | 'inline';
  className?: string;
}

/** Says what went wrong and what to do about it. Server-safe. */
export function ErrorState({
  title = 'Could not load this',
  message = 'The connection dropped or something broke on our side. Pull down to try again.',
  action,
  variant = 'card',
  className,
}: ErrorStateProps) {
  if (variant === 'inline') {
    return (
      <div
        role="alert"
        data-slot="error-state"
        className={cn(
          'bg-stop-wash text-stop-ink rounded-control flex items-start gap-3 p-3.5',
          className,
        )}
      >
        <TriangleAlertIcon className="mt-0.5 size-[18px] shrink-0" strokeWidth={2} aria-hidden />
        <div className="min-w-0 flex-1 text-[14px] leading-snug">
          <p className="font-semibold">{title}</p>
          {message && <p className="mt-0.5 opacity-90">{message}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    );
  }

  return (
    <Card
      role="alert"
      data-slot="error-state"
      className={cn('flex flex-col items-start gap-3 py-6', className)}
    >
      <span className="rounded-card bg-stop-wash text-stop-ink grid size-14 place-items-center">
        <TriangleAlertIcon className="size-6" strokeWidth={2} />
      </span>
      <div className="max-w-[38ch]">
        <p className="text-ink text-[17px] font-semibold">{title}</p>
        {message && <p className="text-ink-2 mt-1 text-[15px] leading-relaxed">{message}</p>}
      </div>
      {action && <div className="mt-1 w-full">{action}</div>}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Skeletons — the same blocks and gaps as the real thing
// ---------------------------------------------------------------------------
//
// Every route gets one, and it matches that page's real layout block for block
// (§11). The point is not "something is happening" — it is that nothing moves
// when the data lands. A skeleton whose blocks are a different size to the
// content is worse than none, because it guarantees a jump.

/** The status line and its sub-line: the top of Today. */
export function HeroSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)} aria-busy aria-label="Loading">
      <Skeleton className="h-[68px] w-full rounded-[var(--radius-control)]" />
      <Skeleton className="h-4 w-40" />
    </div>
  );
}

/** One `<StatCard>`. Full width below `sm`, exactly like the real one. */
export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <Card className={cn('flex items-start gap-4', className, 'max-sm:col-span-full! w-full')}>
      <div className="flex-1 space-y-2.5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-3.5 w-32" />
      </div>
      <Skeleton className="size-11 shrink-0" />
    </Card>
  );
}

/** A card with a title and some lines of content. */
export function CardSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  const widths = ['w-3/4', 'w-1/2', 'w-5/6', 'w-2/3'];
  return (
    <Card className={cn('flex flex-col gap-3', className)} aria-busy>
      <Skeleton className="h-4 w-32" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-4', widths[i % widths.length])} />
      ))}
    </Card>
  );
}

/**
 * A list of trips or ledger lines: one card, hairline-separated rows — the same
 * shape `<Rows>` produces, because a list is a list and not twelve cards (§5).
 */
export function ListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <Card padded={false} className={cn('divide-edge divide-y', className)} aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
          <Skeleton className="h-5 w-16 shrink-0" />
        </div>
      ))}
    </Card>
  );
}

/** A `<PageHeader>` that has not arrived: the title and its description line. */
export function PageHeaderSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('mb-4 flex flex-col gap-2.5', className)} aria-busy>
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-4 w-60" />
    </div>
  );
}

/**
 * A whole tab's worth: header, hero, two stats, a list. Use it as the default
 * `loading.tsx` for a route whose real shape is close to this, and write a
 * bespoke one where it is not.
 */
export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading">
      <PageHeaderSkeleton />
      <HeroSkeleton />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <ListSkeleton rows={4} />
    </div>
  );
}
