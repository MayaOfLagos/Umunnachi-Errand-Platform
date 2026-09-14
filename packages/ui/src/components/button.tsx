import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../cn';

type Variant = 'primary' | 'secondary' | 'outline';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantStyles: Record<Variant, string> = {
  primary:
    'bg-gradient-to-br from-brand-orange to-brand-orange-light text-white shadow-cta hover:shadow-cta-hover hover:-translate-y-px',
  secondary: 'bg-brand-green text-white hover:bg-brand-green-light',
  outline:
    'border-2 border-gray-200 bg-transparent text-gray-700 hover:border-brand-orange hover:text-brand-orange',
};

const sizeStyles: Record<Size, string> = {
  sm: 'px-4 min-h-tap text-sm',
  md: 'px-6 min-h-tap text-base',
  lg: 'px-8 min-h-[56px] text-lg',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center rounded-xl font-semibold transition-all',
        'focus-visible:ring-brand-orange focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        'disabled:pointer-events-none disabled:opacity-50',
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
