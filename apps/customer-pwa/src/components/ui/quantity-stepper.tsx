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
  // `sm` is 36px buttons in a 44px row, the contract's minimum tap target;
  // it shipped at 32 in 40 and the cart's minus and plus were the smallest
  // targets on the money path (Lot B, 06-REQUESTS).
  const btn = size === 'sm' ? 'h-9 w-9 rounded-lg text-sm' : 'h-10 w-10 rounded-xl text-base';
  const label = size === 'sm' ? 'w-6 text-sm' : 'w-8 text-base';

  return (
    <div className={cn('bg-cream-100 inline-flex items-center gap-1 rounded-xl p-1', className)}>
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label="Decrease"
        className={cn(
          btn,
          'text-ink shadow-soft flex items-center justify-center bg-white transition active:scale-95 disabled:opacity-40',
        )}
      >
        <Minus className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      </button>
      <span className={cn(label, 'text-ink text-center font-bold tabular-nums')}>{value}</span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Increase"
        className={cn(
          btn,
          'shadow-soft flex items-center justify-center bg-orange-500 text-white transition hover:bg-orange-600 active:scale-95 disabled:opacity-40',
        )}
      >
        <Plus className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      </button>
    </div>
  );
}
