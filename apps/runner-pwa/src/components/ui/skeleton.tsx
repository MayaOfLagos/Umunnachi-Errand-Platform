import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * A block in the shape of the thing that has not arrived yet. Never a spinner
 * (`01-DESIGN.md` §11) — a spinner tells a rider "wait" and nothing else, while
 * a skeleton tells them what is coming and stops the page jumping when it lands.
 *
 * It breathes rather than sweeps: `animate-shimmer` is an opacity pulse, which
 * costs a cheap phone nothing and sits behind `prefers-reduced-motion` with
 * everything else.
 */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn('bg-panel-2 rounded-control animate-shimmer', className)}
      {...props}
    />
  );
}
