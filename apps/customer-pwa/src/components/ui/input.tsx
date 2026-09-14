import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, leftIcon, rightIcon, ...props }, ref) => (
    <div className="relative">
      {leftIcon && (
        <span className="text-ink-muted pointer-events-none absolute inset-y-0 left-4 flex items-center">
          {leftIcon}
        </span>
      )}
      <input
        ref={ref}
        className={cn(
          'border-ink/10 text-body text-ink placeholder:text-ink-faint h-[52px] w-full rounded-2xl border bg-white pl-4 pr-4',
          'focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10',
          leftIcon && 'pl-11',
          rightIcon && 'pr-11',
          className,
        )}
        {...props}
      />
      {rightIcon && (
        <span className="text-ink-muted absolute inset-y-0 right-4 flex items-center">
          {rightIcon}
        </span>
      )}
    </div>
  ),
);
Input.displayName = 'Input';
