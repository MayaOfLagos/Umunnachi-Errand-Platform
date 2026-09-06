'use client';

import { CalendarIcon } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { cn } from '@/lib/utils';

export interface DateRangeFilterProps {
  title?: string;
  /** URL keys for the two bounds, e.g. `?from=2026-08-01&to=2026-09-01`. */
  fromKey?: string;
  toKey?: string;
  className?: string;
}

function parseDateKey(v: string | undefined): Date | undefined {
  if (!v) return undefined;
  const d = new Date(`${v}T00:00:00`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Date-range facet on Popover + Calendar (range mode), writing `?from=&to=` to the URL
 * like any other facet. No kit equivalent yet — local to Growth & Platform.
 */
export function DateRangeFilter({
  title = 'Date',
  fromKey = 'from',
  toKey = 'to',
  className,
}: DateRangeFilterProps) {
  const { params, setParams } = useTableSearchParams();
  const fromRaw = params.facets[fromKey]?.[0];
  const toRaw = params.facets[toKey]?.[0];
  const active = Boolean(fromRaw || toRaw);
  const range: DateRange | undefined = active
    ? { from: parseDateKey(fromRaw), to: parseDateKey(toRaw) }
    : undefined;

  const label = fromRaw && toRaw ? `${fromRaw} – ${toRaw}` : fromRaw ? `From ${fromRaw}` : toRaw ? `Until ${toRaw}` : title;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn('border-dashed', active && 'border-solid', className)}
        >
          <CalendarIcon />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          numberOfMonths={2}
          defaultMonth={range?.from}
          selected={range}
          onSelect={(next) =>
            setParams({
              [fromKey]: next?.from ? toDateKey(next.from) : null,
              [toKey]: next?.to ? toDateKey(next.to) : null,
            })
          }
        />
        {active && (
          <div className="flex justify-end border-t p-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setParams({ [fromKey]: null, [toKey]: null })}
            >
              Clear dates
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
