import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Tone = 'white' | 'orange' | 'ink' | 'muted';

const toneClass: Record<Tone, string> = {
  white: 'bg-white text-ink shadow-soft',
  orange: 'bg-orange-500 text-white',
  ink: 'bg-ink text-white',
  muted: 'bg-white/90 text-ink-muted shadow-soft',
};

/**
 * A small label that sits on a stage: "Today", "Featured", "Closed", a rating.
 * The caller positions it (`absolute left-2 top-2`); this only draws it.
 */
export function Pill({
  tone = 'white',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'text-caption inline-flex items-center gap-1 rounded-full px-2 py-1 font-bold tabular-nums leading-none',
        toneClass[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
