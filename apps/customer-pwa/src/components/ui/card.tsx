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
        'rounded-xl2 bg-white shadow-soft',
        interactive &&
          'cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-pop active:translate-y-0 active:shadow-soft',
        className,
      )}
      {...props}
    />
  ),
);
Card.displayName = 'Card';
