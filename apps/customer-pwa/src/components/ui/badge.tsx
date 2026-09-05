import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Tone = 'orange' | 'emerald' | 'ink' | 'diaspora' | 'muted';

const toneClass: Record<Tone, string> = {
  orange: 'bg-orange-50 text-orange-700',
  emerald: 'bg-emerald-50 text-emerald-700',
  ink: 'bg-ink text-white',
  diaspora: 'bg-gradient-to-br from-diaspora-from to-diaspora-to text-white',
  muted: 'bg-cream-200 text-ink-muted',
};

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
  icon?: ReactNode;
}

export function Badge({ tone = 'muted', icon, children, className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
        toneClass[tone],
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </span>
  );
}
