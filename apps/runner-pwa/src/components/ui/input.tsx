import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * 52px tall, 16px text, radius 12 (`01-DESIGN.md` §11).
 *
 * The 16px is not a style choice: iOS zooms the viewport into any control under
 * 16px on focus, and because the app deliberately leaves the viewport
 * user-scalable, nothing zooms it back out. A rider then has to pinch their way
 * back to the button they were about to press.
 */
export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'border-edge bg-panel text-ink placeholder:text-ink-3 rounded-control h-[52px] w-full border px-3.5 text-[16px]',
        'outline-none transition-colors',
        'focus-visible:border-signal',
        'disabled:bg-panel-2 disabled:opacity-60',
        'aria-[invalid=true]:border-stop',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-edge bg-panel text-ink placeholder:text-ink-3 rounded-control min-h-[96px] w-full border px-3.5 py-3 text-[16px] leading-relaxed',
        'outline-none transition-colors',
        'focus-visible:border-signal',
        'disabled:bg-panel-2 disabled:opacity-60',
        'aria-[invalid=true]:border-stop',
        className,
      )}
      {...props}
    />
  );
}

/** 15px, never 12px — a label a rider cannot read is not a label. */
export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn('text-ink-2 block text-[15px] font-semibold', className)}
      {...props}
    />
  );
}

/** Label, control and a line of help, in the order a form is read. */
export function Field({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="field" className={cn('flex flex-col gap-2', className)} {...props} />;
}

export function FieldHint({ className, ...props }: ComponentProps<'p'>) {
  return <p data-slot="field-hint" className={cn('text-meta', className)} {...props} />;
}

export function FieldError({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      role="alert"
      data-slot="field-error"
      className={cn('text-stop-ink text-[13px] font-medium', className)}
      {...props}
    />
  );
}
