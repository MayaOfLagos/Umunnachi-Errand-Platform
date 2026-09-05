'use client';

import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/cn';

interface QuantityStepperProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  size?: 'sm' | 'md';
  className?: string;
}

export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max = 99,
  size = 'md',
  className,
}: QuantityStepperProps) {
  const btn =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg text-sm'
      : 'h-10 w-10 rounded-xl text-base';
  const label = size === 'sm' ? 'w-6 text-sm' : 'w-8 text-base';

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-xl bg-cream-100 p-1',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label="Decrease"
        className={cn(
          btn,
          'flex items-center justify-center bg-white text-ink shadow-soft transition active:scale-95 disabled:opacity-40',
        )}
      >
        <Minus className={size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'} />
      </button>
      <span className={cn(label, 'text-center font-bold text-ink tabular-nums')}>
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Increase"
        className={cn(
          btn,
          'flex items-center justify-center bg-orange-500 text-white shadow-soft transition active:scale-95 disabled:opacity-40 hover:bg-orange-600',
        )}
      >
        <Plus className={size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'} />
      </button>
    </div>
  );
}
