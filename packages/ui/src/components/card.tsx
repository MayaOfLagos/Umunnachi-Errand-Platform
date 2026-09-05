import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../cn';

export const Card = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('rounded-card bg-white shadow-card transition-all', className)}
      {...props}
    />
  ),
);
Card.displayName = 'Card';
