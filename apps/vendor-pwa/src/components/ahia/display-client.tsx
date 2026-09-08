'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { toast } from '@/components/ahia/toast';
import { formatDateTime, formatPhone, formatRelativeTime, initials } from '@/lib/format';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// RelativeTime
// ---------------------------------------------------------------------------

export interface RelativeTimeProps {
  value: string | Date | null | undefined;
  /** Re-render cadence so "2m ago" keeps moving (default 60 s; 0 disables). */
  refreshMs?: number;
  fallback?: string;
  className?: string;
}

/** "6m ago" with the full Lagos time in a tooltip and a machine-readable `<time>`. */
export function RelativeTime({
  value,
  refreshMs = 60_000,
  fallback = '—',
  className,
}: RelativeTimeProps) {
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  const instant = value instanceof Date ? value.getTime() : (value ?? null);
  React.useEffect(() => {
    if (!refreshMs || instant === null) return;
    const id = setInterval(tick, refreshMs);
    return () => clearInterval(id);
  }, [refreshMs, instant]);

  if (!value) return <span className={cn('text-text-faint', className)}>{fallback}</span>;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime()))
    return <span className={cn('text-text-faint', className)}>{fallback}</span>;
  const iso = date.toISOString();

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <time
          dateTime={iso}
          suppressHydrationWarning
          className={cn('whitespace-nowrap', className)}
        >
          {formatRelativeTime(iso)}
        </time>
      </TooltipTrigger>
      <TooltipContent>{formatDateTime(date)}</TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// CopyButton
// ---------------------------------------------------------------------------

export interface CopyButtonProps {
  value: string;
  /** Tooltip + aria-label, e.g. "Copy order ID". */
  label?: string;
  /** Names the thing in the toast ("Order ID copied"). */
  toastLabel?: string;
  size?: 'icon-xs' | 'icon-sm' | 'icon';
  variant?: 'ghost' | 'outline';
  children?: React.ReactNode;
  className?: string;
}

export function CopyButton({
  value,
  label = 'Copy',
  toastLabel,
  size = 'icon-xs',
  variant = 'ghost',
  children,
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (toastLabel) toast.success(`${toastLabel} copied`, { duration: 2000 });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy", { description: 'Your browser blocked clipboard access.' });
    }
  };

  const Icon = copied ? CheckIcon : CopyIcon;
  const button = (
    <Button
      type="button"
      variant={variant}
      size={children ? (size === 'icon' ? 'default' : size === 'icon-sm' ? 'sm' : 'xs') : size}
      aria-label={children ? undefined : label}
      aria-live="polite"
      onClick={copy}
      className={cn('text-text-muted hover:text-text', copied && 'text-good-ink', className)}
    >
      <Icon />
      {children}
      {copied && <span className="sr-only">Copied</span>}
    </Button>
  );
  if (children) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{copied ? 'Copied' : label}</TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// UserChip — customer / runner / actor
// ---------------------------------------------------------------------------

export interface UserChipProps {
  name?: string | null;
  phone?: string | null;
  /** Overrides the secondary line ("Runner · 4.8★"). */
  secondary?: string | null;
  avatarUrl?: string | null;
  href?: Route | null;
  size?: 'default' | 'sm';
  className?: string;
}

export function UserChip({
  name,
  phone,
  secondary,
  avatarUrl,
  href,
  size = 'default',
  className,
}: UserChipProps) {
  const label = name?.trim() || 'Unknown';
  const sub = secondary ?? (phone ? formatPhone(phone) : null);
  const content = (
    <span
      data-slot="user-chip"
      className={cn('inline-flex min-w-0 max-w-full items-center gap-2.5', className)}
    >
      <Avatar className={size === 'sm' ? 'size-7' : 'size-9'}>
        {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
        <AvatarFallback className="bg-accent-soft text-accent text-[11px] font-semibold">
          {initials(name)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span
          className={cn(
            'block truncate font-medium',
            size === 'sm' ? 'text-[13px]' : 'text-[14px]',
            href && 'group-hover/user-chip:underline',
          )}
        >
          {label}
        </span>
        {sub && <span className="text-text-muted block truncate text-[12.5px]">{sub}</span>}
      </span>
    </span>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="group/user-chip rounded-control inline-flex min-w-0 max-w-full"
        onClick={(e) => e.stopPropagation()}
      >
        {content}
      </Link>
    );
  }
  return content;
}
