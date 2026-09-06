'use client';

import * as React from 'react';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface CopyButtonProps {
  /** Text to copy. */
  value: string;
  /** Tooltip + aria-label, e.g. "Copy order ID". */
  label?: string;
  /** Show the copied value's name in the toast ("Order ID copied"). Off by default. */
  toastLabel?: string;
  size?: 'icon-xs' | 'icon-sm' | 'icon';
  variant?: 'ghost' | 'outline';
  /** Render text next to the icon instead of icon-only. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Copies `value` to the clipboard with a check-mark flash. Icon-only unless `children`.
 *
 *   <span className="font-mono">{order.id}</span> <CopyButton value={order.id} label="Copy order ID" />
 */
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
      if (toastLabel) toast.add({ title: `${toastLabel} copied`, type: 'success', timeout: 2000 });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.add({
        title: "Couldn't copy",
        description: 'Your browser blocked clipboard access.',
        type: 'error',
      });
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
      className={cn(
        'text-muted-foreground hover:text-foreground',
        copied && 'text-emerald-600 dark:text-emerald-400',
        className,
      )}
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
