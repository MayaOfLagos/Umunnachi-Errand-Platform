import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ className, interactive, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'rounded-xl2 shadow-soft bg-white',
        interactive &&
          'hover:shadow-pop active:shadow-soft cursor-pointer transition-all hover:-translate-y-0.5 active:translate-y-0',
        className,
      )}
      {...props}
    />
  ),
);
Card.displayName = 'Card';
