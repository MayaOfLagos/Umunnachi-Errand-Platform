'use client';

import { CopyButton } from '@/components/admin/copy-button';
import { cn } from '@/lib/utils';

export interface MonoRefProps {
  value: string | null | undefined;
  /** What the copy button announces, e.g. "Payment reference". */
  label: string;
  /** Trim long provider references in dense tables. */
  truncate?: boolean;
  fallback?: string;
  className?: string;
}

/**
 * A provider reference the way finance uses it: monospace, selectable, one click to copy.
 * References are the only handle an operator has when reconciling against a bank statement,
 * so they are never abbreviated away — only visually truncated with the full value in `title`.
 */
export function MonoRef({
  value,
  label,
  truncate = true,
  fallback = '—',
  className,
}: MonoRefProps) {
  if (!value) return <span className="text-muted-foreground text-xs">{fallback}</span>;
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1', className)}>
      <span
        title={value}
        className={cn('font-mono text-xs', truncate && 'max-w-[14ch] truncate sm:max-w-[22ch]')}
      >
        {value}
      </span>
      <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} toastLabel={label} />
    </span>
  );
}
