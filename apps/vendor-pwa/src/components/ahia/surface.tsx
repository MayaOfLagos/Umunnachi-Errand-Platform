import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The floating surface — the one thing that sits on the canvas. Radius 16, shadow-card,
 * padding 20 (24 on desktop). Server-safe.
 *
 *   <Card>
 *     <CardHeader>
 *       <div><CardTitle>Orders today</CardTitle><CardMeta>Since 06:00</CardMeta></div>
 *       <CardActions><Button size="sm" variant="outline">See all</Button></CardActions>
 *     </CardHeader>
 *     …content…
 *     <CardFooter>…</CardFooter>
 *   </Card>
 *
 * `Well` is the only nested surface allowed: surface-2, no shadow, inside a Card.
 */
export interface SurfaceProps extends ComponentProps<'div'> {
  /** Default padding (20/24). Turn off for tables and media that bleed to the edge. */
  padded?: boolean;
  /** Render as `<section>`, `<article>`… */
  as?: 'div' | 'section' | 'article' | 'aside';
}

export function Surface({ padded = true, as: Tag = 'div', className, ...props }: SurfaceProps) {
  return (
    <Tag
      data-slot="surface"
      className={cn(
        'group/card rounded-card bg-surface text-text shadow-card relative min-w-0',
        padded && 'p-5 lg:p-6',
        className,
      )}
      {...props}
    />
  );
}

export function Card(props: SurfaceProps) {
  return <Surface data-slot="card" {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-header"
      className={cn('mb-4 flex items-start justify-between gap-3', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 data-slot="card-title" className={cn('text-card-title', className)} {...props} />;
}

export function CardMeta({ className, ...props }: ComponentProps<'p'>) {
  return <p data-slot="card-meta" className={cn('text-meta mt-0.5', className)} {...props} />;
}

export function CardActions({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-actions"
      className={cn('flex shrink-0 items-center gap-2', className)}
      {...props}
    />
  );
}

/**
 * A full-bleed footer strip in surface-2 (link bar, totals).
 * Assumes it sits directly inside a padded `<Card>`: the negative margins cancel
 * the card's own padding. Inside `<Card padded={false}>` pass `className="mx-0 mb-0
 * lg:mx-0 lg:mb-0"`, or it will bleed past the card and scroll the page sideways.
 */
export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        'rounded-b-card bg-surface-2 -mx-5 -mb-5 mt-5 px-5 py-3 text-[13px] lg:-mx-6 lg:-mb-6 lg:px-6',
        className,
      )}
      {...props}
    />
  );
}

/** surface-2 inside a surface: totals, key/value blocks, quiet notes. No shadow. */
export function Well({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="well"
      className={cn('rounded-control bg-surface-2 p-4', className)}
      {...props}
    />
  );
}

/** Hairline-separated rows inside a surface (lists, key facts). */
export function Rows({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      data-slot="rows"
      className={cn(
        'divide-hairline divide-y [&>*:first-child]:pt-0 [&>*:last-child]:pb-0 [&>*]:py-3',
        className,
      )}
    >
      {children}
    </div>
  );
}
