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
        <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink-muted">
          {leftIcon}
        </span>
      )}
      <input
        ref={ref}
        className={cn(
          'h-[52px] w-full rounded-2xl border border-ink/10 bg-white pl-4 pr-4 text-body text-ink placeholder:text-ink-faint',
          'focus:outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-500/10',
          leftIcon && 'pl-11',
          rightIcon && 'pr-11',
          className,
        )}
        {...props}
      />
      {rightIcon && (
        <span className="absolute inset-y-0 right-4 flex items-center text-ink-muted">
          {rightIcon}
        </span>
      )}
    </div>
  ),
);
Input.displayName = 'Input';
