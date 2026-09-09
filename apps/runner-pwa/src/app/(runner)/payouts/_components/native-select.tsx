import type { ComponentProps } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A plain `<select>`, styled like `@/components/ui/input`'s `Input` (52px,
 * 16px text, `--r-control`). The OS's own picker is the right control here —
 * it is thumb-sized and familiar on every Android a rider carries, which a
 * custom listbox is not, and the kit ships no `Select` primitive on purpose
 * (Chinelo's report: "anyone who needs one should ask rather than have me
 * guess the API"). Local to `payouts/`, since this route is the only one that
 * needs it.
 */
export function NativeSelect({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        data-slot="native-select"
        className={cn(
          'border-edge bg-panel text-ink rounded-control h-[52px] w-full appearance-none border pl-3.5 pr-10 text-[16px]',
          'outline-none transition-colors',
          'focus-visible:border-signal',
          'disabled:bg-panel-2 disabled:opacity-60',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        className="text-ink-3 pointer-events-none absolute right-3.5 top-1/2 size-[18px] -translate-y-1/2"
        strokeWidth={2}
        aria-hidden
      />
    </div>
  );
}
