import type { ComponentProps, ElementType, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The instrument panel: a white surface on the concrete ground.
 *
 *   <Card>
 *     <CardHeader>
 *       <div>
 *         <CardTitle>Today</CardTitle>
 *         <CardMeta>Since 06:00</CardMeta>
 *       </div>
 *       <CardActions>…</CardActions>
 *     </CardHeader>
 *     …
 *   </Card>
 *
 * Radius 18, padding 16 (`01-DESIGN.md` §5–6). In light there is **no border** —
 * separation is the ground colour plus a soft shadow. In dark, shadows do
 * nothing, so `--shadow-card` becomes an inset hairline instead; that swap lives
 * in the token, so no component ever asks which theme it is in.
 *
 * **Not everything is a card.** A list of trips is a list with hairline
 * separators (`<Rows>` inside one card), not twelve stacked cards.
 *
 * Server-safe.
 */
export interface SurfaceProps extends ComponentProps<'div'> {
  /** The standard 16px inset. Turn it off for media and lists that bleed. */
  padded?: boolean;
  /** `li` is here so a list of cards is a real `<ul>`, not a pile of divs. */
  as?: 'div' | 'section' | 'article' | 'aside' | 'li';
}

export function Card({ padded = true, as = 'div', className, ...props }: SurfaceProps) {
  // The props are typed against `div` because every tag on offer takes the same
  // ones; only the ref type differs, and nothing here forwards a ref.
  const Tag = as as ElementType;
  return (
    <Tag
      data-slot="card"
      className={cn(
        // Ring FIRST, shadow second: the hairline is what makes a card a
        // sharp object; the shadow only lifts it a millimetre off the page.
        'group/card bg-panel text-ink rounded-card relative min-w-0',
        'shadow-[var(--ring-card),var(--shadow-card)]',
        padded && 'p-4',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-header"
      className={cn('mb-3 flex items-start justify-between gap-3', className)}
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
 * A full-bleed strip at the bottom of a card — a total, a link row.
 *
 * The negative margins cancel a padded card's own inset, so this assumes it sits
 * directly inside `<Card>`. Inside `<Card padded={false}>` pass
 * `className="mx-0 mb-0"`, or it bleeds past the card and scrolls the page
 * sideways — which on a 360px phone is immediately obvious and very annoying.
 */
export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-footer"
      className={cn('rounded-b-card bg-panel-2 -mx-4 -mb-4 mt-4 px-4 py-3 text-[14px]', className)}
      {...props}
    />
  );
}

/** The only nested surface allowed: recessed fill, no shadow, inside a Card. */
export function Well({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="well"
      className={cn('rounded-control bg-panel-2 p-3.5', className)}
      {...props}
    />
  );
}

/**
 * Hairline-separated rows. This is how a list of trips is built — one card, many
 * rows — rather than one card per trip.
 */
export function Rows({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      data-slot="rows"
      className={cn(
        'divide-edge divide-y [&>*:first-child]:pt-0 [&>*:last-child]:pb-0 [&>*]:py-3',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** One `label / value` line inside `<Rows>`. */
export function Row({
  label,
  value,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4', className)}>
      <span className="text-ink-2 min-w-0 text-[15px]">{label}</span>
      <span className="text-ink shrink-0 text-[15px] font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/**
 * A section label above a group of cards. Quiet, 11px, uppercase — and never
 * accent-coloured (§4): amber on this app means *go*, not "heading".
 */
export function SectionLabel({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 data-slot="section-label" className={cn('text-label mb-2', className)} {...props} />;
}
